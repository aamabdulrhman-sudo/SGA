import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canManageAssembly, canAccessCompany, logAudit } from "@/lib/auth";

/** Toggle / set attendance (strictly company-scoped) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

  const { shareholderId, present, proxyId } = await req.json();

  if (proxyId && session.role === "PROXY" && session.proxyIds?.includes(proxyId)) {
    const rec = await prisma.proxy.findUnique({
      where: { id: proxyId },
      include: { shareholder: true, assembly: true },
    });
    if (!rec || !canAccessCompany(session, rec.assembly.companyId)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    await prisma.proxy.update({
      where: { id: proxyId },
      data: { proxyAttended: !!present, proxyAttendedAt: present ? new Date() : null },
    });
    if (present) {
      await logAudit(
        rec.assemblyId,
        session.name,
        "PROXY",
        "تسجيل حضور بالوكالة",
        `نيابة عن: ${rec.shareholder.name} | الأسهم: ${rec.shareholder.sharesCount}`,
        undefined,
        rec.assembly.companyId
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (!shareholderId) return NextResponse.json({ error: "shareholderId مطلوب" }, { status: 400 });

  const target = await prisma.shareholder.findUnique({
    where: { id: shareholderId },
    include: { assembly: true },
  });
  if (!target) return NextResponse.json({ error: "المشارك غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, target.assembly.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا الاجتماع تابع لشركة أخرى" }, { status: 403 });
  }

  // إدارة الاجتماع في نفس الشركة أو أمين سر المجموعة
  if (await canManageAssembly(session, target.assembly)) {
    const sh = await prisma.shareholder.update({
      where: { id: shareholderId },
      data: { isPresent: !!present, attendedAt: present ? new Date() : null },
    });
    await logAudit(
      sh.assemblyId,
      session.name,
      session.role,
      present ? "تسجيل حضور" : "إلغاء حضور",
      `المشارك: ${sh.name} (الوزن: ${sh.sharesCount})`,
      undefined,
      target.assembly.companyId
    );
    return NextResponse.json({ ok: true });
  }

  // تسجيل الحضور الشخصي للمساهم أو عضو الشركة المطابق
  const isSelf =
    (session.role === "SHAREHOLDER" && shareholderId === session.shareholderId) ||
    (!!session.userId && target.userId === session.userId) ||
    target.nationalId === session.identifier;

  if (isSelf) {
    const sh = await prisma.shareholder.update({
      where: { id: shareholderId },
      data: { isPresent: !!present, attendedAt: present ? new Date() : null },
    });
    if (present) {
      await logAudit(
        sh.assemblyId,
        sh.name,
        session.role,
        "تسجيل حضور أصالة",
        `الوزن: ${sh.sharesCount}`,
        undefined,
        target.assembly.companyId
      );
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
}
