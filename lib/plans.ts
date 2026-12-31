export type PlanStatus = "ACTIVE" | "TRIAL" | "SUSPENDED";

export type PlanDTO = {
  id: string;
  code: string;
  nameAr: string;
  taglineAr: string | null;
  badge: string | null;
  isFeatured: boolean;
  isPublic: boolean;
  sortOrder: number;
  priceMonthly: string | null;
  priceAnnual: string | null;
  maxUsers: number;
  maxGroups: number;
  maxMeetingsPerYear: number;
  maxShareholders: number;
  features: string[];
};

export const VALID_PLAN_STATUSES = new Set<string>(["ACTIVE", "TRIAL", "SUSPENDED"]);

export const PLAN_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "نشطة",
  TRIAL: "فترة تجربة",
  SUSPENDED: "موقوفة",
};

export function parsePlanFeatures(featuresJson?: string | null): string[] {
  if (!featuresJson) return [];
  try {
    const arr = JSON.parse(featuresJson);
    return Array.isArray(arr) ? arr.map((x) => String(x).trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function formatLimit(n: number): string {
  return n < 0 ? "غير محدود" : String(n);
}
