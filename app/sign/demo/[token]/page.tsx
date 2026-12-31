"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Smartphone, AlertTriangle, PenTool } from "lucide-react";

export default function DemoMobileSignPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";
  const [info, setInfo] = useState<{
    signerName: string;
    roleTitle: string;
    docTitle: string;
    status: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sigVal, setSigVal] = useState<SignatureValue | null>(null);
  const [saveForDemo, setSaveForDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/demo/sign-session/${token}`, { cache: "no-store" })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "الرابط غير صالح أو منتهي");
        else {
          setInfo(d);
          if (d.status === "COMPLETED") setDone(true);
        }
      })
      .catch(() => setError("تعذر الاتصال بالخادم"));
  }, [token]);

  async function submit() {
    if (!sigVal?.signatureDataUrl) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/demo/sign-session/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signatureDataUrl: sigVal.signatureDataUrl,
          saveForDemo,
        }),
      });
      const data = await res.json();
      if (res.ok) setDone(true);
      else setError(data.error || "تعذر إرسال التوقيع");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-4 flex items-center justify-center">
      <div className="w-full max-w-md space-y-3">
        <div className="bg-amber-100 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          وضع التجربة الحية — سيظهر توقيعك فوراً على شاشة الكمبيوتر دون حفظه في قاعدة البيانات
        </div>

        <Card className="shadow-xl">
          <CardHeader className="text-center pb-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-2">
              <Smartphone className="h-6 w-6 text-emerald-600" />
            </div>
            <CardTitle className="text-lg">التوقيع الإلكتروني عبر الجوال</CardTitle>
            {info && (
              <CardDescription className="space-y-1">
                <div className="font-bold text-navy-800">{info.docTitle}</div>
                <div>
                  الموقّع: <strong>{info.signerName}</strong> — <Badge variant="muted">{info.roleTitle}</Badge>
                </div>
              </CardDescription>
            )}
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm font-bold text-center">
                {error}
              </div>
            )}

            {done ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-2">
                <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
                <div className="font-extrabold text-emerald-900 text-base">تم إرسال توقيعك بنجاح!</div>
                <p className="text-xs text-emerald-700 leading-6">
                  انظر الآن إلى شاشة الكمبيوتر — ظهر توقيعك مباشرة داخل المستند التجريبي. يمكنك إغلاق هذه الصفحة.
                </p>
              </div>
            ) : info ? (
              <>
                <SignaturePad defaultSignerName={info.signerName} onChange={setSigVal} drawOnly />

                <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveForDemo}
                    onChange={(e) => setSaveForDemo(e.target.checked)}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span>
                    هل ترغب بحفظ هذا التوقيع مؤقتاً خلال جلسة التجربة للتوقيع في المرات القادمة بنقرة واحدة؟
                  </span>
                </label>

                <Button
                  variant="emerald"
                  className="w-full py-3"
                  disabled={busy || !sigVal?.signatureDataUrl}
                  onClick={submit}
                >
                  <PenTool className="h-4 w-4" />
                  {busy ? "جارٍ إرسال التوقيع..." : "اعتماد التوقيع وإرساله للشاشة"}
                </Button>
              </>
            ) : !error ? (
              <div className="text-center text-sm text-slate-500 py-8">جارٍ تجهيز لوحة التوقيع...</div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
