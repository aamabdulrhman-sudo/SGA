"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { MessageSquare, Mail, Smartphone, Send, CheckCircle2, XCircle, Sparkles } from "lucide-react";

type ChannelConfig = {
  enabled: boolean;
  providerName: string;
  endpointUrl: string;
  apiKey: string;
  senderName: string;
};

type EmailConfig = ChannelConfig & {
  fromEmail: string;
  mode: "smtp" | "webhook";
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
};

type Config = {
  sms: ChannelConfig;
  email: EmailConfig;
  whatsapp: ChannelConfig;
};

const EMPTY: Config = {
  sms: { enabled: false, providerName: "", endpointUrl: "", apiKey: "", senderName: "" },
  email: {
    enabled: false,
    mode: "smtp",
    providerName: "Gmail SMTP",
    endpointUrl: "",
    apiKey: "",
    senderName: "منصة حوكمة الجمعيات العمومية",
    fromEmail: "",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: "",
    smtpPass: "",
  },
  whatsapp: { enabled: false, providerName: "", endpointUrl: "", apiKey: "", senderName: "" },
};

const SMTP_PRESETS = [
  { label: "Gmail (مجاني)", providerName: "Gmail SMTP", host: "smtp.gmail.com", port: 465, secure: true },
  { label: "Outlook / 365", providerName: "Microsoft 365", host: "smtp.office365.com", port: 587, secure: false },
  { label: "Zoho Mail", providerName: "Zoho Mail", host: "smtp.zoho.com", port: 465, secure: true },
  { label: "Brevo (300/يوم مجاني)", providerName: "Brevo SMTP", host: "smtp-relay.brevo.com", port: 587, secure: false },
];

