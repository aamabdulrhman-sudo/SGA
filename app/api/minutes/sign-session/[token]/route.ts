import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * استعلام حالة جلسة التوقيع بالجوال (تستخدمه صفحة الجوال /sign/[token] وكذلك شاشة الحاسب للتحقق اللحظي)
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } }
) {
  const signSession = await prisma.signatureSession.findUnique({
    where: { token: params.token },
    include: {
      signature: {
        include: {
          minutes: {
            include: {
              company: { select: { name: true, crNumber: true, logoUrl: true } },
              assembly: { select: { title: true, scheduledAt: true } },
            },
          },
        },
      },
    },
  });

  if (!signSession) {
    return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });
  }

  const expired = signSession.status === "PENDING" && signSession.expiresAt < new Date();
  const status = expired ? "EXPIRED" : signSession.status;

  let savedSignatureUrl: string | null = null;
  if (signSession.signerUserId) {
    const u = await prisma.user.findUnique({
      where: { id: signSession.signerUserId },
      select: { savedSignatureUrl: true },
    });
    savedSignatureUrl = u?.savedSignatureUrl || null;
  }

  const mins = signSession.signature.minutes;

  return NextResponse.json({
    ok: true,
    status,
    expiresAt: signSession.expiresAt,
    completedAt: signSession.completedAt,
    signerName: signSession.signerName,
    signerRoleTitle: signSession.signerRoleTitle,
    signerNationalId: signSession.signerNationalId,
    canSaveToProfile: !!signSession.signerUserId,
    savedSignatureUrl,
    company: mins.company,
    minutes: {
      id: mins.id,
      title: mins.title,
      referenceNumber: mins.referenceNumber,
      assemblyTitle: mins.assembly.title,
      scheduledAt: mins.assembly.scheduledAt,
      openingText: mins.openingText,
      resolutionsText: mins.resolutionsText,
      status: mins.status,
    },
  });
}

/**
 * إرسال التوقيع من شاشة الجوال باللمس (أو التوقيع المحفوظ) + خيار حفظ التوقيع في ملف المستخدم الخاص
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  const signSession = await prisma.signatureSession.findUnique({
    where: { token: params.token },
    include: {
      signature: {
        include: { minutes: true },
      },
    },
  });

  if (!signSession) {
    return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });
  }
  if (signSession.status === "COMPLETED" || signSession.signature.status === "SIGNED") {
    return NextResponse.json({ error: "تم اعتماد هذا التوقيع مسبقاً" }, { status: 400 });
  }
  if (signSession.expiresAt < new Date()) {
    await prisma.signatureSession.update({
      where: { id: signSession.id },
      data: { status: "EXPIRED" },
    });
    return NextResponse.json(
      { error: "انتهت صلاحية رمز QR (15 دقيقة) — اطلب رمزاً جديداً من شاشة المحضر" },
      { status: 410 }
    );
  }
  if (signSession.signature.minutes.status !== "PENDING_SIGNATURES") {
    return NextResponse.json({ error: "المحضر غير مفتوح للتوقيع حالياً" }, { status: 400 });
  }

  const { signatureType, signatureDataUrl, saveToProfile } = await req.json();

  let finalType: "DRAWN" | "SAVED" = "DRAWN";
  let finalDataUrl: string | null = null;

  if (signatureType === "SAVED" && signSession.signerUserId) {
    const u = await prisma.user.findUnique({
      where: { id: signSession.signerUserId },
      select: { savedSignatureUrl: true },
    });
    if (!u?.savedSignatureUrl) {
      return NextResponse.json({ error: "لا يوجد توقيع محفوظ في ملفك الخاص" }, { status: 400 });
    }
    finalType = "SAVED";
    finalDataUrl = u.savedSignatureUrl;
  } else {
    if (
      typeof signatureDataUrl !== "string" ||
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length > 350_000
    ) {
      return NextResponse.json({ error: "الرجاء رسم توقيعك على شاشة اللمس أولاً" }, { status: 400 });
    }
    finalType = "DRAWN";
    finalDataUrl = signatureDataUrl;
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "mobile-qr";
  const signedAt = new Date();
  const mins = signSession.signature.minutes;
  const verificationHash = computeSha256(
    `${mins.contentHash || mins.id}:${signSession.signerNationalId}:${signedAt.toISOString()}:${ip}`
  );

  await prisma.$transaction([
    prisma.minutesSignature.update({
      where: { id: signSession.signatureId },
      data: {
        status: "SIGNED",
        signatureType: finalType,
        signatureDataUrl: finalDataUrl,
        typedSignature: null,
        verificationHash,
        declineReason: null,
        signedAt,
        ipAddress: ip,
      },
    }),
    prisma.signatureSession.update({
      where: { id: signSession.id },
      data: { status: "COMPLETED", completedAt: signedAt },
    }),
  ]);

  let savedToProfile = false;
  if (saveToProfile && finalDataUrl && signSession.signerUserId) {
    await prisma.user.update({
      where: { id: signSession.signerUserId },
      data: {
        savedSignatureUrl: finalDataUrl,
        savedSignatureUpdatedAt: signedAt,
      },
    });
    savedToProfile = true;
  }

  await logAudit(
    mins.assemblyId,
    signSession.signerName,
    "MOBILE_QR_SIGNER",
    "توقيع محضر عبر QR الجوال",
    `${signSession.signerName} (${signSession.signerRoleTitle}) — رمز التحقق: ${verificationHash.slice(0, 16)}`,
    ip,
    mins.companyId
  );

  const remaining = await prisma.minutesSignature.count({
    where: { minutesId: mins.id, status: { not: "SIGNED" } },
  });
  let finalized = false;
  if (remaining === 0) {
    await prisma.meetingMinutes.update({
      where: { id: mins.id },
      data: { status: "FINALIZED", finalizedAt: new Date() },
    });
    await logAudit(
      mins.assemblyId,
      signSession.signerName,
      "MOBILE_QR_SIGNER",
      "اكتمال توقيعات المحضر واعتماده نهائياً",
      `تم توقيع المحضر (${mins.title}) بالكامل`,
      ip,
      mins.companyId
    );
    finalized = true;
  }

  return NextResponse.json({
    ok: true,
    finalized,
    savedToProfile,
    verificationHash,
  });
}
