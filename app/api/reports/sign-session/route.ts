import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany } from "@/lib/auth";

export const runtime = "nodejs";

/** إنشاء جلسة QR Code مؤقتة (15 دقيقة) لتوقيع رئيس المجلس أو رئيس اللجنة على التقرير السنوي عبر كاميرا الجوال */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });

  const { reportId, origin } = await req.json();
  if (!reportId) return NextResponse.json({ error: "reportId مطلوب" }, { status: 400 });

  const report = await prisma.annualReport.findUnique({ where: { id: reportId } });
  if (!report) return NextResponse.json({ error: "التقرير غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, report.companyId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  if (report.status !== "PENDING_SIGNATURE") {
    return NextResponse.json({ error: "التقرير غير مفتوح للتوقيع حالياً" }, { status: 400 });
  }

  const isChairman =
    (session.userId && report.signerUserId === session.userId) ||
    (report.signerNationalId && report.signerNationalId === session.identifier);
  if (!isChairman) {
    return NextResponse.json(
      { error: "توليد رمز توقيع هذا التقرير متاح لرئيس المجلس / رئيس اللجنة المحدد فقط" },
      { status: 403 }
    );
  }

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.annualReportSignSession.create({
    data: {
      token,
      companyId: report.companyId,
      reportId: report.id,
      signerUserId: session.userId || report.signerUserId || null,
      signerName: report.signerName || session.name,
      signerRoleTitle:
        report.signerRoleTitle ||
        (report.bodyType === "COMMITTEE" ? `رئيس ${report.bodyName}` : "رئيس مجلس الإدارة"),
      signerNationalId: report.signerNationalId || session.identifier,
      status: "PENDING",
      expiresAt,
    },
  });

  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("host") || "localhost:3000";
  const baseUrl =
    typeof origin === "string" && /^https?:\/\//i.test(origin)
      ? origin.replace(/\/$/, "")
      : `${proto}://${host}`;
  const signUrl = `${baseUrl}/sign/report/${token}`;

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
