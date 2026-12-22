import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canViewAssembly,
  canManageAssembly,
  isPlatformManager,
  isCompanyUser,
} from "@/lib/auth";
import { ShieldAlert } from "lucide-react";
import SecretaryRoom from "@/components/rooms/secretary-room";
import MemberRoom from "@/components/rooms/member-room";
import ShareholderRoom from "@/components/rooms/shareholder-room";
import ProxyRoom from "@/components/rooms/proxy-room";

export const dynamic = "force-dynamic";

/** غرفة الاجتماع المعزولة — توجيه تلقائي حسب دور المستخدم داخل الشركة */
export default async function AssemblyRoomPage({
  params,
}: {
  params: { slug: string; assemblyId: string };
}) {
  const session = await getSession();
  if (!session) {
    redirect(`/c/${params.slug}/login?redirect=/c/${params.slug}/a/${params.assemblyId}`);
  }

  const company = await prisma.company.findUnique({
    where: { slug: params.slug },
    include: { assemblies: { where: { id: params.assemblyId } } },
  });
  if (!company) notFound();

  const assembly = company.assemblies[0];
  if (!assembly) notFound();

  // عزل تام بين الشركات وبين المجموعات لأمين سر المجموعة
  if (!(await canViewAssembly(session, assembly))) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center">
          <ShieldAlert className="h-12 w-12 mx-auto text-red-400 mb-3" />
          <h1 className="font-bold text-lg mb-1">وصول مرفوض</h1>
          <p className="text-sm text-slate-500 mb-5">هذا الاجتماع خارج نطاق مجموعتك أو تابع لشركة أخرى — لا يمكنك الدخول إليه.</p>
          <Link
            href={session.companySlug ? `/c/${session.companySlug}` : "/"}
            className="bg-emerald-600 text-white font-bold px-6 py-2.5 rounded-lg text-sm"
          >
            العودة لبوابة شركتي
          </Link>
        </div>
      </main>
    );
  }

  // 1) مدير الشركة / أمين السر العام / أمين سر هذه المجموعة / مدير المنصة -> غرفة التحكم الكاملة
  if (await canManageAssembly(session, assembly)) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ التحميل...</div>}>
        <SecretaryRoom
          assemblyId={assembly.id}
          companyId={company.id}
          companyName={company.name}
          companySlug={company.slug}
          logoUrl={company.logoUrl}
          themeColor={company.themeColor}
          isPlatformManager={isPlatformManager(session.role)}
        />
      </Suspense>
    );
  }

  // 2) أعضاء الشركة (الرئيس التنفيذي، المراجع الداخلي، أعضاء مجلس الإدارة، أعضاء جمعية المساهمين/الشركاء) -> غرفة الأعضاء
  if (isCompanyUser(session.role)) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500">جارٍ التحميل...</div>}>
        <MemberRoom
          assemblyId={assembly.id}
          companyId={company.id}
          companyName={company.name}
          companySlug={company.slug}
          logoUrl={company.logoUrl}
          themeColor={company.themeColor}
        />
      </Suspense>
    );
  }

  // 3) المساهم الخارجي / المفوض
  if (session.role === "SHAREHOLDER" && session.assemblyId === assembly.id) {
    return (
      <ShareholderRoom
        assemblyId={assembly.id}
        companyName={company.name}
        logoUrl={company.logoUrl}
        themeColor={company.themeColor}
      />
    );
  }
  if (session.role === "PROXY" && session.assemblyId === assembly.id) {
    return (
      <ProxyRoom
        assemblyId={assembly.id}
        companyName={company.name}
        logoUrl={company.logoUrl}
        themeColor={company.themeColor}
      />
    );
  }

  notFound();
}
