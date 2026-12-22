"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  LEGAL_FORM_LABEL,
  MEMBER_CATEGORY_LABEL,
  formatWeight,
} from "@/lib/utils";
import {
  UserPlus,
  Users,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  XCircle,
  Settings,
  Building2,
  KeyRound,
} from "lucide-react";

type GovMember = {
  id: string;
  bodyType: string;
  name: string;
  positionTitle: string;
  memberCategory: string;
  nationalId: string | null;
  email: string | null;
  mobile: string | null;
  sharesOrQuota: number | null;
  votingWeight: number;
  termStart: string | null;
  termEnd: string | null;
  isActive: boolean;
  userId: string | null;
  user?: { id: string; username: string; role: string; isActive: boolean } | null;
};

type CompanyMeta = {
  id: string;
  name: string;
  legalForm: string;
  boardName: string;
  assemblyBodyName: string;
};

export default function GovernanceManager({
  companyId,
  canManage,
  canCreateAccounts,
}: {
  companyId: string;
  canManage: boolean;
  canCreateAccounts: boolean;
}) {
  const router = useRouter();
  const [company, setCompany] = useState<CompanyMeta | null>(null);
  const [members, setMembers] = useState<GovMember[]>([]);
  const [activeBody, setActiveBody] = useState<"BOARD" | "PARTNERS_ASSEMBLY" | "COMMITTEE">("BOARD");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [createAccount, setCreateAccount] = useState(false);
  const [syncToRegister, setSyncToRegister] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/governance?companyId=${companyId}`, { cache: "no-store" });
    const data = await res.json();
    if (data.ok) {
      setCompany(data.company);
      setMembers(data.members);
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveGovernanceSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          legalForm: f.get("legalForm"),
          boardName: f.get("boardName"),
          assemblyBodyName: f.get("assemblyBodyName"),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: "تم تحديث مسميات هيئات الحوكمة والشكل القانوني للشركة" });
        setSettingsOpen(false);
        await load();
        router.refresh();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function addMember(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/governance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          bodyType: activeBody,
          name: f.get("name"),
          positionTitle: f.get("positionTitle"),
          memberCategory: f.get("memberCategory"),
          nationalId: f.get("nationalId"),
          email: f.get("email"),
          mobile: f.get("mobile"),
          sharesOrQuota: f.get("sharesOrQuota"),
          votingWeight: f.get("votingWeight") || 1,
          termStart: f.get("termStart") || null,
          termEnd: f.get("termEnd") || null,
          createAccount,
          username: f.get("username"),
          password: f.get("password"),
          accountRole: f.get("accountRole"),
          syncToRegister: activeBody === "PARTNERS_ASSEMBLY" ? syncToRegister : false,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: createAccount
            ? "تمت تسمية العضو وإنشاء حساب دخول خاص به داخل الشركة بنجاح"
            : "تمت تسمية وإضافة العضو بنجاح",
        });
        setAddOpen(false);
        setCreateAccount(false);
        await load();
        router.refresh();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(m: GovMember) {
    if (!confirm(`إزالة "${m.name}" (${m.positionTitle})؟`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/governance", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: `تمت إزالة ${m.name}` });
        await load();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleMemberActive(m: GovMember) {
    setBusy(true);
    try {
      await fetch("/api/governance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, isActive: !m.isActive }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  const boardLabel = company?.boardName || "مجلس الإدارة";
  const partnersLabel = company?.assemblyBodyName || "جمعية الشركاء / المساهمين";
  const filtered = members.filter((m) => m.bodyType === activeBody);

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

      {/* بطاقة الهيكل التنظيمي ومسميات الهيئات */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                تسمية {boardLabel} و{partnersLabel}
              </CardTitle>
              <CardDescription className="mt-1">
                الشكل القانوني:{" "}
                <strong className="text-navy-800">
                  {LEGAL_FORM_LABEL[company?.legalForm || "JOINT_STOCK"] || "شركة مساهمة"}
                </strong>{" "}
                — يُسحب الأعضاء المسمّون تلقائياً عند إنشاء اجتماعات المجلس أو جمعية الشركاء، ويمكن إسناد حساب دخول مباشر لكل عضو.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              {canManage && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
                    <Settings className="h-4 w-4" /> تخصيص مسميات الهيئات
                  </Button>
                  <Button size="sm" variant="emerald" onClick={() => { setCreateAccount(false); setAddOpen(true); }}>
                    <UserPlus className="h-4 w-4" /> تسمية عضو جديد
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* التبديل بين الهيئات */}
          <div className="flex flex-wrap gap-2 mb-4">
            {[
              { key: "BOARD" as const, label: boardLabel, count: members.filter((m) => m.bodyType === "BOARD").length },
              {
                key: "PARTNERS_ASSEMBLY" as const,
                label: partnersLabel,
                count: members.filter((m) => m.bodyType === "PARTNERS_ASSEMBLY").length,
              },
              {
                key: "COMMITTEE" as const,
                label: "اللجان المنبثقة (المراجعة وغيرها)",
                count: members.filter((m) => m.bodyType === "COMMITTEE").length,
              },
            ].map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => setActiveBody(b.key)}
                className={`px-4 py-2 rounded-lg text-sm font-bold border transition cursor-pointer flex items-center gap-2 ${
                  activeBody === b.key
                    ? "bg-navy-800 text-white border-navy-800"
                    : "bg-white text-slate-600 border-slate-200 hover:border-emerald-500"
                }`}
              >
                <Users className="h-4 w-4" />
                {b.label}
                <span className="text-xs px-1.5 py-0.5 rounded-full bg-white/20">{b.count}</span>
              </button>
            ))}
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الاسم</TableHead>
                <TableHead>الصفة / المنصب</TableHead>
                <TableHead>التصنيف</TableHead>
                <TableHead>الهوية</TableHead>
                <TableHead>{activeBody === "PARTNERS_ASSEMBLY" ? "الأسهم / الحصص" : "وزن الصوت"}</TableHead>
                <TableHead>حساب الدخول</TableHead>
                <TableHead>الحالة</TableHead>
                {canManage && <TableHead>إجراءات</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-bold">{m.name}</TableCell>
                  <TableCell className="text-emerald-800 font-semibold">{m.positionTitle}</TableCell>
                  <TableCell>
                    <Badge variant="info">{MEMBER_CATEGORY_LABEL[m.memberCategory] || m.memberCategory}</Badge>
                  </TableCell>
                  <TableCell dir="ltr" className="text-xs">{m.nationalId || "-"}</TableCell>
                  <TableCell dir="ltr">
                    {activeBody === "PARTNERS_ASSEMBLY"
                      ? m.sharesOrQuota
                        ? formatWeight(m.sharesOrQuota)
                        : "-"
                      : `${m.votingWeight} صوت`}
                  </TableCell>
                  <TableCell>
                    {m.user ? (
                      <Badge variant="success" className="text-[11px]">
                        <KeyRound className="h-3 w-3 ml-1 inline" />
                        {m.user.username}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">غير مرتبط بحساب</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={m.isActive ? "success" : "muted"}>
                      {m.isActive ? "نشط" : "منتهي العضوية"}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => toggleMemberActive(m)}>
                          {m.isActive ? "إنهاء" : "تفعيل"}
                        </Button>
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => removeMember(m)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canManage ? 8 : 7} className="text-center text-slate-500 py-8">
                    لم يتم تسمية أعضاء في هذه الهيئة بعد — اضغط «تسمية عضو جديد» لإضافة الأعضاء.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* نافذة تسمية عضو جديد */}
      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`تسمية عضو في ${activeBody === "BOARD" ? boardLabel : activeBody === "PARTNERS_ASSEMBLY" ? partnersLabel : "اللجان المنبثقة"}`}
      >
        <form onSubmit={addMember} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>الاسم الكامل *</Label>
              <Input name="name" required placeholder="مثال: م. خالد عبدالعزيز" />
            </div>
            <div>
              <Label>الصفة / المنصب *</Label>
              <Input
                name="positionTitle"
                required
                placeholder={
                  activeBody === "BOARD"
                    ? "رئيس مجلس الإدارة / عضو مجلس إدارة"
                    : activeBody === "PARTNERS_ASSEMBLY"
                    ? "شريك مدير / شريك مؤسس / مساهم"
                    : "رئيس لجنة المراجعة / عضو لجنة"
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>التصنيف</Label>
              <Select
                name="memberCategory"
                defaultValue={activeBody === "PARTNERS_ASSEMBLY" ? "PARTNER" : "NON_EXECUTIVE"}
              >
                <option value="CHAIR">رئيس</option>
                <option value="VICE_CHAIR">نائب الرئيس</option>
                <option value="EXECUTIVE">عضو تنفيذي</option>
                <option value="NON_EXECUTIVE">عضو غير تنفيذي</option>
                <option value="INDEPENDENT">عضو مستقل</option>
                <option value="SECRETARY">أمين السر</option>
                <option value="PARTNER">شريك</option>
                <option value="SHAREHOLDER">مساهم</option>
                <option value="MEMBER">عضو</option>
              </Select>
            </div>
            <div>
              <Label>رقم الهوية / السجل (10 أرقام)</Label>
              <Input name="nationalId" dir="ltr" inputMode="numeric" maxLength={10} placeholder="10xxxxxxxx" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>الجوال</Label>
              <Input name="mobile" dir="ltr" placeholder="05xxxxxxxx" />
            </div>
            <div>
              <Label>البريد الإلكتروني</Label>
              <Input name="email" dir="ltr" type="email" placeholder="member@company.sa" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {activeBody === "PARTNERS_ASSEMBLY" ? (
              <div>
                <Label>عدد الأسهم / الحصص</Label>
                <Input name="sharesOrQuota" dir="ltr" type="number" min={0} placeholder="10000" />
              </div>
            ) : (
              <div>
                <Label>وزن الصوت في اجتماعات الهيئة</Label>
                <Input name="votingWeight" dir="ltr" type="number" min={1} defaultValue={1} />
              </div>
            )}
            <div>
              <Label>تاريخ بداية الدورة (اختياري)</Label>
              <Input name="termStart" dir="ltr" type="date" />
            </div>
          </div>

          {activeBody === "PARTNERS_ASSEMBLY" && (
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToRegister}
                onChange={(e) => setSyncToRegister(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              إضافة/تحديث العضو تلقائياً في سجل المساهمين/الشركاء للشركة بالحصص المحددة
            </label>
          )}

          {canCreateAccounts && (
            <div className="border-t border-slate-200 pt-3 space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-emerald-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createAccount}
                  onChange={(e) => setCreateAccount(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                إنشاء حساب دخول مباشر لهذا العضو على المنصة (للاجتماعات والتصويت وتوقيع المحاضر)
              </label>

              {createAccount && (
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>اسم المستخدم *</Label>
                      <Input name="username" required={createAccount} dir="ltr" placeholder="member.user" />
                    </div>
                    <div>
                      <Label>كلمة المرور (8 أحرف+) *</Label>
                      <Input name="password" required={createAccount} dir="ltr" type="password" minLength={8} />
                    </div>
                  </div>
                  <div>
                    <Label>دور الحساب داخل الشركة</Label>
                    <Select
                      name="accountRole"
                      defaultValue={activeBody === "PARTNERS_ASSEMBLY" ? "SHAREHOLDER_MEMBER" : "BOARD_MEMBER"}
                    >
                      <option value="BOARD_MEMBER">عضو مجلس الإدارة</option>
                      <option value="SHAREHOLDER_MEMBER">عضو جمعية المساهمين / الشركاء</option>
                      <option value="CEO">الرئيس التنفيذي</option>
                      <option value="INTERNAL_AUDITOR">المراجع الداخلي</option>
                      <option value="SECRETARY">أمين السر</option>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          )}

          <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={busy}>
            {busy ? "جارٍ الحفظ..." : "اعتماد وتسمية العضو"}
          </Button>
        </form>
      </Dialog>

      {/* نافذة تخصيص الشكل القانوني ومسميات الهيئات */}
      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} title="تخصيص مسميات هيئات الحوكمة للشركة">
        <form onSubmit={saveGovernanceSettings} className="space-y-3">
          <div>
            <Label>الشكل القانوني للشركة</Label>
            <Select name="legalForm" defaultValue={company?.legalForm || "JOINT_STOCK"}>
              <option value="JOINT_STOCK">شركة مساهمة</option>
              <option value="SIMPLIFIED_JSC">شركة مساهمة مبسطة</option>
              <option value="LLC">شركة ذات مسؤولية محدودة</option>
              <option value="PARTNERSHIP">شركة أشخاص / تضامنية</option>
            </Select>
          </div>
          <div>
            <Label>مسمى مجلس الإدارة / المديرين</Label>
            <Input name="boardName" required defaultValue={boardLabel} placeholder="مثال: مجلس الإدارة أو مجلس المديرين" />
          </div>
          <div>
            <Label>مسمى جمعية المساهمين / الشركاء</Label>
            <Input
              name="assemblyBodyName"
              required
              defaultValue={partnersLabel}
              placeholder="مثال: جمعية الشركاء أو الجمعية العامة للمساهمين"
            />
          </div>
          <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={busy}>
            <Building2 className="h-4 w-4" /> حفظ التخصيص
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
