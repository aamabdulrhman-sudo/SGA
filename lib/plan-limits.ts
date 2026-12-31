import "server-only";
import { prisma } from "./prisma";
import { parsePlanFeatures, type PlanDTO } from "./plans";

export type PlanLimitResource = "users" | "groups" | "meetings" | "shareholders";

export async function listSubscriptionPlans(onlyPublic = false): Promise<PlanDTO[]> {
  const rows = await prisma.subscriptionPlan.findMany({
    where: onlyPublic ? { isPublic: true } : undefined,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    nameAr: r.nameAr,
    taglineAr: r.taglineAr,
    badge: r.badge,
    isFeatured: r.isFeatured,
    isPublic: r.isPublic,
    sortOrder: r.sortOrder,
    priceMonthly: r.priceMonthly,
    priceAnnual: r.priceAnnual,
    maxUsers: r.maxUsers,
    maxGroups: r.maxGroups,
    maxMeetingsPerYear: r.maxMeetingsPerYear,
    maxShareholders: r.maxShareholders,
    features: parsePlanFeatures(r.featuresJson),
  }));
}

export async function checkCompanyPlanLimit(
  companyId: string,
  resource: PlanLimitResource,
  addingCount = 1
): Promise<{ ok: boolean; error?: string }> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      name: true,
      planCode: true,
      planStatus: true,
      planExpiresAt: true,
    },
  });
  if (!company) return { ok: false, error: "الشركة غير موجودة" };

  if (company.planStatus === "SUSPENDED") {
    return {
      ok: false,
      error: "اشتراك هذه الشركة موقوف مؤقتاً — يرجى التواصل مع إدارة المنصة لإعادة التفعيل",
    };
  }
  if (company.planExpiresAt && company.planExpiresAt.getTime() < Date.now()) {
    return {
      ok: false,
      error: "انتهت صلاحية باقة الشركة — يرجى تجديد الباقة من إدارة المنصة لمتابعة الإضافة",
    };
  }

  // إذا لم تُربط الشركة بباقة محددة أو حُذفت الباقة: لا تُفرض أي قيود تلقائية
  if (!company.planCode) return { ok: true };

  const plan = await prisma.subscriptionPlan.findUnique({
    where: { code: company.planCode },
  });
  if (!plan) return { ok: true };

  if (resource === "users" && plan.maxUsers >= 0) {
    const current = await prisma.user.count({ where: { companyId } });
    if (current + addingCount > plan.maxUsers) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للمستخدمين في باقة «${plan.nameAr}» (${plan.maxUsers}) — يرجى الترقية أو تعديل حدود الباقة`,
      };
    }
  }

  if (resource === "groups" && plan.maxGroups >= 0) {
    const current = await prisma.companyGroup.count({ where: { companyId } });
    if (current + addingCount > plan.maxGroups) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للمجموعات واللجان في باقة «${plan.nameAr}» (${plan.maxGroups}) — يرجى الترقية أو تعديل حدود الباقة`,
      };
    }
  }

  if (resource === "meetings" && plan.maxMeetingsPerYear >= 0) {
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const current = await prisma.assembly.count({
      where: { companyId, createdAt: { gte: yearStart } },
    });
    if (current + addingCount > plan.maxMeetingsPerYear) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للاجتماعات السنوية في باقة «${plan.nameAr}» (${plan.maxMeetingsPerYear}) — يرجى الترقية أو تعديل حدود الباقة`,
      };
    }
  }

  if (resource === "shareholders" && plan.maxShareholders >= 0) {
    const current = await prisma.companyShareholder.count({ where: { companyId } });
    if (current + addingCount > plan.maxShareholders) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى لسجل المساهمين/الشركاء في باقة «${plan.nameAr}» (${plan.maxShareholders}) — يرجى الترقية أو تعديل حدود الباقة`,
      };
    }
  }

  return { ok: true };
}
