"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { QuorumMeter } from "@/components/quorum-meter";
import SignaturePad, { type SignatureValue } from "@/components/signature-pad";
import { formatWeight } from "@/lib/utils";
import {
  Sparkles,
  RotateCcw,
  ShieldCheck,
  CalendarDays,
  FileSignature,
  BookOpenCheck,
  FolderKanban,
  Mail,
  Users,
  Activity,
  Video,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  Send,
  Check,
  X,
  Plus,
  PenTool,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Crown,
  ArrowRight,
  QrCode,
  Smartphone,
  RefreshCw,
} from "lucide-react";

type DemoRole = "ADMIN" | "CHAIR" | "SHAREHOLDER";

type DemoAgendaItem = {
  id: string;
  orderIndex: number;
  title: string;
  status: "OPEN" | "CLOSED" | "PENDING";
  approveShares: number;
  rejectShares: number;
  abstainShares: number;
  myVote?: "APPROVE" | "REJECT" | "ABSTAIN";
};

type DemoShareholder = {
  id: string;
  name: string;
  nationalId: string;
  email: string;
  sharesCount: number;
  isPresent: boolean;
};

type DemoGroup = {
  id: string;
  name: string;
  type: string;
  secretary: string;
  membersCount: number;
};

type DemoMessage = {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  time: string;
};

type DemoSigner = {
  id: string;
  name: string;
  roleTitle: string;
  signed: boolean;
  signatureDataUrl?: string;
  signedAt?: string;
};

type DemoRecommendation = {
  id: string;
  text: string;
  source: string;
  status: "معتمدة" | "قيد التنفيذ" | "مكتملة";
};

type DemoAudit = {
  id: string;
  actor: string;
  action: string;
  details: string;
  time: string;
};

function makeInitialState() {
  const shareholders: DemoShareholder[] = [
    { id: "s1", name: "عبدالله بن فهد العتيبي (رئيس المجلس)", nationalId: "1012345678", email: "chair@namaa-demo.sa", sharesCount: 35000, isPresent: true },
    { id: "s2", name: "سارة بنت خالد القحطاني", nationalId: "1023456789", email: "sara@namaa-demo.sa", sharesCount: 25000, isPresent: true },
    { id: "s3", name: "شركة أفق للاستثمار", nationalId: "7001122334", email: "invest@ofoq-demo.sa", sharesCount: 20000, isPresent: true },
    { id: "s4", name: "محمد بن ناصر الشمري (مساهم)", nationalId: "1034567890", email: "m.shammari@namaa-demo.sa", sharesCount: 12000, isPresent: false },
    { id: "s5", name: "نورة بنت عبدالعزيز الدوسري", nationalId: "1045678901", email: "noura@namaa-demo.sa", sharesCount: 8000, isPresent: false },
  ];

  const agenda: DemoAgendaItem[] = [
    {
      id: "a1",
      orderIndex: 1,
      title: "التصويت على القوائم المالية للشركة وتقرير مراجع الحسابات للعام المالي المنتهي",
      status: "OPEN",
      approveShares: 60000,
      rejectShares: 0,
      abstainShares: 0,
    },
    {
      id: "a2",
      orderIndex: 2,
      title: "التصويت على توصية مجلس الإدارة بتوزيع أرباح نقدية بواقع 1.50 ريال للسهم",
      status: "OPEN",
      approveShares: 35000,
      rejectShares: 0,
      abstainShares: 25000,
    },
    {
      id: "a3",
      orderIndex: 3,
      title: "التصويت على إبراء ذمة أعضاء مجلس الإدارة عن السنة المالية المنتهية",
      status: "PENDING",
      approveShares: 0,
      rejectShares: 0,
      abstainShares: 0,
    },
  ];

  const groups: DemoGroup[] = [
    { id: "g1", name: "مجلس الإدارة", type: "مجلس إدارة", secretary: "أ. ماجد الحربي (أمين سر المجلس)", membersCount: 7 },
    { id: "g2", name: "جمعية المساهمين", type: "جمعية عامة", secretary: "أ. ريم الشهري (أمين سر الجمعية)", membersCount: 5 },
    { id: "g3", name: "لجنة المراجعة", type: "لجنة منبثقة", secretary: "أ. فيصل السبيعي (أمين سر اللجنة)", membersCount: 3 },
  ];

  const messages: DemoMessage[] = [
    {
      id: "m1",
      from: "أ. ماجد الحربي — أمين سر المجلس",
      to: "مجلس الإدارة",
      subject: "جدول أعمال الاجتماع الرابع ومرفقات القوائم المالية",
      body: "السادة أعضاء مجلس الإدارة، نرفق لكم جدول أعمال الاجتماع والملخص المالي لمراجعتها قبل بدء التصويت الإلكتروني.",
      time: "قبل 20 دقيقة",
    },
    {
      id: "m2",
      from: "المراجع الداخلي",
      to: "لجنة المراجعة",
      subject: "تقرير الالتزام والحوكمة للربع الرابع",
      body: "تم الانتهاء من مراجعة ضوابط الصلاحيات وتوصيات اللجنة السابقة، والتقرير جاهز للاعتماد ضمن التقرير السنوي.",
      time: "قبل ساعتين",
    },
  ];

  const signers: DemoSigner[] = [
    { id: "sg1", name: "عبدالله بن فهد العتيبي", roleTitle: "رئيس مجلس الإدارة", signed: false },
    { id: "sg2", name: "أ. ماجد الحربي", roleTitle: "أمين السر", signed: false },
    { id: "sg3", name: "سارة بنت خالد القحطاني", roleTitle: "عضو مجلس الإدارة / جامع الأصوات", signed: false },
  ];

  const recommendations: DemoRecommendation[] = [
    {
      id: "r1",
      text: "اعتماد خطة التحول الرقمي لأمانة السر وحفظ كافة المحاضر إلكترونياً داخل خزنة الشركة المعزولة.",
      source: "محضر اجتماع مجلس الإدارة رقم (3)",
      status: "مكتملة",
    },
    {
      id: "r2",
      text: "رفع توصية توزيع أرباح نقدية بواقع 1.50 ريال للسهم للجمعية العامة العادية.",
      source: "محضر اجتماع مجلس الإدارة رقم (4)",
      status: "معتمدة",
    },
    {
      id: "r3",
      text: "تحديث ميثاق لجنة المراجعة ومراجعة تقارير المخاطر بشكل ربع سنوي.",
      source: "محضر اجتماع لجنة المراجعة رقم (2)",
      status: "قيد التنفيذ",
    },
  ];

  const chat = [
    { id: "c1", sender: "أ. ماجد الحربي (أمين السر)", text: "مرحباً بالجميع في القاعة التفاعلية — النصاب مكتمل ويمكنكم التصويت على البنود المفتوحة الآن.", time: "14:02" },
    { id: "c2", sender: "عبدالله العتيبي (رئيس المجلس)", text: "شكراً لكم، نبدأ بمناقشة البند الأول الخاص بالقوائم المالية.", time: "14:03" },
  ];

  const audits: DemoAudit[] = [
    { id: "au1", actor: "أ. ماجد الحربي", action: "افتتاح الجمعية", details: "تم تنشيط الجمعية العامة العادية وفتح باب الحضور والتصويت", time: "14:00" },
    { id: "au2", actor: "سارة القحطاني", action: "تسجيل حضور", details: "تسجيل حضور إلكتروني بوزن 25,000 سهم", time: "14:01" },
  ];

  return { shareholders, agenda, groups, messages, signers, recommendations, chat, audits };
}

