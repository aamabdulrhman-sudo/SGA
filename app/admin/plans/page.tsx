import { getSession, isPlatformManager } from "@/lib/auth";
import Link from "next/link";
import AdminPlansManager from "@/components/admin-plans-manager";
import { ShieldCheck, Crown, Building2, Users, Settings, Cloud } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminPlansPage() {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center">
          <ShieldCheck className="h-12 w-12 mx-auto text-slate-300 mb-3" />
          <h1 className="font-bold text-lg mb-1">إدارة باقات الشركات</h1>
          <p className="text-sm text-slate-500 mb-5">هذه الصفحة متاحة لمدير المنصة فقط.</p>
          <Link href="/login" className="bg-emerald-600 text-white font-bold px-6 py-2.5 rounded-lg text-sm">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-20">
      <header className="bg-navy-800 text-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg">إدارة باقات الشركات</h1>
              <p className="text-xs text-slate-400">
                صمّم باقاتك وأسعارك وحدودك بحرية كاملة — مدير المنصة: {session.name}
              </p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <Link href="/admin" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Building2 className="h-4 w-4" /> الشركات
            </Link>
            <Link href="/admin/storage" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Cloud className="h-4 w-4" /> التخزين السحابي
            </Link>
            <Link href="/admin/users" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Users className="h-4 w-4" /> الحسابات
            </Link>
            <Link href="/admin/settings" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Settings className="h-4 w-4" /> الرسائل
            </Link>
          </nav>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 mt-5">
        <AdminPlansManager />
      </div>
    </main>
  );
}
