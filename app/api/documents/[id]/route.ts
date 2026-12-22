import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, canManageGroup, logAudit } from "@/lib/auth";
import { readCompanyFile, deleteCompanyFile } from "@/lib/storage";

export const runtime = "nodejs";

/** تحميل أو معاينة مستند محمي — يتحقق من الجلسة وانتماء المستخدم لنفس الشركة حصراً */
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

  // المساهم/المفوض لا يصل إلا لمرفقات اجتماعه (أو مستندات التوكيل الخاصة به)
  if (session.role === "SHAREHOLDER" || session.role === "PROXY") {
    const allowed =
      doc.category === "LOGO" ||
      (doc.category === "MEETING_DOC" && doc.assemblyId === session.assemblyId) ||
      (doc.category === "PROXY" && doc.assemblyId === session.assemblyId);
    if (!allowed) {
      return NextResponse.json({ error: "غير مصرح بالوصول لهذا المستند" }, { status: 403 });
    }
  }

  const buffer = await readCompanyFile(doc.storagePath);
  if (!buffer) {
    return NextResponse.json({ error: "ملف المستند غير موجود على الخادم" }, { status: 404 });
  }

  const asDownload = req.nextUrl.searchParams.get("download") === "1";
  const encodedName = encodeURIComponent(doc.fileName);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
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
