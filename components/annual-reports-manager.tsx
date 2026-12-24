"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import {
  STATUS_LABEL,
  RECOMMENDATION_STATUS_LABEL,
  REPORT_BODY_TYPE_LABEL,
  ROLE_LABEL,
  formatDateAr,
} from "@/lib/utils";
import {
  BookOpenCheck,
  Plus,
  RefreshCw,
  Save,
  Send,
  PenTool,
  QrCode,
  Sparkles,
  Printer,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Unlock,
  Smartphone,
  ArrowRight,
  FileText,
} from "lucide-react";

type Recommendation = {
  id: string;
  sourceAssemblyId?: string | null;
  sourceMeetingTitle?: string | null;
  sourceReference?: string | null;
  meetingDate?: string | null;
  text: string;
  status: "ADOPTED" | "IN_PROGRESS" | "COMPLETED" | "DEFERRED";
  notes?: string;
};

type AnnualReportDto = {
  id: string;
  companyId: string;
  groupId: string | null;
  bodyType: string;
  bodyName: string;
  fiscalYear: number;
  referenceNumber: string | null;
  title: string;
  executiveSummary: string;
  meetingsSummary: string;
  recommendations: Recommendation[];
  conclusionText: string;
  status: string;
  contentHash: string | null;
  signerUserId: string | null;
  signerName: string | null;
  signerRoleTitle: string | null;
  signerNationalId: string | null;
  signatureStatus: string;
  signatureType: string | null;
  signatureDataUrl: string | null;
  typedSignature: string | null;
  verificationHash: string | null;
  declineReason: string | null;
  signedAt: string | null;
  issuedAt: string | null;
  updatedAt: string;
  isDesignatedSigner: boolean;
  canEdit: boolean;
};

