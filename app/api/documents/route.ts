import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageGroup,
  getSecretaryGroupIds,
  isGroupSecretary,
  logAudit,
} from "@/lib/auth";
import { saveCompanyFile } from "@/lib/storage";

export const runtime = "nodejs";

const ALLOWED_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
]);

const VALID_CATEGORIES = new Set([
  "GOVERNANCE",
  "MEETING_DOC",
  "PROXY",
  "MINUTES",
  "FINANCIAL",
  "MESSAGE_ATTACHMENT",
  "LOGO",
]);

/** قائمة مستندات الشركة المعزولة (لا يرى المستخدم إلا مستندات شركته فقط) */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  const assemblyId = req.nextUrl.searchParams.get("assemblyId");
  const category = req.nextUrl.searchParams.get("category");

  if (!companyId) return NextResponse.json({ error: "companyId مطلوب" }, { status: 400 });
  if (!canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لمستندات شركة أخرى" }, { status: 403 });
  }

  // المساهم الخارجي والمفوض يرون مرفقات اجتماعهم فقط
  // أمين سر المجموعة يرى مستندات مجموعته فقط
  const where: Record<string, unknown> = { companyId };
  if (session.role === "SHAREHOLDER" || session.role === "PROXY") {
    where.assemblyId = session.assemblyId;
    where.category = "MEETING_DOC";
  } else if (isGroupSecretary(session.role)) {
    const secGroups = await getSecretaryGroupIds(session);
    where.groupId = { in: secGroups };
    if (assemblyId) where.assemblyId = assemblyId;
    if (category && VALID_CATEGORIES.has(category)) where.category = category;
    else where.category = { notIn: ["LOGO", "MESSAGE_ATTACHMENT"] };
  } else {
    const groupIdParam = req.nextUrl.searchParams.get("groupId");
    if (groupIdParam) where.groupId = groupIdParam;
    if (assemblyId) where.assemblyId = assemblyId;
    if (category && VALID_CATEGORIES.has(category)) where.category = category;
    else where.category = { notIn: ["LOGO", "MESSAGE_ATTACHMENT"] };
  }

  const documents = await prisma.companyDocument.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      companyId: true,
      assemblyId: true,
      category: true,
      title: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      uploadedByName: true,
      uploadedByRole: true,
      createdAt: true,
      assembly: { select: { id: true, title: true } },
    },
  });

  return NextResponse.json({ ok: true, documents });
}

/** رفع مستند خاص إلى خزنة الشركة المعزولة */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const externalUrlRaw = String(formData.get("externalUrl") || "").trim();
  const requestedCompanyId = String(formData.get("companyId") || session.companyId || "");
  const groupIdRaw = String(formData.get("groupId") || "").trim();
  const assemblyIdRaw = String(formData.get("assemblyId") || "").trim();
  const categoryRaw = String(formData.get("category") || "GOVERNANCE").toUpperCase();
  const title = String(formData.get("title") || file?.name || "مستند سحابي").trim();

  if (!file && !externalUrlRaw) {
    return NextResponse.json({ error: "أرفق ملفاً أو أدخل رابط مستند سحابي (Google Drive / OneDrive)" }, { status: 400 });
  }
  if (!requestedCompanyId) return NextResponse.json({ error: "معرّف الشركة مطلوب" }, { status: 400 });
  if (!canAccessCompany(session, requestedCompanyId)) {
    return NextResponse.json({ error: "غير مصرح برفع مستندات لشركة أخرى" }, { status: 403 });
  }

  const category = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : "GOVERNANCE";

  // تحديد المجموعة من الاجتماع أو المعامل
  let assemblyId: string | null = null;
  let groupId: string | null = groupIdRaw || null;
  if (assemblyIdRaw) {
    const asm = await prisma.assembly.findUnique({ where: { id: assemblyIdRaw } });
    if (!asm || asm.companyId !== requestedCompanyId) {
      return NextResponse.json({ error: "الاجتماع المحدد لا ينتمي لهذه الشركة" }, { status: 400 });
    }
    assemblyId = asm.id;
    if (!groupId && asm.groupId) groupId = asm.groupId;
  }

  // التحقق من الصلاحية:
  // - مرفقات المراسلات الداخلية: متاحة لأي مستخدم في الشركة
  // - مستندات التوكيل: للمساهم
  // - بقية المستندات: لمدير الشركة أو أمين سر المجموعة المختصة
  const isProxyUploadByShareholder = category === "PROXY" && session.role === "SHAREHOLDER";
  const isMessageAttachment = category === "MESSAGE_ATTACHMENT";
  if (
    !isProxyUploadByShareholder &&
    !isMessageAttachment &&
    !(await canManageGroup(session, requestedCompanyId, groupId))
  ) {
    return NextResponse.json({ error: "غير مصرح برفع هذا النوع من المستندات" }, { status: 403 });
  }

  // خيار 1: ربط مستند سحابي خارجي مباشرة (Google Drive / OneDrive / Dropbox — صفر مساحة على السيرفر)
  if (externalUrlRaw) {
    let parsed: URL;
    try {
      parsed = new URL(externalUrlRaw);
    } catch {
      return NextResponse.json({ error: "رابط المستند السحابي غير صالح" }, { status: 400 });
    }
    if (parsed.protocol !== "https:") {
      return NextResponse.json({ error: "يجب أن يبدأ الرابط السحابي بـ https://" }, { status: 400 });
    }
    const doc = await prisma.companyDocument.create({
      data: {
        companyId: requestedCompanyId,
        groupId,
        assemblyId,
        category,
        title,
        fileName: parsed.hostname,
        mimeType: "text/uri-list",
        sizeBytes: 0,
        storagePath: `link://${parsed.toString()}`,
        uploadedByName: session.name,
        uploadedByRole: session.role,
      },
    });
    await logAudit(
      assemblyId,
      session.name,
      session.role,
      "ربط مستند سحابي خارجي",
      `${doc.title} (${parsed.hostname}) — التصنيف: ${category}`,
      undefined,
      requestedCompanyId
    );
    return NextResponse.json({ ok: true, id: doc.id, url: `/api/documents/${doc.id}` });
  }

  if (!file) return NextResponse.json({ error: "لا يوجد ملف مرفق" }, { status: 400 });
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: "الحد الأقصى لحجم الملف 15MB" }, { status: 400 });
  }
  if (!ALLOWED_MIMES.has(file.type)) {
    return NextResponse.json(
      { error: "الأنواع المسموحة: PDF, JPG, PNG, WEBP, DOCX, XLSX, PPTX, CSV" },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const saved = await saveCompanyFile({
    companyId: requestedCompanyId,
    category,
    originalName: file.name,
    buffer,
    mimeType: file.type,
  });

  const doc = await prisma.companyDocument.create({
    data: {
      companyId: requestedCompanyId,
      groupId,
      assemblyId,
      category,
      title,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      storagePath: saved.storagePath,
      uploadedByName: session.name,
      uploadedByRole: session.role,
    },
  });

  await logAudit(
    assemblyId,
    session.name,
    session.role,
    "رفع مستند للشركة",
    `${doc.title} (${doc.fileName}) — التصنيف: ${category}`,
    undefined,
    requestedCompanyId
  );

  return NextResponse.json({
    ok: true,
    id: doc.id,
    url: `/api/documents/${doc.id}`,
  });
}
