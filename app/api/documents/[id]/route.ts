import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, canManageGroup, logAudit } from "@/lib/auth";
import { readCompanyFile, deleteCompanyFile } from "@/lib/storage";

export const runtime = "nodejs";

const SAFE_INLINE_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

/** تحميل أو معاينة مستند محمي — يتحقق من الجلسة وانتماء المستخدم لنفس الشركة وصلاحية الملف حصراً */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول" }, { status: 401 });

  const doc = await prisma.companyDocument.findUnique({ where: { id: params.id } });
  if (!doc) return NextResponse.json({ error: "المستند غير موجود" }, { status: 404 });

  if (!canAccessCompany(session, doc.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا المستند تابع لشركة أخرى" }, { status: 403 });
  }

  // المساهم/المفوض لا يصل إلا لمرفقات اجتماعه أو مستند التوكيل الخاص به فقط (منع IDOR بين المساهمين)
  if (session.role === "SHAREHOLDER" || session.role === "PROXY") {
    let allowed =
      doc.category === "LOGO" ||
      (doc.category === "MEETING_DOC" && !!session.assemblyId && doc.assemblyId === session.assemblyId);

    if (!allowed && doc.category === "PROXY" && session.assemblyId && doc.assemblyId === session.assemblyId) {
      const docUrl = `/api/documents/${doc.id}`;
      const ownProxy = await prisma.proxy.findFirst({
        where: {
          assemblyId: session.assemblyId,
          documentUrl: docUrl,
          ...(session.role === "SHAREHOLDER" && session.shareholderId
            ? { principalId: session.shareholderId }
            : session.role === "PROXY" && session.proxyIds?.length
            ? { id: { in: session.proxyIds } }
            : { id: "__none__" }),
        },
        select: { id: true },
      });
      if (ownProxy) allowed = true;
    }

    if (!allowed) {
      return NextResponse.json({ error: "غير مصرح بالوصول لهذا المستند" }, { status: 403 });
    }
  }

  // إذا كان المستند رابطاً سحابياً خارجياً (Google Drive / OneDrive / Dropbox) نُعيد التوجيه إليه بأمان بعد التحقق من الصلاحية
  if (doc.storagePath.startsWith("link://")) {
    const target = doc.storagePath.slice("link://".length);
    if (target.startsWith("https://")) {
      return NextResponse.redirect(target, 302);
    }
    return NextResponse.json({ error: "رابط غير صالح" }, { status: 400 });
  }

  const buffer = await readCompanyFile(doc.storagePath);
  if (!buffer) {
    return NextResponse.json({ error: "ملف المستند غير موجود على الخادم" }, { status: 404 });
  }

  const safeInline = SAFE_INLINE_MIMES.has((doc.mimeType || "").toLowerCase());
  const asDownload = req.nextUrl.searchParams.get("download") === "1" || !safeInline;
  const contentType = safeInline ? doc.mimeType : "application/octet-stream";
  const encodedName = encodeURIComponent(doc.fileName);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}

/** حذف مستند من خزنة الشركة */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const doc = await prisma.companyDocument.findUnique({ where: { id: params.id } });
  if (!doc) return NextResponse.json({ error: "المستند غير موجود" }, { status: 404 });
  if (!(await canManageGroup(session, doc.companyId, doc.groupId))) {
    return NextResponse.json({ error: "غير مصرح بحذف هذا المستند" }, { status: 403 });
  }

  await deleteCompanyFile(doc.storagePath);
  await prisma.companyDocument.delete({ where: { id: doc.id } });
  await logAudit(
    doc.assemblyId,
    session.name,
    session.role,
    "حذف مستند من خزنة الشركة",
    `${doc.title} (${doc.fileName})`,
    undefined,
    doc.companyId
  );

  return NextResponse.json({ ok: true });
}
