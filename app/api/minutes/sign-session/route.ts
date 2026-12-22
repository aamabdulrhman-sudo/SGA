import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany } from "@/lib/auth";

export const runtime = "nodejs";

/**
 * إنشاء جلسة توقيع مؤقتة عبر QR Code بالجوال (صالحة 15 دقيقة ولمرة واحدة فقط)
 * يمسح الموقّع الرمز بكاميرا الجوال -> تفتح صفحة التوقيع باللمس -> يظهر التوقيع فور اعتماده في المستند!
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });

  const { minutesId, origin } = await req.json();
  if (!minutesId) return NextResponse.json({ error: "معرّف المحضر مطلوب" }, { status: 400 });

  const minutes = await prisma.meetingMinutes.findUnique({
    where: { id: minutesId },
    include: { signatures: true },
  });
  if (!minutes) return NextResponse.json({ error: "المحضر غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, minutes.companyId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  if (minutes.status !== "PENDING_SIGNATURES") {
    return NextResponse.json({ error: "المحضر غير مفتوح للتوقيع حالياً" }, { status: 400 });
  }

  const sig = minutes.signatures.find(
    (s) =>
      (session.userId && s.signerUserId === session.userId) ||
      s.signerNationalId === session.identifier
  );
  if (!sig) {
    return NextResponse.json({ error: "حسابك غير مدرج ضمن أطراف التوقيع لهذا المحضر" }, { status: 403 });
  }
  if (sig.status === "SIGNED") {
    return NextResponse.json({ error: "تم توقيع هذا المحضر مسبقاً" }, { status: 400 });
  }

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.signatureSession.create({
    data: {
      token,
      companyId: minutes.companyId,
      minutesId: minutes.id,
      signatureId: sig.id,
      signerUserId: session.userId || sig.signerUserId || null,
      signerName: sig.signerName,
      signerRoleTitle: sig.signerRoleTitle,
      signerNationalId: sig.signerNationalId,
      status: "PENDING",
      expiresAt,
    },
  });

  // تحديد الرابط العام الذي سيمسحه الجوال
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("host") || "localhost:3000";
  const baseUrl =
    typeof origin === "string" && /^https?:\/\//i.test(origin)
      ? origin.replace(/\/$/, "")
      : `${proto}://${host}`;
  const signUrl = `${baseUrl}/sign/${token}`;

  const qrDataUrl = await QRCode.toDataURL(signUrl, {
    width: 280,
    margin: 2,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  return NextResponse.json({
    ok: true,
    token,
    signUrl,
    qrDataUrl,
    expiresAt: expiresAt.toISOString(),
  });
}
