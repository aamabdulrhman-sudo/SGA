export type PlanCode = "STARTER" | "BUSINESS" | "ENTERPRISE";
export type PlanStatus = "ACTIVE" | "TRIAL" | "SUSPENDED";

export type PlanSpec = {
  code: PlanCode;
  nameAr: string;
  taglineAr: string;
  badge?: string;
  popular?: boolean;
  priceMonthlySar: number | null; // null = custom
  priceAnnualSar: number | null;
  priceLabel: string;
  annualNote: string;
  limits: {
    maxUsers: number; // -1 = unlimited
    maxGroups: number;
    maxMeetingsPerYear: number;
    maxShareholders: number;
    storageMb: number;
  };
  features: string[];
};

export const COMPANY_PLANS: PlanSpec[] = [
  {
    code: "STARTER",
    nameAr: "الباقة الأساسية",
    taglineAr: "مثالية للشركات الناشئة وذات المسؤولية المحدودة",
    priceMonthlySar: 499,
    priceAnnualSar: 4990,
    priceLabel: "499 ر.س",
    annualNote: "أو 4,990 ر.س سنوياً (شهرين مجاناً)",
    limits: {
      maxUsers: 10,
      maxGroups: 3,
      maxMeetingsPerYear: 12,
      maxShareholders: 50,
      storageMb: 250,
    },
    features: [
      "بوابة معزولة بالكامل للشركة بهويتها وشعارها",
      "حتى 10 حسابات مستخدمين (مدير، أمين سر، أعضاء)",
      "حتى 3 مجموعات (مجلس الإدارة، الشركاء، لجنة)",
      "حتى 12 اجتماعاً وجمعية سنوياً أون لاين",
      "حتى 50 مساهماً / شريكاً في السجل",
      "تصويت إلكتروني مرجّح واحتساب النصاب لحظياً",
      "توقيع المحاضر باللمس أو QR الجوال + طباعة PDF",
      "رموز تحقق OTP عبر البريد الإلكتروني مجاناً",
      "خزنة مستندات مشفّرة بسعة 250 ميجابايت",
    ],
  },
  {
    code: "BUSINESS",
    nameAr: "باقة الأعمال",
    taglineAr: "الأكثر طلباً للشركات المساهمة المقفلة والمتوسطة",
    badge: "الأكثر طلباً",
    popular: true,
    priceMonthlySar: 1290,
    priceAnnualSar: 12900,
    priceLabel: "1,290 ر.س",
    annualNote: "أو 12,900 ر.س سنوياً (شهرين مجاناً)",
    limits: {
      maxUsers: 35,
      maxGroups: 10,
      maxMeetingsPerYear: -1,
      maxShareholders: 500,
      storageMb: 2048,
    },
    features: [
      "كل مزايا الباقة الأساسية بالإضافة إلى:",
      "حتى 35 حساب مستخدم (أمناء سر مخصصين لكل مجموعة)",
      "حتى 10 مجموعات ولجان منبثقة (مراجعة، مكافآت، تنفيذية)",
      "اجتماعات وجمعيات أون لاين غير محدودة (صوت وصورة وشات)",
      "حتى 500 مساهم / شريك + استيراد Excel والتوكيلات",
      "التقارير السنوية للجان ومجلس الإدارة مع توقيع الرئيس",
      "المراسلات الداخلية المعزولة بين حسابات الشركة",
      "سجل تدقيق شامل وتصدير الحضور والنتائج Excel / PDF",
      "خزنة مستندات معزولة بسعة 2 جيجابايت",
    ],
  },
  {
    code: "ENTERPRISE",
    nameAr: "باقة المؤسسات الكبرى",
    taglineAr: "للشركات المساهمة الكبرى والمجموعات القابضة",
    badge: "متكاملة",
    priceMonthlySar: 2900,
    priceAnnualSar: 29000,
    priceLabel: "تبدأ من 2,900 ر.س",
    annualNote: "باقة مخصصة سنوية مع اتفاقية مستوى خدمة SLA",
    limits: {
      maxUsers: -1,
      maxGroups: -1,
      maxMeetingsPerYear: -1,
      maxShareholders: -1,
      storageMb: 20480,
    },
    features: [
      "كل مزايا باقة الأعمال بلا حدود:",
      "مستخدمون ومجموعات ولجان غير محدودة",
      "اجتماعات وجمعيات عمومية ومساهمون غير محدودين",
      "خزنة مستندات بسعة 20 جيجابايت مع نسخ احتياطي متقدم",
      "ربط مخصص لبوابات SMS السعودية وواتساب وبريد النطاق",
      "سيرفر اجتماعات أون لاين مخصص عالي السعة",
      "دعم فني أولوي وتدريب لأمناء السر وفريق الحوكمة",
    ],
  },
];

export const PLAN_MAP: Record<PlanCode, PlanSpec> = {
  STARTER: COMPANY_PLANS[0],
  BUSINESS: COMPANY_PLANS[1],
  ENTERPRISE: COMPANY_PLANS[2],
};

export const VALID_PLAN_CODES = new Set<string>(["STARTER", "BUSINESS", "ENTERPRISE"]);
export const VALID_PLAN_STATUSES = new Set<string>(["ACTIVE", "TRIAL", "SUSPENDED"]);

export const PLAN_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "نشطة",
  TRIAL: "فترة تجربة",
  SUSPENDED: "موقوفة",
};

export function getPlanSpec(code?: string | null): PlanSpec {
  if (code && code in PLAN_MAP) {
    return PLAN_MAP[code as PlanCode];
  }
  return PLAN_MAP.BUSINESS;
}

export function formatLimit(n: number): string {
  return n < 0 ? "غير محدود" : String(n);
}
