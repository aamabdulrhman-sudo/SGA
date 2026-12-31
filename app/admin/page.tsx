import { prisma } from "@/lib/prisma";
import { getSession, isPlatformManager } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { LEGAL_FORM_LABEL, ROLE_LABEL } from "@/lib/utils";
import { PLAN_STATUS_LABEL } from "@/lib/plans";
import { listSubscriptionPlans } from "@/lib/plan-limits";
import AdminCompanyForm from "@/components/admin-company-form";
import AdminCompanyActions from "@/components/admin-company-actions";
import LogoAvatar from "@/components/logo-avatar";
import LogoutButton from "@/components/logout-button";
import { Building2, ArrowLeft, ShieldCheck, Users, Settings, Home, FolderLock, Video, Crown, Cloud } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSession();

  // مستخدمو الشركات يُوجَّهون مباشرة إلى بوابة شركتهم المعزولة — لا يمكنهم رؤية قائمة الشركات الأخرى أبداً
  if (session && !isPlatformManager(session.role)) {
    if (session.companySlug) {
      redirect(`/c/${session.companySlug}`);
    }
    redirect("/login");
  }

  if (!session || !isPlatformManager(session.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center">
          <ShieldCheck className="h-12 w-12 mx-auto text-slate-300 mb-3" />
          <h1 className="font-bold text-lg mb-1">لوحة إدارة المنصة</h1>
          <p className="text-sm text-slate-500 mb-5">هذه الصفحة مخصصة لمدير المنصة فقط.</p>
          <Link href="/login" className="bg-emerald-600 text-white font-bold px-6 py-2.5 rounded-lg text-sm">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  const [companies, plans] = await Promise.all([
    prisma.company.findMany({
      include: {
        _count: {
          select: {
            users: true,
            assemblies: true,
            registerShareholders: true,
            governanceMembers: true,
            documents: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    listSubscriptionPlans(false),
  ]);
  const planByCode = new Map(plans.map((p) => [p.code, p]));

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      <header className="bg-navy-800 text-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg">لوحة إدارة المنصة (مستوى النظام)</h1>
              <p className="text-xs text-slate-400">
                إنشاء وعزل حسابات الشركات المستقلة — {session.name}
                <Badge className="mr-2 bg-emerald-600">{ROLE_LABEL[session.role] || session.role}</Badge>
              </p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <Link href="/admin/plans" className="flex items-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/30 px-3 py-2 rounded-lg font-semibold">
              <Crown className="h-4 w-4" /> إدارة الباقات
            </Link>
            <Link href="/admin/storage" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Cloud className="h-4 w-4" /> التخزين السحابي
            </Link>
            <Link href="/admin/users" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Users className="h-4 w-4" /> جميع الحسابات
            </Link>
            <Link href="/admin/settings" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Settings className="h-4 w-4" /> إعدادات الرسائل
            </Link>
            <Link href="/" className="flex items-center gap-1.5 text-slate-300 hover:text-white px-2">
              <Home className="h-4 w-4" />
            </Link>
            <LogoutButton />
          </nav>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 mt-5 space-y-5">
        <AdminCompanyForm plans={plans} />

        <div className="grid md:grid-cols-2 gap-5">
          {companies.map((c) => (
            <Card key={c.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <LogoAvatar logoUrl={c.logoUrl} name={c.name} themeColor={c.themeColor} size={46} />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CardTitle className="text-base">{c.name}</CardTitle>
                        {c.planCode && planByCode.get(c.planCode) && (
                          <Badge variant="success" className="text-[10px]">
                            {planByCode.get(c.planCode)!.nameAr}
                          </Badge>
                        )}
                        {c.planStatus !== "ACTIVE" && (
                          <Badge variant={c.planStatus === "SUSPENDED" ? "danger" : "warning"} className="text-[10px]">
                            {PLAN_STATUS_LABEL[c.planStatus] || c.planStatus}
                          </Badge>
                        )}
                      </div>
                      <CardDescription>
                        {LEGAL_FORM_LABEL[c.legalForm] || c.legalForm} • س.ت: {c.crNumber} •{" "}
                        <span dir="ltr">/c/{c.slug}</span>
                      </CardDescription>
                    </div>
                  </div>
                  <AdminCompanyActions
                    plans={plans}
                    company={{
                      id: c.id,
                      name: c.name,
                      slug: c.slug,
                      crNumber: c.crNumber,
                      themeColor: c.themeColor,
                      logoUrl: c.logoUrl,
                      planCode: c.planCode,
                      planStatus: c.planStatus,
                      planExpiresAt: c.planExpiresAt ? c.planExpiresAt.toISOString() : null,
                    }}
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                    <div className="font-extrabold text-base text-navy-800">{c._count.users}</div>
                    <div className="text-slate-500">مستخدمون</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                    <div className="font-extrabold text-base text-navy-800">{c._count.governanceMembers}</div>
                    <div className="text-slate-500">المجلس/الشركاء</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                    <div className="font-extrabold text-base text-navy-800">{c._count.assemblies}</div>
                    <div className="text-slate-500">اجتماعات</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
                    <div className="font-extrabold text-base text-navy-800">{c._count.documents}</div>
                    <div className="text-slate-500">مستندات</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <FolderLock className="h-3.5 w-3.5 text-emerald-600" />
                    رابط دخول الشركة: <code dir="ltr" className="bg-slate-100 px-1.5 py-0.5 rounded">/c/{c.slug}/login</code>
                  </span>
                  <Link
                    href={`/c/${c.slug}`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                  >
                    <Video className="h-3.5 w-3.5" /> دخول بوابة الشركة المعزولة <ArrowLeft className="h-3 w-3" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </main>
  );
}
