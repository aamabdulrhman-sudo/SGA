import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** استعلام حالة جلسة حفظ التوقيع عبر QR الجوال */
export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } }
) {
  const row = await prisma.profileSignatureSession.findUnique({
    where: { token: params.token },
    include: {
      user: {
        select: {
          name: true,
          title: true,
          role: true,
          savedSignatureUrl: true,
          company: { select: { name: true, logoUrl: true } },
        },
      },
    },
  });

  if (!row) {
    return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });
  }

  const expired = row.status === "PENDING" && row.expiresAt < new Date();
  const status = expired ? "EXPIRED" : row.status;

  return NextResponse.json({
    ok: true,
    status,
    userName: row.user.name,
    userTitle: row.user.title,
    companyName: row.user.company?.name || "منصة SGA",
    savedSignatureUrl: status === "COMPLETED" ? row.user.savedSignatureUrl : null,
    expiresAt: row.expiresAt,
  });
}

/** اعتماد وحفظ التوقيع المرسوم من شاشة لمس الجوال مباشرة في ملف المستخدم الخاص */
export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  const row = await prisma.profileSignatureSession.findUnique({
    where: { token: params.token },
    include: { user: { select: { id: true, name: true, role: true, companyId: true } } },
  });

  if (!row) {
    return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });
  }
  if (row.status === "COMPLETED") {
    return NextResponse.json({ error: "تم حفظ هذا التوقيع مسبقاً" }, { status: 400 });
  }
  if (row.expiresAt < new Date()) {
    await prisma.profileSignatureSession.update({
      where: { id: row.id },
      data: { status: "EXPIRED" },
    });
    return NextResponse.json(
      { error: "انتهت صلاحية رمز QR (15 دقيقة) — اطلب رمزاً جديداً من شاشة الحاسب" },
      { status: 410 }
    );
  }

  const { signatureDataUrl } = await req.json();
  if (
    typeof signatureDataUrl !== "string" ||
    !signatureDataUrl.startsWith("data:image/png;base64,") ||
    signatureDataUrl.length > 350_000
  ) {
    return NextResponse.json({ error: "الرجاء رسم توقيعك على شاشة اللمس أولاً" }, { status: 400 });
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: row.userId },
      data: {
        savedSignatureUrl: signatureDataUrl,
        savedSignatureUpdatedAt: now,
      },
    }),
    prisma.profileSignatureSession.update({
      where: { id: row.id },
      data: { status: "COMPLETED", completedAt: now },
    }),
  ]);

  await logAudit(
    null,
    row.user.name,
    row.user.role,
    "حفظ التوقيع في الملف الخاص عبر QR الجوال",
    "تم التقاط التوقيع من شاشة الجوال وحفظه للاستخدام بنقرة واحدة مستقبلاً",
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "mobile-qr",
    row.user.companyId
  );

  return NextResponse.json({ ok: true });
}
