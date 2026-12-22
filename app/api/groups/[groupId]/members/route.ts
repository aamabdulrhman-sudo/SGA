import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSession, canManageCompanyUsers, logAudit } from "@/lib/auth";
import { GROUP_MEMBER_ROLE_LABEL } from "@/lib/utils";

const VALID_MEMBER_ROLES = new Set([
  "SECRETARY",
  "CHAIR",
  "VICE_CHAIR",
  "CEO",
  "INTERNAL_AUDITOR",
  "MEMBER",
  "SHAREHOLDER",
  "PARTNER",
  "OBSERVER",
]);

/**
 * إضافة عضو أو إنشاء «حساب أمين سر خاص بهذه المجموعة» مباشرة داخل المجموعة:
 * - إما ربط مستخدم قائم داخل نفس الشركة (`userId`)
 * - أو إنشاء حساب مستخدم جديد مباشرة (`createNewUser: true`)؛ وإذا كان `memberRole === "SECRETARY"` يُنشأ تلقائياً بدور `GROUP_SECRETARY` المقيد بشؤون أمانة سر هذه المجموعة فقط!
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { groupId: string } }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const group = await prisma.companyGroup.findUnique({ where: { id: params.groupId } });
  if (!group) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });

  if (!canManageCompanyUsers(session, group.companyId)) {
    return NextResponse.json(
      { error: "إضافة الأعضاء وحساب أمين السر للمجموعة متاح لحساب الشركة الرئيسي فقط" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const memberRole = VALID_MEMBER_ROLES.has(body.memberRole) ? body.memberRole : "MEMBER";
  const positionTitle =
    body.positionTitle?.trim() ||
    (memberRole === "SECRETARY"
      ? `أمين سر ${group.name}`
      : GROUP_MEMBER_ROLE_LABEL[memberRole] || "عضو");
  const votingWeight = Math.max(1, parseInt(String(body.votingWeight || 1), 10) || 1);

  let targetUserId: string | null = null;
  let targetUserName = "";

  if (body.createNewUser) {
    const name = String(body.name || "").trim();
    const username = String(body.username || "").trim();
    const nationalId = String(body.nationalId || "").trim();
    const password = String(body.password || "");
    const email = body.email?.trim() || null;
    const mobile = body.mobile?.trim() || null;

    if (!name || !username || !nationalId || !password) {
      return NextResponse.json(
        { error: "الاسم واسم المستخدم ورقم الهوية وكلمة المرور مطلوبة لإنشاء الحساب" },
        { status: 400 }
      );
    }
    if (!/^\d{10}$/.test(nationalId)) {
      return NextResponse.json({ error: "رقم الهوية يجب أن يكون 10 أرقام" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل" }, { status: 400 });
    }

    const dupU = await prisma.user.findUnique({ where: { username } });
    if (dupU) return NextResponse.json({ error: "اسم المستخدم مستخدم مسبقاً" }, { status: 400 });

    const dupNat = await prisma.user.findFirst({
      where: { companyId: group.companyId, nationalId },
    });
    if (dupNat) {
      return NextResponse.json(
        { error: "رقم الهوية مسجل بالفعل لحساب آخر في الشركة — اختر «ربط حساب قائم» بدلاً من إنشاء جديد" },
        { status: 400 }
      );
    }

    // تحديد دور الحساب على مستوى النظام حسب دوره في المجموعة:
    // أمين سر المجموعة -> GROUP_SECRETARY (عمله مقصور على أمانة سر هذه المجموعة فقط!)
    const inferredUserRole =
      memberRole === "SECRETARY"
        ? "GROUP_SECRETARY"
        : memberRole === "CEO"
        ? "CEO"
        : memberRole === "INTERNAL_AUDITOR"
        ? "INTERNAL_AUDITOR"
        : memberRole === "SHAREHOLDER" || memberRole === "PARTNER" || group.groupType === "SHAREHOLDERS" || group.groupType === "PARTNERS"
        ? "SHAREHOLDER_MEMBER"
        : "BOARD_MEMBER";

    const createdUser = await prisma.user.create({
      data: {
        companyId: group.companyId,
        username,
        name,
        nationalId,
        email,
        mobile,
        title: positionTitle,
        passwordHash: await bcrypt.hash(password, 10),
        role: inferredUserRole,
        isActive: true,
      },
    });
    targetUserId = createdUser.id;
    targetUserName = createdUser.name;
  } else {
    const u = await prisma.user.findUnique({ where: { id: String(body.userId || "") } });
    if (!u || u.companyId !== group.companyId) {
      return NextResponse.json({ error: "الحساب المختار غير موجود أو لا ينتمي لهذه الشركة" }, { status: 400 });
    }
    targetUserId = u.id;
    targetUserName = u.name;
  }

  const membership = await prisma.groupMembership.upsert({
    where: { groupId_userId: { groupId: group.id, userId: targetUserId } },
    create: {
      groupId: group.id,
      userId: targetUserId,
      memberRole,
      positionTitle,
      votingWeight,
      isActive: true,
    },
    update: {
      memberRole,
      positionTitle,
      votingWeight,
      isActive: true,
    },
  });

  await logAudit(
    null,
    session.name,
    session.role,
    memberRole === "SECRETARY" ? "تعيين أمين سر لمجموعة" : "إضافة عضو لمجموعة",
    `${targetUserName} (${positionTitle}) ← مجموعة: ${group.name}`,
    undefined,
    group.companyId
  );

  return NextResponse.json({ ok: true, membershipId: membership.id, userId: targetUserId });
}

/** إزالة عضو من مجموعة */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { groupId: string } }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const group = await prisma.companyGroup.findUnique({ where: { id: params.groupId } });
  if (!group) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });
  if (!canManageCompanyUsers(session, group.companyId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { membershipId } = await req.json();
  const existing = await prisma.groupMembership.findFirst({
    where: { id: membershipId, groupId: group.id },
    include: { user: { select: { name: true } } },
  });
  if (!existing) return NextResponse.json({ error: "العضوية غير موجودة" }, { status: 404 });

  await prisma.groupMembership.delete({ where: { id: existing.id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "إزالة عضو من مجموعة",
    `${existing.user.name} ← مجموعة: ${group.name}`,
    undefined,
    group.companyId
  );
  return NextResponse.json({ ok: true });
}
