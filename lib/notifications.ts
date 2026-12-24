import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "./prisma";

export type ChannelConfig = {
  enabled: boolean;
  providerName: string;
  endpointUrl: string;
  apiKey: string;
  senderName: string;
};

export type EmailChannelConfig = ChannelConfig & {
  fromEmail: string;
  mode: "smtp" | "webhook";
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
};

export type NotificationsConfig = {
  sms: ChannelConfig;
  email: EmailChannelConfig;
  whatsapp: ChannelConfig;
};

const DEFAULTS: NotificationsConfig = {
  sms: { enabled: false, providerName: "", endpointUrl: "", apiKey: "", senderName: "" },
  email: {
    enabled: false,
    providerName: "SMTP",
    endpointUrl: "",
    apiKey: "",
    senderName: "منصة حوكمة الجمعيات العمومية",
    fromEmail: "",
    mode: "smtp",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: "",
    smtpPass: "",
  },
  whatsapp: { enabled: false, providerName: "", endpointUrl: "", apiKey: "", senderName: "" },
};

function envEmailFallback(): Partial<EmailChannelConfig> | null {
  const host = (process.env.SMTP_HOST || "").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT || 465) || 465;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1"
      : port === 465;
  return {
    enabled: true,
    mode: "smtp",
    providerName: "SMTP (Environment)",
    smtpHost: host,
    smtpPort: port,
    smtpSecure: secure,
    smtpUser: user,
    smtpPass: pass,
    fromEmail: (process.env.SMTP_FROM || user).trim(),
    senderName: (process.env.SMTP_FROM_NAME || "منصة حوكمة الجمعيات العمومية").trim(),
  };
}

export async function getNotificationsConfig(): Promise<NotificationsConfig> {
  const row = await prisma.setting.findUnique({ where: { key: "notifications" } });
  let merged: NotificationsConfig = {
    sms: { ...DEFAULTS.sms },
    email: { ...DEFAULTS.email },
    whatsapp: { ...DEFAULTS.whatsapp },
  };
  if (row) {
    try {
      const parsed = JSON.parse(row.value);
      const savedEmail = parsed.email || {};
      const inferredMode: "smtp" | "webhook" =
        savedEmail.mode === "webhook" || (!savedEmail.mode && savedEmail.endpointUrl && !savedEmail.smtpHost)
          ? "webhook"
          : "smtp";
      merged = {
        sms: { ...DEFAULTS.sms, ...parsed.sms },
        email: {
          ...DEFAULTS.email,
          ...savedEmail,
          mode: inferredMode,
          smtpPort: Number(savedEmail.smtpPort || DEFAULTS.email.smtpPort) || 465,
          smtpSecure:
            savedEmail.smtpSecure !== undefined
              ? !!savedEmail.smtpSecure
              : Number(savedEmail.smtpPort || 465) === 465,
        },
        whatsapp: { ...DEFAULTS.whatsapp, ...parsed.whatsapp },
      };
    } catch {
      // keep defaults
    }
  }

  // Fallback to SMTP_* env vars if DB email channel is not configured yet
  if (!merged.email.enabled && !merged.email.smtpHost && !merged.email.endpointUrl) {
    const fromEnv = envEmailFallback();
    if (fromEnv) {
      merged.email = { ...merged.email, ...fromEnv };
    }
  }

  return merged;
}

