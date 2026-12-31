import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageCompanyUsers,
  isGroupSecretary,
  logAudit,
} from "@/lib/auth";
import { checkCompanyPlanLimit } from "@/lib/plan-limits";

const VALID_GROUP_TYPES = new Set(["BOARD", "SHAREHOLDERS", "PARTNERS", "COMMITTEE", "CUSTOM"]);

/**
 * قائمة المجموعات داخل حساب الشركة:
 * - حساب الشركة الرئيسي / الأعضاء يرون مجموعات الشركة.
 * - أمين سر المجموعة (GROUP_SECRETARY) يرى المجموعات المعيّن فيها فقط!
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  if (!companyId || !canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لمجموعات هذه الشركة" }, { status: 403 });
  }

  const where: Record<string, unknown> = { companyId };
  if (isGroupSecretary(session.role) && session.userId) {
    where.members = { some: { userId: session.userId, isActive: true } };
  }

  const groups = await prisma.companyGroup.findMany({
    where,
    orderBy: { createdAt: "asc" },
    include: {
      members: {
        orderBy: [{ memberRole: "asc" }, { createdAt: "asc" }],
        include: {
          user: {
            select: {
              id: true,
              name: true,
              username: true,
              nationalId: true,
              role: true,
              title: true,
              email: true,
              mobile: true,
              isActive: true,
            },
          },
        },
      },
      _count: { select: { assemblies: true, documents: true, messages: true } },
    },
  });

  // قائمة مستخدمي الشركة (لتمكين ربط مستخدم قائم بمجموعة)
  const companyUsers = canManageCompanyUsers(session, companyId)
    ? await prisma.user.findMany({
        where: { companyId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, username: true, nationalId: true, role: true, title: true },
      })
    : [];

  return NextResponse.json({ ok: true, groups, companyUsers });
}

/** إنشاء مجموعة جديدة داخل حساب الشركة (مثل: مجلس الإدارة، جمعية المساهمين، لجنة المراجعة...) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { companyId, name, groupType, description } = await req.json();
  const targetCompanyId = companyId || session.companyId;
  if (!targetCompanyId || !canManageCompanyUsers(session, targetCompanyId)) {
    return NextResponse.json(
      { error: "إنشاء المجموعات متاح لحساب الشركة الرئيسي أو أمين السر الرئيسي فقط" },
      { status: 403 }
    );
  }
  if (!name?.trim()) {
    return NextResponse.json({ error: "اسم المجموعة مطلوب" }, { status: 400 });
  }

  const planCheck = await checkCompanyPlanLimit(targetCompanyId, "groups", 1);
  if (!planCheck.ok) {
    return NextResponse.json({ error: planCheck.error }, { status: 403 });
  }

  const group = await prisma.companyGroup.create({
    data: {
      companyId: targetCompanyId,
      name: name.trim(),
      groupType: VALID_GROUP_TYPES.has(groupType) ? groupType : "CUSTOM",
      description: description?.trim() || null,
      isActive: true,
    },
  });

  await logAudit(
    null,
    session.name,
    session.role,
    "إنشاء مجموعة داخل الشركة",
    `المجموعة: ${group.name} (${group.groupType})`,
    undefined,
    targetCompanyId
  );

  return NextResponse.json({ ok: true, group });
}

/** تعديل اسم أو وصف مجموعة داخل الشركة */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { groupId, name, description, groupType, isActive } = await req.json();
  if (!groupId) return NextResponse.json({ error: "groupId مطلوب" }, { status: 400 });

  const existing = await prisma.companyGroup.findUnique({ where: { id: groupId } });
  if (!existing) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });
  if (!canManageCompanyUsers(session, existing.companyId)) {
    return NextResponse.json({ error: "غير مصرح بتعديل مجموعات هذه الشركة" }, { status: 403 });
  }

  const data: Record<string, unknown> = {};
  if (name?.trim()) data.name = name.trim();
  if (description !== undefined) data.description = description?.trim() || null;
  if (groupType && VALID_GROUP_TYPES.has(groupType)) data.groupType = groupType;
  if (isActive !== undefined) data.isActive = !!isActive;

  await prisma.companyGroup.update({ where: { id: groupId }, data });
  await logAudit(
    null,
    session.name,
    session.role,
    "تعديل مجموعة",
    `المجموعة: ${data.name || existing.name}`,
    undefined,
    existing.companyId
  );
  return NextResponse.json({ ok: true });
}

/** حذف مجموعة داخل الشركة */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { groupId } = await req.json();
  const existing = await prisma.companyGroup.findUnique({
    where: { id: groupId },
    include: { _count: { select: { assemblies: true } } },
  });
  if (!existing) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });
  if (!canManageCompanyUsers(session, existing.companyId)) {
    return NextResponse.json({ error: "غير مصرح بحذف مجموعات هذه الشركة" }, { status: 403 });
  }
  if (existing._count.assemblies > 0) {
    return NextResponse.json(
      { error: `لا يمكن حذف المجموعة لوجود (${existing._count.assemblies}) اجتماع مرتبط بها.` },
      { status: 400 }
    );
  }

  await prisma.companyGroup.delete({ where: { id: groupId } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف مجموعة",
    `المجموعة المحذوفة: ${existing.name}`,
    undefined,
    existing.companyId
  );
  return NextResponse.json({ ok: true });
}