function WebhookChannelCard({
  icon: Icon,
  title,
  desc,
  config,
  onChange,
  testRecipient,
  setTestRecipient,
  onTest,
  busy,
  placeholder,
}: any) {
  const c: ChannelConfig = config;
  return (
    <Card className={c.enabled ? "border-emerald-300" : ""}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="h-5 w-5 text-emerald-600" />
            {title}
          </CardTitle>
          <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold">
            <input
              type="checkbox"
              checked={c.enabled}
              onChange={(e) => onChange({ ...c, enabled: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
            {c.enabled ? <Badge variant="success">مفعل</Badge> : <Badge variant="muted">معطل</Badge>}
          </label>
        </div>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>اسم مزود الخدمة</Label>
            <Input dir="ltr" placeholder="مثال: Taqnyat / Msegat / n8n" value={c.providerName} onChange={(e) => onChange({ ...c, providerName: e.target.value })} />
          </div>
          <div>
            <Label>اسم المرسل (Sender)</Label>
            <Input dir="ltr" placeholder="SGA-Platform" value={c.senderName} onChange={(e) => onChange({ ...c, senderName: e.target.value })} />
          </div>
        </div>
        <div>
          <Label>رابط الخدمة (Webhook / API Endpoint)</Label>
          <Input dir="ltr" placeholder="https://gateway.provider.com/v1/send" value={c.endpointUrl} onChange={(e) => onChange({ ...c, endpointUrl: e.target.value })} />
        </div>
        <div>
          <Label>مفتاح الـ API (Authorization: Bearer)</Label>
          <Input dir="ltr" type="password" placeholder="sk-..." value={c.apiKey} onChange={(e) => onChange({ ...c, apiKey: e.target.value })} />
        </div>
        <div className="border-t border-slate-100 pt-3 flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <Label>رقم تجريبي للاختبار</Label>
            <Input dir="ltr" placeholder={placeholder} value={testRecipient} onChange={(e) => setTestRecipient(e.target.value)} />
          </div>
          <Button size="sm" variant="outline" disabled={busy || !c.enabled} onClick={onTest}>
            <Send className="h-3.5 w-3.5" /> إرسال رسالة اختبار
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function NotificationSettings() {
  const [config, setConfig] = useState<Config>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testSms, setTestSms] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [testWa, setTestWa] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/settings", { cache: "no-store" });
    const data = await res.json();
    if (data.ok) {
      setConfig({
        sms: { ...EMPTY.sms, ...data.config?.sms },
        email: { ...EMPTY.email, ...data.config?.email },
        whatsapp: { ...EMPTY.whatsapp, ...data.config?.whatsapp },
      });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (res.ok) setMsg({ ok: true, text: "تم حفظ الإعدادات بنجاح" });
      else setMsg({ ok: false, text: data.error || "حدث خطأ" });
    } finally {
      setBusy(false);
    }
  }

  async function test(channel: string, recipient: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, recipient, config }),
      });
      const data = await res.json();
      if (res.ok) setMsg({ ok: true, text: data.message });
      else setMsg({ ok: false, text: data.error || "فشل الاختبار" });
    } finally {
      setBusy(false);
    }
  }

  const email = config.email;
  const setEmail = (patch: Partial<EmailConfig>) =>
    setConfig((prev) => ({ ...prev, email: { ...prev.email, ...patch } }));

  return (
    <div className="space-y-5">
      {msg && (
        <div
          className={`rounded-xl p-3.5 text-sm font-semibold ${
            msg.ok
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-red-50 text-red-700 border border-red-200"
          }`}
        >
          {msg.ok ? <CheckCircle2 className="inline h-4 w-4 ml-1" /> : <XCircle className="inline h-4 w-4 ml-1" />}
          {msg.text}
        </div>
      )}

      {/* بطاقة البريد الإلكتروني (القناة الأساسية المجانية للـ OTP عبر SMTP) */}
      <Card className={email.enabled ? "border-emerald-400 shadow-md" : "border-slate-200"}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Mail className="h-5 w-5 text-emerald-600" />
                البريد الإلكتروني — إرسال رموز التحقق (OTP) مجاناً عبر SMTP
              </CardTitle>
              <CardDescription className="mt-1">
                القناة الأساسية الموصى بها — يدعم Gmail المجاني (حتى 500 رمز/يوم) أو بريد نطاق شركتك أو Brevo أو Microsoft 365 مباشرة بدون أي وسيط.
              </CardDescription>
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold">
              <input
                type="checkbox"
                checked={email.enabled}
                onChange={(e) => setEmail({ enabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              {email.enabled ? <Badge variant="success">مفعل</Badge> : <Badge variant="muted">معطل</Badge>}
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* اختيار وضع الإرسال */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={email.mode === "smtp" ? "emerald" : "outline"}
              onClick={() => setEmail({ mode: "smtp" })}
            >
              إرسال مباشر عبر SMTP (موصى به — مجاني)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={email.mode === "webhook" ? "emerald" : "outline"}
              onClick={() => setEmail({ mode: "webhook" })}
            >
              ربط عبر Webhook / HTTP API
            </Button>
          </div>

          {email.mode === "smtp" ? (
            <>
              {/* قوالب جاهزة */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  تعبئة تلقائية لإعدادات الخادم الشائعة:
                </div>
                <div className="flex flex-wrap gap-2">
                  {SMTP_PRESETS.map((p) => (
                    <Button
                      key={p.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="bg-white text-xs"
                      onClick={() =>
                        setEmail({
                          enabled: true,
                          providerName: p.providerName,
                          smtpHost: p.host,
                          smtpPort: p.port,
                          smtpSecure: p.secure,
                        })
                      }
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] text-emerald-900 leading-5">
                  <strong>لمستخدمي Gmail:</strong> فعّل التحقق بخطوتين في حساب Google ثم أنشئ <strong>كلمة مرور تطبيقات (App Password)</strong> مكونة من 16 حرفاً من{" "}
                  <code dir="ltr" className="bg-white px-1 rounded">myaccount.google.com/apppasswords</code> وضعها في خانة «كلمة مرور SMTP».
                </p>
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <Label>خادم البريد (SMTP Host)</Label>
                  <Input
                    dir="ltr"
                    placeholder="smtp.gmail.com"
                    value={email.smtpHost}
                    onChange={(e) => setEmail({ smtpHost: e.target.value })}
                  />
                </div>
                <div>
                  <Label>المنفذ (Port)</Label>
                  <Input
                    dir="ltr"
                    type="number"
                    placeholder="465"
                    value={email.smtpPort}
                    onChange={(e) => {
                      const p = Number(e.target.value) || 465;
                      setEmail({ smtpPort: p, smtpSecure: p === 465 });
                    }}
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <Label>البريد المستخدم للدخول (SMTP User)</Label>
                  <Input
                    dir="ltr"
                    type="email"
                    placeholder="yourname@gmail.com"
                    value={email.smtpUser}
                    onChange={(e) =>
                      setEmail({
                        smtpUser: e.target.value,
                        fromEmail: email.fromEmail || e.target.value,
                      })
                    }
                  />
                </div>
                <div>
                  <Label>كلمة مرور SMTP / App Password</Label>
                  <Input
                    dir="ltr"
                    type="password"
                    placeholder="xxxx xxxx xxxx xxxx"
                    value={email.smtpPass}
                    onChange={(e) => setEmail({ smtpPass: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <Label>البريد الظاهر للمُرسل (From Email)</Label>
                  <Input
                    dir="ltr"
                    type="email"
                    placeholder="noreply@company.sa أو نفس بريد Gmail"
                    value={email.fromEmail}
                    onChange={(e) => setEmail({ fromEmail: e.target.value })}
                  />
                </div>
                <div>
                  <Label>اسم المرسل الظاهر في الإيميل</Label>
                  <Input
                    placeholder="منصة حوكمة الجمعيات العمومية"
                    value={email.senderName}
                    onChange={(e) => setEmail({ senderName: e.target.value })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={email.smtpSecure}
                  onChange={(e) => setEmail({ smtpSecure: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                استخدام اتصال مشفّر SSL/TLS مباشرة (مُفعّل للمنفذ 465، ومُعطّل لمنفذ 587 STARTTLS)
              </label>
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <Label>اسم مزود الخدمة</Label>
                  <Input dir="ltr" placeholder="n8n / Custom Mail API" value={email.providerName} onChange={(e) => setEmail({ providerName: e.target.value })} />
                </div>
                <div>
                  <Label>البريد المرسل (From)</Label>
                  <Input dir="ltr" type="email" placeholder="noreply@company.sa" value={email.fromEmail} onChange={(e) => setEmail({ fromEmail: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>رابط الخدمة (Webhook / API Endpoint)</Label>
                <Input dir="ltr" placeholder="https://..." value={email.endpointUrl} onChange={(e) => setEmail({ endpointUrl: e.target.value })} />
              </div>
              <div>
                <Label>مفتاح الـ API (Authorization: Bearer)</Label>
                <Input dir="ltr" type="password" placeholder="sk-..." value={email.apiKey} onChange={(e) => setEmail({ apiKey: e.target.value })} />
              </div>
            </div>
          )}

          {/* اختبار الإرسال الفوري */}
          <div className="border-t border-slate-100 pt-3 flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-56">
              <Label>بريد إلكتروني لتجربة وصول رمز OTP الآن</Label>
              <Input
                dir="ltr"
                type="email"
                placeholder="name@gmail.com"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="emerald"
              disabled={busy || !email.enabled}
              onClick={() => test("email", testEmail)}
            >
              <Send className="h-3.5 w-3.5" /> إرسال رسالة OTP تجريبية
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* قنوات إضافية اختيارية (SMS وواتساب عبر Webhook) */}
      <div className="grid md:grid-cols-2 gap-5">
        <WebhookChannelCard
          icon={Smartphone}
          title="رسائل SMS (اختياري)"
          desc="بوابة الرسائل النصية عبر HTTP POST / Webhook"
          config={config.sms}
          onChange={(c: any) => setConfig({ ...config, sms: c })}
          testRecipient={testSms}
          setTestRecipient={setTestSms}
          onTest={() => test("sms", testSms)}
          busy={busy}
          placeholder="05xxxxxxxx"
        />
        <WebhookChannelCard
          icon={MessageSquare}
          title="واتساب WhatsApp (اختياري)"
          desc="بوابة واتساب عبر HTTP POST / Webhook (مثل n8n أو WAHA)"
          config={config.whatsapp}
          onChange={(c: any) => setConfig({ ...config, whatsapp: c })}
          testRecipient={testWa}
          setTestRecipient={setTestWa}
          onTest={() => test("whatsapp", testWa)}
          busy={busy}
          placeholder="9665xxxxxxxx"
        />
      </div>

      <div className="flex justify-end sticky bottom-4">
        <Button size="lg" className="bg-emerald-600 hover:bg-emerald-700 shadow-xl" onClick={save} disabled={busy}>
          {busy ? "جارٍ الحفظ..." : "حفظ جميع الإعدادات"}
        </Button>
      </div>
    </div>
  );
}
