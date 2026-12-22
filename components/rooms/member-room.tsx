"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useAssemblyState } from "@/lib/use-assembly-state";
import { QuorumMeter } from "@/components/quorum-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import LogoAvatar from "@/components/logo-avatar";
import LogoutButton from "@/components/logout-button";
import OnlineMeetingRoom from "@/components/online-meeting-room";
import MinutesManager from "@/components/minutes-manager";
import DocumentVault from "@/components/document-vault";
import {
  STATUS_LABEL,
  CHOICE_LABEL,
  ASSEMBLY_TYPE_LABEL,
  ROLE_LABEL,
  formatDateAr,
  formatWeight,
} from "@/lib/utils";
import {
  Video,
  Vote,
  FileSignature,
  FolderLock,
  Activity,
  Users,
  Check,
  X,
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Printer,
  ShieldCheck,
} from "lucide-react";

/**
 * غرفة الاجتماع الأون لاين لأعضاء الشركة:
 * (الرئيس التنفيذي، المراجع الداخلي، أعضاء مجلس الإدارة، أعضاء جمعية المساهمين/الشركاء)
 */
export default function MemberRoom({
  assemblyId,
  companyId,
  companyName,
  companySlug,
  logoUrl,
  themeColor,
}: {
  assemblyId: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  logoUrl?: string | null;
  themeColor?: string | null;
}) {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "meeting";
  const { state, refresh } = useAssemblyState(assemblyId);
  const [tab, setTab] = useState(initialTab);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [alloc, setAlloc] = useState<Record<string, Record<string, number>>>({});

  useEffect(() => {
    const qTab = searchParams.get("tab");
    if (qTab) setTab(qTab);
  }, [searchParams]);

  async function post(url: string, body: unknown, successText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setMsg({ ok: true, text: successText });
      else setMsg({ ok: false, text: data.error || "حدث خطأ" });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ فتح قاعة الاجتماع...</div>;
  }

  const { assembly, quorum, agenda, minutesSummary, auditLogs } = state;
  const viewer = state.viewer || {};
  const me = viewer.shareholder;
  const canVote = !!viewer.canVote;
  const canViewAudit = !!viewer.canViewAudit;
  const assemblyActive = assembly.status === "ACTIVE";
  const pendingMySig = minutesSummary?.mySignatureStatus === "PENDING" && minutesSummary?.status === "PENDING_SIGNATURES";

  const tabs = [
    { key: "meeting", label: "الاجتماع الأون لاين", icon: Video },
    { key: "voting", label: "جدول الأعمال والتصويت", icon: Vote, count: agenda.length },
    { key: "minutes", label: "المحضر والتوقيع الإلكتروني", icon: FileSignature, urgent: pendingMySig },
    { key: "documents", label: "مستندات الاجتماع", icon: FolderLock },
    ...(canViewAudit ? [{ key: "audit", label: "سجل التدقيق والرقابة", icon: Activity }] : []),
  ];

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      <header className="bg-navy-800 text-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LogoAvatar logoUrl={logoUrl} name={companyName} themeColor={themeColor} size={48} />
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                <span>{companyName}</span>
                <span>•</span>
                <Badge className="bg-emerald-600/80 text-[11px]">{ROLE_LABEL[viewer.role] || viewer.role}</Badge>
              </div>
              <h1 className="font-extrabold text-lg">{assembly.title}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                <Badge className="bg-white/15 text-white">{ASSEMBLY_TYPE_LABEL[assembly.type] || assembly.type}</Badge>
                <Badge variant={assembly.status === "ACTIVE" ? "success" : "muted"}>
                  {STATUS_LABEL[assembly.status] || assembly.status}
                </Badge>
                <span className="text-slate-300">{formatDateAr(assembly.scheduledAt)}</span>
                <a href={`/c/${companySlug}`} className="text-emerald-400 hover:underline font-bold flex items-center gap-1 mr-2">
                  <ArrowRight className="h-3 w-3" /> بوابة الشركة
                </a>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {me && !me.isPresent && assemblyActive && (
              <Button
                size="sm"
                variant="emerald"
                disabled={busy}
                onClick={() => post("/api/attendance", { shareholderId: me.id, present: true }, "تم تسجيل حضورك في الاجتماع")}
              >
                <Users className="h-4 w-4" /> تسجيل حضوري
              </Button>
            )}
            {me?.isPresent && <Badge variant="success">حاضر مسجّل ✓</Badge>}
            <LogoutButton />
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
              {"urgent" in t && t.urgent && (
                <span className="bg-red-600 text-white rounded-full text-[10px] px-1.5 py-0.5 animate-pulse">
                  توقيع مطلوب
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-5 space-y-5">
        {msg && (
          <div className={`rounded-xl p-3.5 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
            {msg.ok ? <CheckCircle2 className="inline h-4 w-4 ml-1" /> : <XCircle className="inline h-4 w-4 ml-1" />}
            {msg.text}
          </div>
        )}

        {pendingMySig && tab !== "minutes" && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-amber-900">
              <FileSignature className="inline h-4 w-4 ml-1" />
              محضر هذا الاجتماع جاهز وبانتظار توقيعك الإلكتروني.
            </div>
            <Button size="sm" variant="emerald" onClick={() => setTab("minutes")}>
              الانتقال لمراجعة وتوقيع المحضر
            </Button>
          </div>
        )}

        {/* تبويب 1: الاجتماع الأون لاين */}
        {tab === "meeting" && (
          <div className="space-y-5">
            <OnlineMeetingRoom
              assemblyId={assemblyId}
              meetingMode={assembly.meetingMode || "INTERACTIVE"}
              internalLive={assembly.internalLive !== false}
              streamUrl={assembly.streamUrl}
              viewerRole={viewer.role}
              viewerName={viewer.name}
            />
            <div className="grid md:grid-cols-2 gap-5">
              <QuorumMeter {...quorum} threshold={assembly.quorumPercentage} />
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    بطاقة المشاركة في الاجتماع
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500">الاسم</span><strong>{viewer.name}</strong></div>
                  <div className="flex justify-between"><span className="text-slate-500">الدور</span><strong>{ROLE_LABEL[viewer.role] || viewer.role}</strong></div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">حق التصويت في هذا الاجتماع</span>
                    <Badge variant={canVote ? "success" : "muted"}>
                      {canVote ? `مخول بالتصويت (${formatWeight(me.sharesCount)} وزن)` : viewer.role === "INTERNAL_AUDITOR" ? "دور رقابي (مراقب)" : "حضور / استماع"}
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">حالة المحضر</span>
                    <Badge variant={minutesSummary?.status === "FINALIZED" ? "success" : "muted"}>
                      {minutesSummary ? STATUS_LABEL[minutesSummary.status] : "لم يُعد بعد"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* تبويب 2: جدول الأعمال والتصويت */}
        {tab === "voting" && (
          <div className="space-y-4">
            {agenda.length === 0 && (
              <Card><CardContent className="py-8 text-center text-slate-500 text-sm">لم تُضف بنود جدول أعمال بعد.</CardContent></Card>
            )}
            {agenda.map((item: any) => {
              const myVote = me?.myVotes?.find((v: any) => v.agendaItemId === item.id);
              const myAllocs = (me?.myVotes || []).filter((v: any) => v.agendaItemId === item.id);
              const candidateList: string[] =
                item.configuredCandidates?.length > 0
                  ? item.configuredCandidates
                  : item.candidates?.length > 0
                  ? item.candidates.map((c: any) => c.name)
                  : ["المرشح 1", "المرشح 2", "المرشح 3"];

              return (
                <Card key={item.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-400 mb-1">
                          البند {item.orderIndex} • {item.votingType === "CUMULATIVE" ? `تصويت تراكمي (${item.seatsCount} مقاعد)` : "تصويت اعتيادي"}
                        </div>
                        <CardTitle className="text-base">{item.title}</CardTitle>
                        {item.description && <CardDescription className="mt-1">{item.description}</CardDescription>}
                      </div>
                      <Badge variant={item.status === "OPEN" ? "success" : item.status === "CLOSED" ? "muted" : "warning"}>
                        {item.status === "OPEN" ? "مفتوح للتصويت" : STATUS_LABEL[item.status]}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {canVote && item.status === "OPEN" && assemblyActive && !myVote && item.votingType === "STANDARD" && (
                      <div className="grid grid-cols-3 gap-2">
                        <Button variant="emerald" disabled={busy} onClick={() => post("/api/vote", { agendaItemId: item.id, choice: "APPROVE" }, "تم تسجيل صوتك: موافق")}>
                          <Check className="h-4 w-4" /> موافق
                        </Button>
                        <Button variant="destructive" disabled={busy} onClick={() => post("/api/vote", { agendaItemId: item.id, choice: "REJECT" }, "تم تسجيل صوتك: غير موافق")}>
                          <X className="h-4 w-4" /> غير موافق
                        </Button>
                        <Button variant="outline" disabled={busy} onClick={() => post("/api/vote", { agendaItemId: item.id, choice: "ABSTAIN" }, "تم تسجيل صوتك: متحفظ")}>
                          متحفظ
                        </Button>
                      </div>
                    )}

                    {canVote && item.status === "OPEN" && assemblyActive && myAllocs.length === 0 && item.votingType === "CUMULATIVE" && (
                      (() => {
                        const maxPts = me.sharesCount * (item.seatsCount || 1);
                        const draft = alloc[item.id] || {};
                        const total = Object.values(draft).reduce((a, b) => a + b, 0);
                        return (
                          <div className="space-y-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                            <div className="text-xs text-slate-600">
                              رصيدك التراكمي: <strong>{formatWeight(maxPts)}</strong> نقطة ({me.sharesCount} × {item.seatsCount} مقاعد)
                            </div>
                            {candidateList.map((c) => (
                              <div key={c} className="flex items-center gap-3">
                                <span className="w-36 text-sm font-semibold truncate">{c}</span>
                                <Input
                                  dir="ltr"
                                  type="number"
                                  min={0}
                                  value={draft[c] ?? ""}
                                  onChange={(e) =>
                                    setAlloc({ ...alloc, [item.id]: { ...draft, [c]: Number(e.target.value) || 0 } })
                                  }
                                />
                              </div>
                            ))}
                            <div className="flex items-center justify-between text-xs">
                              <span className={total === maxPts ? "text-emerald-600 font-bold" : "text-amber-600"}>
                                الموزع: {total} / {maxPts}
                              </span>
                              <Button
                                size="sm"
                                variant="emerald"
                                disabled={busy || total !== maxPts}
                                onClick={() =>
                                  post(
                                    "/api/vote",
                                    {
                                      agendaItemId: item.id,
                                      allocations: candidateList.map((c) => ({ candidate: c, shares: draft[c] || 0 })),
                                    },
                                    "تم تسجيل تصويتك التراكمي"
                                  )
                                }
                              >
                                <Send className="h-4 w-4" /> إرسال التصويت
                              </Button>
                            </div>
                          </div>
                        );
                      })()
                    )}

                    {myVote && item.votingType === "STANDARD" && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-sm text-emerald-900">
                        صوتك المسجل: <strong>{CHOICE_LABEL[myVote.choice] || myVote.choice}</strong> (الوزن: {formatWeight(myVote.sharesWeight)})
                      </div>
                    )}

                    {/* عرض النتائج الحية */}
                    {(item.status === "OPEN" || item.status === "CLOSED") && (
                      item.votingType === "STANDARD" ? (
                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="border border-slate-200 rounded-lg p-2.5">
                            <div className="text-slate-500">موافق</div>
                            <strong className="text-base text-emerald-600" dir="ltr">{formatWeight(item.tally.approve)}</strong>
                          </div>
                          <div className="border border-slate-200 rounded-lg p-2.5">
                            <div className="text-slate-500">غير موافق</div>
                            <strong className="text-base text-red-600" dir="ltr">{formatWeight(item.tally.reject)}</strong>
                          </div>
                          <div className="border border-slate-200 rounded-lg p-2.5">
                            <div className="text-slate-500">متحفظ</div>
                            <strong className="text-base text-blue-600" dir="ltr">{formatWeight(item.tally.abstain)}</strong>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1 text-sm">
                          {item.candidates.map((c: any, idx: number) => (
                            <div key={c.name} className="flex justify-between border-b border-slate-100 pb-1">
                              <span>{idx < (item.seatsCount || 1) ? "🏆 " : ""}{c.name}</span>
                              <strong dir="ltr">{formatWeight(c.shares)}</strong>
                            </div>
                          ))}
                        </div>
                      )
                    )}

                    {item.status === "DRAFT" && (
                      <p className="text-xs text-slate-500 flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> بانتظار فتح التصويت على هذا البند.</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* تبويب 3: المحضر والتوقيع الإلكتروني */}
        {tab === "minutes" && <MinutesManager assemblyId={assemblyId} viewerName={viewer.name} />}

        {/* تبويب 4: مستندات الاجتماع */}
        {tab === "documents" && <DocumentVault companyId={companyId} assemblyId={assemblyId} canManage={false} />}

        {/* تبويب 5: سجل التدقيق والرقابة */}
        {tab === "audit" && canViewAudit && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Activity className="h-5 w-5 text-emerald-600" />
                    سجل التدقيق والرقابة (Audit Log)
                  </CardTitle>
                  <CardDescription>متاح للمراجع الداخلي والقيادات الرقابية داخل الشركة فقط</CardDescription>
                </div>
                <a href={`/print/audit/${assemblyId}`} target="_blank">
                  <Button size="sm" variant="outline">
                    <Printer className="h-4 w-4" /> طباعة سجل التدقيق PDF
                  </Button>
                </a>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {(auditLogs || []).map((l: any) => (
                <div key={l.id} className="flex flex-wrap items-start gap-2 text-sm border-b border-slate-100 pb-2.5">
                  <Badge variant="info">{ROLE_LABEL[l.actorRole] || l.actorRole}</Badge>
                  <div className="flex-1 min-w-48">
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
    </main>
  );
}
