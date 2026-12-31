"use client";

import { useState } from "react";
import { useAssemblyState } from "@/lib/use-assembly-state";
import { QuorumMeter } from "@/components/quorum-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { STATUS_LABEL, CHOICE_LABEL, ASSEMBLY_TYPE_LABEL, formatDateAr, formatWeight } from "@/lib/utils";
import LogoAvatar from "@/components/logo-avatar";
import LogoutButton from "@/components/logout-button";
import OnlineMeetingRoom from "@/components/online-meeting-room";
import MinutesManager from "@/components/minutes-manager";
import {
  BadgeCheck, Lock, Send, UserPlus, FileText, CheckCircle2,
  XCircle, Clock, Users, Upload, Check, X,
} from "lucide-react";

export default function ShareholderRoom({
  assemblyId,
  companyName,
  logoUrl,
  themeColor,
}: {
  assemblyId: string;
  companyName: string;
  logoUrl?: string | null;
  themeColor?: string | null;
}) {
  const { state, refresh } = useAssemblyState(assemblyId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [proxyOpen, setProxyOpen] = useState(false);
  const [alloc, setAlloc] = useState<Record<string, Record<string, number>>>({});
  const [candidatesInput, setCandidatesInput] = useState<Record<string, string>>({});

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
      if (res.ok) {
        setMsg({ ok: true, text: successText });
        setProxyOpen(false);
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ تحميل بيانات الجمعية...</div>;
  }

  const { assembly, quorum, agenda, minutesSummary } = state;
  const me = state.viewer?.shareholder;
  if (!me) {
    return <div className="min-h-screen flex items-center justify-center text-red-600">حساب المساهم غير مرتبط بهذه الجمعية.</div>;
  }

  const locked = !!me.delegatedTo;
  const assemblyActive = assembly.status === "ACTIVE";

  async function submitProxy(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    let documentUrl: string | null = null;
    const file = form.get("document") as File | null;
    if (file && file.size > 0) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "proxy");
      fd.append("assemblyId", assemblyId);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await up.json();
      if (!up.ok) {
        setMsg({ ok: false, text: upData.error || "فشل رفع المستند" });
        return;
      }
      documentUrl = upData.url;
    }
    await post(
      "/api/proxy",
      {
        proxyName: form.get("proxyName"),
        proxyNationalId: form.get("proxyNationalId"),
        proxyMobile: form.get("proxyMobile"),
        proxyEmail: form.get("proxyEmail"),
        documentUrl,
      },
      "تم إرسال طلب التوكيل — بانتظار اعتماد أمين السر"
    );
  }

  function voteBadge(choice: string) {
    if (choice === "APPROVE") return "success";
    if (choice === "REJECT") return "danger";
    if (choice === "ABSTAIN") return "info";
    return "muted";
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      <header className="bg-navy-800 text-white">
        <div className="max-w-5xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LogoAvatar logoUrl={logoUrl} name={companyName} themeColor={themeColor} size={44} />
            <div>
              <div className="text-xs text-slate-400 mb-1">{companyName}</div>
              <h1 className="font-extrabold text-lg">{assembly.title}</h1>
              <div className="flex items-center gap-2 mt-1.5">
                <Badge className="bg-emerald-600">{ASSEMBLY_TYPE_LABEL[assembly.type] || assembly.type}</Badge>
                <span className="text-xs text-slate-300">{formatDateAr(assembly.scheduledAt)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-left">
              <div className="text-xs text-slate-400">وزنك التصويتي</div>
              <div className="text-2xl font-extrabold text-emerald-400">{me.weightPct.toFixed(2)}%</div>
            </div>
            <LogoutButton />
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 mt-5 space-y-5">
        {msg && (
          <div className={`rounded-xl p-3.5 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
            {msg.ok ? <CheckCircle2 className="inline h-4 w-4 ml-1" /> : <XCircle className="inline h-4 w-4 ml-1" />}
            {msg.text}
          </div>
        )}

        {locked && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-center gap-3">
            <Lock className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <div className="font-bold text-amber-900">تم تفويض {me.delegatedTo!.name} للتصويت نيابة عنك</div>
              <div className="text-sm text-amber-700 mt-0.5">
                التصويت المباشر مقفل خلال هذه الجمعية لحماية سلامة العملية الانتخابية ومنع التصويت المزدوج.
              </div>
            </div>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BadgeCheck className="h-5 w-5 text-emerald-600" />
                بيانات المساهم / الشريك
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">الاسم</span><strong>{me.name}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">رقم الهوية</span><strong dir="ltr">{me.nationalId}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">عدد الأسهم / الحصص</span><strong dir="ltr">{formatWeight(me.sharesCount)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">وزن التصويت</span><strong className="text-emerald-600">{me.weightPct.toFixed(2)}%</strong></div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">حالة الحضور</span>
                {me.isPresent ? (
                  <Badge variant="success">حاضر (أصالة)</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="emerald"
                    disabled={busy || !assemblyActive}
                    onClick={() => post("/api/attendance", { shareholderId: me.id, present: true }, "تم تسجيل حضورك بنجاح")}
                  >
                    <Users className="h-4 w-4" /> تسجيل الحضور
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <QuorumMeter {...quorum} threshold={assembly.quorumPercentage} />
        </div>

        {/* قاعة الاجتماع الأون لاين */}
        <OnlineMeetingRoom
          assemblyId={assemblyId}
          meetingMode={assembly.meetingMode || "BROADCAST"}
          internalLive={assembly.internalLive !== false}
          streamUrl={assembly.streamUrl}
          viewerRole="SHAREHOLDER"
          viewerName={me.name}
        />

        {/* التوقيع الإلكتروني على المحضر إذا كان المساهم ضمن أطراف التوقيع */}
        {minutesSummary?.mySignatureStatus && (
          <MinutesManager assemblyId={assemblyId} viewerName={me.name} />
        )}

        {/* عرض وطباعة المحضر الرسمي المعتمد للمساهم بعد اعتماده */}
        {minutesSummary?.status === "FINALIZED" && (
          <Card className="border-emerald-300 bg-emerald-50/40">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
                  <FileText className="h-5 w-5 text-emerald-600" />
                  المحضر الرسمي المعتمد للجمعية
                </CardTitle>
                <CardDescription>
                  تم اعتماد المحضر وتوقيعه رسمياً — يمكنك استعراض النسخة الرسمية وحفظها أو طباعتها بصيغة PDF
                </CardDescription>
              </div>
              <a href={`/print/minutes/${assemblyId}`} target="_blank" rel="noreferrer">
                <Button size="sm" variant="emerald">
                  <FileText className="h-4 w-4" /> عرض وطباعة المحضر (PDF)
                </Button>
              </a>
            </CardHeader>
          </Card>
        )}

        {/* التوكيل والتفويض */}
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-5 w-5 text-emerald-600" />
              التوكيل والتفويض (إضافة مفوض)
            </CardTitle>
            {!locked && !me.myVotes.some((v: any) => v.castByRole === "SHAREHOLDER") && (
              <Button size="sm" onClick={() => setProxyOpen(true)} disabled={busy}>
                <UserPlus className="h-4 w-4" /> إضافة مفوض
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {me.delegatedTo ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-sm text-emerald-800">
                <strong>المفوض المعتمد:</strong> {me.delegatedTo.name} — هوية: <span dir="ltr">{me.delegatedTo.nationalId}</span>
              </div>
            ) : (
              <p className="text-sm text-slate-500">لم تفوّض أحداً بالتصويت نيابة عنك حتى الآن.</p>
            )}
          </CardContent>
        </Card>

        {/* بنود جدول الأعمال والتصويت */}
        <div>
          <h2 className="font-extrabold text-lg mb-3 flex items-center gap-2">
            بنود جدول الأعمال والتصويت
            <Badge variant="muted">{agenda.length} بنود</Badge>
          </h2>
          <div className="space-y-4">
            {agenda.map((item: any) => {
              const myVote = me.myVotes.find((v: any) => v.agendaItemId === item.id);
              const voteCastByProxy = myVote?.castByRole === "PROXY";

              if (item.votingType === "STANDARD") {
                return (
                  <Card key={item.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs text-slate-400 mb-1">البند {item.orderIndex}</div>
                          <CardTitle className="text-base leading-snug">{item.title}</CardTitle>
                          {item.description && <CardDescription className="mt-1">{item.description}</CardDescription>}
                        </div>
                        <Badge variant={item.status === "OPEN" ? "success" : item.status === "CLOSED" ? "muted" : "warning"}>
                          {item.status === "OPEN" ? "مفتوح للتصويت" : STATUS_LABEL[item.status]}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {myVote ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm">
                          {voteCastByProxy ? (
                            <span className="text-slate-600">
                              صوّت <Badge variant="muted">{myVote.proxyName}</Badge> مفوضاً نيابةً عنك — الاختيار:{" "}
                              <Badge variant={voteBadge(myVote.choice)}>{CHOICE_LABEL[myVote.choice]}</Badge>
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              صوتك المسجل: <Badge variant={voteBadge(myVote.choice)}>{CHOICE_LABEL[myVote.choice]}</Badge>{" "}
                              بوزن <strong dir="ltr">{formatWeight(myVote.sharesWeight)}</strong>
                            </span>
                          )}
                        </div>
                      ) : item.status === "OPEN" && !locked ? (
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
                      ) : (
                        <p className="text-sm text-slate-500 flex items-center gap-1.5">
                          <Clock className="h-4 w-4" /> {locked ? "التصويت مقفل بسبب التوكيل" : item.status === "CLOSED" ? "أُغلق التصويت على هذا البند." : "لم يُفتح التصويت بعد."}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              }

              const maxPoints = me.sharesCount * (item.seatsCount || 1);
              const draft = alloc[item.id] || {};
              const draftTotal = Object.values(draft).reduce((a, b) => a + b, 0);
              const myAllocations = me.myVotes.filter((v: any) => v.agendaItemId === item.id);
              const defaultCandidates =
                item.configuredCandidates?.length > 0
                  ? item.configuredCandidates
                  : ["المرشح أ", "المرشح ب", "المرشح ج", "المرشح د"];
              const candidateNames: string[] = candidatesInput[item.id]
                ? candidatesInput[item.id].split(/[,،]/).map((s) => s.trim()).filter(Boolean)
                : defaultCandidates;

              return (
                <Card key={item.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-400 mb-1">البند {item.orderIndex} • تصويت تراكمي</div>
                        <CardTitle className="text-base leading-snug">{item.title}</CardTitle>
                        <CardDescription className="mt-1">
                          رصيدك: <strong>{formatWeight(maxPoints)}</strong> نقطة ({me.sharesCount} × {item.seatsCount} مقاعد)
                        </CardDescription>
                      </div>
                      <Badge variant={item.status === "OPEN" ? "success" : item.status === "CLOSED" ? "muted" : "warning"}>
                        {item.status === "OPEN" ? "مفتوح للتصويت" : STATUS_LABEL[item.status]}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {myAllocations.length > 0 ? (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm space-y-1.5">
                        {myAllocations.map((v: any, i: number) => (
                          <div key={i} className="flex justify-between">
                            <span className="text-slate-600">{v.choice}</span>
                            <strong dir="ltr">{formatWeight(v.sharesWeight)}</strong>
                          </div>
                        ))}
                      </div>
                    ) : item.status === "OPEN" && !locked ? (
                      <div className="space-y-3">
                        {item.configuredCandidates?.length === 0 && (
                          <Input
                            placeholder="أسماء المرشحين مفصولة بفاصلة (اختياري)"
                            value={candidatesInput[item.id] || ""}
                            onChange={(e) => setCandidatesInput({ ...candidatesInput, [item.id]: e.target.value })}
                          />
                        )}
                        {candidateNames.map((c) => (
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
                        <div className="flex items-center justify-between text-sm">
                          <span className={draftTotal === maxPoints ? "text-emerald-600 font-bold" : "text-amber-600"}>
                            الموزع: {draftTotal} / {maxPoints}
                          </span>
                          <Button
                            variant="emerald"
                            disabled={busy || draftTotal !== maxPoints || draftTotal === 0}
                            onClick={() =>
                              post(
                                "/api/vote",
                                {
                                  agendaItemId: item.id,
                                  allocations: candidateNames.map((c) => ({ candidate: c, shares: draft[c] || 0 })),
                                },
                                "تم تسجيل تصويتك التراكمي"
                              )
                            }
                          >
                            <Send className="h-4 w-4" /> إرسال التصويت التراكمي
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">لم يُفتح التصويت بعد.</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </div>

      <Dialog open={proxyOpen} onClose={() => setProxyOpen(false)} title="إضافة مفوض (تفويض بالتصويت)">
        <form onSubmit={submitProxy} className="space-y-4">
          <div><Label>اسم المفوض *</Label><Input name="proxyName" required /></div>
          <div><Label>رقم هوية المفوض *</Label><Input name="proxyNationalId" required dir="ltr" inputMode="numeric" maxLength={10} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>الجوال</Label><Input name="proxyMobile" dir="ltr" /></div>
            <div><Label>البريد الإلكتروني</Label><Input name="proxyEmail" dir="ltr" type="email" /></div>
          </div>
          <div>
            <Label>مستند التوكيل (PDF / JPG / PNG) *</Label>
            <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-lg p-3 text-sm text-slate-500 cursor-pointer hover:bg-slate-50">
              <Upload className="h-4 w-4" /> ارفع مستند التوكيل (يُحفظ في خزنة الشركة المعزولة)
              <input name="document" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" required />
            </label>
          </div>
          <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={busy}>
            <Send className="h-4 w-4" /> {busy ? "جارٍ الإرسال..." : "إرسال طلب التوكيل"}
          </Button>
        </form>
      </Dialog>
    </main>
  );
}
