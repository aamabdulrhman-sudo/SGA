"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/select";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import LogoAvatar from "@/components/logo-avatar";
import LogoutButton from "@/components/logout-button";
import CompanyRegisterManager, { type RegisterShareholder } from "@/components/company-register-manager";
import AdminAssemblyForm, { type GroupOption } from "@/components/admin-assembly-form";
import AdminAssemblyActions from "@/components/admin-assembly-actions";
import GovernanceManager from "@/components/governance-manager";
import GroupsManager from "@/components/groups-manager";
import InternalMessages from "@/components/internal-messages";
import AnnualReportsManager from "@/components/annual-reports-manager";
import DocumentVault from "@/components/document-vault";
import StaffUsersManager from "@/components/staff-users-manager";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import {
  STATUS_LABEL,
  ASSEMBLY_TYPE_LABEL,
  LEGAL_FORM_LABEL,
  ROLE_LABEL,
  formatDateAr,
  formatWeight,
} from "@/lib/utils";
import { PLAN_STATUS_LABEL } from "@/lib/plans";
import {
  Users,
  CalendarDays,
  ShieldCheck,
  FolderLock,
  FileSignature,
  UserCog,
  Activity,
  ArrowLeft,
  ArrowRight,
  Video,
  Printer,
  Copy,
  Check,
  FolderKanban,
  Mail,
  PenTool,
  Trash2,
  QrCode,
  Smartphone,
  RefreshCw,
  BookOpenCheck,
  KeyRound,
} from "lucide-react";

type AssemblySummary = {
  id: string;
  groupId: string | null;
  groupName: string | null;
  title: string;
  type: string;
  meetingMode: string;
  status: string;
  scheduledAt: string;
  shareholdersCount: number;
  agendaCount: number;
  minutesStatus: string | null;
  pendingMySignature: boolean;
  canManageThisMeeting: boolean;
};

type PortalProps = {
  company: {
    id: string;
    name: string;
    slug: string;
    crNumber: string;
    logoUrl: string | null;
    themeColor: string;
    legalForm: string;
    boardName: string;
    assemblyBodyName: string;
    planCode?: string;
    planName?: string | null;
    planStatus?: string;
  };
  session: {
    userId: string;
    name: string;
    role: string;
    isPlatformManager: boolean;
    isGroupSecretary: boolean;
    canManageMeetings: boolean;
    canCreateGroupMeetings: boolean;
    canManageUsers: boolean;
    canCreateCompanyAdmin: boolean;
    canViewAudit: boolean;
    savedSignatureUrl: string | null;
  };
  groups: GroupOption[];
  assemblies: AssemblySummary[];
  registerShareholders: RegisterShareholder[];
  counts: {
    users: number;
    groups: number;
    boardMembers: number;
    partnersMembers: number;
    documents: number;
    pendingSignaturesForMe: number;
    unreadMessages: number;
    annualReports: number;
    pendingReportsForMe: number;
  };
};

