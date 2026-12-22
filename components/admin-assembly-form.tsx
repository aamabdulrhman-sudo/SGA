"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { CalendarPlus } from "lucide-react";

export type CompanyOption = {
  id: string;
  name: string;
  slug: string;
};

export type GroupOption = {
  id: string;
  name: string;
  groupType: string;
};

export default function AdminAssemblyForm({
  companies,
  fixedCompanyId,
  groups = [],
  requireGroup = false,
}: {
  companies: CompanyOption[];
  fixedCompanyId?: string;
  groups?: GroupOption[];
  requireGroup?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/assembly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: fixedCompanyId || f.get("companyId"),
          groupId: f.get("groupId") || undefined,
          title: f.get("title"),
          type: f.get("type"),
          meetingMode: f.get("meetingMode"),
          scheduledAt: f.get("scheduledAt"),
          location: f.get("location"),
          quorumPercentage: f.get("quorumPercentage"),
          streamUrl: f.get("streamUrl"),
          internalLive: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: `تم إنشاء الاجتماع كمسودة — تم سحب ${data.shareholdersPulled ?? 0} مشارك/مصوّت تلقائياً من المجموعة وسجلات الشركة`,
        });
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
          <CalendarPlus className="h-5 w-5 text-emerald-600" />
          جدولة اجتماع أون لاين أو جمعية جديدة
        </CardTitle>
        <CardDescription>
          اربط الاجتماع بإحدى مجموعات الشركة (مثل مجلس الإدارة أو جمعية المساهمين) — تُسحب قائمة الأعضاء تلقائياً مع قاعة اجتماع أون لاين مدمجة
        </CardDescription>
      </CardHeader>
      <CardContent>
        {companies.length === 0 && !fixedCompanyId ? (
          <p className="text-sm text-slate-500">أضف شركة أولاً ثم يمكنك إنشاء اجتماعاتها.</p>
        ) : (
          <form onSubmit={onSubmit} className="grid md:grid-cols-3 gap-3 items-end">
            {!fixedCompanyId && (
              <div>
                <Label>الشركة *</Label>
                <Select name="companyId" required defaultValue={companies.length === 1 ? companies[0].id : ""}>
                  <option value="" disabled>اختر الشركة...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
            )}
            {groups.length > 0 && (
              <div>
                <Label>المجموعة {requireGroup ? "*" : "(مجلس الإدارة / الجمعية...)"}</Label>
                <Select
                  name="groupId"
                  required={requireGroup}
                  defaultValue={groups.length === 1 ? groups[0].id : ""}
                >
                  {!requireGroup && <option value="">عام على مستوى الشركة</option>}
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <Label>عنوان الاجتماع / الجمعية *</Label>
              <Input name="title" required placeholder="اجتماع مجلس الإدارة رقم 1 / الجمعية العمومية 2026" />
            </div>
            <div>
              <Label>نوع الاجتماع *</Label>
              <Select name="type" defaultValue="BOARD">
                <option value="BOARD">اجتماع مجلس الإدارة</option>
                <option value="PARTNERS">اجتماع جمعية الشركاء</option>
                <option value="ORDINARY">جمعية عمومية عادية</option>
                <option value="EXTRAORDINARY">جمعية عمومية غير عادية</option>
                <option value="COMMITTEE">اجتماع لجنة (مراجعة / ترشيحات...)</option>
              </Select>
            </div>
            <div>
              <Label>نمط الاجتماع الأون لاين</Label>
              <Select name="meetingMode" defaultValue="INTERACTIVE">
                <option value="INTERACTIVE">تفاعلي أون لاين (صوت وصورة للجميع)</option>
                <option value="BROADCAST">بث مباشر (المذيع يبث والحضور يشاهدون)</option>
              </Select>
            </div>
            <div>
              <Label>التاريخ والوقت *</Label>
              <Input name="scheduledAt" type="datetime-local" required dir="ltr" />
            </div>
            <div>
              <Label>نسبة النصاب القانوني % *</Label>
              <Input name="quorumPercentage" type="number" min={1} max={100} defaultValue={50} dir="ltr" />
            </div>
            <div>
              <Label>مكان / وسيلة الانعقاد</Label>
              <Input name="location" defaultValue="عن بُعد عبر المنصة الإلكترونية" />
            </div>
            <div>
              <Label>رابط بث خارجي إضافي (اختياري)</Label>
              <Input name="streamUrl" dir="ltr" placeholder="Zoom / Teams / YouTube" />
            </div>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={busy} className="bg-emerald-600 hover:bg-emerald-700">
                {busy ? "جارٍ الإنشاء..." : "إنشاء الاجتماع"}
              </Button>
            </div>
          </form>
        )}
        {msg && (
          <p className={`mt-3 text-sm font-semibold ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>
        )}
      </CardContent>
    </Card>
  );
}