const ROLE_META: Record<DemoRole, { label: string; person: string; desc: string }> = {
  ADMIN: {
    label: "مدير الشركة / أمين السر",
    person: "أ. ماجد الحربي",
    desc: "إدارة الاجتماعات والمجموعات وفتح/إغلاق التصويت وإعداد المحاضر والتقارير",
  },
  CHAIR: {
    label: "رئيس مجلس الإدارة",
    person: "عبدالله بن فهد العتيبي",
    desc: "التصويت وتوقيع المحاضر واعتماد التقارير السنوية بالتوقيع الإلكتروني",
  },
  SHAREHOLDER: {
    label: "مساهم (حاضر بالجمعية)",
    person: "محمد بن ناصر الشمري",
    desc: "تسجيل الحضور، التصويت المرجّح بالأسهم، حضور الاجتماع الأون لاين والاطلاع على المحضر",
  },
};

export default function DemoPortalClient() {
  const initial = useMemo(() => makeInitialState(), []);
  const [role, setRole] = useState<DemoRole>("ADMIN");
  const [tab, setTab] = useState<string>("meetings");

  const [shareholders, setShareholders] = useState(initial.shareholders);
  const [agenda, setAgenda] = useState(initial.agenda);
  const [groups, setGroups] = useState(initial.groups);
  const [messages, setMessages] = useState(initial.messages);
  const [signers, setSigners] = useState(initial.signers);
  const [recommendations, setRecommendations] = useState(initial.recommendations);
  const [chat, setChat] = useState(initial.chat);
  const [audits, setAudits] = useState(initial.audits);

  // Live meeting simulation controls
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [chatInput, setChatInput] = useState("");

  // Agenda add
  const [newAgendaTitle, setNewAgendaTitle] = useState("");

  // Minutes state
  const [minutesBody, setMinutesBody] = useState(
    "افتُتح اجتماع الجمعية العامة العادية لشركة نماء التقنية المساهمة عن بُعد عبر منصة SGA بحضور النصاب القانوني النظامي، وجرى استعراض بنود جدول الأعمال والتصويت الإلكتروني المرجّح عليها على النحو الموضح أدناه."
  );
  const [savedSig, setSavedSig] = useState<string | null>(null);
  const [sigDraft, setSigDraft] = useState<SignatureValue | null>(null);
  const [activeSignerId, setActiveSignerId] = useState<string | null>(null);
  const [signMode, setSignMode] = useState<"QR" | "SCREEN">("QR");
  const [qrSession, setQrSession] = useState<{ token: string; signUrl: string; qrDataUrl: string } | null>(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  // Annual Report state
  const [reportBody, setReportBody] = useState(
    "تقرير سنوي شامل لأعمال مجلس الإدارة واللجان المنبثقة لعام 2026م — يتضمن ملخص الاجتماعات المنعقدة ومتابعة تنفيذ التوصيات الصادرة عن المحاضر المعتمدة."
  );
  const [reportSigned, setReportSigned] = useState<{ by: string; sigUrl: string; at: string } | null>(null);
  const [newRecText, setNewRecText] = useState("");

  // Group add
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupSec, setNewGroupSec] = useState("");

  // Message send
  const [msgTo, setMsgTo] = useState("مجلس الإدارة");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");

  // Shareholder add
  const [newShName, setNewShName] = useState("");
  const [newShId, setNewShId] = useState("");
  const [newShShares, setNewShShares] = useState("5000");

  // Toast
  const [toast, setToast] = useState<string | null>(null);

  function notify(text: string) {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? null : t)), 3500);
  }

  function addAudit(action: string, details: string) {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setAudits((prev) => [
      {
        id: `au-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        actor: ROLE_META[role].person,
        action,
        details,
        time,
      },
      ...prev,
    ]);
  }

  function resetDemo() {
    const fresh = makeInitialState();
    setShareholders(fresh.shareholders);
    setAgenda(fresh.agenda);
    setGroups(fresh.groups);
    setMessages(fresh.messages);
    setSigners(fresh.signers);
    setRecommendations(fresh.recommendations);
    setChat(fresh.chat);
    setAudits(fresh.audits);
    setSavedSig(null);
    setSigDraft(null);
    setActiveSignerId(null);
    setReportSigned(null);
    setMicOn(false);
    setCamOn(false);
    notify("تمت إعادة ضبط جميع البيانات التجريبية بنجاح");
  }

  // Quorum calculation
  const totalShares = shareholders.reduce((s, x) => s + x.sharesCount, 0);
  const presentShareholders = shareholders.filter((x) => x.isPresent);
  const presentShares = presentShareholders.reduce((s, x) => s + x.sharesCount, 0);
  const quorumPct = totalShares > 0 ? (presentShares / totalShares) * 100 : 0;

  const demoShareholderRecord = shareholders.find((s) => s.id === "s4")!;
  const myVotingShares = role === "SHAREHOLDER" ? demoShareholderRecord.sharesCount : 35000;

  function toggleShareholderPresence(id: string) {
    setShareholders((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isPresent: !s.isPresent } : s))
    );
    const target = shareholders.find((s) => s.id === id);
    if (target) {
      addAudit(
        target.isPresent ? "إلغاء حضور" : "تسجيل حضور إلكتروني",
        `${target.name} (${formatWeight(target.sharesCount)} سهم)`
      );
      notify(`تم تحديث حضور ${target.name} (تجريبي — بدون حفظ)`);
    }
  }

  function castVote(itemId: string, choice: "APPROVE" | "REJECT" | "ABSTAIN") {
    if (role === "SHAREHOLDER" && !demoShareholderRecord.isPresent) {
      setShareholders((prev) => prev.map((s) => (s.id === "s4" ? { ...s, isPresent: true } : s)));
    }
    setAgenda((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.status !== "OPEN") return item;
        // Remove previous demo vote if switching
        let { approveShares, rejectShares, abstainShares } = item;
        if (item.myVote === "APPROVE") approveShares = Math.max(0, approveShares - myVotingShares);
        if (item.myVote === "REJECT") rejectShares = Math.max(0, rejectShares - myVotingShares);
        if (item.myVote === "ABSTAIN") abstainShares = Math.max(0, abstainShares - myVotingShares);
        if (choice === "APPROVE") approveShares += myVotingShares;
        if (choice === "REJECT") rejectShares += myVotingShares;
        if (choice === "ABSTAIN") abstainShares += myVotingShares;
        return { ...item, approveShares, rejectShares, abstainShares, myVote: choice };
      })
    );
    const label = choice === "APPROVE" ? "موافق" : choice === "REJECT" ? "غير موافق" : "متحفظ";
    addAudit("تصويت إلكتروني", `صوّت بـ «${label}» بوزن ${formatWeight(myVotingShares)} سهم`);
    notify(`تم احتساب صوتك (${label}) فورياً في النتائج (تجريبي — لا يُحفظ)`);
  }

  function toggleAgendaStatus(itemId: string) {
    setAgenda((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const next = item.status === "OPEN" ? "CLOSED" : "OPEN";
        addAudit(next === "OPEN" ? "فتح التصويت" : "إغلاق التصويت", item.title);
        return { ...item, status: next };
      })
    );
  }

  function addAgendaItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newAgendaTitle.trim()) return;
    const item: DemoAgendaItem = {
      id: `a-${Date.now()}`,
      orderIndex: agenda.length + 1,
      title: newAgendaTitle.trim(),
      status: "OPEN",
      approveShares: 0,
      rejectShares: 0,
      abstainShares: 0,
    };
    setAgenda((prev) => [...prev, item]);
    setNewAgendaTitle("");
    addAudit("إضافة بند تصويت", item.title);
    notify("تمت إضافة البند الجديد وفتحه للتصويت (تجريبي)");
  }

  function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setChat((prev) => [
      ...prev,
      { id: `c-${Date.now()}`, sender: `${ROLE_META[role].person}`, text: chatInput.trim(), time },
    ]);
    setChatInput("");
  }

  function regenerateMinutesFromVotes() {
    const lines = agenda.map((item) => {
      const tot = item.approveShares + item.rejectShares + item.abstainShares;
      const pct = tot > 0 ? ((item.approveShares / tot) * 100).toFixed(1) : "0.0";
      return `• البند (${item.orderIndex}): ${item.title} — نسبة الموافقة: ${pct}% (${formatWeight(item.approveShares)} سهم موافق).`;
    });
    setMinutesBody(
      `محضر اجتماع الجمعية العامة العادية — شركة نماء التقنية المساهمة\n` +
        `نسبة النصاب القانوني الحاضر: ${quorumPct.toFixed(1)}% (${presentShareholders.length} مساهمين بإجمالي ${formatWeight(presentShares)} سهم).\n\n` +
        `نتائج التصويت الإلكتروني:\n${lines.join("\n")}\n\n` +
        `وبناءً عليه، اعتمدت الجمعية القرارات أعلاه وأوصت بتنفيذها وتوثيقها إلكترونياً.`
    );
    addAudit("توليد محضر الاجتماع", "تم تحديث نص المحضر تلقائياً من نتائج التصويت الحالية");
    notify("تم توليد المحضر تلقائياً من نتائج التصويت");
  }

  function applySignatureToSigner(signerId: string, sigUrl: string, saveToProfile: boolean) {
    if (saveToProfile) setSavedSig(sigUrl);
    if (signerId === "__PROFILE__") {
      addAudit("حفظ التوقيع الإلكتروني (تجريبي)", "تم حفظ التوقيع مؤقتاً في جلسة التجربة");
      setActiveSignerId(null);
      setSigDraft(null);
      setQrSession(null);
      notify("تم حفظ توقيعك مؤقتاً في جلسة التجربة — يمكنك التوقيع بنقرة واحدة الآن!");
      return;
    }
    if (signerId === "__REPORT__") {
      setReportSigned({
        by: "عبدالله بن فهد العتيبي (رئيس المجلس)",
        sigUrl,
        at: new Date().toLocaleDateString("ar-SA"),
      });
      addAudit("توقيع وإصدار التقرير السنوي", "تم اعتماد التقرير السنوي بالتوقيع الإلكتروني");
      setActiveSignerId(null);
      setSigDraft(null);
      setQrSession(null);
      notify("تم توقيع وإصدار التقرير السنوي بنجاح (تجريبي — بدون حفظ)");
      return;
    }
    const now = new Date();
    const signedAt = `${now.toLocaleDateString("ar-SA")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    setSigners((prev) =>
      prev.map((s) =>
        s.id === signerId ? { ...s, signed: true, signatureDataUrl: sigUrl, signedAt } : s
      )
    );
    const target = signers.find((s) => s.id === signerId);
    addAudit("توقيع إلكتروني على المحضر", `تم توقيع ${target?.name || "الطرف"} إلكترونياً`);
    setActiveSignerId(null);
    setSigDraft(null);
    setQrSession(null);
    notify("تم اعتماد التوقيع الإلكتروني في المحضر بنجاح (تجريبي — بدون حفظ)");
  }

  const startDemoQr = useCallback(
    async (targetId: string) => {
      setQrBusy(true);
      setQrError(null);
      setQrSession(null);
      try {
        const signerObj = signers.find((s) => s.id === targetId);
        const payload =
          targetId === "__REPORT__"
            ? {
                signerName: "عبدالله بن فهد العتيبي",
                roleTitle: "رئيس مجلس الإدارة",
                docTitle: "التقرير السنوي لمجلس الإدارة 2026م (تجريبي)",
              }
            : targetId === "__PROFILE__"
            ? {
                signerName: ROLE_META[role].person,
                roleTitle: ROLE_META[role].label,
                docTitle: "حفظ التوقيع الإلكتروني للتجربة",
              }
            : {
                signerName: signerObj?.name || ROLE_META[role].person,
                roleTitle: signerObj?.roleTitle || "طرف موقّع",
                docTitle: "محضر اجتماع الجمعية العامة العادية (تجريبي)",
              };
        const res = await fetch("/api/demo/sign-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (res.ok) {
          setQrSession({ token: data.token, signUrl: data.signUrl, qrDataUrl: data.qrDataUrl });
        } else {
          setQrError(data.error || "تعذر توليد رمز QR");
        }
      } catch {
        setQrError("تعذر الاتصال بالخادم لتوليد رمز QR");
      } finally {
        setQrBusy(false);
      }
    },
    [role, signers]
  );

  // توليد QR تلقائياً عند فتح نافذة التوقيع بوضع الجوال
  useEffect(() => {
    if (activeSignerId && signMode === "QR") {
      startDemoQr(activeSignerId);
    }
  }, [activeSignerId, signMode, startDemoQr]);

  // استطلاع حالة التوقيع من الجوال كل ثانيتين
  useEffect(() => {
    if (!activeSignerId || signMode !== "QR" || !qrSession?.token) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/demo/sign-session/${qrSession.token}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "COMPLETED" && data.signatureDataUrl) {
          clearInterval(timer);
          applySignatureToSigner(activeSignerId, data.signatureDataUrl, data.saveForDemo !== false);
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSignerId, signMode, qrSession?.token]);

  const allSigned = signers.every((s) => s.signed);

  function addGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setGroups((prev) => [
      ...prev,
      {
        id: `g-${Date.now()}`,
        name: newGroupName.trim(),
        type: "لجنة / مجموعة مخصصة",
        secretary: newGroupSec.trim() || "أمين سر معيّن",
        membersCount: 4,
      },
    ]);
    addAudit("إنشاء مجموعة جديدة", `${newGroupName.trim()} — أمين السر: ${newGroupSec.trim() || "افتراضي"}`);
    setNewGroupName("");
    setNewGroupSec("");
    notify("تمت إضافة المجموعة وأمين سرها (تجريبي)");
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!msgSubject.trim() || !msgBody.trim()) return;
    setMessages((prev) => [
      {
        id: `m-${Date.now()}`,
        from: `${ROLE_META[role].person} (${ROLE_META[role].label})`,
        to: msgTo,
        subject: msgSubject.trim(),
        body: msgBody.trim(),
        time: "الآن",
      },
      ...prev,
    ]);
    addAudit("إرسال مراسلة داخلية", `إلى: ${msgTo} — الموضوع: ${msgSubject.trim()}`);
    setMsgSubject("");
    setMsgBody("");
    notify("تم إرسال المراسلة الداخلية بنجاح (تجريبي)");
  }

  function addShareholder(e: React.FormEvent) {
    e.preventDefault();
    if (!newShName.trim() || !newShId.trim()) return;
    const count = Math.max(1, Number(newShShares) || 1000);
    setShareholders((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}`,
        name: newShName.trim(),
        nationalId: newShId.trim(),
        email: "demo.user@namaa-demo.sa",
        sharesCount: count,
        isPresent: true,
      },
    ]);
    addAudit("إضافة مساهم للسجل", `${newShName.trim()} (${formatWeight(count)} سهم)`);
    setNewShName("");
    setNewShId("");
    setNewShShares("5000");
    notify("تمت إضافة المساهم واحتساب نصابه فورياً (تجريبي)");
  }

  const TABS = [
    { key: "meetings", label: "الاجتماع والتصويت والأون لاين", icon: CalendarDays },
    { key: "minutes", label: "المحضر والتوقيع الإلكتروني", icon: FileSignature },
    { key: "reports", label: "التقارير السنوية", icon: BookOpenCheck },
    { key: "groups", label: "المجموعات وأمناء السر", icon: FolderKanban },
    { key: "messages", label: "المراسلات الداخلية", icon: Mail },
    { key: "shareholders", label: "سجل المساهمين", icon: Users },
    { key: "audit", label: "سجل التدقيق", icon: Activity },
  ];

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      {/* شريط التنبيه الدائم للحساب التجريبي المعزول بدون حفظ */}
      <div className="bg-amber-500 text-navy-900 px-4 py-2.5 text-xs md:text-sm font-bold shadow-sm no-print">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              وضع الحساب التجريبي التفاعلي (Sandbox) — جرّب جميع الميزات بحرية؛ <strong>لا يتم حفظ أي تعديلات في قاعدة البيانات أبداً</strong> وتُصفّر البيانات فور إغلاق الصفحة.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetDemo}
              className="inline-flex items-center gap-1 bg-white/90 hover:bg-white text-slate-900 px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> إعادة ضبط التجربة
            </button>
            <Link
              href="/#plans"
              className="inline-flex items-center gap-1 bg-navy-800 hover:bg-slate-900 text-white px-3 py-1 rounded-md text-xs font-extrabold"
            >
              <Crown className="h-3.5 w-3.5 text-amber-400" /> باقات الشركات
            </Link>
          </div>
        </div>
      </div>

      {/* ترويسة بوابة الشركة التجريبية */}
      <header className="bg-navy-800 text-white border-b-4 border-emerald-500 no-print">
        <div className="max-w-6xl mx-auto px-4 py-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center font-extrabold text-xl shadow">
                ن
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-extrabold text-lg md:text-xl">شركة نماء التقنية المساهمة</h1>
                  <Badge className="bg-amber-500/20 text-amber-200 border border-amber-400/40 text-[11px]">
                    <Sparkles className="h-3 w-3 ml-1" /> حساب تجريبي (بدون حفظ)
                  </Badge>
                  <Badge className="bg-emerald-600/30 text-emerald-200 text-[11px]">باقة الأعمال</Badge>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  س.ت: <span dir="ltr">1010998877</span> • المستخدم الحالي:{" "}
                  <strong>{ROLE_META[role].person}</strong> ({ROLE_META[role].label})
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSignMode("QR");
                  setActiveSignerId("__PROFILE__");
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-100 border border-emerald-400/30 cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5" />
                {savedSig ? "توقيعي التجريبي ✓" : "جرّب التوقيع بالجوال (QR)"}
              </button>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100"
              >
                <ArrowRight className="h-3.5 w-3.5" /> العودة للرئيسية
              </Link>
            </div>
          </div>

          {/* مبدّل الأدوار لتجربة المنصة من كل زاوية */}
          <div className="bg-white/5 border border-white/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">
              <strong className="text-white">جرّب المنصة بدور مختلف:</strong> {ROLE_META[role].desc}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["ADMIN", "CHAIR", "SHAREHOLDER"] as DemoRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRole(r);
                    notify(`تم التبديل إلى دور: ${ROLE_META[r].label}`);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    role === r
                      ? "bg-emerald-600 text-white shadow"
                      : "bg-white/10 text-slate-200 hover:bg-white/20"
                  }`}
                >
                  {ROLE_META[r].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* شريط التبويبات */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-6xl mx-auto px-4 flex gap-1 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-xs md:text-sm font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
                tab === t.key
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-navy-800"
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-5 space-y-5">
        {toast && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl p-3 text-sm font-bold flex items-center gap-2 shadow-sm no-print">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            {toast}
          </div>
        )}

        {/* 1) تبويب الاجتماعات والتصويت والأون لاين */}
        {tab === "meetings" && (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-2 gap-5">
              <QuorumMeter
                totalShares={totalShares}
                presentOriginal={presentShares}
                proxyShares={0}
                presentTotal={presentShares}
                percentage={quorumPct}
                met={quorumPct >= 50}
                threshold={50}
              />

              {/* قاعة الاجتماع الأون لاين التفاعلية (محاكاة آمنة) */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Video className="h-5 w-5 text-emerald-600" />
                      قاعة الاجتماع الأون لاين (معاينة تفاعلية)
                    </CardTitle>
                    <Badge variant="success">متصل • {presentShareholders.length} مشاركين</Badge>
                  </div>
                  <CardDescription>
                    في الاشتراك الفعلي تعمل الغرفة بالصوت والصورة المباشرة ومشاركة الشاشة داخل المنصة عبر WebRTC
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { name: "عبدالله العتيبي", tag: "رئيس المجلس", active: true },
                      { name: "أ. ماجد الحربي", tag: "أمين السر", active: false },
                      { name: ROLE_META[role].person, tag: camOn ? "كاميرا مفعلة" : "أنت", active: micOn },
                    ].map((tile) => (
                      <div
                        key={tile.name}
                        className={`rounded-xl p-3 text-center bg-slate-900 text-white border-2 ${
                          tile.active ? "border-emerald-500" : "border-slate-700"
                        }`}
                      >
                        <div className="w-10 h-10 mx-auto rounded-full bg-emerald-600/30 border border-emerald-400/50 flex items-center justify-center font-bold text-sm mb-1.5">
                          {tile.name.charAt(0)}
                        </div>
                        <div className="text-[11px] font-bold truncate">{tile.name}</div>
                        <div className="text-[10px] text-emerald-300">{tile.tag}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 justify-center">
                    <Button
                      size="sm"
                      variant={micOn ? "emerald" : "outline"}
                      onClick={() => setMicOn((v) => !v)}
                    >
                      {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                      {micOn ? "المايك يعمل" : "فتح المايك"}
                    </Button>
                    <Button
                      size="sm"
                      variant={camOn ? "emerald" : "outline"}
                      onClick={() => setCamOn((v) => !v)}
                    >
                      {camOn ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
                      {camOn ? "الكاميرا تعمل" : "فتح الكاميرا"}
                    </Button>
                    {role === "SHAREHOLDER" && (
                      <Button
                        size="sm"
                        variant={demoShareholderRecord.isPresent ? "secondary" : "emerald"}
                        onClick={() => toggleShareholderPresence("s4")}
                      >
                        {demoShareholderRecord.isPresent ? "مسجل حضورك ✓" : "تسجيل حضوري"}
                      </Button>
                    )}
                  </div>

                  {/* الدردشة اللحظية التجريبية */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
                    <div className="max-h-28 overflow-y-auto space-y-1.5 text-xs">
                      {chat.map((c) => (
                        <div key={c.id} className="bg-white rounded-lg p-2 border border-slate-100">
                          <div className="flex justify-between text-[10px] text-slate-400">
                            <strong className="text-navy-800">{c.sender}</strong>
                            <span>{c.time}</span>
                          </div>
                          <p className="text-slate-700 mt-0.5">{c.text}</p>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={sendChat} className="flex gap-1.5">
                      <Input
                        placeholder="جرّب كتابة رسالة في دردشة الاجتماع..."
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                      />
                      <Button size="sm" type="submit" variant="emerald">
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* بنود التصويت */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">بنود جدول الأعمال والتصويت الإلكتروني المرجّح</CardTitle>
                <CardDescription>
                  جرّب التصويت على البنود المفتوحة وشاهد النسب والأصوات تتحدث لحظياً (وزن صوتك الحالي: {formatWeight(myVotingShares)} سهم)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {agenda.map((item) => {
                  const tot = item.approveShares + item.rejectShares + item.abstainShares;
                  const approvePct = tot > 0 ? (item.approveShares / tot) * 100 : 0;
                  const rejectPct = tot > 0 ? (item.rejectShares / tot) * 100 : 0;
                  return (
                    <div key={item.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-xs text-slate-400">البند {item.orderIndex}</div>
                          <div className="font-bold text-sm text-navy-800">{item.title}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={item.status === "OPEN" ? "success" : item.status === "CLOSED" ? "muted" : "warning"}>
                            {item.status === "OPEN" ? "مفتوح للتصويت" : item.status === "CLOSED" ? "مغلق" : "بانتظار الفتح"}
                          </Badge>
                          {role === "ADMIN" && (
                            <Button size="sm" variant="outline" onClick={() => toggleAgendaStatus(item.id)}>
                              {item.status === "OPEN" ? "إغلاق التصويت" : "فتح التصويت"}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* شريط النتائج */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-slate-600">
                          <span className="text-emerald-700 font-bold">موافق: {approvePct.toFixed(1)}% ({formatWeight(item.approveShares)})</span>
                          <span className="text-red-600">غير موافق: {rejectPct.toFixed(1)}% ({formatWeight(item.rejectShares)})</span>
                          <span className="text-slate-500">متحفظ: {formatWeight(item.abstainShares)}</span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                          <div className="bg-emerald-500 transition-all" style={{ width: `${approvePct}%` }} />
                          <div className="bg-red-500 transition-all" style={{ width: `${rejectPct}%` }} />
                        </div>
                      </div>

                      {item.status === "OPEN" && (
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <Button
                            size="sm"
                            variant={item.myVote === "APPROVE" ? "emerald" : "outline"}
                            onClick={() => castVote(item.id, "APPROVE")}
                          >
                            <Check className="h-4 w-4" /> موافق {item.myVote === "APPROVE" ? "✓" : ""}
                          </Button>
                          <Button
                            size="sm"
                            variant={item.myVote === "REJECT" ? "destructive" : "outline"}
                            onClick={() => castVote(item.id, "REJECT")}
                          >
                            <X className="h-4 w-4" /> غير موافق {item.myVote === "REJECT" ? "✓" : ""}
                          </Button>
                          <Button
                            size="sm"
                            variant={item.myVote === "ABSTAIN" ? "secondary" : "outline"}
                            onClick={() => castVote(item.id, "ABSTAIN")}
                          >
                            متحفظ {item.myVote === "ABSTAIN" ? "✓" : ""}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {role === "ADMIN" && (
                  <form onSubmit={addAgendaItem} className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    <Input
                      className="flex-1 min-w-60"
                      placeholder="جرّب إضافة بند تصويت جديد لجدول الأعمال..."
                      value={newAgendaTitle}
                      onChange={(e) => setNewAgendaTitle(e.target.value)}
                    />
                    <Button type="submit" variant="emerald">
                      <Plus className="h-4 w-4" /> إضافة بند
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* 2) تبويب المحاضر والتوقيع الإلكتروني */}
        {tab === "minutes" && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FileSignature className="h-5 w-5 text-emerald-600" />
                      محضر اجتماع الجمعية العامة والتوقيعات الإلكترونية
                    </CardTitle>
                    <CardDescription>
                      جرّب توليد المحضر تلقائياً من نتائج التصويت ثم التوقيع عليه إلكترونياً ومعاينة النسخة الرسمية للطباعة
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={regenerateMinutesFromVotes}>
                      توليد المحضر من نتائج التصويت
                    </Button>
                    <Button size="sm" variant="emerald" onClick={() => setPrintPreviewOpen(true)}>
                      <Printer className="h-4 w-4" /> معاينة المحضر الرسمي (PDF)
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>نص المحضر (قابل للتحرير قبل الاعتماد)</Label>
                  <textarea
                    rows={6}
                    value={minutesBody}
                    onChange={(e) => setMinutesBody(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-7 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* أطراف التوقيع */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-navy-800">أطراف التوقيع على المحضر</h3>
                    <Badge variant={allSigned ? "success" : "warning"}>
                      {allSigned ? "معتمد وموقّع بالكامل ✓" : `موقّع ${signers.filter((s) => s.signed).length} من ${signers.length}`}
                    </Badge>
                  </div>
                  <div className="grid md:grid-cols-3 gap-3">
                    {signers.map((s) => (
                      <div key={s.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2">
                        <div className="font-bold text-sm text-navy-800">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.roleTitle}</div>
                        {s.signed && s.signatureDataUrl ? (
                          <div className="bg-white border border-emerald-200 rounded-lg p-2 text-center space-y-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={s.signatureDataUrl} alt="توقيع إلكتروني" className="h-16 mx-auto object-contain" />
                            <div className="text-[10px] text-emerald-700 font-bold">موقّع إلكترونياً • {s.signedAt}</div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5 pt-1">
                            {savedSig && (
                              <Button
                                size="sm"
                                variant="emerald"
                                onClick={() => applySignatureToSigner(s.id, savedSig, false)}
                              >
                                <PenTool className="h-3.5 w-3.5" /> وقّع بتوقيعك المحفوظ فوراً
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSignMode("QR");
                                setActiveSignerId(s.id);
                              }}
                            >
                              <QrCode className="h-3.5 w-3.5" /> وقّع بالجوال (QR) أو الشاشة
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* 3) تبويب التقارير السنوية */}
        {tab === "reports" && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <BookOpenCheck className="h-5 w-5 text-emerald-600" />
                    التقرير السنوي لمجلس الإدارة واللجان المنبثقة (2026م)
                  </CardTitle>
                  <CardDescription>
                    يُسحب تلقائياً من توصيات المحاضر ويمكن تعديله واعتماده بتوقيع رئيس المجلس / اللجنة
                  </CardDescription>
                </div>
                <Badge variant={reportSigned ? "success" : "warning"}>
                  {reportSigned ? "مُصدر وموقّع رسمياً ✓" : "مسودة قيد المراجعة"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>ملخص التقرير السنوي</Label>
                <textarea
                  rows={3}
                  value={reportBody}
                  onChange={(e) => setReportBody(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-7"
                />
              </div>

              <div className="space-y-2">
                <Label>التوصيات المسحوبة من المحاضر (قابلة للتعديل قبل الإصدار)</Label>
                {recommendations.map((r) => (
                  <div key={r.id} className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-60">
                      <div className="text-sm font-semibold text-navy-800">{r.text}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">المصدر: {r.source}</div>
                    </div>
                    <Select
                      value={r.status}
                      onChange={(e) =>
                        setRecommendations((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, status: e.target.value as any } : x))
                        )
                      }
                      className="w-36"
                    >
                      <option value="معتمدة">معتمدة</option>
                      <option value="قيد التنفيذ">قيد التنفيذ</option>
                      <option value="مكتملة">مكتملة</option>
                    </Select>
                  </div>
                ))}

                <div className="flex gap-2 pt-1">
                  <Input
                    placeholder="إضافة توصية جديدة للتقرير السنوي..."
                    value={newRecText}
                    onChange={(e) => setNewRecText(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!newRecText.trim()) return;
                      setRecommendations((prev) => [
                        ...prev,
                        { id: `r-${Date.now()}`, text: newRecText.trim(), source: "إضافة يدوية في التقرير", status: "معتمدة" },
                      ]);
                      setNewRecText("");
                      addAudit("إضافة توصية للتقرير السنوي", newRecText.trim());
                    }}
                  >
                    <Plus className="h-4 w-4" /> إضافة
                  </Button>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4">
                {reportSigned ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-emerald-900 text-sm">تم اعتماد التقرير السنوي وإصداره رسمياً</div>
                      <div className="text-xs text-emerald-700 mt-0.5">
                        وقّعه: {reportSigned.by} • {reportSigned.at}
                      </div>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={reportSigned.sigUrl} alt="توقيع الرئيس" className="h-14 bg-white p-1.5 rounded-lg border border-emerald-200" />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4">
                    <div className="text-xs text-amber-900 font-semibold">
                      يلزم توقيع رئيس مجلس الإدارة أو رئيس اللجنة لإصدار التقرير السنوي نهائياً
                    </div>
                    <Button
                      variant="emerald"
                      onClick={() => {
                        if (savedSig) {
                          setReportSigned({
                            by: "عبدالله بن فهد العتيبي (رئيس المجلس)",
                            sigUrl: savedSig,
                            at: new Date().toLocaleDateString("ar-SA"),
                          });
                          addAudit("اعتماد وتوقيع التقرير السنوي", "تم توقيع التقرير السنوي وإصداره");
                          notify("تم اعتماد التقرير السنوي بتوقيعك المحفوظ!");
                        } else {
                          setSignMode("QR");
                          setActiveSignerId("__REPORT__");
                        }
                      }}
                    >
                      <PenTool className="h-4 w-4" /> توقيع وإصدار التقرير السنوي
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* 4) تبويب المجموعات وأمناء السر */}
        {tab === "groups" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderKanban className="h-5 w-5 text-emerald-600" />
                المجموعات واللجان وأمناء السر المستقلين
              </CardTitle>
              <CardDescription>
                لكل مجموعة أمين سر مستقل يعمل على اجتماعات ومستندات ومراسلات مجموعته فقط دون تداخل
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid md:grid-cols-3 gap-4">
                {groups.map((g) => (
                  <div key={g.id} className="border border-slate-200 rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-extrabold text-navy-800">{g.name}</div>
                      <Badge variant="muted">{g.type}</Badge>
                    </div>
                    <div className="text-xs text-emerald-700 font-semibold">{g.secretary}</div>
                    <div className="text-xs text-slate-500">عدد الأعضاء: {g.membersCount}</div>
                  </div>
                ))}
              </div>
              <form onSubmit={addGroup} className="grid md:grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                <Input
                  placeholder="اسم المجموعة / اللجنة (مثل: لجنة الترشيحات)"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
                <Input
                  placeholder="اسم أمين سر المجموعة (اختياري)"
                  value={newGroupSec}
                  onChange={(e) => setNewGroupSec(e.target.value)}
                />
                <Button type="submit" variant="emerald">
                  <Plus className="h-4 w-4" /> إنشاء مجموعة جديدة
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* 5) تبويب المراسلات الداخلية */}
        {tab === "messages" && (
          <div className="grid lg:grid-cols-5 gap-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">إرسال مراسلة داخلية معزولة</CardTitle>
                <CardDescription>تصل فقط لحسابات داخل نفس الشركة</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={sendMessage} className="space-y-3">
                  <div>
                    <Label>إلى</Label>
                    <Select value={msgTo} onChange={(e) => setMsgTo(e.target.value)}>
                      {groups.map((g) => (
                        <option key={g.id} value={g.name}>{g.name}</option>
                      ))}
                      <option value="جميع مستخدمي الشركة">جميع مستخدمي الشركة</option>
                    </Select>
                  </div>
                  <div>
                    <Label>الموضوع</Label>
                    <Input
                      required
                      placeholder="موضوع المراسلة"
                      value={msgSubject}
                      onChange={(e) => setMsgSubject(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>نص الرسالة</Label>
                    <textarea
                      required
                      rows={4}
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
                      placeholder="اكتب رسالتك هنا..."
                    />
                  </div>
                  <Button type="submit" variant="emerald" className="w-full">
                    <Send className="h-4 w-4" /> إرسال المراسلة
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle className="text-base">صندوق المراسلات ({messages.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {messages.map((m) => (
                  <div key={m.id} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <strong className="text-navy-800">{m.subject}</strong>
                      <span className="text-slate-400">{m.time}</span>
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold">
                      من: {m.from} ← إلى: {m.to}
                    </div>
                    <p className="text-xs text-slate-600 leading-6 pt-1">{m.body}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {/* 6) تبويب سجل المساهمين */}
        {tab === "shareholders" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                سجل المساهمين ({shareholders.length}) — إجمالي {formatWeight(totalShares)} سهم
              </CardTitle>
              <CardDescription>جرّب إضافة مساهم أو تبديل حالة حضوره وشاهد النصاب يتحدث تلقائياً</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="p-2.5">الاسم</th>
                      <th className="p-2.5">الهوية</th>
                      <th className="p-2.5">الأسهم</th>
                      <th className="p-2.5">النسبة</th>
                      <th className="p-2.5">الحضور</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shareholders.map((s) => (
                      <tr key={s.id}>
                        <td className="p-2.5 font-semibold">{s.name}</td>
                        <td className="p-2.5" dir="ltr">{s.nationalId}</td>
                        <td className="p-2.5" dir="ltr">{formatWeight(s.sharesCount)}</td>
                        <td className="p-2.5 text-emerald-700 font-bold" dir="ltr">
                          {((s.sharesCount / totalShares) * 100).toFixed(1)}%
                        </td>
                        <td className="p-2.5">
                          <Button
                            size="sm"
                            variant={s.isPresent ? "emerald" : "outline"}
                            onClick={() => toggleShareholderPresence(s.id)}
                          >
                            {s.isPresent ? "حاضر ✓" : "تسجيل حضور"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form onSubmit={addShareholder} className="grid md:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
                <Input placeholder="اسم المساهم الجديد" value={newShName} onChange={(e) => setNewShName(e.target.value)} />
                <Input placeholder="رقم الهوية (10 أرقام)" dir="ltr" value={newShId} onChange={(e) => setNewShId(e.target.value)} />
                <Input type="number" min={1} dir="ltr" placeholder="عدد الأسهم" value={newShShares} onChange={(e) => setNewShShares(e.target.value)} />
                <Button type="submit" variant="emerald">
                  <Plus className="h-4 w-4" /> إضافة مساهم
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* 7) تبويب سجل التدقيق */}
        {tab === "audit" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-5 w-5 text-emerald-600" />
                سجل التدقيق الحي (جلسة التجربة فقط — لا يُحفظ)
              </CardTitle>
              <CardDescription>كل إجراء قمت به في هذه التجربة موثّق هنا بالوقت والمستخدم</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {audits.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border border-slate-100 rounded-lg p-3 bg-slate-50 text-xs">
                  <div>
                    <Badge variant="success" className="ml-2 text-[10px]">{a.action}</Badge>
                    <strong className="text-navy-800">{a.actor}</strong> — <span className="text-slate-600">{a.details}</span>
                  </div>
                  <span className="text-slate-400" dir="ltr">{a.time}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {/* نافذة التوقيع الإلكتروني (QR حقيقي عبر الجوال + الرسم على الشاشة — بدون أي حفظ) */}
      <Dialog
        open={!!activeSignerId}
        onClose={() => {
          setActiveSignerId(null);
          setSigDraft(null);
          setQrSession(null);
        }}
        title="التوقيع الإلكتروني التفاعلي (تجربة حية بدون حفظ)"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setSignMode("QR")}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-extrabold cursor-pointer transition ${
                signMode === "QR" ? "bg-white shadow text-emerald-700" : "text-slate-500"
              }`}
            >
              <QrCode className="h-4 w-4" /> التوقيع بكاميرا الجوال (QR)
            </button>
            <button
              type="button"
              onClick={() => setSignMode("SCREEN")}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-extrabold cursor-pointer transition ${
                signMode === "SCREEN" ? "bg-white shadow text-emerald-700" : "text-slate-500"
              }`}
            >
              <PenTool className="h-4 w-4" /> الرسم على الشاشة
            </button>
          </div>

          {signMode === "QR" ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center space-y-3">
              {qrError && <p className="text-xs font-bold text-red-600">{qrError}</p>}
              {qrSession ? (
                <>
                  <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-navy-800">
                    <Smartphone className="h-4 w-4 text-emerald-600" />
                    امسح الرمز بكاميرا جوالك ووقّع بإصبعك ليظهر هنا فوراً
                  </div>
                  <div className="bg-white p-2.5 rounded-2xl border-2 border-emerald-500 inline-block shadow">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrSession.qrDataUrl} alt="QR للتوقيع بالجوال" className="w-48 h-48" />
                  </div>
                  <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-bold">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> بانتظار اعتماد التوقيع من جوالك...
                  </div>
                  <p className="text-[11px] text-slate-500">
                    توقيع تجريبي في الذاكرة فقط — لا يُحفظ في قاعدة البيانات أبداً.
                  </p>
                  <div className="flex justify-center gap-2">
                    <a href={qrSession.signUrl} target="_blank" rel="noreferrer">
                      <Button type="button" size="sm" variant="outline">فتح رابط التوقيع</Button>
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={qrBusy}
                      onClick={() => activeSignerId && startDemoQr(activeSignerId)}
                    >
                      تحديث الرمز
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-6 text-xs text-slate-500">
                  {qrBusy ? "جارٍ توليد رمز QR للجوال..." : "اضغط تحديث لتوليد الرمز"}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <SignaturePad defaultSignerName={ROLE_META[role].person} onChange={setSigDraft} drawOnly />
              <Button
                variant="emerald"
                className="w-full"
                disabled={!sigDraft?.signatureDataUrl}
                onClick={() => {
                  if (!sigDraft?.signatureDataUrl || !activeSignerId) return;
                  applySignatureToSigner(activeSignerId, sigDraft.signatureDataUrl, true);
                }}
              >
                <PenTool className="h-4 w-4" /> اعتماد التوقيع وحفظه مؤقتاً للتجربة
              </Button>
            </div>
          )}
        </div>
      </Dialog>

      {/* نافذة معاينة المحضر الرسمي */}
      <Dialog open={printPreviewOpen} onClose={() => setPrintPreviewOpen(false)} title="معاينة المحضر الرسمي (نموذج طباعة PDF)">
        <div className="space-y-4 text-sm">
          <div className="border-b pb-3 text-center">
            <div className="font-extrabold text-base text-navy-800">شركة نماء التقنية المساهمة (نسخة تجريبية)</div>
            <div className="text-xs text-slate-500">محضر اجتماع الجمعية العامة العادية — س.ت: 1010998877</div>
          </div>
          <div className="whitespace-pre-line text-xs leading-7 text-slate-700 bg-slate-50 p-3 rounded-lg border">
            {minutesBody}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2">
            {signers.map((s) => (
              <div key={s.id} className="border rounded-lg p-2 text-center">
                <div className="text-[11px] font-bold">{s.roleTitle}</div>
                <div className="text-[10px] text-slate-500 mb-1">{s.name}</div>
                {s.signed && s.signatureDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.signatureDataUrl} alt="توقيع" className="h-12 mx-auto object-contain" />
                ) : (
                  <div className="text-[10px] text-amber-600 py-3">بانتظار التوقيع</div>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2 no-print">
            <Button variant="outline" size="sm" onClick={() => setPrintPreviewOpen(false)}>إغلاق</Button>
            <Button variant="emerald" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> طباعة / حفظ PDF
            </Button>
          </div>
        </div>
      </Dialog>

      <footer className="max-w-6xl mx-auto px-4 mt-10 text-center text-xs text-slate-500 no-print">
        <ShieldCheck className="inline h-4 w-4 text-emerald-600 ml-1" />
        هذا الحساب التجريبي يعمل بالكامل في ذاكرة المتصفح فقط — لا يتصل بقاعدة البيانات ولا يحفظ أي بيانات بعد إغلاق الصفحة.
      </footer>
    </main>
  );
}
