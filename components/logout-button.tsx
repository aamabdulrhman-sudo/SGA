"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export default function LogoutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={logout}
      disabled={busy}
      className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 border border-red-400/30 transition cursor-pointer ${className}`}
      title="تسجيل الخروج"
    >
      <LogOut className="h-3.5 w-3.5" />
      {busy ? "..." : "خروج"}
    </button>
  );
}
