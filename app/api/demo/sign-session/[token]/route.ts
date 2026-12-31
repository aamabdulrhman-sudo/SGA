import { NextRequest, NextResponse } from "next/server";
import { getDemoSignSession, completeDemoSignSession } from "@/lib/demo-sign-store";

export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } }
) {
  const session = getDemoSignSession(params.token);
  if (!session) {
    return NextResponse.json({ error: "انتهت صلاحية رابط التوقيع التجريبي أو أنه غير صالح" }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    status: session.status,
    signerName: session.signerName,
    roleTitle: session.roleTitle,
    docTitle: session.docTitle,
    signatureDataUrl: session.status === "COMPLETED" ? session.signatureDataUrl : undefined,
    saveForDemo: session.saveForDemo ?? true,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  const body = await req.json().catch(() => ({}));
  const signatureDataUrl = String(body.signatureDataUrl || "");
  if (!signatureDataUrl.startsWith("data:image/png;base64,") || signatureDataUrl.length > 350_000) {
    return NextResponse.json({ error: "صورة التوقيع غير صالحة أو كبيرة جداً" }, { status: 400 });
  }

  const completed = completeDemoSignSession(params.token, signatureDataUrl, body.saveForDemo !== false);
  if (!completed) {
    return NextResponse.json({ error: "رابط التوقيع منتهي الصلاحية أو استُخدم مسبقاً" }, { status: 410 });
  }

  return NextResponse.json({ ok: true });
}
