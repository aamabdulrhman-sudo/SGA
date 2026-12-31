"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { formatLimit, type PlanDTO } from "@/lib/plans";
import { Crown, Plus, Pencil, Trash2, Check, CheckCircle2, XCircle, Eye, EyeOff } from "lucide-react";

export default function AdminPlansManager() {
  const [plans, setPlans] = useState<PlanDTO[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlanDTO | null>(null);

  // Form fields
  const [nameAr, setNameAr] = useState("");
  const [code, setCode] = useState("");
  const [taglineAr, setTaglineAr] = useState("");
  const [badge, setBadge] = useState("");
  const [priceMonthly, setPriceMonthly] = useState("");
  const [priceAnnual, setPriceAnnual] = useState("");
  const [maxUsers, setMaxUsers] = useState("");
  const [maxGroups, setMaxGroups] = useState("");
  const [maxMeetingsPerYear, setMaxMeetingsPerYear] = useState("");
  const [maxShareholders, setMaxShareholders] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [featuresText, setFeaturesText] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/plans?all=1", { cache: "no-store" });
    const data = await res.json();
    if (data.ok) setPlans(data.plans || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setNameAr("");
    setCode("");
    setTaglineAr("");
    setBadge("");
    setPriceMonthly("");
    setPriceAnnual("");
    setMaxUsers("");
    setMaxGroups("");
    setMaxMeetingsPerYear("");
    setMaxShareholders("");
    setSortOrder(String(plans.length + 1));
    setIsFeatured(false);
    setIsPublic(true);
    setFeaturesText("");
    setModalOpen(true);
  }

  function openEdit(p: PlanDTO) {
    setEditing(p);
    setNameAr(p.nameAr);
    setCode(p.code);
    setTaglineAr(p.taglineAr || "");
    setBadge(p.badge || "");
    setPriceMonthly(p.priceMonthly || "");
    setPriceAnnual(p.priceAnnual || "");
    setMaxUsers(p.maxUsers < 0 ? "" : String(p.maxUsers));
    setMaxGroups(p.maxGroups < 0 ? "" : String(p.maxGroups));
    setMaxMeetingsPerYear(p.maxMeetingsPerYear < 0 ? "" : String(p.maxMeetingsPerYear));
    setMaxShareholders(p.maxShareholders < 0 ? "" : String(p.maxShareholders));
    setSortOrder(String(p.sortOrder));
    setIsFeatured(p.isFeatured);
    setIsPublic(p.isPublic);
    setFeaturesText(p.features.join("\n"));
    setModalOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const payload = {
        id: editing?.id,
        code,
        nameAr,
        taglineAr,
        badge,
        priceMonthly,
        priceAnnual,
        maxUsers: maxUsers === "" ? -1 : Number(maxUsers),
        maxGroups: maxGroups === "" ? -1 : Number(maxGroups),
        maxMeetingsPerYear: maxMeetingsPerYear === "" ? -1 : Number(maxMeetingsPerYear),
        maxShareholders: maxShareholders === "" ? -1 : Number(maxShareholders),
        sortOrder: Number(sortOrder) || 0,
        isFeatured,
        isPublic,
        features: featuresText,
      };
      const res = await fetch("/api/plans", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setModalOpen(false);
        setMsg({ ok: true, text: editing ? "تم تحديث الباقة بنجاح" : "تم إنشاء الباقة بنجاح" });
        await load();
      } else {
        setMsg({ ok: false, text: data.error || "حدث خطأ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: PlanDTO) {
    if (!confirm(`حذف باقة «${p.nameAr}» نهائياً؟ الشركات المرتبطة بها ستتحول إلى بدون باقة محددة.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/plans", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ ok: true, text: `تم حذف باقة «${p.nameAr}»` });
        await load();
      } else {
        setMsg({ ok: false, text: data.error || "فشل الحذف" });
      }
    } finally {
      setBusy(false);
    }
  }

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

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Crown className="h-5 w-5 text-amber-500" />
                إدارة باقات الشركات ({plans.length})
              </CardTitle>
              <CardDescription>
                أنت تتحكم بالكامل في أسماء الباقات، أسعارها، حدودها، ومميزاتها. الباقات المفعّلة للعرض تظهر تلقائياً في الصفحة الرئيسية وتُتاح عند تسجيل الشركات.
              </CardDescription>
            </div>
            <Button variant="emerald" onClick={openNew}>
              <Plus className="h-4 w-4" /> إنشاء باقة جديدة
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {plans.length === 0 ? (
            <div className="text-center py-10 text-slate-500 space-y-3 border border-dashed border-slate-300 rounded-xl">
              <Crown className="h-10 w-10 mx-auto text-slate-300" />
              <div className="font-bold text-slate-700">لم تُنشئ أي باقات بعد</div>
              <p className="text-xs max-w-md mx-auto leading-6">
                اضغط «إنشاء باقة جديدة» لتصميم باقاتك بالأسعار والحدود والمميزات التي تناسب نموذج عملك. لن تظهر أي باقات افتراضية في الصفحة الرئيسية حتى تنشئها بنفسك.
              </p>
              <Button variant="emerald" size="sm" onClick={openNew}>
                <Plus className="h-4 w-4" /> إنشاء أول باقة
              </Button>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-4">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between bg-white ${
                    p.isFeatured ? "border-emerald-400 ring-1 ring-emerald-200" : "border-slate-200"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-extrabold text-base text-navy-800">{p.nameAr}</h3>
                          {p.badge && <Badge variant="success" className="text-[10px]">{p.badge}</Badge>}
                        </div>
                        <div className="text-[11px] text-slate-400" dir="ltr">{p.code}</div>
                      </div>
                      <Badge variant={p.isPublic ? "success" : "muted"} className="text-[10px] flex items-center gap-1">
                        {p.isPublic ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        {p.isPublic ? "ظاهرة" : "مخفية"}
                      </Badge>
                    </div>

                    {p.taglineAr && <p className="text-xs text-slate-500">{p.taglineAr}</p>}

                    <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <div className="font-extrabold text-emerald-700 text-lg">{p.priceMonthly || "حسب الاتفاق"}</div>
                      {p.priceAnnual && <div className="text-[11px] text-slate-500">{p.priceAnnual}</div>}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="bg-slate-50 rounded p-1.5">المستخدمون: <strong>{formatLimit(p.maxUsers)}</strong></div>
                      <div className="bg-slate-50 rounded p-1.5">المجموعات: <strong>{formatLimit(p.maxGroups)}</strong></div>
                      <div className="bg-slate-50 rounded p-1.5">الاجتماعات/سنة: <strong>{formatLimit(p.maxMeetingsPerYear)}</strong></div>
                      <div className="bg-slate-50 rounded p-1.5">المساهمون: <strong>{formatLimit(p.maxShareholders)}</strong></div>
                    </div>

                    {p.features.length > 0 && (
                      <ul className="space-y-1 text-xs text-slate-600 pt-1">
                        {p.features.map((f, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-3 mt-3 border-t border-slate-100">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => openEdit(p)}>
                      <Pencil className="h-3.5 w-3.5" /> تعديل
                    </Button>
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(p)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `تعديل الباقة: ${editing.nameAr}` : "إنشاء باقة شركات جديدة"}
      >
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>اسم الباقة *</Label>
              <Input required placeholder="مثال: الباقة الأساسية" value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
            </div>
            <div>
              <Label>الرمز البرمجي (اختياري)</Label>
              <Input
                dir="ltr"
                disabled={!!editing}
                placeholder="مثال: BASIC"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>وصف مختصر</Label>
              <Input placeholder="مثال: مناسبة للشركات ذات المسؤولية المحدودة" value={taglineAr} onChange={(e) => setTaglineAr(e.target.value)} />
            </div>
            <div>
              <Label>شارة مميزة (اختياري)</Label>
              <Input placeholder="مثال: الأكثر طلباً" value={badge} onChange={(e) => setBadge(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>السعر الشهري (نص حر)</Label>
              <Input placeholder="مثال: 499 ر.س / شهرياً أو حسب الاتفاق" value={priceMonthly} onChange={(e) => setPriceMonthly(e.target.value)} />
            </div>
            <div>
              <Label>ملاحظة السعر السنوي (اختياري)</Label>
              <Input placeholder="مثال: أو 4,990 ر.س سنوياً" value={priceAnnual} onChange={(e) => setPriceAnnual(e.target.value)} />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="text-xs font-bold text-slate-700">
              حدود الاستخدام (اترك الخانة فارغة ليصبح «غير محدود»):
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label>حد المستخدمين</Label>
                <Input type="number" min={1} dir="ltr" placeholder="غير محدود" value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
              </div>
              <div>
                <Label>حد المجموعات واللجان</Label>
                <Input type="number" min={1} dir="ltr" placeholder="غير محدود" value={maxGroups} onChange={(e) => setMaxGroups(e.target.value)} />
              </div>
              <div>
                <Label>حد الاجتماعات سنوياً</Label>
                <Input type="number" min={1} dir="ltr" placeholder="غير محدود" value={maxMeetingsPerYear} onChange={(e) => setMaxMeetingsPerYear(e.target.value)} />
              </div>
              <div>
                <Label>حد المساهمين / الشركاء</Label>
                <Input type="number" min={1} dir="ltr" placeholder="غير محدود" value={maxShareholders} onChange={(e) => setMaxShareholders(e.target.value)} />
              </div>
            </div>
          </div>

          <div>
            <Label>مميزات الباقة (كل ميزة في سطر مستقل)</Label>
            <textarea
              rows={4}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"عزل كامل لبيانات الشركة\nاجتماعات أون لاين وتصويت إلكتروني\nتوقيع إلكتروني باللمس وQR الجوال"}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm leading-6"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 items-center text-xs">
            <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="accent-emerald-600" />
              عرض في الصفحة الرئيسية
            </label>
            <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-emerald-600" />
              تمييز الباقة (إطار أخضر)
            </label>
            <div className="flex items-center gap-1.5">
              <span>الترتيب:</span>
              <Input type="number" dir="ltr" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className="h-8 w-16" />
            </div>
          </div>

          <Button type="submit" variant="emerald" className="w-full" disabled={busy}>
            {busy ? "جارٍ الحفظ..." : editing ? "حفظ تعديلات الباقة" : "إنشاء الباقة"}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
