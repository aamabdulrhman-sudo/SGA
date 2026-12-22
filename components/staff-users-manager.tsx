"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { formatDateAr, ROLE_LABEL } from "@/lib/utils";
import { UserPlus, Ban, CheckCircle2, Trash2, KeyRound, XCircle } from "lucide-react";

type StaffUser = {
  id: string;
  companyId: string | null;
  company?: { id: string; name: string; slug: string } | null;
  username: string;
  name: string;
  nationalId: string;
  email: string | null;
  mobile: string | null;
  title: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
};

type CompanyOption = { id: string; name: string; slug: string };

export default function StaffUsersManager({
  isManager,
  currentUserId,
  companyId,
  companies = [],
  canCreateCompanyAdmin = true,
}: {
  isManager: boolean;
  currentUserId: string;
  /** إذا مُرّر companyId يعمل المكوّن في وضع العزل الخاص بشركة واحدة */
  companyId?: string;
  /** قائمة الشركات لمدير المنصة فقط عند إدارة جميع الحسابات من /admin/users */
  companies?: CompanyOption[];
  canCreateCompanyAdmin?: boolean;
}) {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [filterCompanyId, setFilterCompanyId] = useState<string>(companyId || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<string>("SECRETARY");
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async () => {
    const q = companyId
      ? `?companyId=${companyId}`
      : filterCompanyId
      ? `?companyId=${filterCompanyId}`
      : "";
    const res = await fetch(`/api/users${q}`, { cache: "no-store" });
    const data = await res.json();
    if (data.ok) setUsers(data.users);
  }, [companyId, filterCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  async function call(method: string, body: unknown, successText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/users", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: successText });
        setAddOpen(false);
        setResetTarget(null);
        setNewPassword("");
      } else setMsg({ ok: false, text: data.error || "حدث خطأ" });
      await load();
    } finally {
      setBusy(false);
    }
  }

  function roleBadgeVariant(role: string): "default" | "warning" | "info" | "success" | "muted" {
    if (role === "PLATFORM_MANAGER" || role === "COMPANY_ADMIN") return "default";
    if (role === "SECRETARY_GENERAL" || role === "SECRETARY" || role === "GROUP_SECRETARY") return "warning";
    if (role === "CEO" || role === "BOARD_MEMBER") return "success";
    if (role === "INTERNAL_AUDITOR") return "info";
    return "muted";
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        {!companyId && isManager ? (
          <Select
            value={filterCompanyId}
            onChange={(e) => setFilterCompanyId(e.target.value)}
            className="w-64"
          >
            <option value="">جميع الحسابات (المنصة + الشركات)</option>
            <option value="PLATFORM">مديرو المنصة فقط</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>شركة: {c.name}</option>
            ))}
          </Select>
        ) : (
          <div />
        )}
        <Button onClick={() => setAddOpen(true)} disabled={busy} variant="emerald">
          <UserPlus className="h-4 w-4" /> إنشاء حساب مستخدم جديد
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {companyId ? `حسابات مستخدمي الشركة (${users.length})` : `حسابات المستخدمين (${users.length})`}
          </CardTitle>
          <CardDescription>
            {companyId
              ? "حسابات خاصة ومعزولة بهذه الشركة فقط: أمناء السر، المراجع الداخلي، الرئيس التنفيذي، أعضاء مجلس الإدارة، وأعضاء جمعية المساهمين/الشركاء."
              : "كل حساب شركة معزول بالكامل داخل بوابة شركته ولا يمكنه رؤية أو تعديل بيانات أي شركة أخرى."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الاسم والصفة</TableHead>
                {!companyId && <TableHead>الشركة</TableHead>}
                <TableHead>اسم المستخدم</TableHead>
                <TableHead>الهوية</TableHead>
                <TableHead>الدور التنظيمي</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>تاريخ الإنشاء</TableHead>
                <TableHead>إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-bold">{u.name}</div>
                    {u.title && <div className="text-xs text-slate-500">{u.title}</div>}
                  </TableCell>
                  {!companyId && (
                    <TableCell className="text-xs">
                      {u.company ? (
                        <Badge variant="muted">{u.company.name}</Badge>
                      ) : (
                        <Badge variant="default">مستوى المنصة</Badge>
                      )}
                    </TableCell>
                  )}
                  <TableCell dir="ltr" className="text-xs">{u.username}</TableCell>
                  <TableCell dir="ltr" className="text-xs">{u.nationalId}</TableCell>
                  <TableCell>
                    <Badge variant={roleBadgeVariant(u.role)}>
                      {ROLE_LABEL[u.role] || u.role}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {u.isActive ? <Badge variant="success">نشط</Badge> : <Badge variant="danger">معطل</Badge>}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500">{formatDateAr(u.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => { setResetTarget(u); setNewPassword(""); }}
                        title="إعادة تعيين كلمة المرور"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </Button>
                      {u.isActive ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy || u.id === currentUserId}
                          onClick={() => call("PATCH", { userId: u.id, isActive: false }, `تم تعطيل حساب: ${u.name}`)}
                        >
                          <Ban className="h-3.5 w-3.5" /> تعطيل
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="emerald"
                          disabled={busy}
                          onClick={() => call("PATCH", { userId: u.id, isActive: true }, `تم تفعيل حساب: ${u.name}`)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> تفعيل
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy || u.id === currentUserId}
                        onClick={() => {
                          if (confirm(`حذف حساب ${u.name} نهائياً؟`)) {
                            call("DELETE", { userId: u.id }, `تم حذف حساب: ${u.name}`);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={companyId ? 7 : 8} className="text-center text-slate-500 py-8">
                    لا توجد حسابات بعد — أضف أول حساب مستخدم الآن.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* نافذة إضافة حساب جديد */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="إنشاء حساب مستخدم جديد">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await call(
              "POST",
              {
                name: f.get("name"),
                title: f.get("title"),
                username: f.get("username"),
                nationalId: f.get("nationalId"),
                email: f.get("email"),
                mobile: f.get("mobile"),
                password: f.get("password"),
                role: f.get("role"),
                companyId: companyId || (f.get("role") === "PLATFORM_MANAGER" ? null : f.get("companyId")),
              },
              "تم إنشاء الحساب بنجاح"
            );
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div><Label>الاسم الكامل *</Label><Input name="name" required /></div>
            <div><Label>الصفة / المسمى الوظيفي</Label><Input name="title" placeholder="مثال: رئيس مجلس الإدارة / مراجع داخلي" /></div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><Label>اسم المستخدم *</Label><Input name="username" required dir="ltr" /></div>
            <div><Label>رقم الهوية (10 أرقام) *</Label><Input name="nationalId" required dir="ltr" inputMode="numeric" maxLength={10} /></div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><Label>البريد الإلكتروني</Label><Input name="email" dir="ltr" type="email" /></div>
            <div><Label>الجوال</Label><Input name="mobile" dir="ltr" placeholder="05xxxxxxxx" /></div>
          </div>

          <div>
            <Label>الدور والصلاحية *</Label>
            <Select
              name="role"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
            >
              {canCreateCompanyAdmin && (
                <option value="COMPANY_ADMIN">مدير حساب الشركة (صلاحية كاملة داخل الشركة فقط)</option>
              )}
              <option value="SECRETARY_GENERAL">أمين السر الرئيسي (إدارة الاجتماعات والحسابات والمحاضر)</option>
              <option value="GROUP_SECRETARY">أمين سر مجموعة (يُربط بمجموعة محددة من تبويب المجموعات)</option>
              <option value="SECRETARY">أمين السر العام (على مستوى الشركة)</option>
              <option value="CEO">الرئيس التنفيذي (حضور الاجتماعات الأون لاين والتوقيع والاطلاع)</option>
              <option value="INTERNAL_AUDITOR">المراجع الداخلي (رقابة وتدقيق كامل وحضور الاجتماعات والتوقيع)</option>
              <option value="BOARD_MEMBER">عضو مجلس الإدارة (حضور وتصويت وتوقيع محاضر المجلس)</option>
              <option value="SHAREHOLDER_MEMBER">عضو جمعية المساهمين / الشركاء (حضور وتصويت وتوقيع)</option>
              {isManager && !companyId && (
                <option value="PLATFORM_MANAGER">مدير المنصة (إدارة عامة لكل الشركات والإعدادات)</option>
              )}
            </Select>
          </div>

          {!companyId && isManager && selectedRole !== "PLATFORM_MANAGER" && (
            <div>
              <Label>الشركة التابعة لها الحساب *</Label>
              <Select name="companyId" required defaultValue={filterCompanyId !== "PLATFORM" ? filterCompanyId : ""}>
                <option value="" disabled>اختر الشركة...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.slug})</option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label>كلمة المرور (8 أحرف على الأقل) *</Label>
            <Input name="password" required dir="ltr" type="password" minLength={8} />
          </div>
          <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={busy}>
            إنشاء الحساب
          </Button>
        </form>
      </Dialog>

      {/* إعادة تعيين كلمة المرور */}
      <Dialog
        open={!!resetTarget}
        onClose={() => setResetTarget(null)}
        title={`إعادة تعيين كلمة المرور — ${resetTarget?.name || ""}`}
      >
        <div className="space-y-3">
          <Label>كلمة المرور الجديدة (8 أحرف على الأقل)</Label>
          <Input
            dir="ltr"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
          />
          <Button
            className="w-full bg-emerald-600 hover:bg-emerald-700"
            disabled={busy || newPassword.length < 8}
            onClick={() => call("PATCH", { userId: resetTarget!.id, password: newPassword }, "تم تحديث كلمة المرور")}
          >
            <KeyRound className="h-4 w-4" /> تحديث كلمة المرور
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
