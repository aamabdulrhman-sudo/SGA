import { NextRequest, NextResponse } from "next/server";
import { getSession, logAudit } from "@/lib/auth";
import {
  getNotificationsConfig,
  saveNotificationsConfig,
  sendViaChannel,
  sendEmail,
  buildOtpEmailHtml,
  type NotificationsConfig,
  type EmailChannelConfig,
} from "@/lib/notifications";

function normalizeConfig(body: any, existing?: NotificationsConfig): NotificationsConfig {
  const emailMode: "smtp" | "webhook" = body.email?.mode === "webhook" ? "webhook" : "smtp";
  const port = Number(body.email?.smtpPort || 465) || 465;
  const email: EmailChannelConfig = {
    enabled: !!body.email?.enabled,
    mode: emailMode,
    providerName: body.email?.providerName || (emailMode === "smtp" ? "SMTP" : ""),
    endpointUrl: body.email?.endpointUrl || "",
    apiKey: body.email?.apiKey ?? existing?.email.apiKey ?? "",
    senderName: body.email?.senderName || "منصة حوكمة الجمعيات العمومية",
    fromEmail: (body.email?.fromEmail || "").trim(),
    smtpHost: (body.email?.smtpHost || "").trim(),
    smtpPort: port,
    smtpSecure: body.email?.smtpSecure !== undefined ? !!body.email.smtpSecure : port === 465,
    smtpUser: (body.email?.smtpUser || "").trim(),
    smtpPass: body.email?.smtpPass ?? existing?.email.smtpPass ?? "",
  };

  return {
    sms: {
      enabled: !!body.sms?.enabled,
      providerName: body.sms?.providerName || "",
      endpointUrl: body.sms?.endpointUrl || "",
      apiKey: body.sms?.apiKey ?? existing?.sms.apiKey ?? "",
      senderName: body.sms?.senderName || "",
    },
    email,
    whatsapp: {
      enabled: !!body.whatsapp?.enabled,
      providerName: body.whatsapp?.providerName || "",
      endpointUrl: body.whatsapp?.endpointUrl || "",
      apiKey: body.whatsapp?.apiKey ?? existing?.whatsapp.apiKey ?? "",
      senderName: body.whatsapp?.senderName || "",
    },
  };
}

/** Notification gateway settings (Email SMTP / SMS / WhatsApp) — platform manager only */
export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "PLATFORM_MANAGER") {
    return NextResponse.json({ error: "هذه الإعدادات متاحة لمدير المنصة فقط" }, { status: 403 });
  }
  return NextResponse.json({ ok: true, config: await getNotificationsConfig() });
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== "PLATFORM_MANAGER") {
    return NextResponse.json({ error: "هذه الإعدادات متاحة لمدير المنصة فقط" }, { status: 403 });
  }

  const existing = await getNotificationsConfig();
  const body = await req.json();
  const config = normalizeConfig(body, existing);

  await saveNotificationsConfig(config);
  await logAudit(
    null,
    session.name,
    session.role,
    "تحديث إعدادات الرسائل",
    `بريد (${config.email.mode}): ${config.email.enabled ? "مفعل" : "معطل"} | SMS: ${config.sms.enabled ? "مفعل" : "معطل"} | واتساب: ${config.whatsapp.enabled ? "مفعل" : "معطل"}`
  );

  return NextResponse.json({ ok: true, config });
}

/** Send a test message through a specific channel (uses provided draft config if sent, or saved config) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== "PLATFORM_MANAGER") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { channel, recipient, config: draftConfig } = await req.json();
  const saved = await getNotificationsConfig();
  const config = draftConfig ? normalizeConfig(draftConfig, saved) : saved;

  if (!recipient || typeof recipient !== "string" || !recipient.trim()) {
    return NextResponse.json({ error: "أدخل البريد الإلكتروني أو الرقم التجريبي للاختبار" }, { status: 400 });
  }

  if (channel === "email") {
    const emailCfg = config.email;
    if (!emailCfg.enabled) {
      return NextResponse.json({ error: "قم بتفعيل خيار البريد الإلكتروني أولاً" }, { status: 400 });
    }
    const sampleCode = "4829";
    const html = buildOtpEmailHtml(sampleCode, session.name, "رسالة اختبار — منصة الجمعيات العمومية");
    const res = await sendEmail(
      emailCfg,
      recipient.trim(),
      "اختبار رمز التحقق (OTP) — منصة الجمعيات العمومية",
      `رسالة تجريبية من منصة الجمعيات العمومية (SGA) — رمز اختبار: ${sampleCode}`,
      html
    );
    if (res.ok) {
      await logAudit(null, session.name, session.role, "اختبار بوابة البريد", `تم الإرسال إلى ${recipient.trim()} (${emailCfg.mode})`);
      return NextResponse.json({ ok: true, message: `تم إرسال رسالة التحقق التجريبية بنجاح إلى ${recipient.trim()}` });
    }
    return NextResponse.json(
      { error: `فشل إرسال البريد: ${res.error || "تحقق من إعدادات SMTP (الخادم، المنفذ، البريد، كلمة مرور التطبيق)"}` },
      { status: 502 }
    );
  }

  const cfg = config[channel as "sms" | "whatsapp"];
  if (!cfg) return NextResponse.json({ error: "قناة غير معروفة" }, { status: 400 });
  if (!cfg.enabled || !cfg.endpointUrl) {
    return NextResponse.json({ error: "القناة غير مفعلة أو رابط الخدمة فارغ" }, { status: 400 });
  }

  const res = await sendViaChannel(cfg, recipient.trim(), "رسالة تجريبية من منصة الجمعيات العمومية (SGA)");
  if (res.ok) {
    await logAudit(null, session.name, session.role, "اختبار بوابة رسائل", `قناة: ${channel} → ${recipient.trim()}`);
    return NextResponse.json({ ok: true, message: `تم إرسال رسالة الاختبار عبر ${channel} بنجاح` });
  }
  return NextResponse.json({ error: res.error || "فشل الإرسال — تحقق من رابط الخدمة ومفتاح الـ API" }, { status: 502 });
}
