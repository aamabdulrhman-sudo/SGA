"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { GROUP_TYPE_LABEL, GROUP_MEMBER_ROLE_LABEL, ROLE_LABEL } from "@/lib/utils";
import {
  FolderKanban,
  Plus,
  UserPlus,
  KeyRound,
  Trash2,
  CheckCircle2,
  XCircle,
  Users,
  ShieldCheck,
} from "lucide-react";

type GroupMemberRow = {
  id: string;
  memberRole: string;
  positionTitle: string | null;
  votingWeight: number;
  user: {
    id: string;
    name: string;
    username: string;
    nationalId: string;
    role: string;
    title: string | null;
    isActive: boolean;
  };
};

type GroupRow = {
  id: string;
  name: string;
  groupType: string;
  description: string | null;
  members: GroupMemberRow[];
  _count: { assemblies: number; documents: number; messages: number };
};

export default function GroupsManager({
  companyId,
  canManageGroups,
  onGroupsChanged,
}: {
  companyId: string;
  canManageGroups: boolean;
  onGroupsChanged?: () => void;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [companyUsers, setCompanyUsers] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Create group dialog
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  // Add member / secretary dialog
  const [memberTargetGroup, setMemberTargetGroup] = useState<GroupRow | null>(null);
  const [isSecretaryMode, setIsSecretaryMode] = useState(false);
  const [createNewUser, setCreateNewUser] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch(`/api/groups?companyId=${companyId}`, { cache: "no-store" });
    const data = await res.json();
    if (data.ok) {
      setGroups(data.groups || []);
      setCompanyUsers(data.companyUsers || []);
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createGroup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          name: f.get("name"),
          groupType: f.get("groupType"),
          description: f.get("description"),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: `تم إنشاء مجموعة «${data.group.name}» بنجاح` });
        setCreateGroupOpen(false);
        await load();
        onGroupsChanged?.();
        router.refresh();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function addMemberToGroup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!memberTargetGroup) return;
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch(`/api/groups/${memberTargetGroup.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          createNewUser,
          userId: f.get("userId"),
          memberRole: isSecretaryMode ? "SECRETARY" : f.get("memberRole"),
          positionTitle: f.get("positionTitle"),
          votingWeight: f.get("votingWeight") || 1,
          name: f.get("name"),
          username: f.get("username"),
          nationalId: f.get("nationalId"),
          password: f.get("password"),
          email: f.get("email"),
          mobile: f.get("mobile"),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: isSecretaryMode
            ? `تم إنشاء وتعيين حساب أمين سر خاص بمجموعة «${memberTargetGroup.name}» بنجاح`
            : `تمت إضافة العضو إلى مجموعة «${memberTargetGroup.name}» بنجاح`,
        });
        setMemberTargetGroup(null);
        await load();
        onGroupsChanged?.();
        router.refresh();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(groupId: string, membershipId: string, userName: string) {
    if (!confirm(`إزالة "${userName}" من هذه المجموعة؟`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${groupId}/members`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId }),
      });
      if (res.ok) {
        setMsg({ ok: true, text: `تمت إزالة ${userName} من المجموعة` });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function deleteGroup(g: GroupRow) {
    if (!confirm(`حذف مجموعة "${g.name}" نهائياً؟`)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/groups", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: g.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: `تم حذف مجموعة ${g.name}` });
        await load();
        router.refresh();
      } else {
        setMsg({ ok: false, text: data.error || "تعذر الحذف" });
      }
    } finally {
      setBusy(false);
    }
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-base flex items-center gap-2 text-navy-800">
            <FolderKanban className="h-5 w-5 text-emerald-600" />
            مجموعات الشركة وأمناء السر الخاصون بكل مجموعة ({groups.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            أضف مجموعات مثل (مجلس الإدارة، جمعية المساهمين/الشركاء، لجنة المراجعة...) وعيّن لكل مجموعة حساب «أمين سر» يعمل حصراً على شؤون مجموعته
          </p>
        </div>
        {canManageGroups && (
          <Button variant="emerald" onClick={() => setCreateGroupOpen(true)}>
            <Plus className="h-4 w-4" /> إنشاء مجموعة جديدة
          </Button>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {groups.map((g) => {
          const secretaries = g.members.filter((m) => m.memberRole === "SECRETARY");
          const others = g.members.filter((m) => m.memberRole !== "SECRETARY");

          return (
            <Card key={g.id} className="border-slate-200">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{g.name}</CardTitle>
                      <Badge variant="info">{GROUP_TYPE_LABEL[g.groupType] || g.groupType}</Badge>
                    </div>
                    {g.description && <CardDescription className="mt-1">{g.description}</CardDescription>}
                  </div>
                  {canManageGroups && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => deleteGroup(g)}
                      title="حذف المجموعة"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-500 pt-2">
                  <span>{g.members.length} عضو</span>
                  <span>•</span>
                  <span>{g._count.assemblies} اجتماع</span>
                  <span>•</span>
                  <span>{g._count.documents} مستند</span>
                  <span>•</span>
                  <span>{g._count.messages} مراسلة</span>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* قسم أمين السر الخاص بالمجموعة */}
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-amber-700" />
                      أمين السر الخاص بـ «{g.name}»
                    </div>
                    {canManageGroups && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="bg-white border-amber-300 text-amber-900 text-xs h-7 px-2"
                        onClick={() => {
                          setMemberTargetGroup(g);
                          setIsSecretaryMode(true);
                          setCreateNewUser(true);
                        }}
                      >
                        <KeyRound className="h-3 w-3" /> إضافة حساب أمين سر
                      </Button>
                    )}
                  </div>
                  {secretaries.length === 0 ? (
                    <p className="text-xs text-amber-800/80">
                      لم يُعيّن أمين سر خاص لهذه المجموعة بعد — يمكنك إنشاء حساب مستقل له يعمل على شؤون هذه المجموعة فقط.
                    </p>
                  ) : (
                    secretaries.map((s) => (
                      <div key={s.id} className="flex items-center justify-between bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs">
                        <div>
                          <strong className="text-navy-800">{s.user.name}</strong>
                          <span className="text-amber-700 font-semibold mr-1.5">({s.positionTitle || "أمين سر المجموعة"})</span>
                          <span className="text-slate-400 block" dir="ltr">
                            @{s.user.username} • {ROLE_LABEL[s.user.role] || s.user.role}
                          </span>
                        </div>
                        {canManageGroups && (
                          <button
                            type="button"
                            onClick={() => removeMember(g.id, s.id, s.user.name)}
                            className="text-red-500 hover:text-red-700 cursor-pointer"
                            title="إزالة من المجموعة"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* أعضاء المجموعة */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-emerald-600" /> أعضاء المجموعة ({others.length})
                    </div>
                    {canManageGroups && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 px-2"
                        onClick={() => {
                          setMemberTargetGroup(g);
                          setIsSecretaryMode(false);
                          setCreateNewUser(true);
                        }}
                      >
                        <UserPlus className="h-3 w-3" /> إضافة عضو
                      </Button>
                    )}
                  </div>

                  {others.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">لا يوجد أعضاء مضافون لهذه المجموعة بعد.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {others.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
                        >
                          <div>
                            <strong className="text-navy-800">{m.user.name}</strong>
                            <Badge variant="muted" className="mr-1.5 text-[10px]">
                              {m.positionTitle || GROUP_MEMBER_ROLE_LABEL[m.memberRole] || m.memberRole}
                            </Badge>
                            <span className="text-slate-400 block" dir="ltr">@{m.user.username}</span>
                          </div>
                          {canManageGroups && (
                            <button
                              type="button"
                              onClick={() => removeMember(g.id, m.id, m.user.name)}
                              className="text-red-500 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* نافذة إنشاء مجموعة جديدة */}
      <Dialog open={createGroupOpen} onClose={() => setCreateGroupOpen(false)} title="إنشاء مجموعة جديدة داخل حساب الشركة">
        <form onSubmit={createGroup} className="space-y-3">
          <div>
            <Label>اسم المجموعة *</Label>
            <Input name="name" required placeholder="مثال: مجلس الإدارة / جمعية المساهمين / لجنة المراجعة" />
          </div>
          <div>
            <Label>تصنيف المجموعة</Label>
            <Select name="groupType" defaultValue="BOARD">
              <option value="BOARD">مجلس الإدارة</option>
              <option value="SHAREHOLDERS">جمعية المساهمين</option>
              <option value="PARTNERS">جمعية الشركاء</option>
              <option value="COMMITTEE">لجنة منبثقة (المراجعة / الترشيحات...)</option>
              <option value="CUSTOM">مجموعة مخصصة أخرى</option>
            </Select>
          </div>
          <div>
            <Label>وصف مختصر (اختياري)</Label>
            <Input name="description" placeholder="نطاق عمل المجموعة واختصاصاتها" />
          </div>
          <Button type="submit" variant="emerald" className="w-full" disabled={busy}>
            إنشاء المجموعة
          </Button>
        </form>
      </Dialog>

      {/* نافذة إضافة أمين سر خاص بالمجموعة أو عضو للمجموعة */}
      <Dialog
        open={!!memberTargetGroup}
        onClose={() => setMemberTargetGroup(null)}
        title={
          isSecretaryMode
            ? `إضافة حساب أمين سر خاص بـ «${memberTargetGroup?.name || ""}»`
            : `إضافة عضو إلى مجموعة «${memberTargetGroup?.name || ""}»`
        }
      >
        <form onSubmit={addMemberToGroup} className="space-y-3">
          {isSecretaryMode && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 leading-5">
              <ShieldCheck className="inline h-4 w-4 ml-1" />
              حساب <strong>أمين سر المجموعة</strong> يعمل حصراً على شؤون أمانة سر مجموعة <strong>{memberTargetGroup?.name}</strong> (اجتماعاتها، تصويتها، محاضرها، ومستنداتها) ولا يصل لبقية المجموعات.
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setCreateNewUser(true)}
              className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                createNewUser ? "bg-white shadow text-emerald-700" : "text-slate-500"
              }`}
            >
              إنشاء حساب جديد
            </button>
            <button
              type="button"
              onClick={() => setCreateNewUser(false)}
              className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                !createNewUser ? "bg-white shadow text-emerald-700" : "text-slate-500"
              }`}
            >
              ربط حساب قائم في الشركة
            </button>
          </div>

          {createNewUser ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>الاسم الكامل *</Label><Input name="name" required /></div>
                <div>
                  <Label>الصفة داخل المجموعة</Label>
                  <Input
                    name="positionTitle"
                    defaultValue={isSecretaryMode ? `أمين سر ${memberTargetGroup?.name || ""}` : ""}
                    placeholder={isSecretaryMode ? "أمين سر مجلس الإدارة" : "رئيس المجلس / عضو / مساهم"}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>اسم المستخدم *</Label><Input name="username" required dir="ltr" /></div>
                <div><Label>رقم الهوية (10 أرقام) *</Label><Input name="nationalId" required dir="ltr" inputMode="numeric" maxLength={10} /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>كلمة المرور (8 أحرف+) *</Label><Input name="password" required dir="ltr" type="password" minLength={8} /></div>
                <div><Label>الجوال</Label><Input name="mobile" dir="ltr" placeholder="05xxxxxxxx" /></div>
              </div>
              <div><Label>البريد الإلكتروني</Label><Input name="email" dir="ltr" type="email" /></div>
            </>
          ) : (
            <>
              <div>
                <Label>اختر الحساب من مستخدمي الشركة *</Label>
                <Select name="userId" required defaultValue="">
                  <option value="" disabled>اختر مستخدماً...</option>
                  {companyUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (@{u.username} — {ROLE_LABEL[u.role] || u.role})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>الصفة داخل المجموعة</Label>
                <Input
                  name="positionTitle"
                  defaultValue={isSecretaryMode ? `أمين سر ${memberTargetGroup?.name || ""}` : ""}
                />
              </div>
            </>
          )}

          {!isSecretaryMode && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>الدور داخل المجموعة</Label>
                <Select name="memberRole" defaultValue="MEMBER">
                  <option value="CHAIR">رئيس المجموعة</option>
                  <option value="VICE_CHAIR">نائب الرئيس</option>
                  <option value="MEMBER">عضو</option>
                  <option value="CEO">الرئيس التنفيذي</option>
                  <option value="INTERNAL_AUDITOR">المراجع الداخلي</option>
                  <option value="SHAREHOLDER">مساهم</option>
                  <option value="PARTNER">شريك</option>
                  <option value="OBSERVER">مراقب</option>
                </Select>
              </div>
              <div>
                <Label>الوزن التصويتي</Label>
                <Input name="votingWeight" dir="ltr" type="number" min={1} defaultValue={1} />
              </div>
            </div>
          )}

          <Button type="submit" variant="emerald" className="w-full" disabled={busy}>
            {busy ? "جارٍ الحفظ..." : isSecretaryMode ? "اعتماد حساب أمين سر المجموعة" : "إضافة العضو للمجموعة"}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
