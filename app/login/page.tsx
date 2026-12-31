"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ShieldCheck, KeyRound, ArrowRight, UserCog, Smartphone, Sparkles } from "lucide-react";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gradient-to-b from-navy-800 to-slate-900 flex items-center justify-center text-white">
          جارٍ التحميل...
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

function SetupRedirect() {
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => {
        if (d.setupCompleted === false) window.location.href = "/setup";
      })
      .catch(() => {});
  }, []);
  return null;
}

export function LoginForm({ scopedCompanySlug, companyName }: { scopedCompanySlug?: string; companyName?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const rawRedirect = params.get("redirect");
  const redirectTo =
    rawRedirect && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : null;

  const [tab, setTab] = useState<"staff" | "otp">("staff");
  const [step, setStep] = useState<"id" | "otp">("id");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [sentVia, setSentVia] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [roleName, setRoleName] = useState("");
  const [staffUser, setStaffUser] = useState("");
  const [staffPass, setStaffPass] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === "otp") otpRef.current?.focus();
  }, [step]);

  async function requestCode() {
    setError("");
    if (!identifier.trim()) return setError("الرجاء إدخال رقم الهوية أو السجل التجاري");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, companySlug: scopedCompanySlug }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "خطأ في الطلب");
      setSentVia(data.demoCode ? "DEMO" : data.sentVia?.join("، ") || null);
      setMaskedEmail(data.maskedEmail || null);
      setRoleName(data.name || "");
      setStep("otp");
    } finally {
      setLoading(false);
    }
  }

  async function verify() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, code, companySlug: scopedCompanySlug }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "رمز غير صحيح");
      router.push(redirectTo || data.redirect || "/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function staffLogin() {
    setError("");
    if (!staffUser.trim() || !staffPass) return setError("أدخل اسم المستخدم وكلمة المرور");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: staffUser,
          password: staffPass,
          companySlug: scopedCompanySlug,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "بيانات غير صحيحة");
      const target =
        data.role === "PLATFORM_MANAGER"
          ? redirectTo || "/admin"
          : redirectTo && data.companySlug && redirectTo.startsWith(`/c/${data.companySlug}`)
          ? redirectTo
          : data.redirect || "/";
      router.push(target);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-navy-800 to-slate-900 flex items-center justify-center p-4">
      <SetupRedirect />
      <div className="w-full max-w-md">
        <Link href="/" className="flex items-center justify-center gap-2 text-slate-300 hover:text-white mb-6 text-sm">
          <ArrowRight className="h-4 w-4" />
          العودة للصفحة الرئيسية
        </Link>

        <Card className="shadow-2xl">
          <CardHeader className="items-center text-center pb-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mb-2">
              <ShieldCheck className="h-7 w-7 text-emerald-600" />
            </div>
            <CardTitle className="text-xl">
              {companyName ? `دخول بوابة ${companyName}` : "تسجيل الدخول للمنصة"}
            </CardTitle>
            <CardDescription>
              {tab === "staff"
                ? "لحسابات الشركات (مدير الشركة، أمناء السر، المراجع الداخلي، الرئيس التنفيذي، أعضاء المجلس والشركاء)"
                : "للمساهمين والمفوضين — برقم الهوية ورمز التحقق (OTP) عبر البريد الإلكتروني"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1 mb-5">
              <button
                onClick={() => { setTab("staff"); setError(""); setStep("id"); }}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer ${tab === "staff" ? "bg-white shadow text-emerald-700" : "text-slate-500"}`}
              >
                <UserCog className="h-4 w-4" />
                حسابات الشركات والمستخدمين
              </button>
              <button
                onClick={() => { setTab("otp"); setError(""); }}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer ${tab === "otp" ? "bg-white shadow text-emerald-700" : "text-slate-500"}`}
              >
                <Smartphone className="h-4 w-4" />
                رمز التحقق (OTP)
              </button>
            </div>

            {tab === "staff" ? (
              <div className="space-y-4">
                <Input
                  dir="ltr"
                  placeholder="اسم المستخدم أو رقم الهوية"
                  value={staffUser}
                  onChange={(e) => setStaffUser(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && staffLogin()}
                />
                <Input
                  dir="ltr"
                  type="password"
                  placeholder="كلمة المرور"
                  value={staffPass}
                  onChange={(e) => setStaffPass(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && staffLogin()}
                />
                {error && <p className="text-red-600 text-sm text-center">{error}</p>}
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={staffLogin} disabled={loading}>
                  {loading ? "جارٍ الدخول..." : "تسجيل الدخول"}
                </Button>
              </div>
            ) : step === "id" ? (
              <div className="space-y-4">
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="رقم الهوية / السجل التجاري"
                  className="text-center text-lg tracking-widest"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  onKeyDown={(e) => e.key === "Enter" && requestCode()}
                />
                {error && <p className="text-red-600 text-sm text-center">{error}</p>}
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={requestCode} disabled={loading}>
                  <KeyRound className="h-4 w-4" />
                  {loading ? "جارٍ الإرسال..." : "إرسال رمز التحقق"}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-900 text-center">
                  {sentVia === "DEMO" ? (
                    <>
                      <strong>وضع التجربة (لم تُهيأ بوابة رسائل):</strong>
                      <div className="text-2xl font-extrabold tracking-[0.4em] mt-1" dir="ltr">
                        استخدم 123456
                      </div>
                    </>
                  ) : maskedEmail ? (
                    <>
                      تم إرسال رمز التحقق إلى <strong>{roleName}</strong> على البريد الإلكتروني:
                      <div className="font-bold text-emerald-700 mt-1" dir="ltr">
                        {maskedEmail}
                      </div>
                    </>
                  ) : (
                    <>تم إرسال رمز التحقق إلى {roleName} عبر: <strong>{sentVia}</strong></>
                  )}
                </div>
                <Input
                  ref={otpRef}
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="──────"
                  className="text-center text-2xl tracking-[0.45em] font-bold"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => e.key === "Enter" && verify()}
                />
                {error && <p className="text-red-600 text-sm text-center">{error}</p>}
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={verify} disabled={loading || code.length < 6}>
                  {loading ? "جارٍ التحقق..." : "تحقق ودخول"}
                </Button>
                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={requestCode}
                    className="text-emerald-700 hover:underline font-semibold cursor-pointer"
                  >
                    إعادة إرسال الرمز
                  </button>
                  <button
                    type="button"
                    onClick={() => { setStep("id"); setCode(""); setError(""); setSentVia(null); setMaskedEmail(null); }}
                    className="text-slate-500 hover:text-navy-800 cursor-pointer"
                  >
                    تغيير رقم الهوية
                  </button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        {!scopedCompanySlug && (
          <div className="mt-4 bg-white/5 border border-amber-400/30 rounded-xl p-3.5 text-center space-y-2">
            <p className="text-xs text-slate-300">تريد تجربة المنصة قبل الاشتراك؟ ادخل الحساب التجريبي الفوري (لا يحفظ أي بيانات)</p>
            <Link
              href="/demo"
              className="inline-flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-4 py-2 rounded-lg transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              دخول الحساب التجريبي الآن (بدون حفظ)
            </Link>
          </div>
        )}
        <p className="text-center text-xs text-slate-500 mt-4">
          كل شركة معزولة بالكامل — تُوجه تلقائياً إلى بوابة شركتك بعد الدخول
        </p>
      </div>
    </main>
  );
}
