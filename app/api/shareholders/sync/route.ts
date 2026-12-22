import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canManageAssembly, logAudit } from "@/lib/auth";

/**
 * سحب المشاركين إلى الاجتماع من سجل الشركة:
 * - لاجتماعات مجلس الإدارة (BOARD) أو اللجان (COMMITTEE): يسحب أعضاء مجلس الإدارة/اللجنة المسمّين في الشركة.
 * - للجمعيات (ORDINARY / EXTRAORDINARY / PARTNERS): يسحب سجل المساهمين/الشركاء + أعضاء جمعية الشركاء المسمّين.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { assemblyId } = await req.json();
  const assembly = await prisma.assembly.findUnique({
    where: { id: assemblyId },
    include: { shareholders: true, company: true },
  });
  if (!assembly) {
    return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
  }
  if (!(await canManageAssembly(session, assembly))) {
    return NextResponse.json({ error: "غير مصرح بإدارة هذا الاجتماع" }, { status: 403 });
  }

  const existingIds = new Set(assembly.shareholders.map((s) => s.nationalId));
  const toInsert: {
    assemblyId: string;
    userId?: string | null;
    name: string;
    nationalId: string;
    mobile?: string | null;
    email?: string | null;
    memberRole?: string | null;
    sharesCount: number;
  }[] = [];

  if (assembly.type === "BOARD" || assembly.type === "COMMITTEE") {
    const bodyType = assembly.type === "BOARD" ? "BOARD" : "COMMITTEE";
    const members = await prisma.governanceMember.findMany({
      where: { companyId: assembly.companyId, bodyType, isActive: true },
      include: { user: { select: { id: true, nationalId: true } } },
    });
    for (const m of members) {
      const nid = m.nationalId || m.user?.nationalId || `M-${m.id.slice(-8)}`;
      if (existingIds.has(nid)) continue;
      existingIds.add(nid);
      toInsert.push({
        assemblyId: assembly.id,
        userId: m.userId,
        name: m.name,
        nationalId: nid,
        mobile: m.mobile,
        email: m.email,
        memberRole: m.positionTitle,
        sharesCount: Math.max(1, m.votingWeight || 1),
      });
    }
  } else {
    const register = await prisma.companyShareholder.findMany({
      where: { companyId: assembly.companyId },
    });
    const companyUsers = await prisma.user.findMany({
      where: { companyId: assembly.companyId },
      select: { id: true, nationalId: true },
    });
    const userByNat = new Map(companyUsers.map((u) => [u.nationalId, u.id]));

    for (const r of register) {
      if (existingIds.has(r.nationalId)) continue;
      existingIds.add(r.nationalId);
      toInsert.push({
        assemblyId: assembly.id,
        userId: userByNat.get(r.nationalId) || null,
        name: r.name,
        nationalId: r.nationalId,
        mobile: r.mobile,
        email: r.email,
        memberRole: assembly.type === "PARTNERS" ? "شريك" : "مساهم",
        sharesCount: r.sharesCount,
      });
    }

    // أيضاً سحب أي عضو مسمى في جمعية الشركاء له حصص/أسهم ولم يكن في السجل
    const partners = await prisma.governanceMember.findMany({
      where: { companyId: assembly.companyId, bodyType: "PARTNERS_ASSEMBLY", isActive: true },
      include: { user: { select: { id: true, nationalId: true } } },
    });
    for (const p of partners) {
      const nid = p.nationalId || p.user?.nationalId;
      if (!nid || existingIds.has(nid)) continue;
      existingIds.add(nid);
      toInsert.push({
        assemblyId: assembly.id,
        userId: p.userId || userByNat.get(nid) || null,
        name: p.name,
        nationalId: nid,
        mobile: p.mobile,
        email: p.email,
        memberRole: p.positionTitle,
        sharesCount: Math.max(1, p.sharesOrQuota || p.votingWeight || 1),
      });
    }
  }

  if (toInsert.length > 0) {
    await prisma.shareholder.createMany({ data: toInsert });
    await logAudit(
      assembly.id,
      session.name,
      session.role,
      "مزامنة قائمة المصوتين مع سجل الشركة",
      `تمت إضافة ${toInsert.length} مشارك/مصوّت في الاجتماع: ${assembly.title}`,
      undefined,
      assembly.companyId
    );
  }

  return NextResponse.json({
    ok: true,
    added: toInsert.length,
    assemblyTotal: assembly.shareholders.length + toInsert.length,
  });
}
