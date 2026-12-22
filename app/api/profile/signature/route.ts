import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, logAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** جلب التوقيع المحفوظ في الملف الشخصي للمستخدم الحالي */
export async function GET() {
  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json({ ok: true, savedSignatureUrl: null, savedSignatureUpdatedAt: null });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { savedSignatureUrl: true, savedSignatureUpdatedAt: true },
  });

  return NextResponse.json({
    ok: true,
    savedSignatureUrl: user?.savedSignatureUrl || null,
    savedSignatureUpdatedAt: user?.savedSignatureUpdatedAt || null,
  });
}

/** حفظ أو تحديث التوقيع الإلكتروني في الملف الشخصي لاستخدامه مستقبلاً بنقرة واحدة */
export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json({ error: "حفظ التوقيع في الملف الخاص متاح لحسابات المستخدمين فقط" }, { status: 401 });
  }

  const { signatureDataUrl } = await req.json();
  if (
    typeof signatureDataUrl !== "string" ||
    !signatureDataUrl.startsWith("data:image/png;base64,") ||
    signatureDataUrl.length > 350_000
  ) {
    return NextResponse.json({ error: "صورة التوقيع غير صالحة" }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: session.userId },
    data: {
      savedSignatureUrl: signatureDataUrl,
      savedSignatureUpdatedAt: new Date(),
    },
  });

  await logAudit(
    null,
    session.name,
    session.role,
    "حفظ التوقيع في الملف الشخصي",
    "تم حفظ التوقيع الإلكتروني لاستخدامه مستقبلاً بسهولة",
    undefined,
    session.companyId ?? null
  );

  return NextResponse.json({ ok: true });
}

/** حذف التوقيع المحفوظ من الملف الشخصي */
export async function DELETE() {
  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  await prisma.user.update({
    where: { id: session.userId },
    data: { savedSignatureUrl: null, savedSignatureUpdatedAt: null },
  });

  return NextResponse.json({ ok: true });
}
