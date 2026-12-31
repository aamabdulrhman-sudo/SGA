import { getSession, isPlatformManager } from "@/lib/auth";
import Link from "next/link";
import StorageSettings from "@/components/storage-settings";
import { ShieldCheck, Cloud, Building2, Crown, Users, Settings } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminStoragePage() {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center">
          <ShieldCheck className="h-12 w-12 mx-auto text-slate-300 mb-3" />
          <h1 className="font-bold text-lg mb-1">إعدادات التخزين السحابي</h1>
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
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg">ربط التخزين السحابي (Google Drive / OneDrive / S3 / WebDAV)</h1>
              <p className="text-xs text-slate-400">
                اختر مكان حفظ مستندات الشركات دون قيود مساحة على سيرفرك — مدير المنصة: {session.name}
              </p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <Link href="/admin" className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg font-semibold">
              <Building2 className="h-4 w-4" /> الشركات
            </Link>
            <Link href="/admin/plans" className="flex items-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 px-3 py-2 rounded-lg font-semibold">
              <Crown className="h-4 w-4" /> الباقات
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
        <StorageSettings />
      </div>
    </main>
  );
}