export default function AnnualReportsManager({
  companyId,
  viewerName,
  canCreate,
  requireGroup = false,
}: {
  companyId: string;
  viewerName: string;
  canCreate: boolean;
  requireGroup?: boolean;
}) {
  const [reports, setReports] = useState<AnnualReportDto[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [eligibleSigners, setEligibleSigners] = useState<{ govChairs: any[]; users: any[] }>({
    govChairs: [],
    users: [],
  });
  const [savedSignatureUrl, setSavedSignatureUrl] = useState<string | null>(null);
  const [canSaveSignature, setCanSaveSignature] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newBodyType, setNewBodyType] = useState<"BOARD" | "COMMITTEE">("BOARD");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Draft editor state
  const [referenceNumber, setReferenceNumber] = useState("");
  const [title, setTitle] = useState("");
  const [bodyName, setBodyName] = useState("");
  const [executiveSummary, setExecutiveSummary] = useState("");
  const [meetingsSummary, setMeetingsSummary] = useState("");
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [conclusionText, setConclusionText] = useState("");
  const [signerUserId, setSignerUserId] = useState<string>("");
  const [signerName, setSignerName] = useState("");
  const [signerRoleTitle, setSignerRoleTitle] = useState("");
  const [signerNationalId, setSignerNationalId] = useState("");

  // Chairman signing state
  const [signMode, setSignMode] = useState<"SAVED" | "QR" | "TOUCH">("QR");
  const [sigVal, setSigVal] = useState<SignatureValue | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [askSaveDataUrl, setAskSaveDataUrl] = useState<string | null>(null);
  const [qrSession, setQrSession] = useState<{
    token: string;
    signUrl: string;
    qrDataUrl: string;
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/reports?companyId=${companyId}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok) {
      setReports(data.reports || []);
      setGroups(data.groups || []);
      setEligibleSigners(data.eligibleSigners || { govChairs: [], users: [] });
      setSavedSignatureUrl(data.savedSignatureUrl || null);
      setCanSaveSignature(!!data.canSaveSignature);
      if (data.savedSignatureUrl) {
        setSignMode("SAVED");
      } else if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) {
        setSignMode("TOUCH");
      } else {
        setSignMode("QR");
      }
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  const activeReport = reports.find((r) => r.id === selectedId) || null;

  // تعبئة حقول المحرر عند اختيار تقرير
  useEffect(() => {
    if (!activeReport) return;
    setReferenceNumber(activeReport.referenceNumber || "");
    setTitle(activeReport.title || "");
    setBodyName(activeReport.bodyName || "");
    setExecutiveSummary(activeReport.executiveSummary || "");
    setMeetingsSummary(activeReport.meetingsSummary || "");
    setRecommendations(activeReport.recommendations || []);
    setConclusionText(activeReport.conclusionText || "");
    setSignerUserId(activeReport.signerUserId || "");
    setSignerName(activeReport.signerName || "");
    setSignerRoleTitle(
      activeReport.signerRoleTitle ||
        (activeReport.bodyType === "COMMITTEE" ? `رئيس ${activeReport.bodyName}` : "رئيس مجلس الإدارة")
    );
    setSignerNationalId(activeReport.signerNationalId || "");
    setQrSession(null);
    setDeclineMode(false);
    setConfirmed(false);
  }, [activeReport?.id, activeReport?.updatedAt]);

  const generateQrSession = useCallback(async () => {
    if (!activeReport?.id) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reports/sign-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: activeReport.id, origin: window.location.origin }),
      });
      const json = await res.json();
      if (res.ok) {
        setQrSession({ token: json.token, signUrl: json.signUrl, qrDataUrl: json.qrDataUrl });
      } else {
        setMsg({ ok: false, text: json.error || "تعذر توليد رمز QR" });
      }
    } finally {
      setBusy(false);
    }
  }, [activeReport?.id]);

  // توليد QR تلقائياً للرئيس على شاشة الكمبيوتر
  useEffect(() => {
    if (
      signMode === "QR" &&
      !qrSession &&
      activeReport?.status === "PENDING_SIGNATURE" &&
      activeReport.isDesignatedSigner &&
      activeReport.signatureStatus !== "SIGNED"
    ) {
      generateQrSession();
    }
  }, [signMode, qrSession, activeReport, generateQrSession]);

  // استطلاع لحظي لاستلام توقيع الرئيس القادم من الجوال
  useEffect(() => {
    if (!qrSession?.token) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/reports/sign-session/${qrSession.token}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json.status === "COMPLETED") {
          setQrSession(null);
          setMsg({
            ok: true,
            text: "تم استلام توقيع الرئيس من الجوال وإصدار التقرير السنوي النهائي بنجاح!",
          });
          await load();
        } else if (json.status === "EXPIRED") {
          setQrSession(null);
        }
      } catch {
        /* ignore */
      }
    }, 2000);
    return () => clearInterval(t);
  }, [qrSession, load]);

  async function createReport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          companyId,
          bodyType: newBodyType,
          groupId: f.get("groupId") || undefined,
          bodyName: f.get("bodyName") || undefined,
          fiscalYear: f.get("fiscalYear"),
          title: f.get("title") || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setCreateOpen(false);
        setMsg({
          ok: true,
          text: `تم إنشاء مسودة التقرير السنوي وسحب (${data.pulledCount}) توصية من (${data.meetingsCount}) محضر اجتماع — يمكنك تعديلها الآن قبل الإرسال لتوقيع الرئيس.`,
        });
        await load();
        setSelectedId(data.report.id);
      } else {
        setMsg({ ok: false, text: data.error || "تعذر إنشاء التقرير" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(andLock = false) {
    if (!activeReport) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_DRAFT",
          reportId: activeReport.id,
          referenceNumber,
          title,
          bodyName,
          executiveSummary,
          meetingsSummary,
          recommendations,
          conclusionText,
          signerUserId: signerUserId || null,
          signerName,
          signerRoleTitle,
          signerNationalId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ ok: false, text: data.error || "تعذر حفظ المسودة" });
        return;
      }

      if (andLock) {
        const lockRes = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "LOCK_FOR_SIGNATURE", reportId: activeReport.id }),
        });
        const lockJson = await lockRes.json();
        if (lockRes.ok) {
          setMsg({
            ok: true,
            text: `تم اعتماد المسودة وإرسال التقرير السنوي إلى «${signerName}» (${signerRoleTitle}) للتوقيع الإلكتروني وإصدار النسخة النهائية.`,
          });
        } else {
          setMsg({ ok: false, text: lockJson.error || "تعذر إرسال التقرير للتوقيع" });
        }
      } else {
        setMsg({ ok: true, text: "تم حفظ تعديلات مسودة التقرير السنوي والتوصيات بنجاح" });
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function pullFromMinutes(mergeMode: "MERGE" | "REPLACE") {
    if (!activeReport) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PULL_FROM_MINUTES",
          reportId: activeReport.id,
          mergeMode,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: `تم سحب التوصيات من محاضر عام ${activeReport.fiscalYear} بنجاح — يمكنك مراجعتها وتعديل أي توصية قبل الإصدار.`,
        });
        await load();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function reopenDraft() {
    if (!activeReport) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REOPEN_DRAFT", reportId: activeReport.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: "تمت إعادة فتح مسودة التقرير السنوي للتعديل" });
        await load();
      } else setMsg({ ok: false, text: data.error || "خطأ" });
    } finally {
      setBusy(false);
    }
  }

  async function deleteDraft(r: AnnualReportDto) {
    if (!confirm(`حذف مسودة التقرير "${r.title}"؟`)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/reports", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: r.id }),
      });
      if (res.ok) {
        if (selectedId === r.id) setSelectedId(null);
        setMsg({ ok: true, text: "تم حذف مسودة التقرير" });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitChairmanSignature(decision: "SIGN" | "DECLINE", modeOverride?: "SAVED" | "TOUCH") {
    if (!activeReport) return;
    setBusy(true);
    setMsg(null);
    const activeMode = modeOverride || signMode;
    try {
      const payload =
        decision === "DECLINE"
          ? { reportId: activeReport.id, decision: "DECLINE", declineReason }
          : activeMode === "SAVED"
          ? { reportId: activeReport.id, decision: "SIGN", signatureType: "SAVED" }
          : { reportId: activeReport.id, decision: "SIGN", ...(sigVal || {}) };

      const res = await fetch("/api/reports/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text:
            decision === "SIGN"
              ? "تم اعتماد توقيعك وإصدار التقرير السنوي النهائي بنجاح!"
              : "تمت إعادة التقرير إلى أمانة السر مع ملاحظاتك للتعديل",
        });
        setDeclineMode(false);
        setDeclineReason("");
        if (
          decision === "SIGN" &&
          activeMode === "TOUCH" &&
          sigVal?.signatureType === "DRAWN" &&
          sigVal.signatureDataUrl &&
          canSaveSignature
        ) {
          setAskSaveDataUrl(sigVal.signatureDataUrl);
        }
        await load();
      } else {
        setMsg({ ok: false, text: json.error || "تعذر تنفيذ العملية" });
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
        setAskSaveDataUrl(null);
        setMsg({ ok: true, text: "تم حفظ توقيعك في ملفك الخاص لاستخدامه مستقبلاً بنقرة واحدة!" });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function addManualRec() {
    setRecommendations((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        sourceMeetingTitle: "توصية مضافة يدوياً",
        text: "",
        status: "ADOPTED",
        notes: "",
      },
    ]);
  }

  function updateRec(id: string, patch: Partial<Recommendation>) {
    setRecommendations((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRec(id: string) {
    setRecommendations((prev) => prev.filter((r) => r.id !== id));
  }

  function pickChairmanFromUser(u: any) {
    setSignerUserId(u.id);
    setSignerName(u.name);
    setSignerNationalId(u.nationalId);
    setSignerRoleTitle(
      u.title || (activeReport?.bodyType === "COMMITTEE" ? `رئيس ${bodyName}` : "رئيس مجلس الإدارة")
    );
  }

  return (
    <div className="space-y-4">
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

      {/* عرض قائمة التقارير أو عرض/تحرير التقرير المختار */}
      {!activeReport ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BookOpenCheck className="h-5 w-5 text-emerald-600" />
                  التقارير السنوية لمجلس الإدارة واللجان المنبثقة ({reports.length})
                </CardTitle>
                <CardDescription className="mt-1">
                  تُسحب التوصيات تلقائياً من محاضر الاجتماعات ويمكن تعديلها وتنقيحها قبل إرسالها لتوقيع رئيس المجلس أو رئيس اللجنة لإصدار التقرير النهائي.
                </CardDescription>
              </div>
              {canCreate && (
                <Button variant="emerald" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" /> إصدار تقرير سنوي جديد
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {reports.length === 0 && (
              <div className="py-10 text-center text-sm text-slate-500">
                لا توجد تقارير سنوية بعد.{canCreate ? " اضغط «إصدار تقرير سنوي جديد» لسحب التوصيات من محاضر العام المالي تلقائياً." : ""}
              </div>
            )}
            {reports.map((r) => (
              <div
                key={r.id}
                className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 bg-white hover:border-emerald-300 transition"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm">{r.title}</span>
                    <Badge variant="info">{REPORT_BODY_TYPE_LABEL[r.bodyType] || r.bodyType}: {r.bodyName}</Badge>
                    <Badge variant="muted">السنة: {r.fiscalYear}</Badge>
                    <Badge
                      variant={
                        r.status === "ISSUED"
                          ? "success"
                          : r.status === "PENDING_SIGNATURE"
                          ? "warning"
                          : "muted"
                      }
                    >
                      {STATUS_LABEL[r.status] || r.status}
                    </Badge>
                    {r.status === "PENDING_SIGNATURE" && r.isDesignatedSigner && (
                      <Badge variant="danger" className="animate-pulse">توقيعك مطلوب للإصدار</Badge>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1.5">
                    {r.referenceNumber ? `مرجع: ${r.referenceNumber} • ` : ""}
                    {r.recommendations.length} توصية • الموقّع المطلوب:{" "}
                    <strong>{r.signerName || "غير محدد بعد"}</strong> ({r.signerRoleTitle || "-"})
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={r.status === "PENDING_SIGNATURE" && r.isDesignatedSigner ? "emerald" : "default"}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {r.status === "PENDING_SIGNATURE" && r.isDesignatedSigner
                      ? "مراجعة وتوقيع وإصدار التقرير"
                      : r.status === "DRAFT" && r.canEdit
                      ? "تحرير التوصيات والمسودة"
                      : "عرض التقرير"}
                  </Button>
                  <a href={`/print/report/${r.id}`} target="_blank">
                    <Button size="sm" variant="outline">
                      <Printer className="h-3.5 w-3.5" /> PDF
                    </Button>
                  </a>
                  {r.canEdit && r.status !== "ISSUED" && (
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => deleteDraft(r)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        /* صفحة تفاصيل / تحرير / توقيع التقرير السنوي المختار */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="outline" onClick={() => { setSelectedId(null); setQrSession(null); }}>
              <ArrowRight className="h-4 w-4" /> العودة لقائمة التقارير السنوية
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  activeReport.status === "ISSUED"
                    ? "success"
                    : activeReport.status === "PENDING_SIGNATURE"
                    ? "warning"
                    : "muted"
                }
              >
                {STATUS_LABEL[activeReport.status] || activeReport.status}
              </Badge>
              <a href={`/print/report/${activeReport.id}`} target="_blank">
                <Button size="sm" variant="outline">
                  <Printer className="h-4 w-4" /> طباعة التقرير PDF
                </Button>
              </a>
            </div>
          </div>

          {/* ملاحظات الرئيس إذا أعاد التقرير للتعديل */}
          {activeReport.signatureStatus === "DECLINED" && activeReport.declineReason && (
            <div className="bg-red-50 border-2 border-red-300 rounded-xl p-4 text-sm text-red-900 space-y-2">
              <div className="font-extrabold">تمت إعادة التقرير من قبل {activeReport.signerName} ({activeReport.signerRoleTitle}) بملاحظات:</div>
              <p>{activeReport.declineReason}</p>
              {activeReport.canEdit && activeReport.status === "PENDING_SIGNATURE" && (
                <Button size="sm" variant="outline" onClick={reopenDraft} disabled={busy}>
                  <Unlock className="h-4 w-4" /> إعادة فتح المسودة لتنفيذ التعديلات
                </Button>
              )}
            </div>
          )}

          {/* صندوق توقيع رئيس المجلس / رئيس اللجنة (إلزامي لإصدار التقرير النهائي) */}
          {activeReport.status === "PENDING_SIGNATURE" && activeReport.isDesignatedSigner && (
            <Card className="border-2 border-emerald-500 shadow-lg">
              <CardHeader className="bg-emerald-50/70">
                <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
                  <PenTool className="h-5 w-5 text-emerald-600" />
                  اعتماد وتوقيع التقرير السنوي النهائي — بصفتك: {activeReport.signerRoleTitle}
                </CardTitle>
                <CardDescription className="text-emerald-800">
                  بتوقيعك الإلكتروني أدناه يصدر التقرير السنوي رسمياً كنسخة نهائية موثقة بالبصمة الرقمية
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                {!declineMode ? (
                  <>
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
                        onClick={() => { setSignMode("QR"); if (!qrSession) generateQrSession(); }}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition cursor-pointer ${
                          signMode === "QR" ? "bg-white text-emerald-700 shadow" : "text-slate-600 hover:bg-white/70"
                        }`}
                      >
                        <QrCode className="h-4 w-4" /> مسح QR بكاميرا الجوال
                      </button>
                      <button
                        type="button"
                        onClick={() => { setSignMode("TOUCH"); setQrSession(null); }}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition cursor-pointer ${
                          signMode === "TOUCH" ? "bg-white text-emerald-700 shadow" : "text-slate-600 hover:bg-white/70"
                        }`}
                      >
                        <PenTool className="h-4 w-4" /> الرسم على الشاشة
                      </button>
                    </div>

                    {signMode === "SAVED" && savedSignatureUrl && (
                      <div className="space-y-3">
                        <div className="border-2 border-emerald-200 bg-white rounded-xl p-4 text-center">
                          <div className="text-xs font-bold text-emerald-700 mb-1">توقيعك المحفوظ في ملفك الشخصي</div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={savedSignatureUrl} alt="توقيعي المحفوظ" className="max-h-24 mx-auto object-contain" />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="emerald"
                            className="flex-1 py-6 text-base font-extrabold"
                            disabled={busy}
                            onClick={() => submitChairmanSignature("SIGN", "SAVED")}
                          >
                            <CheckCircle2 className="h-5 w-5" />
                            {busy ? "جارٍ الإصدار..." : "وقّع وأصدر التقرير النهائي الآن"}
                          </Button>
                          <Button variant="outline" className="text-red-600 border-red-200" onClick={() => setDeclineMode(true)}>
                            إعادة للتعديل بملاحظات
                          </Button>
                        </div>
                      </div>
                    )}

                    {signMode === "QR" && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center space-y-3">
                        {qrSession ? (
                          <>
                            <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-navy-800">
                              <Smartphone className="h-5 w-5 text-emerald-600" />
                              امسح الرمز بكاميرا جوالك للتوقيع وإصدار التقرير فوراً
                            </div>
                            <div className="bg-white p-3 rounded-2xl border-2 border-emerald-500 inline-block shadow">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={qrSession.qrDataUrl} alt="QR لتوقيع التقرير السنوي" className="w-52 h-52" />
                            </div>
                            <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-bold">
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> بانتظار اعتماد توقيعك من الجوال...
                            </div>
                            <div className="flex justify-center gap-2">
                              <a href={qrSession.signUrl} target="_blank" rel="noreferrer">
                                <Button type="button" size="sm" variant="outline">فتح رابط التوقيع</Button>
                              </a>
                              <Button type="button" size="sm" variant="outline" onClick={generateQrSession} disabled={busy}>
                                تحديث الرمز
                              </Button>
                              <Button type="button" size="sm" variant="outline" className="text-red-600 border-red-200" onClick={() => setDeclineMode(true)}>
                                إعادة للتعديل
                              </Button>
                            </div>
                          </>
                        ) : (
                          <Button variant="emerald" disabled={busy} onClick={generateQrSession}>
                            <QrCode className="h-4 w-4" /> توليد رمز QR للجوال
                          </Button>
                        )}
                      </div>
                    )}

                    {signMode === "TOUCH" && (
                      <div className="space-y-4">
                        <SignaturePad defaultSignerName={activeReport.signerName || viewerName} onChange={setSigVal} />
                        <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer bg-slate-50 p-3 rounded-lg border border-slate-200">
                          <input
                            type="checkbox"
                            checked={confirmed}
                            onChange={(e) => setConfirmed(e.target.checked)}
                            className="mt-1 h-4 w-4 accent-emerald-600"
                          />
                          <span>
                            أقرّ أنا <strong>{activeReport.signerName}</strong> بصفتي <strong>{activeReport.signerRoleTitle}</strong> بمراجعة التقرير السنوي وكافة التوصيات الواردة فيه واعتماد إصداره نهائياً.
                          </span>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="emerald"
                            disabled={busy || !sigVal || !confirmed}
                            onClick={() => submitChairmanSignature("SIGN", "TOUCH")}
                          >
                            <CheckCircle2 className="h-4 w-4" /> اعتماد وتوقيع وإصدار التقرير السنوي
                          </Button>
                          <Button variant="outline" className="text-red-600 border-red-200" onClick={() => setDeclineMode(true)}>
                            إعادة للتعديل بملاحظات
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-3">
                    <Label>ملاحظات الرئيس لإعادة التقرير للتعديل *</Label>
                    <Textarea
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      placeholder="اذكر التعديلات المطلوبة على التوصيات أو نصوص التقرير..."
                    />
                    <div className="flex gap-2">
                      <Button variant="destructive" disabled={busy || !declineReason.trim()} onClick={() => submitChairmanSignature("DECLINE")}>
                        تأكيد إعادة التقرير للتعديل
                      </Button>
                      <Button variant="outline" onClick={() => setDeclineMode(false)}>إلغاء</Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* محرر مسودة التقرير والتوصيات */}
          {activeReport.status === "DRAFT" && activeReport.canEdit ? (
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">بيانات ومحتوى التقرير السنوي (مسودة قابلة للتعديل)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid md:grid-cols-3 gap-3">
                    <div>
                      <Label>رقم التقرير المرجعي</Label>
                      <Input dir="ltr" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} />
                    </div>
                    <div>
                      <Label>اسم المجلس / اللجنة *</Label>
                      <Input value={bodyName} onChange={(e) => setBodyName(e.target.value)} />
                    </div>
                    <div>
                      <Label>عنوان التقرير *</Label>
                      <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <Label>أولاً: الملخص التنفيذي ونطاق الأعمال</Label>
                    <Textarea rows={4} value={executiveSummary} onChange={(e) => setExecutiveSummary(e.target.value)} />
                  </div>
                  <div>
                    <Label>ثانياً: ملخص الاجتماعات المنعقدة خلال العام {activeReport.fiscalYear}</Label>
                    <Textarea rows={4} value={meetingsSummary} onChange={(e) => setMeetingsSummary(e.target.value)} />
                  </div>
                </CardContent>
              </Card>

              {/* قسم التوصيات المسحوبة من المحاضر والقابلة للتعديل */}
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        ثالثاً: التوصيات والقرارات ({recommendations.length}) — مسحوبة من المحاضر وقابلة للتعديل
                      </CardTitle>
                      <CardDescription>
                        يمكنك تعديل نص أي توصية مسحوبة من المحاضر، تحديث حالة تنفيذها، إضافة ملاحظات، أو إضافة توصيات جديدة قبل إصدار التقرير النهائي
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => pullFromMinutes("MERGE")}>
                        <RefreshCw className="h-3.5 w-3.5" /> سحب الجديد من المحاضر
                      </Button>
                      <Button size="sm" variant="emerald" onClick={addManualRec}>
                        <Plus className="h-3.5 w-3.5" /> إضافة توصية
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {recommendations.length === 0 && (
                    <p className="text-sm text-slate-500 text-center py-6">
                      لا توجد توصيات بعد — اضغط «سحب الجديد من المحاضر» أو «إضافة توصية».
                    </p>
                  )}
                  {recommendations.map((rec, idx) => (
                    <div key={rec.id} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <Badge variant="default">توصية #{idx + 1}</Badge>
                          {rec.sourceMeetingTitle && (
                            <span className="text-slate-500 font-semibold">
                              المصدر: {rec.sourceMeetingTitle}
                              {rec.sourceReference ? ` (${rec.sourceReference})` : ""}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Select
                            value={rec.status}
                            onChange={(e) => updateRec(rec.id, { status: e.target.value as any })}
                            className="h-8 text-xs w-32"
                          >
                            <option value="ADOPTED">معتمدة</option>
                            <option value="IN_PROGRESS">قيد التنفيذ</option>
                            <option value="COMPLETED">منفذة</option>
                            <option value="DEFERRED">مؤجلة</option>
                          </Select>
                          <Button size="sm" variant="destructive" onClick={() => removeRec(rec.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        rows={2}
                        value={rec.text}
                        onChange={(e) => updateRec(rec.id, { text: e.target.value })}
                        placeholder="نص التوصية..."
                        className="bg-white text-sm"
                      />
                      <Input
                        value={rec.notes || ""}
                        onChange={(e) => updateRec(rec.id, { notes: e.target.value })}
                        placeholder="ملاحظات / متابعة التنفيذ (اختياري)"
                        className="bg-white text-xs"
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* الخاتمة وتعيين رئيس المجلس / رئيس اللجنة الموقّع */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    رابعاً: الخاتمة وتحديد الموقّع الإلزامي ({activeReport.bodyType === "COMMITTEE" ? "رئيس اللجنة" : "رئيس مجلس الإدارة"})
                  </CardTitle>
                  <CardDescription>
                    لا يُصدر التقرير النهائي إلا بعد توقيعه إلكترونياً من قبل {activeReport.bodyType === "COMMITTEE" ? "رئيس اللجنة" : "رئيس مجلس الإدارة"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>نص الخاتمة</Label>
                    <Textarea rows={3} value={conclusionText} onChange={(e) => setConclusionText(e.target.value)} />
                  </div>

                  {/* اختيار سريع للرئيس من حسابات الشركة */}
                  {eligibleSigners.users.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-500 mb-2">اختيار سريع من حسابات الشركة:</div>
                      <div className="flex flex-wrap gap-2">
                        {eligibleSigners.users.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => pickChairmanFromUser(u)}
                            className={`text-xs px-3 py-1.5 rounded-full border font-semibold cursor-pointer transition ${
                              signerUserId === u.id
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white border-slate-300 text-slate-700 hover:border-emerald-500"
                            }`}
                          >
                            {u.name} ({u.title || ROLE_LABEL[u.role] || u.role})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid md:grid-cols-3 gap-3">
                    <div>
                      <Label>اسم الرئيس الموقّع *</Label>
                      <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} required />
                    </div>
                    <div>
                      <Label>الصفة الرسمية *</Label>
                      <Input
                        value={signerRoleTitle}
                        onChange={(e) => setSignerRoleTitle(e.target.value)}
                        placeholder={activeReport.bodyType === "COMMITTEE" ? "رئيس اللجنة" : "رئيس مجلس الإدارة"}
                        required
                      />
                    </div>
                    <div>
                      <Label>رقم الهوية (10 أرقام) *</Label>
                      <Input dir="ltr" value={signerNationalId} onChange={(e) => setSignerNationalId(e.target.value)} required />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200">
                    <Button disabled={busy} onClick={() => saveDraft(false)}>
                      <Save className="h-4 w-4" /> حفظ التعديلات كمسودة
                    </Button>
                    <Button
                      variant="emerald"
                      disabled={busy || !signerName.trim() || !signerNationalId.trim()}
                      onClick={() => saveDraft(true)}
                    >
                      <Send className="h-4 w-4" /> اعتماد المسودة وإرسالها لتوقيع الرئيس
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            /* عرض التقرير (مقفل للتوقيع أو صادر نهائياً وموقّع) */
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg">{activeReport.title}</CardTitle>
                      <CardDescription className="mt-1">
                        {activeReport.bodyName} • العام المالي {activeReport.fiscalYear}
                        {activeReport.referenceNumber ? ` • مرجع: ${activeReport.referenceNumber}` : ""}
                      </CardDescription>
                    </div>
                    {activeReport.canEdit && activeReport.status === "PENDING_SIGNATURE" && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={reopenDraft}>
                        <Unlock className="h-4 w-4" /> إعادة فتح للتعديل
                      </Button>
                    )}
                  </div>
                  {activeReport.contentHash && (
                    <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] bg-slate-100 text-slate-600 px-2.5 py-1 rounded-md w-fit" dir="ltr">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      SHA-256: {activeReport.contentHash.slice(0, 24)}...
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-6 text-sm leading-7">
                  {activeReport.executiveSummary && (
                    <div className="whitespace-pre-line">
                      <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">أولاً: الملخص التنفيذي</h4>
                      <p>{activeReport.executiveSummary}</p>
                    </div>
                  )}
                  {activeReport.meetingsSummary && (
                    <div className="whitespace-pre-line">
                      <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">ثانياً: ملخص الاجتماعات المنعقدة</h4>
                      <p>{activeReport.meetingsSummary}</p>
                    </div>
                  )}

                  <div>
                    <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-3">
                      ثالثاً: التوصيات والقرارات ({activeReport.recommendations.length})
                    </h4>
                    <div className="space-y-2.5">
                      {activeReport.recommendations.map((rec, idx) => (
                        <div key={rec.id} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <span className="font-bold text-xs text-navy-800">
                              توصية #{idx + 1} {rec.sourceMeetingTitle ? `— ${rec.sourceMeetingTitle}` : ""}
                            </span>
                            <Badge variant={rec.status === "COMPLETED" ? "success" : rec.status === "DEFERRED" ? "warning" : "info"}>
                              {RECOMMENDATION_STATUS_LABEL[rec.status] || rec.status}
                            </Badge>
                          </div>
                          <p className="text-sm whitespace-pre-line">{rec.text}</p>
                          {rec.notes && <p className="text-xs text-slate-500 mt-1.5">ملاحظات: {rec.notes}</p>}
                        </div>
                      ))}
                    </div>
                  </div>

                  {activeReport.conclusionText && (
                    <div className="whitespace-pre-line">
                      <h4 className="font-extrabold text-navy-800 border-b border-slate-200 pb-1 mb-2">رابعاً: الخاتمة</h4>
                      <p>{activeReport.conclusionText}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* بطاقة توقيع الرئيس واعتماد الإصدار النهائي */}
              <Card className={activeReport.status === "ISSUED" ? "border-emerald-300 bg-emerald-50/30" : ""}>
                <CardHeader>
                  <CardTitle className="text-base">اعتماد وتوقيع رئيس {activeReport.bodyName}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="max-w-md border border-slate-200 rounded-xl bg-white p-4 text-center space-y-2">
                    <div className="font-extrabold text-sm text-navy-800">{activeReport.signerRoleTitle}</div>
                    <div className="font-bold text-sm">{activeReport.signerName || "غير محدد"}</div>
                    <div className="text-xs text-slate-400" dir="ltr">هوية: {activeReport.signerNationalId || "-"}</div>
                    {activeReport.signatureStatus === "SIGNED" ? (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        {(activeReport.signatureType === "DRAWN" || activeReport.signatureType === "SAVED") &&
                        activeReport.signatureDataUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={activeReport.signatureDataUrl}
                            alt={`توقيع ${activeReport.signerName}`}
                            className="max-h-24 mx-auto object-contain"
                          />
                        ) : (
                          <div className="text-xl font-extrabold italic text-navy-800 py-2">
                            {activeReport.typedSignature || activeReport.signerName}
                          </div>
                        )}
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3 ml-1 inline" /> موقّع وصادر نهائياً
                        </Badge>
                        <div className="text-[10px] text-slate-500">
                          تاريخ الإصدار والتوقيع: {activeReport.signedAt ? formatDateAr(activeReport.signedAt) : ""}
                          {activeReport.verificationHash && (
                            <span className="block" dir="ltr">رمز التحقق: {activeReport.verificationHash.slice(0, 20)}</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="py-4 text-xs text-amber-700 font-semibold">
                        <Clock className="h-4 w-4 inline ml-1" /> بانتظار توقيع {activeReport.signerRoleTitle} لإصدار التقرير النهائي
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* نافذة إنشاء تقرير سنوي جديد */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="إصدار تقرير سنوي جديد">
        <form onSubmit={createReport} className="space-y-3">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-900 leading-5">
            سيتم سحب التوصيات وملخص الاجتماعات تلقائياً من جميع محاضر السنة المالية المختارة، ويمكنك تعديلها بحرية قبل إرسالها لتوقيع الرئيس.
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>جهة التقرير *</Label>
              <Select
                name="bodyType"
                value={newBodyType}
                onChange={(e) => setNewBodyType(e.target.value as "BOARD" | "COMMITTEE")}
              >
                <option value="BOARD">مجلس الإدارة</option>
                <option value="COMMITTEE">لجنة منبثقة (المراجعة / الترشيحات...)</option>
              </Select>
            </div>
            <div>
              <Label>السنة المالية *</Label>
              <Input
                name="fiscalYear"
                dir="ltr"
                type="number"
                min={2000}
                max={2100}
                defaultValue={new Date().getFullYear()}
                required
              />
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <Label>المجموعة المرتبطة {requireGroup ? "*" : "(لسحب محاضرها وتوصياتها)"}</Label>
              <Select name="groupId" required={requireGroup} defaultValue={groups.length === 1 ? groups[0].id : ""}>
                {!requireGroup && <option value="">تلقائي حسب نوع الجهة (مجلس / لجان)</option>}
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label>اسم المجلس / اللجنة في التقرير (اختياري)</Label>
            <Input
              name="bodyName"
              placeholder={newBodyType === "COMMITTEE" ? "مثال: لجنة المراجعة" : "مثال: مجلس الإدارة"}
            />
          </div>

          <div>
            <Label>عنوان التقرير (اختياري — يُولّد تلقائياً)</Label>
            <Input name="title" placeholder="التقرير السنوي لأعمال ... للعام المالي 2026" />
          </div>

          <Button type="submit" variant="emerald" className="w-full" disabled={busy}>
            {busy ? "جارٍ سحب التوصيات..." : "إنشاء المسودة وسحب التوصيات من المحاضر"}
          </Button>
        </form>
      </Dialog>

      {/* سؤال حفظ التوقيع بعد التوقيع اليدوي */}
      <Dialog open={!!askSaveDataUrl} onClose={() => setAskSaveDataUrl(null)} title="حفظ التوقيع في ملفك الخاص؟">
        <div className="space-y-4 text-center">
          <p className="text-sm text-slate-700 leading-6">
            <strong>هل ترغب في حفظ هذا التوقيع في ملفك الخاص لاستخدامه مستقبلاً بسهولة؟</strong>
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
