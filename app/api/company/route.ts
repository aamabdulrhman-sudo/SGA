import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  isPlatformManager,
  isCompanyUser,
  canAccessCompany,
  canManageCompany,
  logAudit,
} from "@/lib/auth";
import { VALID_PLAN_STATUSES } from "@/lib/plans";

const VALID_LEGAL_FORMS = new Set(["JOINT_STOCK", "SIMPLIFIED_JSC", "LLC", "PARTNERSHIP"]);

/** Company data + register shareholders (strictly scoped to company members or platform manager) */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  const slug = req.nextUrl.searchParams.get("slug");
  const companyId = req.nextUrl.searchParams.get("companyId");
  if (!slug && !companyId) {
    return NextResponse.json({ error: "slug أو companyId مطلوب" }, { status: 400 });
  }
  const company = await prisma.company.findUnique({
    where: slug ? { slug } : { id: companyId! },
    include: { registerShareholders: { orderBy: { createdAt: "asc" } } },
  });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }
  if (!canAccessCompany(session, company.id)) {
    return NextResponse.json({ error: "غير مصرح — لا يمكنك الوصول لبيانات شركة أخرى" }, { status: 403 });
  }
  const canSeeRegister = isPlatformManager(session.role) || isCompanyUser(session.role);
  return NextResponse.json({
    ok: true,
    company: {
      id: company.id,
      name: company.name,
      slug: company.slug,
      crNumber: company.crNumber,
      logoUrl: company.logoUrl,
      themeColor: company.themeColor,
      legalForm: company.legalForm,
      boardName: company.boardName,
      assemblyBodyName: company.assemblyBodyName,
      planCode: company.planCode,
      planStatus: company.planStatus,
      planExpiresAt: company.planExpiresAt,
    },
    register: canSeeRegister
      ? company.registerShareholders.map((s) => ({
          id: s.id,
          name: s.name,
          nationalId: s.nationalId,
          mobile: s.mobile,
          email: s.email,
          sharesCount: s.sharesCount,
        }))
      : [],
  });
}

