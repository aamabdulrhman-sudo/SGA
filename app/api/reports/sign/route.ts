import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, logAudit } from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";

/**
 * توقيع وإصدار التقرير السنوي من قبل رئيس مجلس الإدارة أو رئيس اللجنة حصراً
 * يدعم: التوقيع المحفوظ (نقرة واحدة)، التوقيع باللمس/الرسم، التوقيع النصي، أو إعادته بملاحظات
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });

  const {
    reportId,
    decision,
    signatureType,
    signatureDataUrl,
    typedSignature,
    declineReason,
    saveToProfile,
  } = await req.json();

  if (!reportId) return NextResponse.json({ error: "معرّف التقرير مطلوب" }, { status: 400 });

  const report = await prisma.annualReport.findUnique({ where: { id: reportId } });
  if (!report) return NextResponse.json({ error: "التقرير غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, report.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا التقرير تابع لشركة أخرى" }, { status: 403 });
  }
  if (report.status !== "PENDING_SIGNATURE") {
    return NextResponse.json({ error: "التقرير غير مفتوح للتوقيع حالياً" }, { status: 400 });
  }

  const isChairman =
    (session.userId && report.signerUserId === session.userId) ||
    (report.signerNationalId && report.signerNationalId === session.identifier);

  if (!isChairman) {
    return NextResponse.json(
      {
        error: `اعتماد وتوقيع هذا التقرير محصور بصاحبه: ${report.signerName} (${report.signerRoleTitle || "رئيس المجلس / اللجنة"})`,
      },
      { status: 403 }
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  if (decision === "DECLINE") {
    if (!declineReason?.trim()) {
      return NextResponse.json({ error: "يجب ذكر ملاحظاتك / سبب إعادة التقرير للتعديل" }, { status: 400 });
    }
    await prisma.annualReport.update({
      where: { id: report.id },
      data: {
        signatureStatus: "DECLINED",
        declineReason: declineReason.trim(),
        signedIp: ip,
      },
    });
    await logAudit(
      null,
      session.name,
      session.role,
      "إعادة التقرير السنوي للتعديل بملاحظات الرئيس",
      `${report.title} — الملاحظات: ${declineReason.trim()}`,
      ip,
      report.companyId
    );
    return NextResponse.json({ ok: true });
  }

  let finalType: "DRAWN" | "TYPED" | "SAVED" = "DRAWN";
  let finalDataUrl: string | null = null;
  let finalTyped: string | null = null;

  if (signatureType === "SAVED") {
    if (!session.userId) {
      return NextResponse.json({ error: "التوقيع المحفوظ متاح لحسابات المستخدمين فقط" }, { status: 400 });
    }
    const u = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { savedSignatureUrl: true },
    });
    if (!u?.savedSignatureUrl) {
      return NextResponse.json({ error: "لا يوجد توقيع محفوظ في ملفك الخاص" }, { status: 400 });
    }
    finalType = "SAVED";
    finalDataUrl = u.savedSignatureUrl;
  } else if (signatureType === "TYPED") {
    if (!typedSignature?.trim() || typedSignature.trim().length < 2) {
      return NextResponse.json({ error: "الرجاء كتابة الاسم الكامل للتوقيع" }, { status: 400 });
    }
    finalType = "TYPED";
    finalTyped = typedSignature.trim();
  } else {
    if (
      typeof signatureDataUrl !== "string" ||
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length > 350_000
    ) {
      return NextResponse.json({ error: "الرجاء رسم توقيعك بوضوح أولاً" }, { status: 400 });
    }
    finalType = "DRAWN";
    finalDataUrl = signatureDataUrl;
  }

  const now = new Date();
  const verificationHash = computeSha256(
    `${report.contentHash || report.id}:${report.signerNationalId}:${now.toISOString()}:${ip}`
  );

  await prisma.annualReport.update({
    where: { id: report.id },
    data: {
      status: "ISSUED",
      signatureStatus: "SIGNED",
      signatureType: finalType,
      signatureDataUrl: finalDataUrl,
      typedSignature: finalTyped,
      verificationHash,
      declineReason: null,
      signedAt: now,
      issuedAt: now,
      signedIp: ip,
    },
  });

  let savedToProfile = false;
  if (saveToProfile && finalDataUrl && session.userId) {
    await prisma.user.update({
      where: { id: session.userId },
      data: { savedSignatureUrl: finalDataUrl, savedSignatureUpdatedAt: now },
    });
    savedToProfile = true;
  }

  await logAudit(
    null,
    session.name,
    session.role,
    "توقيع وإصدار التقرير السنوي نهائياً",
    `${report.title} — وُقّع من: ${report.signerName} (${report.signerRoleTitle}) — رمز التحقق: ${verificationHash.slice(0, 16)}`,
    ip,
    report.companyId
  );

  return NextResponse.json({ ok: true, issued: true, verificationHash, savedToProfile });
}
