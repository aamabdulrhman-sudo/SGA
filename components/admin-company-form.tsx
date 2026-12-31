"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import LogoAvatar from "@/components/logo-avatar";
import type { PlanDTO } from "@/lib/plans";
import { Plus, ImageUp, Trash2, ShieldCheck } from "lucide-react";

export default function AdminCompanyForm({ plans = [] }: { plans?: PlanDTO[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [logoUrl, setLogoUrl] = useState<string>("");
  const [withAdmin, setWithAdmin] = useState(true);
  const logoNameRef = useRef<HTMLInputElement>(null);

  async function uploadLogo(file: File) {
    setLogoBusy(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "logo");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok) {
        setLogoUrl(data.url);
        if (logoNameRef.current) logoNameRef.current.value = "";
      } else setMsg({ ok: false, text: data.error || "فشل رفع الشعار" });
    } finally {
      setLogoBusy(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const payload: Record<string, unknown> = {
        name: f.get("name"),
        slug: f.get("slug"),
        crNumber: f.get("crNumber"),
        legalForm: f.get("legalForm"),
        planCode: f.get("planCode"),
        planStatus: f.get("planStatus"),
        planExpiresAt: f.get("planExpiresAt") || undefined,
        themeColor: f.get("themeColor"),
        logoUrl: logoUrl || undefined,
      };
      if (withAdmin) {
        payload.adminAccount = {
          name: f.get("adminName"),
          username: f.get("adminUsername"),
          nationalId: f.get("adminNationalId"),
          password: f.get("adminPassword"),
          email: f.get("adminEmail"),
          mobile: f.get("adminMobile"),
        };
      }
      const res = await fetch("/api/company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: `تم إنشاء الشركة بحسابها المعزول — بوابة الدخول الخاصة بها: /c/${data.slug}/login`,
        });
        setLogoUrl("");
        (e.target as HTMLFormElement).reset();
        router.refresh();
      } else setMsg({ ok: false, text: data.error || "خطأ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Plus className="h-5 w-5 text-emerald-600" />
          تسجيل شركة جديدة مع حسابها المستقل (Multi-Tenant Isolation)
        </CardTitle>
        <CardDescription>
          كل شركة تحصل على مساحة مستقلة تماماً ومستندات معزولة وحساب مدير شركة ينشئ منه بقية مستخدمي الشركة (أمناء السر، المراجع الداخلي، الرئيس التنفيذي، أعضاء المجلس والشركاء)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid md:grid-cols-6 gap-3 items-end">
            <div>
              <Label>شعار الشركة</Label>
              <div className="flex items-center gap-2">
                <LogoAvatar logoUrl={logoUrl || null} name="?" size={40} />
                <div className="flex flex-col gap-1">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold border border-slate-300 rounded-lg px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer bg-white">
                    <ImageUp className="h-3.5 w-3.5" />
                    {logoBusy ? "..." : "رفع"}
                    <input
                      ref={logoNameRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])}
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl("")}
                      className="text-xs font-bold text-red-600 hover:underline text-right cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="h-3 w-3" /> إزالة
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div>
              <Label>اسم الشركة *</Label>
              <Input name="name" required placeholder="شركة ..." />
            </div>
            <div>
              <Label>المعرف (slug) *</Label>
              <Input name="slug" required dir="ltr" placeholder="company-slug" />
            </div>
            <div>
              <Label>السجل التجاري *</Label>
              <Input name="crNumber" required dir="ltr" placeholder="1010..." />
            </div>
            <div>
              <Label>الشكل القانوني</Label>
              <Select name="legalForm" defaultValue="JOINT_STOCK">
                <option value="JOINT_STOCK">شركة مساهمة</option>
                <option value="SIMPLIFIED_JSC">مساهمة مبسطة</option>
                <option value="LLC">ذات مسؤولية محدودة</option>
                <option value="PARTNERSHIP">شركة أشخاص</option>
              </Select>
            </div>
            <div>
              <Label>اللون المؤسسي</Label>
              <input
                name="themeColor"
                type="color"
                defaultValue="#0F172A"
                className="w-full h-10 rounded-lg border border-slate-300 cursor-pointer"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <Label>باقة الاشتراك للشركة</Label>
              <Select name="planCode" defaultValue="">
                <option value="">بدون باقة محددة (غير محدود)</option>
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.nameAr}{p.priceMonthly ? ` (${p.priceMonthly})` : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>حالة الاشتراك</Label>
              <Select name="planStatus" defaultValue="ACTIVE">
                <option value="ACTIVE">نشطة (ACTIVE)</option>
                <option value="TRIAL">فترة تجربة (TRIAL)</option>
                <option value="SUSPENDED">موقوفة (SUSPENDED)</option>
              </Select>
            </div>
            <div>
              <Label>تاريخ انتهاء الباقة (اختياري)</Label>
              <Input name="planExpiresAt" type="date" dir="ltr" />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-3">
            <label className="flex items-center gap-2 text-sm font-bold text-emerald-800 cursor-pointer">
              <input
                type="checkbox"
                checked={withAdmin}
                onChange={(e) => setWithAdmin(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <ShieldCheck className="h-4 w-4" />
              إنشاء حساب «مدير حساب الشركة» المبدئي مع إنشاء الشركة (موصى به)
            </label>

            {withAdmin && (
              <div className="grid md:grid-cols-3 gap-3 bg-emerald-50/50 border border-emerald-200 rounded-xl p-4">
                <div>
                  <Label>اسم مدير الشركة *</Label>
                  <Input name="adminName" required={withAdmin} placeholder="الاسم الكامل" />
                </div>
                <div>
                  <Label>اسم المستخدم للدخول *</Label>
                  <Input name="adminUsername" required={withAdmin} dir="ltr" placeholder="acme.admin" />
                </div>
                <div>
                  <Label>رقم الهوية (10 أرقام) *</Label>
                  <Input name="adminNationalId" required={withAdmin} dir="ltr" inputMode="numeric" maxLength={10} />
                </div>
                <div>
                  <Label>كلمة المرور (8 أحرف+) *</Label>
                  <Input name="adminPassword" required={withAdmin} dir="ltr" type="password" minLength={8} />
                </div>
                <div>
                  <Label>البريد الإلكتروني</Label>
                  <Input name="adminEmail" dir="ltr" type="email" />
                </div>
                <div>
                  <Label>الجوال</Label>
                  <Input name="adminMobile" dir="ltr" placeholder="05xxxxxxxx" />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={busy} className="bg-emerald-600 hover:bg-emerald-700">
              {busy ? "جارٍ الإنشاء..." : "إنشاء الشركة وحسابها المستقل"}
            </Button>
          </div>
        </form>
        {msg && (
          <p className={`mt-3 text-sm font-semibold ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>
        )}
      </CardContent>
    </Card>
  );
}
