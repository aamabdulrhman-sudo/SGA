import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, logAudit } from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";

/** توقيع المحضر إلكترونياً من داخل المنصة (رسم باللمس / توقيع محفوظ بنقرة واحدة / توقيع نصي) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });

  const {
    minutesId,
    decision,
    signatureType,
    signatureDataUrl,
    typedSignature,
    declineReason,
    saveToProfile,
  } = await req.json();

  if (!minutesId) return NextResponse.json({ error: "معرّف المحضر مطلوب" }, { status: 400 });

  const minutes = await prisma.meetingMinutes.findUnique({
    where: { id: minutesId },
    include: { signatures: true },
  });
  if (!minutes) return NextResponse.json({ error: "المحضر غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, minutes.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا المحضر تابع لشركة أخرى" }, { status: 403 });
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
    return NextResponse.json(
      { error: "حسابك غير مدرج ضمن أطراف التوقيع المطلوبين لهذا المحضر" },
      { status: 403 }
    );
  }
  if (sig.status === "SIGNED") {
    return NextResponse.json({ error: "لقد قمت بتوقيع هذا المحضر مسبقاً" }, { status: 400 });
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  if (decision === "DECLINE") {
    if (!declineReason?.trim()) {
      return NextResponse.json({ error: "يجب ذكر سبب رفض التوقيع / التحفظ" }, { status: 400 });
    }
    await prisma.minutesSignature.update({
      where: { id: sig.id },
      data: {
        status: "DECLINED",
        declineReason: declineReason.trim(),
        ipAddress: ip,
      },
    });
    await logAudit(
      minutes.assemblyId,
      session.name,
      session.role,
      "تحفظ / رفض توقيع محضر",
      `${sig.signerName} (${sig.signerRoleTitle}) — السبب: ${declineReason.trim()}`,
      ip,
      minutes.companyId
    );
    return NextResponse.json({ ok: true });
  }

  let finalType: "DRAWN" | "TYPED" | "SAVED" = "DRAWN";
  let finalDataUrl: string | null = null;
  let finalTyped: string | null = null;

  if (signatureType === "SAVED") {
    if (!session.userId) {
      return NextResponse.json({ error: "التوقيع المحفوظ متاح لحسابات المستخدمين المسجلين" }, { status: 400 });
    }
    const u = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { savedSignatureUrl: true },
    });
    if (!u?.savedSignatureUrl) {
      return NextResponse.json({ error: "لا يوجد توقيع محفوظ في ملفك الخاص بعد" }, { status: 400 });
    }
    finalType = "SAVED";
    finalDataUrl = u.savedSignatureUrl;
  } else if (signatureType === "TYPED") {
    if (!typedSignature?.trim() || typedSignature.trim().length < 2) {
      return NextResponse.json({ error: "الرجاء كتابة اسمك الكامل للاعتماد" }, { status: 400 });
    }
    finalType = "TYPED";
    finalTyped = typedSignature.trim();
  } else {
    if (
      typeof signatureDataUrl !== "string" ||
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length > 350_000
    ) {
      return NextResponse.json(
        { error: "الرجاء رسم توقيعك بوضوح داخل لوحة التوقيع" },
        { status: 400 }
      );
    }
    finalType = "DRAWN";
    finalDataUrl = signatureDataUrl;
  }

  const signedAt = new Date();
  const verificationHash = computeSha256(
    `${minutes.contentHash || minutes.id}:${sig.signerNationalId}:${signedAt.toISOString()}:${ip}`
  );

  await prisma.minutesSignature.update({
    where: { id: sig.id },
    data: {
      status: "SIGNED",
      signatureType: finalType,
      signatureDataUrl: finalDataUrl,
      typedSignature: finalTyped,
      verificationHash,
      declineReason: null,
      signedAt,
      ipAddress: ip,
    },
  });

  // حفظ التوقيع في ملف المستخدم الخاص لاستخدامه مستقبلاً بنقرة واحدة إذا وافق
  let savedToProfile = false;
  if (saveToProfile && finalDataUrl && session.userId) {
    await prisma.user.update({
      where: { id: session.userId },
      data: {
        savedSignatureUrl: finalDataUrl,
        savedSignatureUpdatedAt: new Date(),
      },
    });
    savedToProfile = true;
  }

  await logAudit(
    minutes.assemblyId,
    session.name,
    session.role,
    "توقيع محضر إلكترونياً",
    `${sig.signerName} (${sig.signerRoleTitle}) — النوع: ${finalType} — رمز التحقق: ${verificationHash.slice(0, 16)}`,
    ip,
    minutes.companyId
  );

  const remaining = await prisma.minutesSignature.count({
    where: { minutesId: minutes.id, status: { not: "SIGNED" } },
  });
  let finalized = false;
  if (remaining === 0) {
    await prisma.meetingMinutes.update({
      where: { id: minutes.id },
      data: { status: "FINALIZED", finalizedAt: new Date() },
    });
    await logAudit(
      minutes.assemblyId,
      session.name,
      session.role,
      "اكتمال توقيعات المحضر واعتماده نهائياً",
      `تم توقيع المحضر (${minutes.title}) من جميع الأطراف بالكامل`,
      ip,
      minutes.companyId
    );
    finalized = true;
  }

  return NextResponse.json({ ok: true, finalized, verificationHash, savedToProfile });
}
