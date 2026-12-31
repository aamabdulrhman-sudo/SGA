import Link from "next/link";
import { redirect } from "next/navigation";
import { setupCompleted, getSession } from "@/lib/auth";
import { formatLimit } from "@/lib/plans";
import { listSubscriptionPlans } from "@/lib/plan-limits";
import { Badge } from "@/components/ui/badge";
import {
  ShieldCheck,
  Vote,
  FileSignature,
  Users,
  Video,
  Building2,
  FolderLock,
  Sparkles,
  Check,
  Crown,
  Play,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const needsSetup = !(await setupCompleted());
  if (needsSetup) {
    redirect("/setup");
  }

  const [session, publicPlans] = await Promise.all([
    getSession(),
    listSubscriptionPlans(true),
  ]);
  const dashboardHref =
    session?.role === "PLATFORM_MANAGER"
      ? "/admin"
      : session?.companySlug
      ? `/c/${session.companySlug}`
      : "/login";

  return (
    <main className="min-h-screen bg-gradient-to-b from-navy-800 via-navy-800 to-slate-900 text-white">
      <header className="max-w-6xl mx-auto px-6 pt-8 pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">منصة SGA لحوكمة الشركات والجمعيات</h1>
            <p className="text-xs text-slate-400">بيئة مستقلة ومعزولة لكل شركة — اجتماعات، تصويت، ومحاضر موقّعة إلكترونياً</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {publicPlans.length > 0 && (
            <a
              href="#plans"
              className="text-slate-300 hover:text-white text-sm font-semibold px-3 py-2 transition"
            >
              باقات الشركات
            </a>
          )}
          <Link
            href="/demo"
            className="inline-flex items-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-sm font-bold px-4 py-2.5 rounded-lg transition"
          >
            <Sparkles className="h-4 w-4" />
            جرّب الحساب التجريبي
          </Link>
          <Link
            href={dashboardHref}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition"
          >
            {session ? "الدخول لبوابتي" : "تسجيل الدخول"}
          </Link>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-6 py-12 text-center">
        <Badge className="bg-emerald-600/20 text-emerald-300 border border-emerald-600/30 mb-5">
          منصة حوكمة شركات متعددة المستأجرين (عزل تام للحسابات والمستندات)
        </Badge>
        <h2 className="text-4xl md:text-5xl font-extrabold leading-snug mb-5">
          إدارة مجالس الإدارة وجمعيات الشركاء والمساهمين
          <span className="block text-emerald-400 mt-2">بحسابات مستقلة، اجتماعات أون لاين، ومحاضر موقّعة إلكترونياً</span>
        </h2>
        <p className="text-slate-300 max-w-2xl mx-auto leading-8">
          مساحة خاصة ومعزولة لكل شركة لإدارة مستخدميها (أمناء السر، المراجع الداخلي، الرئيس التنفيذي، أعضاء مجلس الإدارة والشركاء)،
          تسمية الهيئات، عقد الاجتماعات أون لاين، التصويت المرجّح، وإعداد وتوقيع المحاضر والتقارير السنوية داخل المنصة.
        </p>

        {/* أزرار الإجراء الرئيسية: التجربة الفورية + الباقات + الدخول */}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm md:text-base px-6 py-3.5 rounded-xl shadow-lg transition"
          >
            <Play className="h-4 w-4 fill-current" />
            جرّب المنصة الآن مجاناً (حساب تجريبي بدون حفظ)
          </Link>
          {publicPlans.length > 0 && (
            <a
              href="#plans"
              className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-sm md:text-base px-6 py-3.5 rounded-xl transition"
            >
              <Crown className="h-4 w-4 text-amber-400" />
              استعراض باقات الشركات
            </a>
          )}
        </div>
        <p className="text-xs text-slate-400 mt-3">
          الحساب التجريبي يتيح لك تجربة التصويت، المحاضر، التوقيع الإلكتروني، التقارير السنوية، والمراسلات فورياً — ولا يحفظ أي بيانات بعد الإغلاق.
        </p>

        <div className="grid md:grid-cols-3 gap-4 mt-12 text-right">
          {[
            {
              icon: Building2,
              t: "عزل كامل لكل شركة وحساباتها",
              d: "لكل شركة حسابها ومستخدموها المستقلون وبوابتها الخاصة ورابط دخول مستقل دون أي تداخل مع شركات أخرى.",
            },
            {
              icon: Users,
              t: "أدوار حوكمة ومجموعات مستقلة",
              d: "مجلس الإدارة، جمعية المساهمين/الشركاء، واللجان المنبثقة — ولكل مجموعة أمين سر مستقل ومراسلات داخلية.",
            },
            {
              icon: ShieldCheck,
              t: "تقارير سنوية وتسمية للهيئات",
              d: "تسمية أعضاء المجلس واللجان وإصدار التقارير السنوية بتوصيات مسحوبة من المحاضر وموقّعة من الرئيس.",
            },
            {
              icon: Video,
              t: "عقد الاجتماعات أون لاين داخل المنصة",
              d: "غرف اجتماعات تفاعلية صوت وصورة ومشاركة شاشة ودردشة لحظية لكل شركة داخل المنصة مباشرة.",
            },
            {
              icon: Vote,
              t: "تصويت إلكتروني ونصاب لحظي",
              d: "تصويت اعتيادي وتراكمي، اعتماد التوكيلات، احتساب النصاب القانوني لحظياً وسجل تدقيق شامل.",
            },
            {
              icon: FileSignature,
              t: "إعداد وتوقيع المحاضر إلكترونياً",
              d: "توليد المحاضر من نتائج التصويت وتوقيعها باللمس أو مسح QR الجوال مع حفظ التوقيع وطباعة PDF.",
            },
          ].map((f) => (
            <div key={f.t} className="bg-white/5 border border-white/10 rounded-xl p-5 backdrop-blur">
              <f.icon className="h-7 w-7 text-emerald-400 mb-3" />
              <h3 className="font-bold mb-1.5">{f.t}</h3>
              <p className="text-sm text-slate-400 leading-6">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* قسم باقات الشركات — يُعرض فقط من الباقات التي أنشأها مدير المنصة في /admin/plans */}
      {publicPlans.length > 0 && (
        <section id="plans" className="max-w-6xl mx-auto px-6 py-14 border-t border-white/10">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <Badge className="bg-amber-500/20 text-amber-300 border border-amber-400/30 mb-3">
              باقات الشركات والاشتراكات
            </Badge>
            <h2 className="text-3xl md:text-4xl font-extrabold mb-3">باقات الشركات</h2>
            <p className="text-sm text-slate-300 leading-7">
              اختر الباقة المناسبة لحجم شركتك — جميع الباقات تشمل عزلاً كاملاً للحسابات والمستندات وتوقيعاً إلكترونياً معتمداً.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 text-right items-stretch">
            {publicPlans.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-2xl p-6 flex flex-col justify-between border transition ${
                  plan.isFeatured
                    ? "bg-emerald-950/60 border-emerald-400 shadow-2xl shadow-emerald-950/50 relative"
                    : "bg-white/5 border-white/15"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-xl font-extrabold text-white">{plan.nameAr}</h3>
                    {plan.badge && (
                      <Badge className={plan.isFeatured ? "bg-emerald-500 text-slate-950 font-extrabold" : "bg-white/15 text-slate-200"}>
                        {plan.badge}
                      </Badge>
                    )}
                  </div>
                  {plan.taglineAr && <p className="text-xs text-slate-300 mb-5 leading-6">{plan.taglineAr}</p>}

                  {(plan.priceMonthly || plan.priceAnnual) && (
                    <div className="pb-5 mb-5 border-b border-white/10">
                      {plan.priceMonthly && (
                        <div className="text-2xl font-extrabold text-emerald-400">{plan.priceMonthly}</div>
                      )}
                      {plan.priceAnnual && <div className="text-[11px] text-slate-400 mt-1">{plan.priceAnnual}</div>}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 mb-5 text-[11px]">
                    <div className="bg-white/5 rounded-lg p-2 border border-white/10">
                      <span className="text-slate-400 block">المستخدمون</span>
                      <strong className="text-white">{formatLimit(plan.maxUsers)}</strong>
                    </div>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/10">
                      <span className="text-slate-400 block">المجموعات واللجان</span>
                      <strong className="text-white">{formatLimit(plan.maxGroups)}</strong>
                    </div>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/10">
                      <span className="text-slate-400 block">الاجتماعات سنوياً</span>
                      <strong className="text-white">{formatLimit(plan.maxMeetingsPerYear)}</strong>
                    </div>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/10">
                      <span className="text-slate-400 block">المساهمون / الشركاء</span>
                      <strong className="text-white">{formatLimit(plan.maxShareholders)}</strong>
                    </div>
                  </div>

                  {plan.features.length > 0 && (
                    <ul className="space-y-2.5 text-xs text-slate-200 mb-6">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2 leading-5">
                          <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2 pt-3 border-t border-white/10">
                  <Link
                    href="/demo"
                    className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-extrabold transition ${
                      plan.isFeatured
                        ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                        : "bg-white/10 hover:bg-white/20 text-white"
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    جرّب المنصة مجاناً الآن
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="max-w-6xl mx-auto px-6 pb-10 text-center">
        <div className="inline-flex items-center gap-2 text-xs text-slate-400 bg-white/5 border border-white/10 rounded-full px-4 py-2">
          <FolderLock className="h-4 w-4 text-emerald-400" />
          خزنة مستندات معزولة لكل شركة مع دعم الربط المباشر بخدمات التخزين السحابي (Google Drive / OneDrive / S3 / WebDAV)
        </div>
      </div>

      <footer className="border-t border-white/10 py-6 text-center text-sm text-slate-500">
        منصة SGA لحوكمة الشركات والجمعيات العمومية — جميع العمليات والتوقيعات موثقة في سجل تدقيق معزول لكل شركة
      </footer>
    </main>
  );
}
