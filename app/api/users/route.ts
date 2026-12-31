import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  isPlatformManager,
  canManageUsers,
  canManageCompanyUsers,
  COMPANY_USER_ROLES,
  logAudit,
} from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/utils";
import { checkCompanyPlanLimit } from "@/lib/plan-limits";
import bcrypt from "bcryptjs";

const VALID_COMPANY_ROLE_SET = new Set<string>(COMPANY_USER_ROLES);

/**
 * قائمة حسابات المستخدمين:
 * - مدير المنصة: يرى كل الحسابات أو حسابات شركة محددة عبر ?companyId=...
 * - مدير حساب الشركة / أمين السر الرئيسي: يرى حسابات شركته حصراً (عزل كامل بين الشركات)
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !canManageUsers(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const requestedCompanyId = req.nextUrl.searchParams.get("companyId");
  let where: Record<string, unknown> = {};

  if (isPlatformManager(session.role)) {
    if (requestedCompanyId === "PLATFORM") {
      where = { companyId: null };
    } else if (requestedCompanyId) {
      where = { companyId: requestedCompanyId };
    }
  } else {
    // عزل صارم: مستخدم الشركة يرى مستخدمي شركته فقط مهما كان المعامل المرسل
    if (!session.companyId) {
      return NextResponse.json({ error: "الحساب غير مرتبط بشركة" }, { status: 403 });
    }
    where = { companyId: session.companyId };
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      companyId: true,
      company: { select: { id: true, name: true, slug: true } },
      username: true,
      name: true,
      nationalId: true,
      email: true,
      mobile: true,
      title: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });
  return NextResponse.json({ ok: true, users });
}

/**
 * إنشاء حساب مستخدم:
 * - داخل الشركة: إنشاء أمين سر / أمين سر رئيسي / مراجع داخلي / رئيس تنفيذي / عضو مجلس إدارة / عضو جمعية المساهمين / مدير حساب الشركة
 * - على مستوى المنصة (مدير المنصة فقط): إنشاء مدير منصة أو حساب لأي شركة محددة
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !canManageUsers(session.role)) {
    return NextResponse.json(
      { error: "غير مصرح — إدارة الحسابات متاحة لمدير الشركة أو أمين السر الرئيسي أو مدير المنصة" },
      { status: 403 }
    );
  }

  const { name, username, nationalId, password, role, companyId, email, mobile, title } =
    await req.json();

  if (!name?.trim() || !username?.trim() || !nationalId?.trim() || !password) {
    return NextResponse.json({ error: "الاسم واسم المستخدم ورقم الهوية وكلمة المرور مطلوبة" }, { status: 400 });
  }
  if (!/^\d{10}$/.test(nationalId.trim())) {
    return NextResponse.json({ error: "رقم الهوية يجب أن يكون 10 أرقام" }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل" }, { status: 400 });
  }

  const isPM = isPlatformManager(session.role);
  const targetRole: string = role || "SECRETARY";
  let targetCompanyId: string | null = null;

  if (targetRole === "PLATFORM_MANAGER") {
    if (!isPM) {
      return NextResponse.json({ error: "إنشاء حسابات مدير المنصة متاح لمدير المنصة فقط" }, { status: 403 });
    }
    targetCompanyId = null;
  } else {
    if (!VALID_COMPANY_ROLE_SET.has(targetRole)) {
      return NextResponse.json({ error: "الدور المحدد غير صالح" }, { status: 400 });
    }
    if (targetRole === "COMPANY_ADMIN" && !isPM && session.role !== "COMPANY_ADMIN") {
      return NextResponse.json(
        { error: "إنشاء حساب مدير حساب الشركة متاح لمدير الشركة أو مدير المنصة فقط" },
        { status: 403 }
      );
    }
    // فرض عزل الشركة: مستخدم الشركة لا يمكنه إنشاء حسابات إلا لشركته
    targetCompanyId = isPM ? companyId || null : session.companyId || null;
    if (!targetCompanyId) {
      return NextResponse.json({ error: "يجب تحديد الشركة المرتبطة بهذا الحساب" }, { status: 400 });
    }
    const companyExists = await prisma.company.findUnique({ where: { id: targetCompanyId }, select: { id: true } });
    if (!companyExists) {
      return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
    }
    const planCheck = await checkCompanyPlanLimit(targetCompanyId, "users", 1);
    if (!planCheck.ok) {
      return NextResponse.json({ error: planCheck.error }, { status: 403 });
    }
  }

  const cleanUsername = username.trim();
  const cleanNationalId = nationalId.trim();

  const dupUsername = await prisma.user.findUnique({ where: { username: cleanUsername } });
  if (dupUsername) {
    return NextResponse.json({ error: "اسم المستخدم مستخدم مسبقاً — اختر اسماً آخر" }, { status: 400 });
  }

  // التحقق من عدم تكرار رقم الهوية داخل نفس الشركة (أو على مستوى المنصة لمديري المنصة)
  const dupNational = await prisma.user.findFirst({
    where: { companyId: targetCompanyId, nationalId: cleanNationalId },
  });
  if (dupNational) {
    return NextResponse.json({ error: "رقم الهوية مسجل مسبقاً في حساب آخر داخل نفس الشركة" }, { status: 400 });
  }

  const user = await prisma.user.create({
    data: {
      companyId: targetCompanyId,
      username: cleanUsername,
      name: name.trim(),
      nationalId: cleanNationalId,
      email: email?.trim() || null,
      mobile: mobile?.trim() || null,
      title: title?.trim() || null,
      passwordHash: await bcrypt.hash(password, 10),
      role: targetRole,
      isActive: true,
    },
  });

  await logAudit(
    null,
    session.name,
    session.role,
    "إضافة حساب مستخدم",
    `${user.name} (${user.username}) — الدور: ${ROLE_LABEL[targetRole] || targetRole}`,
    undefined,
    targetCompanyId
  );

  return NextResponse.json({ ok: true, id: user.id });
}

/** تحديث حساب مستخدم (تفعيل/تعطيل، إعادة تعيين كلمة المرور، تعديل الاسم والدور والصفة) */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session || !canManageUsers(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { userId, isActive, password, name, role, title, email, mobile } = await req.json();
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "الحساب غير موجود" }, { status: 404 });

  const isPM = isPlatformManager(session.role);
  if (target.role === "PLATFORM_MANAGER" && !isPM) {
    return NextResponse.json({ error: "غير مصرح بتعديل حسابات مدير المنصة" }, { status: 403 });
  }
  if (!isPM && (!target.companyId || !canManageCompanyUsers(session, target.companyId))) {
    return NextResponse.json({ error: "غير مصرح — لا يمكنك تعديل حسابات شركة أخرى" }, { status: 403 });
  }
  if (target.role === "COMPANY_ADMIN" && !isPM && session.role !== "COMPANY_ADMIN") {
    return NextResponse.json({ error: "تعديل حساب مدير الشركة متاح لمدير الشركة أو مدير المنصة فقط" }, { status: 403 });
  }
  if (target.id === session.userId && isActive === false) {
    return NextResponse.json({ error: "لا يمكن تعطيل حسابك الحالي" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (isActive !== undefined) data.isActive = !!isActive;
  if (name?.trim()) data.name = name.trim();
  if (title !== undefined) data.title = title?.trim() || null;
  if (email !== undefined) data.email = email?.trim() || null;
  if (mobile !== undefined) data.mobile = mobile?.trim() || null;
  if (role && target.role !== "PLATFORM_MANAGER" && VALID_COMPANY_ROLE_SET.has(role)) {
    if (role === "COMPANY_ADMIN" && !isPM && session.role !== "COMPANY_ADMIN") {
      return NextResponse.json({ error: "الترقية لمدير شركة متاحة لمدير الشركة فقط" }, { status: 403 });
    }
    data.role = role;
  }
  if (password) {
    if (password.length < 8) {
      return NextResponse.json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل" }, { status: 400 });
    }
    data.passwordHash = await bcrypt.hash(password, 10);
  }

  await prisma.user.update({ where: { id: target.id }, data });

  const action =
    isActive !== undefined
      ? isActive
        ? "تفعيل حساب"
        : "تعطيل حساب"
      : password
      ? "إعادة تعيين كلمة مرور"
      : "تعديل حساب مستخدم";
  await logAudit(
    null,
    session.name,
    session.role,
    action,
    `الحساب: ${target.name} (${target.username})`,
    undefined,
    target.companyId
  );

  return NextResponse.json({ ok: true });
}

/** حذف حساب مستخدم (معزول لكل شركة) */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session || !canManageUsers(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { userId } = await req.json();
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: "الحساب غير موجود" }, { status: 404 });

  const isPM = isPlatformManager(session.role);
  if (target.role === "PLATFORM_MANAGER" && !isPM) {
    return NextResponse.json({ error: "غير مصرح بحذف حسابات مدير المنصة" }, { status: 403 });
  }
  if (!isPM && (!target.companyId || !canManageCompanyUsers(session, target.companyId))) {
    return NextResponse.json({ error: "غير مصرح — لا يمكنك حذف حسابات شركة أخرى" }, { status: 403 });
  }
  if (target.role === "COMPANY_ADMIN" && !isPM && session.role !== "COMPANY_ADMIN") {
    return NextResponse.json({ error: "حذف حساب مدير الشركة متاح لمدير الشركة أو مدير المنصة فقط" }, { status: 403 });
  }
  if (target.id === session.userId) {
    return NextResponse.json({ error: "لا يمكن حذف حسابك الحالي" }, { status: 400 });
  }

  await prisma.user.delete({ where: { id: target.id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف حساب مستخدم",
    `الحساب المحذوف: ${target.name} (${target.username})`,
    undefined,
    target.companyId
  );

  return NextResponse.json({ ok: true });
}
