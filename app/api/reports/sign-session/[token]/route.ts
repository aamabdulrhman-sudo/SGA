import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** استعلام حالة جلسة توقيع التقرير السنوي بالجوال */
export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } }
) {
  const row = await prisma.annualReportSignSession.findUnique({
    where: { token: params.token },
    include: {
      report: {
        include: {
          company: { select: { name: true, crNumber: true, logoUrl: true } },
        },
      },
    },
  });

  if (!row) return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });

  const expired = row.status === "PENDING" && row.expiresAt < new Date();
  const status = expired ? "EXPIRED" : row.status;

  let savedSignatureUrl: string | null = null;
  if (row.signerUserId) {
    const u = await prisma.user.findUnique({
      where: { id: row.signerUserId },
      select: { savedSignatureUrl: true },
    });
    savedSignatureUrl = u?.savedSignatureUrl || null;
  }

  let recommendations: any[] = [];
  try {
    recommendations = JSON.parse(row.report.recommendationsJson || "[]");
  } catch {
    recommendations = [];
  }

  return NextResponse.json({
    ok: true,
    status,
    expiresAt: row.expiresAt,
    completedAt: row.completedAt,
    signerName: row.signerName,
    signerRoleTitle: row.signerRoleTitle,
    signerNationalId: row.signerNationalId,
    canSaveToProfile: !!row.signerUserId,
    savedSignatureUrl,
    company: row.report.company,
    report: {
      id: row.report.id,
      title: row.report.title,
      bodyName: row.report.bodyName,
      fiscalYear: row.report.fiscalYear,
      referenceNumber: row.report.referenceNumber,
      executiveSummary: row.report.executiveSummary,
      recommendationsCount: recommendations.length,
      recommendations: recommendations.slice(0, 15),
    },
  });
}

/** اعتماد توقيع الرئيس من شاشة الجوال باللمس (أو التوقيع المحفوظ) -> إصدار التقرير النهائي فوراً */
export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  const row = await prisma.annualReportSignSession.findUnique({
    where: { token: params.token },
    include: { report: true },
  });

  if (!row) return NextResponse.json({ error: "رابط التوقيع غير صالح" }, { status: 404 });
  if (row.status === "COMPLETED" || row.report.status === "ISSUED") {
    return NextResponse.json({ error: "تم اعتماد وتوقيع هذا التقرير مسبقاً" }, { status: 400 });
  }
  if (row.expiresAt < new Date()) {
    await prisma.annualReportSignSession.update({
      where: { id: row.id },
      data: { status: "EXPIRED" },
    });
    return NextResponse.json({ error: "انتهت صلاحية رمز QR — اطلب رمزاً جديداً" }, { status: 410 });
  }
  if (row.report.status !== "PENDING_SIGNATURE") {
    return NextResponse.json({ error: "التقرير غير مفتوح للتوقيع حالياً" }, { status: 400 });
  }

  const { signatureType, signatureDataUrl, saveToProfile } = await req.json();

  let finalType: "DRAWN" | "SAVED" = "DRAWN";
  let finalDataUrl: string | null = null;

  if (signatureType === "SAVED" && row.signerUserId) {
    const u = await prisma.user.findUnique({
      where: { id: row.signerUserId },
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
  const now = new Date();
  const verificationHash = computeSha256(
    `${row.report.contentHash || row.report.id}:${row.signerNationalId}:${now.toISOString()}:${ip}`
  );

  await prisma.$transaction([
    prisma.annualReport.update({
      where: { id: row.reportId },
      data: {
        status: "ISSUED",
        signatureStatus: "SIGNED",
        signatureType: finalType,
        signatureDataUrl: finalDataUrl,
        typedSignature: null,
        verificationHash,
        declineReason: null,
        signedAt: now,
        issuedAt: now,
        signedIp: ip,
      },
    }),
    prisma.annualReportSignSession.update({
      where: { id: row.id },
      data: { status: "COMPLETED", completedAt: now },
    }),
  ]);

  let savedToProfile = false;
  if (saveToProfile && finalDataUrl && row.signerUserId) {
    await prisma.user.update({
      where: { id: row.signerUserId },
      data: { savedSignatureUrl: finalDataUrl, savedSignatureUpdatedAt: now },
    });
    savedToProfile = true;
  }

  await logAudit(
    null,
    row.signerName,
    "MOBILE_QR_SIGNER",
    "توقيع وإصدار التقرير السنوي عبر QR الجوال",
    `${row.report.title} — وُقّع من: ${row.signerName} (${row.signerRoleTitle}) — رمز التحقق: ${verificationHash.slice(0, 16)}`,
    ip,
    row.companyId
  );

  return NextResponse.json({ ok: true, issued: true, savedToProfile, verificationHash });
}
