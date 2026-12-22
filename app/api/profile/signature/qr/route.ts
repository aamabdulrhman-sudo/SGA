import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export const runtime = "nodejs";

/** إنشاء جلسة QR Code مؤقتة (15 دقيقة) لحفظ توقيع المستخدم عبر كاميرا وشاشة لمس الجوال */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json(
      { error: "حفظ التوقيع عبر الجوال متاح لحسابات المستخدمين المسجلين فقط" },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.profileSignatureSession.create({
    data: {
      token,
      userId: session.userId,
      companyId: session.companyId ?? null,
      status: "PENDING",
      expiresAt,
    },
  });

  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("host") || "localhost:3000";
  const baseUrl =
    typeof body.origin === "string" && /^https?:\/\//i.test(body.origin)
      ? body.origin.replace(/\/$/, "")
      : `${proto}://${host}`;
  const signUrl = `${baseUrl}/sign/profile/${token}`;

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