export async function saveNotificationsConfig(config: NotificationsConfig) {
  await prisma.setting.upsert({
    where: { key: "notifications" },
    update: { value: JSON.stringify(config) },
    create: { key: "notifications", value: JSON.stringify(config) },
  });
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  const visible = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildOtpEmailHtml(code: string, recipientName?: string | null, companyName?: string | null) {
  const greeting = recipientName ? `مرحباً ${escapeHtml(recipientName)}،` : "مرحباً بك،";
  const orgLine = companyName
    ? `<p style="margin:0 0 12px;color:#475569;font-size:14px;">طلب تسجيل دخول لبوابة: <strong>${escapeHtml(companyName)}</strong></p>`
    : "";
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
      <div style="font-size:18px;font-weight:700;">منصة حوكمة الجمعيات العمومية</div>
      <div style="font-size:12px;color:#94a3b8;margin-top:4px;">رمز التحقق الإلكتروني (OTP)</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 12px;color:#0f172a;font-size:15px;font-weight:700;">${greeting}</p>
      ${orgLine}
      <p style="margin:0 0 18px;color:#334155;font-size:14px;line-height:1.7;">
        استخدم رمز التحقق التالي لإتمام تسجيل الدخول وحضور الاجتماع أو التصويت:
      </p>
      <div style="background:#ecfdf5;border:2px dashed #10b981;border-radius:12px;padding:18px;text-align:center;margin:16px 0;">
        <div style="font-size:34px;font-weight:800;letter-spacing:12px;color:#065f46;direction:ltr;">${escapeHtml(code)}</div>
      </div>
      <p style="margin:14px 0 0;color:#64748b;font-size:12px;line-height:1.7;">
        • هذا الرمز صالح لمدة <strong>5 دقائق</strong> فقط ويُستخدم لمرة واحدة.<br/>
        • لا تشارك هذا الرمز مع أي شخص آخر. إذا لم تطلب هذا الرمز، يمكنك تجاهل هذه الرسالة.
      </p>
    </div>
  </div>
</body>
</html>`;
}

/** POSTs a generic JSON payload to the configured gateway endpoint. */
export async function sendViaChannel(
  cfg: ChannelConfig,
  to: string,
  message: string,
  extra?: Record<string, string>
): Promise<{ ok: boolean; error?: string }> {
  if (!cfg.enabled || !cfg.endpointUrl) {
    return { ok: false, error: "القناة غير مفعلة أو رابط الخدمة فارغ" };
  }
  try {
    const res = await fetch(cfg.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        to,
        message,
        from: cfg.senderName || undefined,
        provider: cfg.providerName || undefined,
        ...extra,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, error: `رفض الخادم الطلب (HTTP ${res.status})` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || "تعذر الاتصال ببوابة الرسائل" };
  }
}

/** Sends email via direct SMTP (nodemailer) or fallback Webhook */
export async function sendEmail(
  cfg: EmailChannelConfig,
  to: string,
  subject: string,
  text: string,
  html?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!cfg.enabled) {
    return { ok: false, error: "قناة البريد الإلكتروني غير مفعلة" };
  }

  if (cfg.mode === "webhook") {
    return await sendViaChannel(cfg, to, text, {
      ...(cfg.fromEmail ? { from: cfg.fromEmail } : {}),
      subject,
    });
  }

  // Direct SMTP mode
  const host = (cfg.smtpHost || "").trim();
  const user = (cfg.smtpUser || "").trim();
  const pass = (cfg.smtpPass || "").trim();
  const port = Number(cfg.smtpPort || 465) || 465;
  const secure = cfg.smtpSecure !== undefined ? !!cfg.smtpSecure : port === 465;
  const fromAddr = (cfg.fromEmail || user).trim();
  const fromName = (cfg.senderName || "منصة الجمعيات العمومية").trim();

  if (!host || !user || !pass) {
    return { ok: false, error: "بيانات خادم البريد SMTP غير مكتملة (الخادم / اسم المستخدم / كلمة المرور)" };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: fromName ? `"${fromName.replace(/"/g, "")}" <${fromAddr}>` : fromAddr,
      to: to.trim(),
      subject,
      text,
      html: html || undefined,
    });

    return { ok: true };
  } catch (e: any) {
    const msg = e?.response || e?.message || "فشل الاتصال بخادم البريد SMTP";
    return { ok: false, error: String(msg) };
  }
}

export type OtpDeliveryResult = {
  sent: boolean;
  channels: string[];
  channelLabels: string[];
  maskedEmail?: string;
  anyChannelEnabled: boolean;
  emailEnabled: boolean;
  missingEmailForEmailOnly: boolean;
  lastError?: string;
  fallbackCode?: string; // returned only in demo mode when no gateway is configured
};

export async function deliverOtp(
  contacts: { mobile?: string | null; email?: string | null; name?: string | null; companyName?: string | null },
  code: string
): Promise<OtpDeliveryResult> {
  const config = await getNotificationsConfig();
  const message = `رمز التحقق الخاص بك في منصة الجمعيات العمومية: ${code} (صالح لمدة 5 دقائق)`;
  const channels: string[] = [];
  const channelLabels: string[] = [];
  let maskedEmail: string | undefined;
  let lastError: string | undefined;

  const anyChannelEnabled = !!(config.email.enabled || config.sms.enabled || config.whatsapp.enabled);

  // 1) Email (primary free OTP channel via SMTP or webhook)
  if (config.email.enabled && contacts.email?.trim()) {
    const html = buildOtpEmailHtml(code, contacts.name, contacts.companyName);
    const subject = `رمز التحقق للدخول: ${code}`;
    const res = await sendEmail(config.email, contacts.email.trim(), subject, message, html);
    if (res.ok) {
      channels.push("email");
      channelLabels.push("البريد الإلكتروني");
      maskedEmail = maskEmail(contacts.email.trim());
    } else if (res.error) {
      lastError = res.error;
    }
  }

  // 2) SMS (if enabled and mobile exists)
  if (config.sms.enabled && contacts.mobile?.trim()) {
    const res = await sendViaChannel(config.sms, contacts.mobile.trim(), message);
    if (res.ok) {
      channels.push("sms");
      channelLabels.push("رسالة SMS");
    } else if (res.error && !lastError) {
      lastError = res.error;
    }
  }

  // 3) WhatsApp (if enabled and mobile exists)
  if (config.whatsapp.enabled && contacts.mobile?.trim()) {
    const res = await sendViaChannel(config.whatsapp, contacts.mobile.trim(), message);
    if (res.ok) {
      channels.push("whatsapp");
      channelLabels.push("واتساب");
    } else if (res.error && !lastError) {
      lastError = res.error;
    }
  }

  const demo = process.env.DEMO_MODE === "true";
  const missingEmailForEmailOnly =
    config.email.enabled && !contacts.email?.trim() && channels.length === 0;

  return {
    sent: channels.length > 0,
    channels,
    channelLabels,
    maskedEmail,
    anyChannelEnabled,
    emailEnabled: config.email.enabled,
    missingEmailForEmailOnly,
    lastError,
    fallbackCode: demo && channels.length === 0 ? code : undefined,
  };
}
