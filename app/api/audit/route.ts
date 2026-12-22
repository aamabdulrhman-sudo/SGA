import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, canViewAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** سجل التدقيق المعزول لكل شركة (للمراجع الداخلي ومدير الشركة وأمناء السر والرئيس التنفيذي وأعضاء المجلس) */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !canViewAudit(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  if (!companyId || !canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لسجل تدقيق شركة أخرى" }, { status: 403 });
  }

  const logs = await prisma.auditLog.findMany({
    where: { companyId },
    orderBy: { timestamp: "desc" },
    take: 150,
    include: { assembly: { select: { id: true, title: true } } },
  });

  return NextResponse.json({ ok: true, logs });
}
