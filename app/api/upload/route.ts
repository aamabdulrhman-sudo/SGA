import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getSession, isStaff, canAccessCompany } from "@/lib/auth";
import { saveCompanyFile } from "@/lib/storage";

export const runtime = "nodejs";

/** التحقق من نوع الملف الحقيقي عبر الـ Magic Bytes لمنع تزوير الامتدادات أو رفع ملفات HTML/SVG ضارة */
function detectFileType(buf: Buffer): { mime: string; ext: string; isImage: boolean } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: "image/png", ext: "png", isImage: true };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg", isImage: true };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp", isImage: true };
  }
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mime: "application/pdf", ext: "pdf", isImage: false };
  }
  return null;
}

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

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectFileType(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: "محتوى الملف غير مدعوم — المسموح فقط ملفات حقيقية بصيغة PDF أو JPG أو PNG أو WEBP" },
      { status: 400 }
    );
  }

  // شعارات الشركات: صور حقيقية فقط (PNG / JPG / WEBP) وتُرفع لمدير المنصة أو إدارة الشركة
  if (kind === "logo") {
    if (!isStaff(session.role)) {
      return NextResponse.json({ error: "غير مصرح برفع الشعار" }, { status: 403 });
    }
    if (!detected.isImage) {
      return NextResponse.json({ error: "الشعار يجب أن يكون صورة (PNG / JPG / WEBP)" }, { status: 400 });
    }
    if (requestedCompanyId && !canAccessCompany(session, requestedCompanyId)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const filename = `logo-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${detected.ext}`;
    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), buffer);
    return NextResponse.json({ ok: true, url: `/uploads/${filename}` });
  }

  // مستندات التوكيل وغيرها: تُحفظ في التخزين المعزول الخاص بالشركة خارج مجلد public
  if (!requestedCompanyId || !canAccessCompany(session, requestedCompanyId)) {
    return NextResponse.json({ error: "غير مصرح برفع مستند لهذه الشركة" }, { status: 403 });
  }

  const safeName = `${path.basename(file.name, path.extname(file.name)).slice(0, 80) || "document"}.${detected.ext}`;
  const saved = await saveCompanyFile({
    companyId: requestedCompanyId,
    category: "proxy",
    originalName: safeName,
    buffer,
    mimeType: detected.mime,
  });

  const doc = await prisma.companyDocument.create({
    data: {
      companyId: requestedCompanyId,
      assemblyId,
      category: "PROXY",
      title: `مستند توكيل — ${session.name}`,
      fileName: safeName,
      mimeType: detected.mime,
      sizeBytes: buffer.length,
      storagePath: saved.storagePath,
      uploadedByName: session.name,
      uploadedByRole: session.role,
    },
  });

  return NextResponse.json({ ok: true, url: `/api/documents/${doc.id}`, documentId: doc.id });
}
