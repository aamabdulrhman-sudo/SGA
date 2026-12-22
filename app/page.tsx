import Link from "next/link";
import { redirect } from "next/navigation";
import { setupCompleted, getSession } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import {
  ShieldCheck,
  Vote,
  FileSignature,
  Users,
  Video,
  Building2,
  FolderLock,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const needsSetup = !(await setupCompleted());
  if (needsSetup) {
    redirect("/setup");
  }

  const session = await getSession();
  const dashboardHref =
    session?.role === "PLATFORM_MANAGER"
      ? "/admin"
      : session?.companySlug
      ? `/c/${session.companySlug}`
      : "/login";

  return (
    <main className="min-h-screen bg-gradient-to-b from-navy-800 via-navy-800 to-slate-900 text-white">
      <header className="max-w-6xl mx-auto px-6 pt-8 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">منصة SGA لحوكمة الشركات والجمعيات</h1>
            <p className="text-xs text-slate-400">بيئة مستقلة ومعزولة لكل شركة — اجتماعات، تصويت، ومحاضر موقّعة إلكترونياً</p>
          </div>
        </div>
        <Link
          href={dashboardHref}
          className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition"
        >
          {session ? "الدخول لبوابتي" : "تسجيل الدخول"}
        </Link>
      </header>

      <section className="max-w-6xl mx-auto px-6 py-14 text-center">
        <Badge className="bg-emerald-600/20 text-emerald-300 border border-emerald-600/30 mb-5">
          منصة حوكمة شركات متعددة المستأجرين (عزل تام للحسابات والمستندات)
        </Badge>
        <h2 className="text-4xl md:text-5xl font-extrabold leading-snug mb-5">
          إدارة مجالس الإدارة وجمعيات الشركاء والمساهمين
          <span className="block text-emerald-400 mt-2">بحسابات مستقلة، اجتماعات أون لاين، ومحاضر موقّعة إلكترونياً</span>
        </h2>
        <p className="text-slate-300 max-w-2xl mx-auto leading-8">
          مساحة خاصة ومعزولة لكل شركة لإدارة مستخدميها (أمناء السر، المراجع الداخلي، الرئيس التنفيذي، أعضاء مجلس الإدارة والشركاء)،
          تسمية الهيئات، عقد الاجتماعات أون لاين، التصويت المرجّح، وإعداد وتوقيع المحاضر من أطرافها داخل المنصة.
        </p>
        <p className="text-sm text-slate-400 max-w-2xl mx-auto mt-6 bg-white/5 border border-white/10 rounded-xl p-4 leading-7">
          كل شركة معزولة تماماً ببياناتها ومستخدميها ومستنداتها — لا يوجد أي تداخل بين حسابات الشركات أو وثائقها.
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
              t: "أدوار حوكمة متكاملة",
              d: "إنشاء حسابات متعددة لكل شركة: مدير شركة، أمناء سر، مراجع داخلي، رئيس تنفيذي، أعضاء مجلس الإدارة والشركاء.",
            },
            {
              icon: ShieldCheck,
              t: "تسمية مجلس الإدارة وجمعية الشركاء",
              d: "تخصيص الشكل القانوني ومسميات الهيئات وتسمية أعضاء مجلس الإدارة وجمعية الشركاء/المساهمين واللجان.",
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
              d: "توليد وتحرير المحاضر من نتائج التصويت وتوقيعها إلكترونياً من جميع الأطراف ببصمة تحقق رقمية وطباعة PDF.",
            },
          ].map((f) => (
            <div key={f.t} className="bg-white/5 border border-white/10 rounded-xl p-5 backdrop-blur">
              <f.icon className="h-7 w-7 text-emerald-400 mb-3" />
              <h3 className="font-bold mb-1.5">{f.t}</h3>
              <p className="text-sm text-slate-400 leading-6">{f.d}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 inline-flex items-center gap-2 text-xs text-slate-400 bg-white/5 border border-white/10 rounded-full px-4 py-2">
          <FolderLock className="h-4 w-4 text-emerald-400" />
          خزنة مستندات مشفرة ومعزولة لكل شركة — الوصول مقيد بمستخدمي الشركة المصرح لهم فقط
        </div>
      </section>

      <footer className="border-t border-white/10 py-6 text-center text-sm text-slate-500">
        منصة SGA لحوكمة الشركات والجمعيات العمومية — جميع العمليات والتوقيعات موثقة في سجل تدقيق معزول لكل شركة
      </footer>
    </main>
  );
}
