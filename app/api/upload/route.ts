import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getSession, isStaff, canAccessCompany } from "@/lib/auth";
import { saveCompanyFile } from "@/lib/storage";

export const runtime = "nodejs";

const ALLOWED = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const kind = String(formData.get("kind") || "proxy");
  const requestedCompanyId = String(formData.get("companyId") || session.companyId || "");
  const assemblyId = String(formData.get("assemblyId") || session.assemblyId || "").trim() || null;

  if (!file) return NextResponse.json({ error: "لا يوجد ملف" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "الحد الأقصى لحجم الملف 10MB" }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json({ error: "المسموح: PDF, JPG, PNG, WEBP" }, { status: 400 });
  }

  // شعارات الشركات: تُرفع لمدير المنصة أو إدارة الشركة
  if (kind === "logo") {
    if (!isStaff(session.role)) {
      return NextResponse.json({ error: "غير مصرح برفع الشعار" }, { status: 403 });
    }
    if (requestedCompanyId && !canAccessCompany(session, requestedCompanyId)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    const filename = `logo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ ok: true, url: `/uploads/${filename}` });
  }

  // مستندات التوكيل وغيرها: تُحفظ في التخزين المعزول الخاص بالشركة خارج مجلد public
  if (!requestedCompanyId || !canAccessCompany(session, requestedCompanyId)) {
    return NextResponse.json({ error: "غير مصرح برفع مستند لهذه الشركة" }, { status: 403 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const saved = await saveCompanyFile({
    companyId: requestedCompanyId,
    category: "proxy",
    originalName: file.name,
    buffer,
  });

  const doc = await prisma.companyDocument.create({
    data: {
      companyId: requestedCompanyId,
      assemblyId,
      category: "PROXY",
      title: `مستند توكيل — ${session.name}`,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      storagePath: saved.storagePath,
      uploadedByName: session.name,
      uploadedByRole: session.role,
    },
  });

  return NextResponse.json({ ok: true, url: `/api/documents/${doc.id}`, documentId: doc.id });
}
