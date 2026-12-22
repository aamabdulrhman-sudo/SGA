"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { formatDateAr } from "@/lib/utils";
import {
  CheckCircle2,
  XCircle,
  PenTool,
  ShieldCheck,
  Smartphone,
  Sparkles,
  FileText,
  Clock,
} from "lucide-react";

/**
 * صفحة التوقيع عبر الجوال باللمس (تُفتح تلقائياً عند مسح رمز QR من شاشة المحضر)
 */
export default function MobileQrSignPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;

  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [useSaved, setUseSaved] = useState(false);
  const [sigVal, setSigVal] = useState<SignatureValue | null>(null);
  const [saveToProfile, setSaveToProfile] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [showMinutesPreview, setShowMinutesPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ finalized?: boolean; savedToProfile?: boolean } | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/minutes/sign-session/${token}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "الرابط غير صالح");
        setSession(data);
        if (data.savedSignatureUrl) setUseSaved(true);
      })
      .catch((e) => setError(e?.message || "تعذر تحميل جلسة التوقيع"))
      .finally(() => setLoading(false));
  }, [token]);

  async function submit() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const payload = useSaved
        ? { signatureType: "SAVED" }
        : {
            signatureType: "DRAWN",
            signatureDataUrl: sigVal?.signatureDataUrl,
            saveToProfile: session?.canSaveToProfile ? saveToProfile : false,
          };

      const res = await fetch(`/api/minutes/sign-session/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "تعذر اعتماد التوقيع");
      } else {
        setDone({ finalized: data.finalized, savedToProfile: data.savedToProfile });
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <Smartphone className="h-10 w-10 text-emerald-400 mx-auto animate-pulse" />
          <p className="text-sm">جارٍ تحميل صفحة التوقيع الإلكتروني...</p>
        </div>
      </main>
    );
  }

  if (error && !session) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-6">
          <XCircle className="h-12 w-12 text-red-500 mx-auto mb-3" />
          <h1 className="font-extrabold text-lg mb-1">تعذر فتح رابط التوقيع</h1>
          <p className="text-sm text-slate-600">{error}</p>
        </Card>
      </main>
    );
  }

  if (done || session?.status === "COMPLETED") {
    return (
      <main className="min-h-screen bg-gradient-to-b from-emerald-900 to-navy-800 text-white flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-8 text-navy-800 shadow-2xl">
          <CheckCircle2 className="h-16 w-16 text-emerald-600 mx-auto mb-4" />
          <h1 className="font-extrabold text-xl mb-2">تم اعتماد توقيعك بنجاح!</h1>
          <p className="text-sm text-slate-600 leading-6">
            تم إدراج توقيعك الإلكتروني في <strong>{session?.minutes?.title}</strong> وسيظهر تلقائياً على شاشة المستند الآن.
          </p>
          {done?.savedToProfile && (
            <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs font-bold text-emerald-800">
              ✓ تم حفظ توقيعك في ملفك الخاص — في المرات القادمة يمكنك التوقيع بنقرة واحدة مباشرة!
            </div>
          )}
          {done?.finalized && (
            <div className="mt-3 bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs font-bold text-blue-800">
              اكتملت توقيعات جميع الأطراف وتم اعتماد المحضر نهائياً.
            </div>
          )}
          <p className="text-xs text-slate-400 mt-6">يمكنك إغلاق هذه الصفحة على جوالك الآن.</p>
        </Card>
      </main>
    );
  }

  if (session?.status === "EXPIRED") {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-6">
          <Clock className="h-12 w-12 text-amber-500 mx-auto mb-3" />
          <h1 className="font-extrabold text-lg mb-1">انتهت صلاحية رمز QR</h1>
          <p className="text-sm text-slate-600">
            رموز التوقيع صالحة لمدة 15 دقيقة لحماية المستندات. اطلب رمز QR جديداً من شاشة المحضر.
          </p>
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
            <div className="text-xs text-emerald-300 font-bold">{session.company?.name}</div>
            <h1 className="font-extrabold text-base leading-snug">التوقيع الإلكتروني باللمس</h1>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 mt-4 space-y-4">
        {error && (
          <div className="rounded-xl p-3 text-sm font-semibold bg-red-50 text-red-700 border border-red-200">
            {error}
          </div>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">{session.minutes?.title}</CardTitle>
                <CardDescription className="mt-1">
                  {session.minutes?.referenceNumber ? `مرجع: ${session.minutes.referenceNumber} • ` : ""}
                  {session.minutes?.scheduledAt ? formatDateAr(session.minutes.scheduledAt) : ""}
                </CardDescription>
              </div>
              <Badge variant="info">توقيع موثّق</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">الموقّع</span>
                <strong>{session.signerName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">الصفة</span>
                <strong className="text-emerald-700">{session.signerRoleTitle}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">رقم الهوية</span>
                <strong dir="ltr">{session.signerNationalId}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMinutesPreview(!showMinutesPreview)}
              className="w-full text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg py-2 px-3 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              {showMinutesPreview ? "إخفاء ملخص المحضر" : "عرض ملخص قرارات المحضر قبل التوقيع"}
            </button>

            {showMinutesPreview && (
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs leading-6 whitespace-pre-line max-h-56 overflow-y-auto space-y-2">
                {session.minutes?.openingText && <p>{session.minutes.openingText}</p>}
                {session.minutes?.resolutionsText && (
                  <div className="pt-2 border-t border-slate-100">
                    <strong>القرارات:</strong>
                    <p>{session.minutes.resolutionsText}</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-2 border-emerald-500">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              اعتماد التوقيع
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {session.savedSignatureUrl && (
              <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => setUseSaved(true)}
                  className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                    useSaved ? "bg-white shadow text-emerald-700" : "text-slate-500"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 inline ml-1" /> توقيعي المحفوظ
                </button>
                <button
                  type="button"
                  onClick={() => setUseSaved(false)}
                  className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                    !useSaved ? "bg-white shadow text-emerald-700" : "text-slate-500"
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5 inline ml-1" /> رسم توقيع جديد
                </button>
              </div>
            )}

            {useSaved && session.savedSignatureUrl ? (
              <div className="border-2 border-emerald-200 rounded-xl bg-white p-4 text-center space-y-2">
                <div className="text-xs text-slate-500">توقيعك المحفوظ في ملفك الخاص</div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={session.savedSignatureUrl}
                  alt="التوقيع المحفوظ"
                  className="max-h-28 mx-auto object-contain"
                />
              </div>
            ) : (
              <>
                <SignaturePad defaultSignerName={session.signerName} onChange={setSigVal} />
                {session.canSaveToProfile && (
                  <label className="flex items-start gap-2 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToProfile}
                      onChange={(e) => setSaveToProfile(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-emerald-600"
                    />
                    <span>
                      هل ترغب في حفظ هذا التوقيع في ملفك الخاص لاستخدامه مستقبلاً بسهولة؟
                      <span className="block font-normal text-emerald-700 mt-0.5">
                        (في المرات القادمة ستضغط فقط على زر «وقّع» ويُضاف توقيعك مباشرة)
                      </span>
                    </span>
                  </label>
                )}
              </>
            )}

            <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-600"
              />
              <span>
                أقرّ بموافقتي على محتوى المحضر واعتماد توقيعي الإلكتروني عليه.
              </span>
            </label>

            <Button
              variant="emerald"
              className="w-full py-6 text-base font-extrabold"
              disabled={busy || !confirmed || (!useSaved && !sigVal?.signatureDataUrl)}
              onClick={submit}
            >
              <CheckCircle2 className="h-5 w-5" />
              {busy ? "جارٍ اعتماد التوقيع..." : useSaved ? "وقّع الآن بتوقيعي المحفوظ" : "اعتماد وإرسال التوقيع"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
