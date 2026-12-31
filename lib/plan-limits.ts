import "server-only";
import { prisma } from "./prisma";
import { getPlanSpec } from "./plans";

export type PlanLimitResource = "users" | "groups" | "meetings" | "shareholders";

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

  const spec = getPlanSpec(company.planCode);
  const { limits } = spec;

  if (resource === "users" && limits.maxUsers >= 0) {
    const current = await prisma.user.count({ where: { companyId } });
    if (current + addingCount > limits.maxUsers) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للمستخدمين في «${spec.nameAr}» (${limits.maxUsers} مستخدمين) — يرجى الترقية إلى باقة أعلى`,
      };
    }
  }

  if (resource === "groups" && limits.maxGroups >= 0) {
    const current = await prisma.companyGroup.count({ where: { companyId } });
    if (current + addingCount > limits.maxGroups) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للمجموعات واللجان في «${spec.nameAr}» (${limits.maxGroups} مجموعات) — يرجى الترقية إلى باقة أعلى`,
      };
    }
  }

  if (resource === "meetings" && limits.maxMeetingsPerYear >= 0) {
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const current = await prisma.assembly.count({
      where: { companyId, createdAt: { gte: yearStart } },
    });
    if (current + addingCount > limits.maxMeetingsPerYear) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى للاجتماعات السنوية في «${spec.nameAr}» (${limits.maxMeetingsPerYear} اجتماعاً) — يرجى الترقية إلى باقة أعلى`,
      };
    }
  }

  if (resource === "shareholders" && limits.maxShareholders >= 0) {
    const current = await prisma.companyShareholder.count({ where: { companyId } });
    if (current + addingCount > limits.maxShareholders) {
      return {
        ok: false,
        error: `بلغت الشركة الحد الأقصى لسجل المساهمين/الشركاء في «${spec.nameAr}» (${limits.maxShareholders}) — يرجى الترقية إلى باقة أعلى`,
      };
    }
  }

  return { ok: true };
}
