"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import { STATUS_LABEL, ROLE_LABEL, formatDateAr } from "@/lib/utils";
import {
  FileText,
  Sparkles,
  Save,
  Send,
  PenTool,
  CheckCircle2,
  XCircle,
  Clock,
  Printer,
  ShieldCheck,
  UserPlus,
  Trash2,
  Unlock,
  QrCode,
  Smartphone,
  RefreshCw,
} from "lucide-react";

type SignerItem = {
  id?: string;
  signerUserId?: string | null;
  signerShareholderId?: string | null;
  signerName: string;
  signerRoleTitle: string;
  signerNationalId: string;
  status?: string;
  signatureType?: string | null;
  signatureDataUrl?: string | null;
  typedSignature?: string | null;
  verificationHash?: string | null;
  declineReason?: string | null;
  signedAt?: string | null;
};

export default function MinutesManager({
  assemblyId,
  viewerName,
}: {
  assemblyId: string;
  viewerName: string;
}) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Editor form state
  const [referenceNumber, setReferenceNumber] = useState("");
  const [title, setTitle] = useState("");
  const [locationOrMode, setLocationOrMode] = useState("عن بُعد عبر المنصة الإلكترونية");
  const [openingText, setOpeningText] = useState("");
  const [discussionsText, setDiscussionsText] = useState("");
  const [resolutionsText, setResolutionsText] = useState("");
  const [closingText, setClosingText] = useState("");
  const [signatories, setSignatories] = useState<SignerItem[]>([]);
  const [customName, setCustomName] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [customNid, setCustomNid] = useState("");

  // Signing modes: SAVED (one-click) | QR (mobile phone) | TOUCH (screen/canvas)
  const [signMode, setSignMode] = useState<"SAVED" | "TOUCH" | "QR">("QR");
  const [sigVal, setSigVal] = useState<SignatureValue | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState("");

  // Save-to-profile modal prompt after signing
  const [askSaveDataUrl, setAskSaveDataUrl] = useState<string | null>(null);

  // QR Mobile signing session state
  const [qrSession, setQrSession] = useState<{
    token: string;
    signUrl: string;
    qrDataUrl: string;
    expiresAt: string;
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/minutes?assemblyId=${assemblyId}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setData(json);
    if (json.savedSignatureUrl) {
      setSignMode("SAVED");
    } else if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) {
      setSignMode("TOUCH");
    } else {
      setSignMode("QR");
    }
    if (json.minutes) {
      setReferenceNumber(json.minutes.referenceNumber || "");
      setTitle(json.minutes.title || "");
      setLocationOrMode(json.minutes.locationOrMode || "عن بُعد عبر المنصة الإلكترونية");
      setOpeningText(json.minutes.openingText || "");
      setDiscussionsText(json.minutes.discussionsText || "");
      setResolutionsText(json.minutes.resolutionsText || "");
      setClosingText(json.minutes.closingText || "");
      setSignatories(json.minutes.signatures || []);
    }
  }, [assemblyId]);

  useEffect(() => {
    load();
  }, [load]);

  // استطلاع لحظي عند فتح رمز QR لاكتشاف التوقيع القادم من الجوال وإظهاره فوراً في المستند
  useEffect(() => {
    if (!qrSession?.token) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/minutes/sign-session/${qrSession.token}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json.status === "COMPLETED") {
          setQrSession(null);
          setMsg({
            ok: true,
            text: "تم استلام توقيعك من الجوال بنجاح وإدراجه مباشرة في المحضر!",
          });
          await load();
        } else if (json.status === "EXPIRED") {
          setQrSession(null);
          setMsg({ ok: false, text: "انتهت صلاحية رمز QR — يمكنك إنشاء رمز جديد" });
        }
      } catch {
        /* ignore */
      }
    }, 2000);
    return () => clearInterval(t);
  }, [qrSession, load]);

  async function postMinutes(payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/minutes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assemblyId, ...payload }),
      });
      const json = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: successText });
        await load();
      } else {
        setMsg({ ok: false, text: json.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  const generateQrSession = useCallback(async () => {
    if (!data?.minutes?.id) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/minutes/sign-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minutesId: data.minutes.id,
          origin: window.location.origin,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setQrSession({
          token: json.token,
          signUrl: json.signUrl,
          qrDataUrl: json.qrDataUrl,
          expiresAt: json.expiresAt,
        });
      } else {
        setMsg({ ok: false, text: json.error || "تعذر توليد رمز QR" });
      }
    } finally {
      setBusy(false);
    }
  }, [data?.minutes?.id]);

  // توليد رمز QR تلقائياً عند فتح تبويب QR لموقّع بانتظار التوقيع
  useEffect(() => {
    if (
      signMode === "QR" &&
      !qrSession &&
      data?.minutes?.status === "PENDING_SIGNATURES" &&
      data?.mySignature &&
      data.mySignature.status !== "SIGNED"
    ) {
      generateQrSession();
    }
  }, [signMode, qrSession, data?.minutes?.status, data?.mySignature, generateQrSession]);

  async function submitSignature(decision: "SIGN" | "DECLINE", modeOverride?: "SAVED" | "TOUCH") {
    if (!data?.minutes?.id) return;
    setBusy(true);
    setMsg(null);
    const activeMode = modeOverride || signMode;
    try {
      const bodyPayload =
        decision === "DECLINE"
          ? { minutesId: data.minutes.id, decision: "DECLINE", declineReason }
          : activeMode === "SAVED"
          ? { minutesId: data.minutes.id, decision: "SIGN", signatureType: "SAVED" }
          : {
              minutesId: data.minutes.id,
              decision: "SIGN",
              ...(sigVal || {}),
            };

      const res = await fetch("/api/minutes/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text:
            decision === "SIGN"
              ? json.finalized
                ? "تم توقيعك بنجاح — واكتملت توقيعات جميع الأطراف واعتماد المحضر نهائياً!"
                : "تم توثيق توقيعك الإلكتروني وإظهاره في المحضر بنجاح"
              : "تم تسجيل تحفظك في سجل المحضر",
        });
        setDeclineMode(false);
        setDeclineReason("");

        // سؤال الموقّع بعد اعتماد التوقيع باللمس: هل ترغب في حفظ التوقيع في ملفك الخاص لاستخدامه مستقبلاً بسهولة؟
        if (
          decision === "SIGN" &&
          activeMode === "TOUCH" &&
          sigVal?.signatureType === "DRAWN" &&
          sigVal.signatureDataUrl &&
          data.canSaveSignature
        ) {
          setAskSaveDataUrl(sigVal.signatureDataUrl);
        }

        await load();
      } else {
        setMsg({ ok: false, text: json.error || "حدث خطأ أثناء التوقيع" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveSignatureToProfile() {
    if (!askSaveDataUrl) return;
    setBusy(true);
    try {
      const res = await fetch("/api/profile/signature", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureDataUrl: askSaveDataUrl }),
      });
      if (res.ok) {
        setMsg({
          ok: true,
          text: "تم حفظ توقيعك في ملفك الخاص — في المرات القادمة اضغط «وقّع الآن» فقط ليُضاف توقيعك مباشرة!",
        });
        setAskSaveDataUrl(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function addSigner(s: SignerItem) {
    if (signatories.some((x) => x.signerNationalId === s.signerNationalId)) return;
    setSignatories((prev) => [...prev, s]);
  }

  function removeSigner(nid: string) {
    setSignatories((prev) => prev.filter((x) => x.signerNationalId !== nid));
  }

  if (!data) {
    return <div className="py-10 text-center text-slate-500 text-sm">جارٍ تحميل بيانات المحضر والتوقيعات...</div>;
  }

  const minutes = data.minutes;
  const canEdit: boolean = !!data.canEdit;
  const mySignature: SignerItem | null = data.mySignature;
  const savedSignatureUrl: string | null = data.savedSignatureUrl || null;
  const isDraft = !minutes || minutes.status === "DRAFT";
  const isPendingSigning = minutes?.status === "PENDING_SIGNATURES";
  const isFinalized = minutes?.status === "FINALIZED";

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

      {/* شريط الحالة والإجراءات */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-5 w-5 text-emerald-600" />
                محضر الاجتماع والتوقيع الإلكتروني (لمس / QR الجوال / توقيع محفوظ)
              </CardTitle>
              <CardDescription>
                إعداد وتحرير المحضر مباشرة من نتائج الاجتماع وتوقيعه عبر شاشة اللمس أو مسح QR بالجوال أو بنقرة واحدة بالتوقيع المحفوظ
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {minutes && (
                <Badge variant={isFinalized ? "success" : isPendingSigning ? "warning" : "muted"}>
                  {STATUS_LABEL[minutes.status] || minutes.status}
                </Badge>
              )}
              <a href={`/print/minutes/${assemblyId}`} target="_blank">
                <Button size="sm" variant="outline">
                  <Printer className="h-4 w-4" /> طباعة المحضر الرسمي PDF
                </Button>
              </a>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* صندوق التوقيع الإلكتروني (لمس + QR جوال + توقيع محفوظ بنقرة واحدة) */}
      {isPendingSigning && mySignature && mySignature.status !== "SIGNED" && (
        <Card className="border-2 border-emerald-500 shadow-lg">
          <CardHeader className="bg-emerald-50/70">
            <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
              <PenTool className="h-5 w-5 text-emerald-600" />
              توقيعك مطلوب على هذا المحضر بصفتك: {mySignature.signerRoleTitle}
            </CardTitle>
            <CardDescription className="text-emerald-800">
              اختر الطريقة الأسرع لك: التوقيع المحفوظ بنقرة واحدة، الرسم عبر شاشة اللمس، أو مسح رمز QR بكاميرا الجوال
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {!declineMode ? (
              <>
                {/* أزرار اختيار طريقة التوقيع */}
                <div className={`grid gap-2 bg-slate-100 rounded-xl p-1.5 ${savedSignatureUrl ? "grid-cols-3" : "grid-cols-2"}`}>
                  {savedSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => { setSignMode("SAVED"); setQrSession(null); }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition cursor-pointer ${
                        signMode === "SAVED" ? "bg-emerald-600 text-white shadow" : "text-slate-600 hover:bg-white"
                      }`}
                    >
                      <Sparkles className="h-4 w-4" /> التوقيع المحفوظ (نقرة واحدة)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setSignMode("TOUCH"); setQrSession(null); }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition cursor-pointer ${
                      signMode === "TOUCH" ? "bg-white text-emerald-700 shadow" : "text-slate-600 hover:bg-white/70"
                    }`}
                  >
                    <PenTool className="h-4 w-4" /> التوقيع عبر الشاشة / اللمس
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignMode("QR");
                      if (!qrSession) generateQrSession();
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition cursor-pointer ${
                      signMode === "QR" ? "bg-white text-emerald-700 shadow" : "text-slate-600 hover:bg-white/70"
                    }`}
                  >
                    <QrCode className="h-4 w-4" /> مسح QR بكاميرا الجوال
                  </button>
                </div>

                {/* الوضع 1: التوقيع المحفوظ — نقرة واحدة مباشرة! */}
                {signMode === "SAVED" && savedSignatureUrl && (
                  <div className="space-y-4">
                    <div className="border-2 border-emerald-200 bg-white rounded-xl p-5 text-center space-y-2">
                      <div className="text-xs font-bold text-emerald-700">توقيعك المحفوظ في ملفك الشخصي</div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={savedSignatureUrl}
                        alt="توقيعك المحفوظ"
                        className="max-h-24 mx-auto object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="emerald"
                        className="flex-1 py-6 text-base font-extrabold"
                        disabled={busy}
                        onClick={() => submitSignature("SIGN", "SAVED")}
                      >
                        <CheckCircle2 className="h-5 w-5" />
                        {busy ? "جارٍ إضافة التوقيع..." : "وقّع الآن (إضافة توقيعي المحفوظ مباشرة)"}
                      </Button>
                      <Button variant="outline" className="text-red-600 border-red-200" onClick={() => setDeclineMode(true)}>
                        تحفظ / رفض
                      </Button>
                    </div>
                  </div>
                )}

                {/* الوضع 2: التوقيع على الشاشة / شاشة اللمس */}
                {signMode === "TOUCH" && (
                  <div className="space-y-4">
                    <SignaturePad defaultSignerName={mySignature.signerName || viewerName} onChange={setSigVal} />
                    <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-emerald-600"
                      />
                      <span>
                        أقرّ أنا <strong>{mySignature.signerName}</strong> (هوية: <span dir="ltr">{mySignature.signerNationalId}</span>) بصفتي{" "}
                        <strong>{mySignature.signerRoleTitle}</strong> بمراجعة المحضر واعتماد توقيعي الإلكتروني عليه.
                      </span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="emerald"
                        disabled={busy || !sigVal || !confirmed}
                        onClick={() => submitSignature("SIGN", "TOUCH")}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {busy ? "جارٍ التوثيق..." : "اعتماد وتوقيع المحضر إلكترونياً"}
                      </Button>
                      <Button variant="outline" className="text-red-600 border-red-200" onClick={() => setDeclineMode(true)}>
                        تسجيل تحفظ / رفض التوقيع
                      </Button>
                    </div>
                  </div>
                )}

                {/* الوضع 3: رمز QR للتوقيع الفوري عبر كاميرا الجوال */}
                {signMode === "QR" && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center space-y-4">
                    {qrSession ? (
                      <>
                        <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-navy-800">
                          <Smartphone className="h-5 w-5 text-emerald-600" />
                          امسح الرمز بكاميرا جوالك للتوقيع باللمس فوراً
                        </div>
                        <div className="bg-white p-3 rounded-2xl border-2 border-emerald-500 inline-block shadow-md">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={qrSession.qrDataUrl} alt="QR Code للتوقيع بالجوال" className="w-56 h-56" />
                        </div>
                        <div className="text-xs text-slate-600 max-w-md mx-auto leading-6">
                          ستفتح على جوالك صفحة التوقيع باللمس مباشرة — وبمجرد توقيعك واعتماده، <strong>سيظهر توقيعك هنا في المستند تلقائياً</strong> مع خيار حفظه في ملفك الخاص للمرات القادمة.
                        </div>
                        <div className="flex items-center justify-center gap-2 text-xs text-emerald-700 font-bold">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" /> بانتظار اعتماد التوقيع من الجوال...
                        </div>
                        <div className="pt-2 flex flex-wrap justify-center gap-2">
                          <a href={qrSession.signUrl} target="_blank" rel="noreferrer">
                            <Button type="button" size="sm" variant="outline">
                              فتح رابط التوقيع مباشرة
                            </Button>
                          </a>
                          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={generateQrSession}>
                            تحديث رمز QR
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="py-6 space-y-3">
                        <p className="text-sm text-slate-600">اضغط لتوليد رمز QR آمن صالح لمدة 15 دقيقة:</p>
                        <Button variant="emerald" disabled={busy} onClick={generateQrSession}>
                          <QrCode className="h-4 w-4" /> توليد رمز QR للتوقيع بالجوال
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <Label>سبب التحفظ أو رفض التوقيع *</Label>
                <Textarea
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="اذكر ملاحظاتك أو سبب التحفظ ليتمكن أمين السر من معالجتها..."
                />
                <div className="flex gap-2">
                  <Button variant="destructive" disabled={busy || !declineReason.trim()} onClick={() => submitSignature("DECLINE")}>
                    تأكيد تسجيل التحفظ
                  </Button>
                  <Button variant="outline" onClick={() => setDeclineMode(false)}>إلغاء</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* محرر المحضر (لمدير الشركة / أمين سر المجموعة في حالة المسودة) */}
      {canEdit && isDraft ? (
        <div className="space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-2 bg-blue-50 border border-blue-200 rounded-xl p-4">
            <div className="text-sm text-blue-900">
              يمكنك <strong>توليد مسودة المحضر تلقائياً</strong> من الحضور والنصاب الفعلي ونتائج التصويت لجميع البنود ثم تعديل أي بند قبل إرساله للأطراف للتوقيع.
            </div>
            <Button
              variant="emerald"
              disabled={busy}
              onClick={() => postMinutes({ action: "AUTO_GENERATE" }, "تم توليد مسودة المحضر تلقائياً من بيانات الاجتماع")}
            >
              <Sparkles className="h-4 w-4" /> توليد المسودة تلقائياً
            </Button>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">تحرير نص المحضر</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label>رقم المحضر المرجعي</Label>
                  <Input dir="ltr" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="MIN-2026-001" />
                </div>
                <div>
                  <Label>عنوان المحضر *</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="محضر الاجتماع..." />
                </div>
                <div>
                  <Label>مكان / وسيلة الانعقاد</Label>
                  <Input value={locationOrMode} onChange={(e) => setLocationOrMode(e.target.value)} />
                </div>
              </div>
              <div>
                <Label>أولاً: الافتتاح والتحقق من النصاب والحضور</Label>
                <Textarea rows={4} value={openingText} onChange={(e) => setOpeningText(e.target.value)} />
              </div>
              <div>
                <Label>ثانياً: ملخص المداولات والمناقشات</Label>
                <Textarea rows={4} value={discussionsText} onChange={(e) => setDiscussionsText(e.target.value)} />
              </div>
              <div>
                <Label>ثالثاً: القرارات والتوصيات ونتائج التصويت</Label>
                <Textarea rows={6} value={resolutionsText} onChange={(e) => setResolutionsText(e.target.value)} />
              </div>
              <div>
                <Label>رابعاً: الختام ورفع الجلسة</Label>
                <Textarea rows={3} value={closingText} onChange={(e) => setClosingText(e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserPlus className="h-5 w-5 text-emerald-600" />
                أطراف التوقيع المطلوبون ({signatories.length})
              </CardTitle>
              <CardDescription>
                اختر الأطراف الذين سيوقّعون المحضر إلكترونياً (باللمس أو عبر QR الجوال أو بالتوقيع المحفوظ)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.eligibleSigners?.users?.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-500 mb-2">إضافة سريعة من حسابات مستخدمي الشركة:</div>
                  <div className="flex flex-wrap gap-2">
                    {data.eligibleSigners.users.map((u: any) => {
                      const added = signatories.some((s) => s.signerNationalId === u.nationalId);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          disabled={added}
                          onClick={() =>
                            addSigner({
                              signerUserId: u.id,
                              signerName: u.name,
                              signerRoleTitle: u.title || ROLE_LABEL[u.role] || u.role,
                              signerNationalId: u.nationalId,
                            })
                          }
                          className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition cursor-pointer ${
                            added
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                              : "bg-white border-slate-300 hover:border-emerald-500 text-slate-700"
                          }`}
                        >
                          {added ? "✓ " : "+ "}
                          {u.name} ({u.title || ROLE_LABEL[u.role] || u.role})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid md:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                <Input placeholder="اسم الموقّع" value={customName} onChange={(e) => setCustomName(e.target.value)} />
                <Input placeholder="الصفة (مثال: رئيس المجلس)" value={customRole} onChange={(e) => setCustomRole(e.target.value)} />
                <Input dir="ltr" placeholder="رقم الهوية (10 أرقام)" value={customNid} onChange={(e) => setCustomNid(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!customName.trim() || !customNid.trim()) return;
                    addSigner({
                      signerName: customName.trim(),
                      signerRoleTitle: customRole.trim() || "عضو",
                      signerNationalId: customNid.trim(),
                    });
                    setCustomName("");
                    setCustomRole("");
                    setCustomNid("");
                  }}
                >
                  <UserPlus className="h-4 w-4" /> إضافة طرف
                </Button>
              </div>

              {signatories.length > 0 && (
                <div className="space-y-2">
                  {signatories.map((s) => (
                    <div
                      key={s.signerNationalId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm"
                    >
                      <div>
                        <strong>{s.signerName}</strong> — <span className="text-emerald-700 font-semibold">{s.signerRoleTitle}</span>
                        <span className="text-xs text-slate-400 mr-2" dir="ltr">({s.signerNationalId})</span>
                      </div>
                      <Button type="button" size="sm" variant="destructive" onClick={() => removeSigner(s.signerNationalId)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200">
                <Button
                  disabled={busy}
                  onClick={() =>
                    postMinutes(
                      { referenceNumber, title, locationOrMode, openingText, discussionsText, resolutionsText, closingText, signatories },
                      "تم حفظ مسودة المحضر وقائمة أطراف التوقيع"
                    )
                  }
                >
                  <Save className="h-4 w-4" /> حفظ المسودة
                </Button>
                <Button
                  variant="emerald"
                  disabled={busy || signatories.length === 0}
                  onClick={async () => {
                    setBusy(true);
                    setMsg(null);
                    try {
                      const saveRes = await fetch("/api/minutes", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          assemblyId,
                          referenceNumber,
                          title,
                          locationOrMode,
                          openingText,
                          discussionsText,
                          resolutionsText,
                          closingText,
                          signatories,
                        }),
                      });
                      if (!saveRes.ok) {
                        const err = await saveRes.json();
                        setMsg({ ok: false, text: err.error || "تعذر حفظ المسودة" });
                        return;
                      }
                      const lockRes = await fetch("/api/minutes", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ assemblyId, action: "LOCK_FOR_SIGNING" }),
                      });
                      const lockJson = await lockRes.json();
                      if (lockRes.ok) {
                        setMsg({ ok: true, text: "تم قفل النسخة بالبصمة الرقمية وإرسال المحضر للأطراف للتوقيع" });
                        await load();
                      } else {
                        setMsg({ ok: false, text: lockJson.error || "تعذر إرسال المحضر للتوقيع" });
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Send className="h-4 w-4" /> اعتماد وإرسال للأطراف للتوقيع
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : minutes ? (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{minutes.title}</CardTitle>
                  <CardDescription className="mt-1">
                    {minutes.referenceNumber ? `الرقم المرجعي: ${minutes.referenceNumber} • ` : ""}
                    {minutes.locationOrMode}
                  </CardDescription>
                </div>
                {canEdit && isPendingSigning && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("إعادة فتح المحضر للتعديل ستلغي التوقيعات الجزئية السابقة — هل تود المتابعة؟")) {
                        postMinutes({ action: "REOPEN_DRAFT" }, "تمت إعادة فتح المحضر كمسودة للتعديل");
                      }
                    }}
                  >
                    <Unlock className="h-4 w-4" /> إعادة فتح للتعديل
                  </Button>
                )}
              </div>
              {minutes.contentHash && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] bg-slate-100 text-slate-600 px-2.5 py-1 rounded-md w-fit" dir="ltr">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  SHA-256: {minutes.contentHash.slice(0, 24)}...
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-5 text-sm leading-7 whitespace-pre-line">
              {minutes.openingText && (
                <div>
                  <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">أولاً: الافتتاح والنصاب</h4>
                  <p>{minutes.openingText}</p>
                </div>
              )}
              {minutes.discussionsText && (
                <div>
                  <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">ثانياً: المداولات والمناقشات</h4>
                  <p>{minutes.discussionsText}</p>
                </div>
              )}
              {minutes.resolutionsText && (
                <div>
                  <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">ثالثاً: القرارات والتوصيات</h4>
                  <p>{minutes.resolutionsText}</p>
                </div>
              )}
              {minutes.closingText && (
                <div>
                  <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">رابعاً: الختام</h4>
                  <p>{minutes.closingText}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* بطاقات التوقيعات المعتمدة */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                سجل توقيعات أطراف المحضر ({(minutes.signatures || []).filter((s: any) => s.status === "SIGNED").length} / {(minutes.signatures || []).length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-2 gap-4">
                {(minutes.signatures || []).map((s: SignerItem) => (
                  <div
                    key={s.id || s.signerNationalId}
                    className={`rounded-xl border p-4 space-y-2 ${
                      s.status === "SIGNED"
                        ? "border-emerald-300 bg-emerald-50/40"
                        : s.status === "DECLINED"
                        ? "border-red-300 bg-red-50/40"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">{s.signerName}</div>
                        <div className="text-xs text-slate-600">{s.signerRoleTitle}</div>
                        <div className="text-[11px] text-slate-400" dir="ltr">هوية: {s.signerNationalId}</div>
                      </div>
                      <Badge variant={s.status === "SIGNED" ? "success" : s.status === "DECLINED" ? "danger" : "warning"}>
                        {s.status === "SIGNED" ? (
                          <><CheckCircle2 className="h-3 w-3 ml-1 inline" /> تم التوقيع</>
                        ) : s.status === "DECLINED" ? (
                          "تحفظ / رفض"
                        ) : (
                          <><Clock className="h-3 w-3 ml-1 inline" /> بانتظار التوقيع</>
                        )}
                      </Badge>
                    </div>

                    {s.status === "SIGNED" && (
                      <div className="bg-white border border-emerald-200 rounded-lg p-3 text-center">
                        {(s.signatureType === "DRAWN" || s.signatureType === "SAVED") && s.signatureDataUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={s.signatureDataUrl} alt={`توقيع ${s.signerName}`} className="max-h-20 mx-auto object-contain" />
                        ) : (
                          <div className="text-xl font-extrabold italic text-navy-800 py-2">
                            {s.typedSignature || s.signerName}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-1 border-t border-slate-100 pt-1">
                          توقيت التوقيع: {s.signedAt ? formatDateAr(s.signedAt) : ""}
                          {s.verificationHash && (
                            <span className="block" dir="ltr">رمز التحقق: {s.verificationHash.slice(0, 18)}</span>
                          )}
                        </div>
                      </div>
                    )}

                    {s.status === "DECLINED" && s.declineReason && (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                        سبب التحفظ: {s.declineReason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-slate-500 text-sm">
            لم يتم إعداد محضر هذا الاجتماع بعد.
          </CardContent>
        </Card>
      )}

      {/* نافذة السؤال الفوري بعد التوقيع: هل تبغى تحفظ توقيعك في ملفك الخاص؟ */}
      <Dialog
        open={!!askSaveDataUrl}
        onClose={() => setAskSaveDataUrl(null)}
        title="حفظ التوقيع في ملفك الخاص؟"
      >
        <div className="space-y-4 text-center">
          <p className="text-sm text-slate-700 leading-6">
            <strong>هل ترغب في حفظ هذا التوقيع في ملفك الخاص لاستخدامه مستقبلاً بسهولة؟</strong>
            <span className="block text-xs text-slate-500 mt-1">
              إذا وافقت، ففي المرات القادمة ستضغط فقط على زر «وقّع الآن» ويُضاف توقيعك مباشرة دون الحاجة لإعادة الرسم.
            </span>
          </p>
          {askSaveDataUrl && (
            <div className="border-2 border-emerald-200 rounded-xl bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={askSaveDataUrl} alt="توقيعك" className="max-h-24 mx-auto object-contain" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="emerald" disabled={busy} onClick={saveSignatureToProfile}>
              <CheckCircle2 className="h-4 w-4" /> نعم، احفظ توقيعي
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setAskSaveDataUrl(null)}>
              لا، هذه المرة فقط
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
