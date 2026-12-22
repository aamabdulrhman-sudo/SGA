"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { CheckCircle2, XCircle, PenTool, Smartphone, Clock } from "lucide-react";

/** صفحة الجوال باللمس لحفظ توقيع المستخدم في ملفه الخاص (تُفتح بمسح QR من نافذة توقيعي المحفوظ) */
export default function MobileProfileSignaturePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;

  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sigVal, setSigVal] = useState<SignatureValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/profile/signature/qr/${token}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "الرابط غير صالح");
        setInfo(data);
      })
      .catch((e) => setError(e?.message || "تعذر تحميل الصفحة"))
      .finally(() => setLoading(false));
  }, [token]);

  async function save() {
    if (!token || !sigVal?.signatureDataUrl) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/profile/signature/qr/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureDataUrl: sigVal.signatureDataUrl }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "تعذر حفظ التوقيع");
      else setDone(true);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <Smartphone className="h-10 w-10 text-emerald-400 mx-auto animate-pulse" />
          <p className="text-sm">جارٍ فتح لوحة التوقيع باللمس...</p>
        </div>
      </main>
    );
  }

  if (error && !info) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-6">
          <XCircle className="h-12 w-12 text-red-500 mx-auto mb-3" />
          <h1 className="font-extrabold text-lg mb-1">رابط غير صالح</h1>
          <p className="text-sm text-slate-600">{error}</p>
        </Card>
      </main>
    );
  }

  if (done || info?.status === "COMPLETED") {
    return (
      <main className="min-h-screen bg-gradient-to-b from-emerald-900 to-navy-800 text-white flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-8 text-navy-800 shadow-2xl">
          <CheckCircle2 className="h-16 w-16 text-emerald-600 mx-auto mb-4" />
          <h1 className="font-extrabold text-xl mb-2">تم حفظ توقيعك في ملفك الخاص!</h1>
          <p className="text-sm text-slate-600 leading-6">
            ظهر توقيعك الآن تلقائياً على شاشة الكمبيوتر — وفي جميع المحاضر القادمة يمكنك الضغط على <strong>«وقّع الآن»</strong> فقط لإضافة توقيعك مباشرة.
          </p>
          <p className="text-xs text-slate-400 mt-6">يمكنك إغلاق هذه الصفحة على جوالك الآن.</p>
        </Card>
      </main>
    );
  }

  if (info?.status === "EXPIRED") {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-6">
          <Clock className="h-12 w-12 text-amber-500 mx-auto mb-3" />
          <h1 className="font-extrabold text-lg mb-1">انتهت صلاحية رمز QR</h1>
          <p className="text-sm text-slate-600">اطلب رمزاً جديداً من نافذة «حفظ توقيعي» على شاشة الكمبيوتر.</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-10">
      <header className="bg-navy-800 text-white px-4 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
            <PenTool className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-emerald-300 font-bold">{info.companyName}</div>
            <h1 className="font-extrabold text-base">حفظ توقيعك الإلكتروني باللمس</h1>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 mt-5 space-y-4">
        {error && (
          <div className="rounded-xl p-3 text-sm font-semibold bg-red-50 text-red-700 border border-red-200">
            {error}
          </div>
        )}

        <Card className="border-2 border-emerald-500">
          <CardHeader>
            <CardTitle className="text-base">{info.userName}</CardTitle>
            <CardDescription>
              {info.userTitle ? `${info.userTitle} — ` : ""}
              ارسم توقيعك بإصبعك أو القلم أدناه وسيُحفظ تلقائياً في ملفك الخاص لاستخدامه بنقرة واحدة في المحاضر.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SignaturePad defaultSignerName={info.userName} onChange={setSigVal} drawOnly />
            <Button
              variant="emerald"
              className="w-full py-6 text-base font-extrabold"
              disabled={busy || !sigVal?.signatureDataUrl}
              onClick={save}
            >
              <CheckCircle2 className="h-5 w-5" />
              {busy ? "جارٍ الحفظ..." : "اعتماد وحفظ التوقيع في ملفي الخاص"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
