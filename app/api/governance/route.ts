import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageCompany,
  canManageCompanyUsers,
  logAudit,
} from "@/lib/auth";
import { GOVERNANCE_BODY_LABEL } from "@/lib/utils";

const VALID_BODIES = new Set(["BOARD", "PARTNERS_ASSEMBLY", "COMMITTEE"]);
const VALID_CATEGORIES = new Set([
  "CHAIR",
  "VICE_CHAIR",
  "EXECUTIVE",
  "NON_EXECUTIVE",
  "INDEPENDENT",
  "SECRETARY",
  "PARTNER",
  "SHAREHOLDER",
  "MEMBER",
]);

/** جلب أعضاء مجلس الإدارة وجمعية الشركاء/المساهمين واللجان لشركة محددة (معزول بالكامل) */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  const bodyType = req.nextUrl.searchParams.get("bodyType");
  if (!companyId) return NextResponse.json({ error: "companyId مطلوب" }, { status: 400 });

  if (!canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لبيانات هذه الشركة" }, { status: 403 });
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, legalForm: true, boardName: true, assemblyBodyName: true },
  });
  if (!company) return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });

  const members = await prisma.governanceMember.findMany({
    where: {
      companyId,
      ...(bodyType && VALID_BODIES.has(bodyType) ? { bodyType } : {}),
    },
    include: {
      user: { select: { id: true, username: true, role: true, isActive: true } },
    },
    orderBy: [{ bodyType: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({ ok: true, company, members });
}

/** تسمية وإضافة عضو في مجلس الإدارة أو جمعية الشركاء/المساهمين أو اللجان */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const body = await req.json();
  const companyId: string | undefined = body.companyId || session.companyId;
  if (!companyId || !canManageCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بإدارة هيئات الحوكمة لهذه الشركة" }, { status: 403 });
  }

  const {
    bodyType,
    name,
    positionTitle,
    memberCategory,
    nationalId,
    email,
    mobile,
    sharesOrQuota,
    votingWeight,
    termStart,
    termEnd,
    userId,
    createAccount,
    username,
    password,
    accountRole,
    syncToRegister,
  } = body;

  if (!VALID_BODIES.has(bodyType)) {
    return NextResponse.json({ error: "نوع الهيئة غير صالح (BOARD | PARTNERS_ASSEMBLY | COMMITTEE)" }, { status: 400 });
  }
  if (!name?.trim() || !positionTitle?.trim()) {
    return NextResponse.json({ error: "اسم العضو والصفة / المنصب مطلوبان" }, { status: 400 });
  }

  const cleanNationalId = nationalId?.trim() || null;
  if (cleanNationalId && !/^\d{10}$/.test(cleanNationalId)) {
    return NextResponse.json({ error: "رقم الهوية يجب أن يكون 10 أرقام" }, { status: 400 });
  }

  let linkedUserId: string | null = null;
  if (userId) {
    const u = await prisma.user.findUnique({ where: { id: userId } });
    if (!u || u.companyId !== companyId) {
      return NextResponse.json({ error: "الحساب المرتبط لا ينتمي لهذه الشركة" }, { status: 400 });
    }
    linkedUserId = u.id;
  } else if (createAccount) {
    if (!canManageCompanyUsers(session, companyId)) {
      return NextResponse.json({ error: "لا تملك صلاحية إنشاء حساب مستخدم جديد" }, { status: 403 });
    }
    if (!cleanNationalId || !username?.trim() || !password || String(password).length < 8) {
      return NextResponse.json(
        { error: "لإنشاء حساب دخول للعضو، أدخل رقم الهوية (10 أرقام) واسم المستخدم وكلمة مرور من 8 أحرف على الأقل" },
        { status: 400 }
      );
    }
    const dupU = await prisma.user.findUnique({ where: { username: username.trim() } });
    if (dupU) {
      return NextResponse.json({ error: "اسم المستخدم مستخدم مسبقاً" }, { status: 400 });
    }
    const dupNat = await prisma.user.findFirst({
      where: { companyId, nationalId: cleanNationalId },
    });
    if (dupNat) {
      return NextResponse.json({ error: "رقم الهوية مرتبط بحساب موجود بالفعل في الشركة — اربطه بالحساب القائم" }, { status: 400 });
    }
    const allowedRoles = ["BOARD_MEMBER", "SHAREHOLDER_MEMBER", "CEO", "SECRETARY", "INTERNAL_AUDITOR"];
    const chosenRole = allowedRoles.includes(accountRole)
      ? accountRole
      : bodyType === "PARTNERS_ASSEMBLY"
      ? "SHAREHOLDER_MEMBER"
      : "BOARD_MEMBER";

    const createdUser = await prisma.user.create({
      data: {
        companyId,
        username: username.trim(),
        name: name.trim(),
        nationalId: cleanNationalId,
        email: email?.trim() || null,
        mobile: mobile?.trim() || null,
        title: positionTitle.trim(),
        passwordHash: await bcrypt.hash(String(password), 10),
        role: chosenRole,
        isActive: true,
      },
    });
    linkedUserId = createdUser.id;
  }

  const sharesVal = sharesOrQuota !== undefined && sharesOrQuota !== "" && sharesOrQuota !== null
    ? Math.max(0, parseInt(String(sharesOrQuota), 10) || 0)
    : null;

  const member = await prisma.governanceMember.create({
    data: {
      companyId,
      bodyType,
      name: name.trim(),
      positionTitle: positionTitle.trim(),
      memberCategory: VALID_CATEGORIES.has(memberCategory) ? memberCategory : "MEMBER",
      nationalId: cleanNationalId,
      email: email?.trim() || null,
      mobile: mobile?.trim() || null,
      sharesOrQuota: sharesVal,
      votingWeight: Math.max(1, parseInt(String(votingWeight || 1), 10) || 1),
      termStart: termStart ? new Date(termStart) : null,
      termEnd: termEnd ? new Date(termEnd) : null,
      isActive: true,
      userId: linkedUserId,
    },
  });

  // خيار المزامنة التلقائية مع سجل المساهمين/الشركاء عند تسمية عضو في جمعية الشركاء/المساهمين
  if (bodyType === "PARTNERS_ASSEMBLY" && syncToRegister && cleanNationalId && sharesVal && sharesVal > 0) {
    await prisma.companyShareholder.upsert({
      where: { companyId_nationalId: { companyId, nationalId: cleanNationalId } },
      update: {
        name: name.trim(),
        mobile: mobile?.trim() || null,
        email: email?.trim() || null,
        sharesCount: sharesVal,
      },
      create: {
        companyId,
        name: name.trim(),
        nationalId: cleanNationalId,
        mobile: mobile?.trim() || null,
        email: email?.trim() || null,
        sharesCount: sharesVal,
      },
    });
  }

  await logAudit(
    null,
    session.name,
    session.role,
    "تسمية عضو حوكمة",
    `${member.name} — ${member.positionTitle} (${GOVERNANCE_BODY_LABEL[bodyType] || bodyType})`,
    undefined,
    companyId
  );

  return NextResponse.json({ ok: true, id: member.id, userId: linkedUserId });
}

/** تعديل بيانات عضو مجلس إدارة أو جمعية شركاء */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const body = await req.json();
  const { id } = body;
  if (!id) return NextResponse.json({ error: "معرّف العضو مطلوب" }, { status: 400 });

  const existing = await prisma.governanceMember.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "العضو غير موجود" }, { status: 404 });
  if (!canManageCompany(session, existing.companyId)) {
    return NextResponse.json({ error: "غير مصرح بتعديل أعضاء هذه الشركة" }, { status: 403 });
  }

  const data: Record<string, unknown> = {};
  if (body.name?.trim()) data.name = body.name.trim();
  if (body.positionTitle?.trim()) data.positionTitle = body.positionTitle.trim();
  if (body.memberCategory && VALID_CATEGORIES.has(body.memberCategory)) data.memberCategory = body.memberCategory;
  if (body.nationalId !== undefined) data.nationalId = body.nationalId?.trim() || null;
  if (body.email !== undefined) data.email = body.email?.trim() || null;
  if (body.mobile !== undefined) data.mobile = body.mobile?.trim() || null;
  if (body.sharesOrQuota !== undefined) {
    data.sharesOrQuota = body.sharesOrQuota === "" || body.sharesOrQuota === null
      ? null
      : Math.max(0, parseInt(String(body.sharesOrQuota), 10) || 0);
  }
  if (body.votingWeight !== undefined) data.votingWeight = Math.max(1, parseInt(String(body.votingWeight), 10) || 1);
  if (body.isActive !== undefined) data.isActive = !!body.isActive;
  if (body.termStart !== undefined) data.termStart = body.termStart ? new Date(body.termStart) : null;
  if (body.termEnd !== undefined) data.termEnd = body.termEnd ? new Date(body.termEnd) : null;
  if (body.userId !== undefined) {
    if (!body.userId) {
      data.userId = null;
    } else {
      const u = await prisma.user.findUnique({ where: { id: body.userId } });
      if (!u || u.companyId !== existing.companyId) {
        return NextResponse.json({ error: "الحساب المختار لا ينتمي لهذه الشركة" }, { status: 400 });
      }
      data.userId = u.id;
    }
  }

  await prisma.governanceMember.update({ where: { id }, data });
  await logAudit(
    null,
    session.name,
    session.role,
    "تعديل عضو حوكمة",
    `${existing.name} — ${existing.positionTitle}`,
    undefined,
    existing.companyId
  );
  return NextResponse.json({ ok: true });
}

/** إزالة عضو من مجلس الإدارة أو جمعية الشركاء */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { id } = await req.json();
  const existing = await prisma.governanceMember.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "العضو غير موجود" }, { status: 404 });
  if (!canManageCompany(session, existing.companyId)) {
    return NextResponse.json({ error: "غير مصرح بحذف أعضاء هذه الشركة" }, { status: 403 });
  }

  await prisma.governanceMember.delete({ where: { id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف عضو حوكمة",
    `${existing.name} — ${existing.positionTitle}`,
    undefined,
    existing.companyId
  );
  return NextResponse.json({ ok: true });
}