export default function CompanyPortalClient({
  company,
  session,
  groups,
  assemblies,
  registerShareholders,
  counts,
}: PortalProps) {
  const [tab, setTab] = useState<string>("meetings");
  const [minutesList, setMinutesList] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  // Saved signature profile modal (supports QR Code via mobile camera + touch/mouse screen)
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigModalTab, setSigModalTab] = useState<"QR" | "SCREEN">("QR");
  const [savedSig, setSavedSig] = useState<string | null>(session.savedSignatureUrl);
  const [newSigVal, setNewSigVal] = useState<SignatureValue | null>(null);
  const [sigBusy, setSigBusy] = useState(false);
  const [profileQr, setProfileQr] = useState<{
    token: string;
    signUrl: string;
    qrDataUrl: string;
  } | null>(null);
  const [profileQrError, setProfileQrError] = useState<string | null>(null);

  // Change password modal
  const [pwdOpen, setPwdOpen] = useState(false);
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submitPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwdMsg(null);
    if (newPwd.length < 8) return setPwdMsg({ ok: false, text: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" });
    if (newPwd !== confirmPwd) return setPwdMsg({ ok: false, text: "تأكيد كلمة المرور الجديدة غير متطابق" });
    setPwdBusy(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: curPwd, newPassword: newPwd }),
      });
      const data = await res.json();
      if (res.ok) {
        setPwdMsg({ ok: true, text: data.message || "تم تغيير كلمة المرور بنجاح" });
        setCurPwd("");
        setNewPwd("");
        setConfirmPwd("");
      } else {
        setPwdMsg({ ok: false, text: data.error || "تعذر تغيير كلمة المرور" });
      }
    } finally {
      setPwdBusy(false);
    }
  }

  const loadMinutes = useCallback(async () => {
    const res = await fetch(`/api/minutes?companyId=${company.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setMinutesList(data.minutesList || []);
    }
  }, [company.id]);

  const loadAudit = useCallback(async () => {
    if (!session.canViewAudit) return;
    const res = await fetch(`/api/audit?companyId=${company.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAuditLogs(data.logs || []);
    }
  }, [company.id, session.canViewAudit]);

  useEffect(() => {
    if (tab === "minutes") loadMinutes();
    if (tab === "audit") loadAudit();
  }, [tab, loadMinutes, loadAudit]);

  const generateProfileQr = useCallback(async () => {
    setSigBusy(true);
    setProfileQrError(null);
    try {
      const res = await fetch("/api/profile/signature/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: window.location.origin }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfileQr({ token: data.token, signUrl: data.signUrl, qrDataUrl: data.qrDataUrl });
      } else {
        setProfileQrError(data.error || "تعذر توليد رمز QR");
      }
    } finally {
      setSigBusy(false);
    }
  }, []);

  // توليد QR تلقائياً عند فتح نافذة «توقيعي المحفوظ» على تبويب الجوال
  useEffect(() => {
    if (sigModalOpen && sigModalTab === "QR" && !profileQr) {
      generateProfileQr();
    }
  }, [sigModalOpen, sigModalTab, profileQr, generateProfileQr]);

  // استطلاع لحظي لاستلام التوقيع المرسوم من الجوال وإظهاره مباشرة في النافذة
  useEffect(() => {
    if (!sigModalOpen || !profileQr?.token) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/profile/signature/qr/${profileQr.token}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "COMPLETED" && data.savedSignatureUrl) {
          setSavedSig(data.savedSignatureUrl);
          setProfileQr(null);
        } else if (data.status === "EXPIRED") {
          setProfileQr(null);
          setProfileQrError("انتهت صلاحية الرمز — اضغط تحديث رمز QR");
        }
      } catch {
        /* ignore */
      }
    }, 2000);
    return () => clearInterval(t);
  }, [sigModalOpen, profileQr]);

  async function saveProfileSig() {
    if (!newSigVal?.signatureDataUrl) return;
    setSigBusy(true);
    try {
      const res = await fetch("/api/profile/signature", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureDataUrl: newSigVal.signatureDataUrl }),
      });
      if (res.ok) {
        setSavedSig(newSigVal.signatureDataUrl);
        setNewSigVal(null);
      }
    } finally {
      setSigBusy(false);
    }
  }

  async function deleteProfileSig() {
    setSigBusy(true);
    try {
      const res = await fetch("/api/profile/signature", { method: "DELETE" });
      if (res.ok) setSavedSig(null);
    } finally {
      setSigBusy(false);
    }
  }

  const registerTotal = registerShareholders.reduce((a, s) => a + s.sharesCount, 0);
  const pendingAssemblies = assemblies.filter((a) => a.pendingMySignature);

  const tabs = [
    { key: "meetings", label: "الاجتماعات والجمعيات", icon: Video, badge: assemblies.length },
    {
      key: "groups",
      label: session.isGroupSecretary ? "مجموعتي وأمانة السر" : "المجموعات وأمناء السر",
      icon: FolderKanban,
      badge: counts.groups,
    },
    {
      key: "messages",
      label: "المراسلات الداخلية",
      icon: Mail,
      badge: counts.unreadMessages > 0 ? counts.unreadMessages : undefined,
      badgeUrgent: counts.unreadMessages > 0,
    },
    {
      key: "minutes",
      label: "المحاضر والتوقيعات",
      icon: FileSignature,
      badge: counts.pendingSignaturesForMe > 0 ? counts.pendingSignaturesForMe : undefined,
      badgeUrgent: counts.pendingSignaturesForMe > 0,
    },
    {
      key: "reports",
      label: "التقارير السنوية",
      icon: BookOpenCheck,
      badge: counts.pendingReportsForMe > 0 ? counts.pendingReportsForMe : counts.annualReports > 0 ? counts.annualReports : undefined,
      badgeUrgent: counts.pendingReportsForMe > 0,
    },
    ...(!session.isGroupSecretary
      ? [
          {
            key: "governance",
            label: `تسمية ${company.boardName} و${company.assemblyBodyName}`,
            icon: ShieldCheck,
            badge: counts.boardMembers + counts.partnersMembers,
          },
          { key: "register", label: "سجل المساهمين / الشركاء", icon: Users, badge: registerShareholders.length },
        ]
      : []),
    { key: "documents", label: "خزنة المستندات", icon: FolderLock, badge: counts.documents },
    ...(session.canManageUsers
      ? [{ key: "users", label: "حسابات الشركة", icon: UserCog, badge: counts.users }]
      : []),
    ...(session.canViewAudit
      ? [{ key: "audit", label: "سجل التدقيق", icon: Activity }]
      : []),
  ];

  function copyLoginLink() {
    const url = `${window.location.origin}/c/${company.slug}/login`;
    navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      <header className="bg-navy-800 text-white" style={{ borderBottom: `4px solid ${company.themeColor || "#10B981"}` }}>
        <div className="max-w-6xl mx-auto px-4 py-5">
          {session.isPlatformManager && (
            <Link href="/admin" className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2 w-fit">
              <ArrowRight className="h-3.5 w-3.5" /> العودة للوحة مدير المنصة
            </Link>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <LogoAvatar logoUrl={company.logoUrl} name={company.name} themeColor={company.themeColor} size={54} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-extrabold text-xl">{company.name}</h1>
                  <Badge className="bg-white/15 text-slate-100 text-[11px]">
                    {LEGAL_FORM_LABEL[company.legalForm] || company.legalForm}
                  </Badge>
                  {company.planName && (
                    <Badge className="bg-amber-500/20 text-amber-200 border border-amber-400/30 text-[11px]">
                      {company.planName}
                      {company.planStatus && company.planStatus !== "ACTIVE"
                        ? ` (${PLAN_STATUS_LABEL[company.planStatus] || company.planStatus})`
                        : ""}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  س.ت: <span dir="ltr">{company.crNumber}</span> • المستخدم: <strong>{session.name}</strong>
                  <Badge className="mr-2 bg-emerald-600 text-[11px]">
                    {ROLE_LABEL[session.role] || session.role}
                  </Badge>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {session.userId && (
                <>
                  <button
                    type="button"
                    onClick={() => setSigModalOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-100 border border-emerald-400/30 transition cursor-pointer"
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    {savedSig ? "توقيعي المحفوظ ✓" : "حفظ توقيعي"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPwdMsg(null);
                      setPwdOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 border border-white/20 transition cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    كلمة المرور
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={copyLoginLink}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? "تم النسخ" : "رابط دخول الشركة"}
              </button>
              <LogoutButton />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/10 text-xs">
            <div className="bg-white/5 rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-slate-300">المجموعات</span>
              <strong className="text-base text-emerald-400">{counts.groups}</strong>
            </div>
            <div className="bg-white/5 rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-slate-300">الاجتماعات والجمعيات</span>
              <strong className="text-base text-emerald-400">{assemblies.length}</strong>
            </div>
            <div className="bg-white/5 rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-slate-300">مراسلات غير مقروءة</span>
              <strong className="text-base text-amber-400">{counts.unreadMessages}</strong>
            </div>
            <div className="bg-white/5 rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-slate-300">سجل المساهمين/الشركاء</span>
              <strong className="text-base text-emerald-400">
                {registerShareholders.length} ({formatWeight(registerTotal)})
              </strong>
            </div>
          </div>
        </div>
      </header>

      {/* شريط التبويبات */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
                tab === t.key ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-navy-800"
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`rounded-full text-[10px] px-1.5 py-0.5 leading-none ${
                    "badgeUrgent" in t && t.badgeUrgent ? "bg-red-600 text-white animate-pulse" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-5 space-y-5">
        {session.isGroupSecretary && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-xs font-bold text-amber-900">
            <FolderKanban className="inline h-4 w-4 ml-1" />
            أنت تعمل بحساب «أمين سر المجموعة» — نطاق صلاحيتك مخصص حصراً لشؤون أمانة سر المجموعة المعيّنة لك ({groups.map((g) => g.name).join("، ") || "لا توجد مجموعة معينة"}).
          </div>
        )}

        {pendingAssemblies.length > 0 && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FileSignature className="h-6 w-6 text-amber-600 shrink-0" />
              <div>
                <div className="font-extrabold text-amber-900 text-sm">
                  لديك ({pendingAssemblies.length}) محضر بانتظار توقيعك الإلكتروني!
                </div>
                <div className="text-xs text-amber-800 mt-0.5">
                  يمكنك التوقيع عبر شاشة اللمس، أو مسح QR بالجوال، أو بنقرة واحدة باستخدام توقيعك المحفوظ.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {pendingAssemblies.map((a) => (
                <Link key={a.id} href={`/c/${company.slug}/a/${a.id}?tab=minutes`}>
                  <Button size="sm" variant="emerald">توقيع: {a.title}</Button>
                </Link>
              ))}
            </div>
          </div>
        )}

        {counts.pendingReportsForMe > 0 && tab !== "reports" && (
          <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BookOpenCheck className="h-6 w-6 text-emerald-700 shrink-0" />
              <div>
                <div className="font-extrabold text-emerald-900 text-sm">
                  لديك ({counts.pendingReportsForMe}) تقرير سنوي بانتظار توقيعك كرئيس لإصداره رسمياً!
                </div>
                <div className="text-xs text-emerald-800 mt-0.5">
                  اضغط لمراجعة التوصيات وتوقيع التقرير السنوي وإصداره بنقرة واحدة أو عبر QR الجوال.
                </div>
              </div>
            </div>
            <Button size="sm" variant="emerald" onClick={() => setTab("reports")}>
              فتح التقارير السنوية للتوقيع
            </Button>
          </div>
        )}

        {/* تبويب الاجتماعات */}
        {tab === "meetings" && (
          <div className="space-y-5">
            {(session.canManageMeetings || session.canCreateGroupMeetings) && (
              <AdminAssemblyForm
                companies={[{ id: company.id, name: company.name, slug: company.slug }]}
                fixedCompanyId={company.id}
                groups={groups}
                requireGroup={session.isGroupSecretary}
              />
            )}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="h-5 w-5 text-emerald-600" />
                  {session.isGroupSecretary ? "اجتماعات مجموعتك" : `اجتماعات وجمعيات ${company.name}`}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {assemblies.length === 0 && (
                  <p className="text-sm text-slate-500 py-6 text-center">لا توجد اجتماعات مسجلة بعد.</p>
                )}
                {assemblies.map((a) => (
                  <div
                    key={a.id}
                    className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 bg-white hover:border-emerald-300 transition"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm">{a.title}</span>
                        {a.groupName && <Badge variant="default">{a.groupName}</Badge>}
                        <Badge variant="info">{ASSEMBLY_TYPE_LABEL[a.type] || a.type}</Badge>
                        <Badge variant={a.status === "ACTIVE" ? "success" : "muted"}>
                          {STATUS_LABEL[a.status] || a.status}
                        </Badge>
                        {a.minutesStatus && (
                          <Badge
                            variant={
                              a.minutesStatus === "FINALIZED"
                                ? "success"
                                : a.minutesStatus === "PENDING_SIGNATURES"
                                ? "warning"
                                : "muted"
                            }
                          >
                            المحضر: {STATUS_LABEL[a.minutesStatus] || a.minutesStatus}
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1.5">
                        {formatDateAr(a.scheduledAt)} • {a.shareholdersCount} مشارك • {a.agendaCount} بنود تصويت
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {a.pendingMySignature && (
                        <Link href={`/c/${company.slug}/a/${a.id}?tab=minutes`}>
                          <Button size="sm" variant="emerald">
                            <FileSignature className="h-3.5 w-3.5" /> وقّع المحضر
                          </Button>
                        </Link>
                      )}
                      <Link href={`/c/${company.slug}/a/${a.id}`}>
                        <Button size="sm" variant={a.status === "ACTIVE" ? "emerald" : "default"}>
                          <Video className="h-3.5 w-3.5" />
                          {a.canManageThisMeeting ? "غرفة التحكم وأمانة السر" : "دخول الاجتماع"}
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <a href={`/print/minutes/${a.id}`} target="_blank">
                        <Button size="sm" variant="outline"><Printer className="h-3.5 w-3.5" /> المحضر</Button>
                      </a>
                      {a.canManageThisMeeting && (
                        <AdminAssemblyActions assemblyId={a.id} assemblyTitle={a.title} status={a.status} />
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {/* تبويب المجموعات وأمناء السر الخاصين بها */}
        {tab === "groups" && (
          <GroupsManager companyId={company.id} canManageGroups={session.canManageUsers} />
        )}

        {/* تبويب المراسلات الداخلية المعزولة بين حسابات الشركة */}
        {tab === "messages" && <InternalMessages companyId={company.id} />}

        {/* تبويب المحاضر والتوقيعات */}
        {tab === "minutes" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSignature className="h-5 w-5 text-emerald-600" />
                سجل المحاضر وحالة التوقيعات الإلكترونية
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {minutesList.length === 0 && (
                <p className="text-sm text-slate-500 py-8 text-center">لا توجد محاضر محررة بعد.</p>
              )}
              {minutesList.map((m) => {
                const signed = (m.signatures || []).filter((s: any) => s.status === "SIGNED").length;
                const total = (m.signatures || []).length;
                return (
                  <div key={m.id} className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm">{m.title}</span>
                        {m.referenceNumber && <Badge variant="muted" dir="ltr">{m.referenceNumber}</Badge>}
                        <Badge variant={m.status === "FINALIZED" ? "success" : m.status === "PENDING_SIGNATURES" ? "warning" : "muted"}>
                          {STATUS_LABEL[m.status] || m.status}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        الاجتماع: {m.assembly?.title} • التوقيعات: <strong>{signed} / {total}</strong>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Link href={`/c/${company.slug}/a/${m.assemblyId}?tab=minutes`}>
                        <Button size="sm" variant="emerald">فتح المحضر والتوقيع</Button>
                      </Link>
                      <a href={`/print/minutes/${m.assemblyId}`} target="_blank">
                        <Button size="sm" variant="outline"><Printer className="h-3.5 w-3.5" /> PDF</Button>
                      </a>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* تبويب التقارير السنوية لمجلس الإدارة واللجان المنبثقة */}
        {tab === "reports" && (
          <AnnualReportsManager
            companyId={company.id}
            viewerName={session.name}
            canCreate={session.canManageMeetings || session.canCreateGroupMeetings}
            requireGroup={session.isGroupSecretary}
          />
        )}

        {/* تسمية مجلس الإدارة وجمعية الشركاء */}
        {tab === "governance" && !session.isGroupSecretary && (
          <GovernanceManager
            companyId={company.id}
            canManage={session.canManageMeetings}
            canCreateAccounts={session.canManageUsers}
          />
        )}

        {/* سجل المساهمين/الشركاء */}
        {tab === "register" && !session.isGroupSecretary && (
          <CompanyRegisterManager
            companyId={company.id}
            companySlug={company.slug}
            initialShareholders={registerShareholders}
            canManage={session.canManageMeetings}
          />
        )}

        {/* خزنة المستندات */}
        {tab === "documents" && (
          <DocumentVault
            companyId={company.id}
            canManage={session.canManageMeetings || session.canCreateGroupMeetings}
          />
        )}

        {/* حسابات الشركة */}
        {tab === "users" && session.canManageUsers && (
          <StaffUsersManager
            isManager={session.isPlatformManager}
            currentUserId={session.userId}
            companyId={company.id}
            canCreateCompanyAdmin={session.canCreateCompanyAdmin}
          />
        )}

        {/* سجل التدقيق */}
        {tab === "audit" && session.canViewAudit && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-5 w-5 text-emerald-600" />
                سجل التدقيق والرقابة الخاص بشركة {company.name}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {auditLogs.map((l) => (
                <div key={l.id} className="flex flex-wrap items-start gap-2 text-sm border-b border-slate-100 pb-2.5">
                  <Badge variant="info">{ROLE_LABEL[l.actorRole] || l.actorRole}</Badge>
                  <div className="flex-1 min-w-52">
                    <strong>{l.action}</strong> — <span className="text-slate-600">{l.actorName}</span>
                    {l.details && <div className="text-xs text-slate-500 mt-0.5">{l.details}</div>}
                  </div>
                  <span className="text-xs text-slate-400" dir="ltr">{formatDateAr(l.timestamp)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {/* نافذة إدارة التوقيع المحفوظ في الملف الشخصي (QR الجوال + الشاشة) */}
      <Dialog
        open={sigModalOpen}
        onClose={() => {
          setSigModalOpen(false);
          setProfileQr(null);
        }}
        title="توقيعي الإلكتروني المحفوظ"
      >
        <div className="space-y-4">
          {savedSig ? (
            <div className="space-y-2 text-center">
              <div className="text-xs text-emerald-700 font-bold">
                ✓ توقيعك محفوظ حالياً — عند توقيع أي محضر اضغط «وقّع الآن» ليُضاف مباشرة!
              </div>
              <div className="border-2 border-emerald-200 rounded-xl bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={savedSig} alt="توقيعي المحفوظ" className="max-h-24 mx-auto object-contain" />
              </div>
              <Button variant="destructive" size="sm" disabled={sigBusy} onClick={deleteProfileSig}>
                <Trash2 className="h-4 w-4" /> حذف التوقيع المحفوظ
              </Button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              لم تحفظ توقيعاً بعد — امسح رمز QR بكاميرا جوالك للتوقيع باللمس بسهولة، أو ارسمه مباشرة على الشاشة.
            </p>
          )}

          <div className="border-t border-slate-200 pt-3 space-y-3">
            <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
              <button
                type="button"
                onClick={() => setSigModalTab("QR")}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-extrabold cursor-pointer transition ${
                  sigModalTab === "QR" ? "bg-white shadow text-emerald-700" : "text-slate-500"
                }`}
              >
                <QrCode className="h-4 w-4" /> التوقيع بكاميرا الجوال (QR)
              </button>
              <button
                type="button"
                onClick={() => setSigModalTab("SCREEN")}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-extrabold cursor-pointer transition ${
                  sigModalTab === "SCREEN" ? "bg-white shadow text-emerald-700" : "text-slate-500"
                }`}
              >
                <PenTool className="h-4 w-4" /> الرسم على الشاشة
              </button>
            </div>

            {sigModalTab === "QR" ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center space-y-3">
                {profileQrError && <p className="text-xs font-bold text-red-600">{profileQrError}</p>}
                {profileQr ? (
                  <>
                    <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-navy-800">
                      <Smartphone className="h-4 w-4 text-emerald-600" />
                      امسح الرمز بكاميرا الجوال وارسم توقيعك باللمس
                    </div>
                    <div className="bg-white p-2.5 rounded-2xl border-2 border-emerald-500 inline-block shadow">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={profileQr.qrDataUrl} alt="QR لحفظ التوقيع بالجوال" className="w-48 h-48" />
                    </div>
                    <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-bold">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" /> بانتظار اعتماد التوقيع من جوالك...
                    </div>
                    <div className="flex justify-center gap-2">
                      <a href={profileQr.signUrl} target="_blank" rel="noreferrer">
                        <Button type="button" size="sm" variant="outline">فتح الرابط</Button>
                      </a>
                      <Button type="button" size="sm" variant="outline" disabled={sigBusy} onClick={generateProfileQr}>
                        تحديث الرمز
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button variant="emerald" disabled={sigBusy} onClick={generateProfileQr}>
                    <QrCode className="h-4 w-4" /> {sigBusy ? "جارٍ توليد الرمز..." : "توليد رمز QR للجوال"}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <SignaturePad defaultSignerName={session.name} onChange={setNewSigVal} drawOnly />
                <Button
                  variant="emerald"
                  className="w-full"
                  disabled={sigBusy || !newSigVal?.signatureDataUrl}
                  onClick={saveProfileSig}
                >
                  <PenTool className="h-4 w-4" /> {sigBusy ? "جارٍ الحفظ..." : "حفظ التوقيع في ملفي الخاص"}
                </Button>
              </div>
            )}
          </div>
        </div>
      </Dialog>

      <Dialog open={pwdOpen} onClose={() => setPwdOpen(false)} title="تغيير كلمة المرور">
        <form onSubmit={submitPasswordChange} className="space-y-3">
          {pwdMsg && (
            <div
              className={`rounded-lg p-3 text-xs font-bold ${
                pwdMsg.ok
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-red-50 text-red-700 border border-red-200"
              }`}
            >
              {pwdMsg.text}
            </div>
          )}
          <div>
            <Label>كلمة المرور الحالية</Label>
            <Input
              type="password"
              dir="ltr"
              required
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
            />
          </div>
          <div>
            <Label>كلمة المرور الجديدة (8 أحرف على الأقل)</Label>
            <Input
              type="password"
              dir="ltr"
              required
              minLength={8}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
            />
          </div>
          <div>
            <Label>تأكيد كلمة المرور الجديدة</Label>
            <Input
              type="password"
              dir="ltr"
              required
              minLength={8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
            />
          </div>
          <Button type="submit" variant="emerald" className="w-full" disabled={pwdBusy}>
            <KeyRound className="h-4 w-4" /> {pwdBusy ? "جارٍ التحديث..." : "تحديث كلمة المرور"}
          </Button>
        </form>
      </Dialog>
    </main>
  );
}