/** Create company + optional initial company admin account (PLATFORM_MANAGER only) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "إنشاء الشركات متاح لمدير المنصة فقط" }, { status: 403 });
  }
  const {
    name,
    slug,
    crNumber,
    themeColor,
    logoUrl,
    legalForm,
    boardName,
    assemblyBodyName,
    planCode,
    planStatus,
    planExpiresAt,
    adminAccount,
  } = await req.json();

  if (!name?.trim() || !slug?.trim() || !crNumber?.trim()) {
    return NextResponse.json({ error: "الاسم والسجل التجاري والمعرف مطلوبة" }, { status: 400 });
  }
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (!cleanSlug) {
    return NextResponse.json({ error: "المعرف (slug) يجب أن يحتوي أحرفاً إنجليزية أو أرقاماً" }, { status: 400 });
  }
  const dup = await prisma.company.findUnique({ where: { slug: cleanSlug } });
  if (dup) {
    return NextResponse.json({ error: "المعرف (slug) مستخدم مسبقاً" }, { status: 400 });
  }

  // التحقق من بيانات حساب مدير الشركة المبدئي إن وُجد
  let adminData: {
    name: string;
    username: string;
    nationalId: string;
    passwordHash: string;
    email?: string | null;
    mobile?: string | null;
  } | null = null;

  if (adminAccount && (adminAccount.username?.trim() || adminAccount.name?.trim())) {
    const aName = String(adminAccount.name || "").trim();
    const aUser = String(adminAccount.username || "").trim();
    const aId = String(adminAccount.nationalId || "").trim();
    const aPass = String(adminAccount.password || "");

    if (!aName || !aUser || !aId || !aPass) {
      return NextResponse.json(
        { error: "لإنشاء حساب مدير الشركة المبدئي، أكمل الاسم واسم المستخدم والهوية وكلمة المرور" },
        { status: 400 }
      );
    }
    if (!/^\d{10}$/.test(aId)) {
      return NextResponse.json({ error: "رقم هوية مدير الشركة يجب أن يكون 10 أرقام" }, { status: 400 });
    }
    if (aPass.length < 8) {
      return NextResponse.json({ error: "كلمة مرور مدير الشركة يجب أن تكون 8 أحرف على الأقل" }, { status: 400 });
    }
    const dupUser = await prisma.user.findUnique({ where: { username: aUser } });
    if (dupUser) {
      return NextResponse.json({ error: "اسم المستخدم لمدير الشركة مستخدم مسبقاً" }, { status: 400 });
    }
    adminData = {
      name: aName,
      username: aUser,
      nationalId: aId,
      passwordHash: await bcrypt.hash(aPass, 10),
      email: adminAccount.email?.trim() || null,
      mobile: adminAccount.mobile?.trim() || null,
    };
  }

  const form = VALID_LEGAL_FORMS.has(legalForm) ? legalForm : "JOINT_STOCK";
  const defaultBodyName = form === "LLC" || form === "PARTNERSHIP" ? "جمعية الشركاء" : "جمعية المساهمين";
  const cleanPlan = typeof planCode === "string" ? planCode.trim() : "";
  if (cleanPlan) {
    const planExists = await prisma.subscriptionPlan.findUnique({ where: { code: cleanPlan }, select: { id: true } });
    if (!planExists) {
      return NextResponse.json({ error: "الباقة المختارة غير موجودة" }, { status: 400 });
    }
  }
  const cleanPlanStatus = VALID_PLAN_STATUSES.has(planStatus) ? planStatus : "ACTIVE";
  const cleanExpires = planExpiresAt ? new Date(planExpiresAt) : null;

  const company = await prisma.$transaction(async (tx) => {
    const created = await tx.company.create({
      data: {
        name: name.trim(),
        slug: cleanSlug,
        crNumber: crNumber.trim(),
        themeColor: themeColor || "#0F172A",
        logoUrl: logoUrl || null,
        legalForm: form,
        boardName: boardName?.trim() || "مجلس الإدارة",
        assemblyBodyName: assemblyBodyName?.trim() || defaultBodyName,
        planCode: cleanPlan,
        planStatus: cleanPlanStatus,
        planExpiresAt: cleanExpires && !isNaN(cleanExpires.getTime()) ? cleanExpires : null,
      },
    });
    if (adminData) {
      await tx.user.create({
        data: {
          companyId: created.id,
          username: adminData.username,
          name: adminData.name,
          nationalId: adminData.nationalId,
          email: adminData.email,
          mobile: adminData.mobile,
          title: "حساب الشركة الرئيسي",
          passwordHash: adminData.passwordHash,
          role: "COMPANY_ADMIN",
          isActive: true,
        },
      });
    }
    // إنشاء المجموعتين الافتراضيتين داخل حساب الشركة (مجلس الإدارة + جمعية المساهمين/الشركاء)
    await tx.companyGroup.createMany({
      data: [
        {
          companyId: created.id,
          name: created.boardName || "مجلس الإدارة",
          groupType: "BOARD",
          description: "مجموعة مجلس الإدارة — اجتماعات المجلس وقراراته وأمانة سره الخاصة",
        },
        {
          companyId: created.id,
          name: created.assemblyBodyName || defaultBodyName,
          groupType: form === "LLC" || form === "PARTNERSHIP" ? "PARTNERS" : "SHAREHOLDERS",
          description: "مجموعة جمعية المساهمين / الشركاء — الجمعيات العامة والتصويت المرجّح",
        },
      ],
    });
    return created;
  });

  await logAudit(
    null,
    session.name,
    session.role,
    "إنشاء شركة",
    `${company.name} (${company.slug})${adminData ? ` — مع حساب مدير الشركة: ${adminData.username}` : ""}`,
    undefined,
    company.id
  );
  return NextResponse.json({ ok: true, id: company.id, slug: company.slug });
}

/** Update company data — Platform Manager OR Company Admin/Secretary General of THAT company */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const {
    companyId,
    name,
    crNumber,
    themeColor,
    logoUrl,
    legalForm,
    boardName,
    assemblyBodyName,
    planCode,
    planStatus,
    planExpiresAt,
  } = await req.json();
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }
  if (!canManageCompany(session, company.id)) {
    return NextResponse.json({ error: "غير مصرح بتعديل بيانات هذه الشركة" }, { status: 403 });
  }

  const data: Record<string, unknown> = {};
  if (name?.trim()) data.name = name.trim();
  if (crNumber?.trim()) data.crNumber = crNumber.trim();
  if (themeColor) data.themeColor = themeColor;
  if (logoUrl !== undefined) data.logoUrl = logoUrl?.trim() ? logoUrl.trim() : null;
  if (legalForm && VALID_LEGAL_FORMS.has(legalForm)) data.legalForm = legalForm;
  if (boardName?.trim()) data.boardName = boardName.trim();
  if (assemblyBodyName?.trim()) data.assemblyBodyName = assemblyBodyName.trim();

  // تعديل باقة الاشتراك وحالتها وتاريخ انتهائها محصور بمدير المنصة فقط
  let planNote = "";
  if (isPlatformManager(session.role)) {
    if (planCode !== undefined) {
      const cleanPlan = typeof planCode === "string" ? planCode.trim() : "";
      if (!cleanPlan) {
        data.planCode = "";
        planNote = " — بدون باقة محددة";
      } else {
        const planRow = await prisma.subscriptionPlan.findUnique({ where: { code: cleanPlan } });
        if (!planRow) {
          return NextResponse.json({ error: "الباقة المختارة غير موجودة" }, { status: 400 });
        }
        data.planCode = planRow.code;
        planNote = ` — الباقة: ${planRow.nameAr}`;
      }
    }
    if (planStatus && VALID_PLAN_STATUSES.has(planStatus)) data.planStatus = planStatus;
    if (planExpiresAt !== undefined) {
      if (!planExpiresAt) data.planExpiresAt = null;
      else {
        const dt = new Date(planExpiresAt);
        if (!isNaN(dt.getTime())) data.planExpiresAt = dt;
      }
    }
  }

  await prisma.company.update({ where: { id: company.id }, data });
  await logAudit(
    null,
    session.name,
    session.role,
    "تعديل بيانات شركة",
    `الشركة: ${company.name} (${company.slug})${planNote}`,
    undefined,
    company.id
  );
  return NextResponse.json({ ok: true });
}

/** Delete company (PLATFORM_MANAGER only) */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "حذف الشركات متاح لمدير المنصة فقط" }, { status: 403 });
  }
  const { companyId } = await req.json();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { _count: { select: { assemblies: true } } },
  });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }
  if (company._count.assemblies > 0) {
    return NextResponse.json(
      { error: `لا يمكن حذف الشركة — تحتوي على ${company._count.assemblies} اجتماع/جمعية. احذف الاجتماعات أولاً.` },
      { status: 400 }
    );
  }
  await prisma.company.delete({ where: { id: company.id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف شركة",
    `الشركة المحذوفة: ${company.name} (${company.slug})`
  );
  return NextResponse.json({ ok: true });
}
