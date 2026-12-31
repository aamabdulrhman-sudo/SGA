import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canManageGroup, canManageAssembly, logAudit } from "@/lib/auth";
import { ASSEMBLY_TYPE_LABEL } from "@/lib/utils";
import { checkCompanyPlanLimit } from "@/lib/plan-limits";

const VALID_STATUSES = ["DRAFT", "ACTIVE", "CLOSED"];
const VALID_TYPES = ["ORDINARY", "EXTRAORDINARY", "PARTNERS", "BOARD", "COMMITTEE"];
const VALID_MODES = ["INTERACTIVE", "BROADCAST"];

/** Create meeting / assembly — linked to a CompanyGroup if provided, strictly scoped for GROUP_SECRETARY */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const {
    companyId,
    groupId,
    title,
    type,
    meetingMode,
    scheduledAt,
    location,
    streamUrl,
    internalLive,
    quorumPercentage,
  } = await req.json();

  const targetCompanyId = companyId || session.companyId;
  if (!targetCompanyId || !title?.trim() || !scheduledAt) {
    return NextResponse.json({ error: "البيانات غير مكتملة" }, { status: 400 });
  }

  let resolvedGroupId: string | null = null;
  if (groupId) {
    const grp = await prisma.companyGroup.findUnique({ where: { id: groupId } });
    if (!grp || grp.companyId !== targetCompanyId) {
      return NextResponse.json({ error: "المجموعة المختارة لا تنتمي لهذه الشركة" }, { status: 400 });
    }
    resolvedGroupId = grp.id;
  }

  if (!(await canManageGroup(session, targetCompanyId, resolvedGroupId))) {
    return NextResponse.json(
      { error: "غير مصرح بإنشاء اجتماع لهذه المجموعة — أمين سر المجموعة يدير مجموعته فقط" },
      { status: 403 }
    );
  }

  const company = await prisma.company.findUnique({ where: { id: targetCompanyId } });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }
  const planCheck = await checkCompanyPlanLimit(targetCompanyId, "meetings", 1);
  if (!planCheck.ok) {
    return NextResponse.json({ error: planCheck.error }, { status: 403 });
  }
  const scheduled = new Date(scheduledAt);
  if (isNaN(scheduled.getTime())) {
    return NextResponse.json({ error: "تاريخ الاجتماع غير صالح" }, { status: 400 });
  }

  const cleanType = VALID_TYPES.includes(type) ? type : "ORDINARY";
  const cleanMode = VALID_MODES.includes(meetingMode) ? meetingMode : "INTERACTIVE";

  const assembly = await prisma.assembly.create({
    data: {
      companyId: targetCompanyId,
      groupId: resolvedGroupId,
      title: title.trim(),
      type: cleanType,
      meetingMode: cleanMode,
      scheduledAt: scheduled,
      location: location?.trim() || "عن بُعد عبر المنصة الإلكترونية",
      streamUrl: streamUrl?.trim() || null,
      internalLive: internalLive !== undefined ? !!internalLive : true,
      quorumPercentage: Number(quorumPercentage) || 50,
      status: "DRAFT",
    },
  });

  // سحب المشاركين المصوتين تلقائياً:
  // 1) أعضاء المجموعة المرتبطة (عدا أمين السر والمراقب والمراجع الداخلي)
  // 2) بالإضافة لسجل المساهمين/الشركاء أو أعضاء الحوكمة
  const participants: {
    assemblyId: string;
    userId?: string | null;
    name: string;
    nationalId: string;
    mobile?: string | null;
    email?: string | null;
    memberRole?: string | null;
    sharesCount: number;
  }[] = [];

  const seenNat = new Set<string>();
  const companyUsers = await prisma.user.findMany({
    where: { companyId: targetCompanyId },
    select: { id: true, nationalId: true },
  });
  const userByNat = new Map(companyUsers.map((u) => [u.nationalId, u.id]));

  if (resolvedGroupId) {
    const groupMembers = await prisma.groupMembership.findMany({
      where: {
        groupId: resolvedGroupId,
        isActive: true,
        memberRole: { notIn: ["SECRETARY", "INTERNAL_AUDITOR", "OBSERVER"] },
      },
      include: { user: true },
    });
    for (const gm of groupMembers) {
      if (!gm.user.isActive || seenNat.has(gm.user.nationalId)) continue;
      seenNat.add(gm.user.nationalId);
      participants.push({
        assemblyId: assembly.id,
        userId: gm.userId,
        name: gm.user.name,
        nationalId: gm.user.nationalId,
        mobile: gm.user.mobile,
        email: gm.user.email,
        memberRole: gm.positionTitle || gm.user.title || "عضو",
        sharesCount: Math.max(1, gm.votingWeight || 1),
      });
    }
  }

  if (cleanType === "BOARD" || cleanType === "COMMITTEE") {
    const bodyType = cleanType === "BOARD" ? "BOARD" : "COMMITTEE";
    const members = await prisma.governanceMember.findMany({
      where: { companyId: targetCompanyId, bodyType, isActive: true },
      include: { user: { select: { id: true, nationalId: true } } },
    });
    for (const m of members) {
      const nid = m.nationalId || m.user?.nationalId || `M-${m.id.slice(-8)}`;
      if (seenNat.has(nid)) continue;
      seenNat.add(nid);
      participants.push({
        assemblyId: assembly.id,
        userId: m.userId || userByNat.get(nid) || null,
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
      where: { companyId: targetCompanyId },
    });
    for (const r of register) {
      if (seenNat.has(r.nationalId)) continue;
      seenNat.add(r.nationalId);
      participants.push({
        assemblyId: assembly.id,
        userId: userByNat.get(r.nationalId) || null,
        name: r.name,
        nationalId: r.nationalId,
        mobile: r.mobile,
        email: r.email,
        memberRole: cleanType === "PARTNERS" ? "شريك" : "مساهم",
        sharesCount: r.sharesCount,
      });
    }
    const partners = await prisma.governanceMember.findMany({
      where: { companyId: targetCompanyId, bodyType: "PARTNERS_ASSEMBLY", isActive: true },
      include: { user: { select: { id: true, nationalId: true } } },
    });
    for (const p of partners) {
      const nid = p.nationalId || p.user?.nationalId;
      if (!nid || seenNat.has(nid)) continue;
      seenNat.add(nid);
      participants.push({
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

  if (participants.length > 0) {
    await prisma.shareholder.createMany({ data: participants });
  }

  await logAudit(
    assembly.id,
    session.name,
    session.role,
    "إنشاء اجتماع / جمعية",
    `${assembly.title} (${ASSEMBLY_TYPE_LABEL[cleanType]}) — الشركة: ${company.name} — تم سحب ${participants.length} مشارك`,
    undefined,
    targetCompanyId
  );
  return NextResponse.json({
    ok: true,
    assemblyId: assembly.id,
    shareholdersPulled: participants.length,
  });
}

/** Update meeting status / stream / mode (company manager OR group secretary of that group) */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { assemblyId, status, streamUrl, internalLive, meetingMode, location } = await req.json();
  const assembly = await prisma.assembly.findUnique({ where: { id: assemblyId } });
  if (!assembly) {
    return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
  }
  if (!(await canManageAssembly(session, assembly))) {
    return NextResponse.json({ error: "غير مصرح بتعديل هذا الاجتماع" }, { status: 403 });
  }
  if (status && !VALID_STATUSES.includes(status)) {
    return NextResponse.json({ error: "حالة غير صالحة" }, { status: 400 });
  }
  const data: Record<string, unknown> = {};
  if (status) data.status = status;
  if (streamUrl !== undefined) data.streamUrl = typeof streamUrl === "string" ? streamUrl.trim() || null : null;
  if (internalLive !== undefined) data.internalLive = !!internalLive;
  if (meetingMode && VALID_MODES.includes(meetingMode)) data.meetingMode = meetingMode;
  if (location !== undefined) data.location = location?.trim() || null;

  const updated = await prisma.assembly.update({ where: { id: assemblyId }, data });
  await logAudit(
    updated.id,
    session.name,
    session.role,
    internalLive !== undefined ? "تحديث إعدادات الاجتماع الأون لاين" : "تحديث حالة الاجتماع",
    `الحالة: ${updated.status} — الوضع: ${updated.meetingMode}`,
    undefined,
    assembly.companyId
  );
  return NextResponse.json({ ok: true });
}

/** Delete draft meeting (company manager OR group secretary of that group) */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { assemblyId } = await req.json();
  const assembly = await prisma.assembly.findUnique({
    where: { id: assemblyId },
    include: { _count: { select: { shareholders: true, agendaItems: true } } },
  });
  if (!assembly) {
    return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
  }
  if (!(await canManageAssembly(session, assembly))) {
    return NextResponse.json({ error: "غير مصرح بحذف هذا الاجتماع" }, { status: 403 });
  }
  if (assembly.status !== "DRAFT") {
    return NextResponse.json(
      { error: "لا يمكن حذف اجتماع منشور — يمكن حذف المسودات فقط" },
      { status: 400 }
    );
  }
  await prisma.assembly.delete({ where: { id: assemblyId } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف اجتماع (مسودة)",
    `الاجتماع المحذوف: ${assembly.title}`,
    undefined,
    assembly.companyId
  );
  return NextResponse.json({ ok: true });
}
