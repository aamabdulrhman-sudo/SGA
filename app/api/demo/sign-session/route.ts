import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { createDemoSignSession } from "@/lib/demo-sign-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/** إنشاء جلسة توقيع QR تجريبية مؤقتة في الذاكرة فقط (بدون أي حفظ في قاعدة البيانات) */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`demo-qr:${ip}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المؤقت لإنشاء رموز QR التجريبية — حاول بعد قليل" },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const signerName = String(body.signerName || "مستخدم تجريبي").trim();
  const roleTitle = String(body.roleTitle || "طرف موقع (تجربة)").trim();
  const docTitle = String(body.docTitle || "مستند تجريبي — منصة SGA").trim();

  const session = createDemoSignSession({ signerName, roleTitle, docTitle });

  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
  const signUrl = `${proto}://${host}/sign/demo/${session.token}`;
  const qrDataUrl = await QRCode.toDataURL(signUrl, {
    width: 240,
    margin: 2,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return NextResponse.json({
    ok: true,
    token: session.token,
    signUrl,
    qrDataUrl,
    expiresAt: session.expiresAt,
  });
}
