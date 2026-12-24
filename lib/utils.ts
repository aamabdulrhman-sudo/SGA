import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(n: number) {
  return new Intl.NumberFormat("ar-SA", { useGrouping: true }).format(n);
}

export function formatWeight(n: number) {
  return new Intl.NumberFormat("en-US").format(n);
}

export function formatDateAr(d: Date | string) {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("ar-SA", {
    dateStyle: "long",
    timeStyle: "short",
    calendar: "gregory",
    numberingSystem: "latn",
  }).format(date);
}

export const LEGAL_FORM_LABEL: Record<string, string> = {
  JOINT_STOCK: "شركة مساهمة",
  SIMPLIFIED_JSC: "شركة مساهمة مبسطة",
  LLC: "شركة ذات مسؤولية محدودة",
  PARTNERSHIP: "شركة أشخاص / تضامنية",
};

export const GROUP_TYPE_LABEL: Record<string, string> = {
  BOARD: "مجلس الإدارة",
  SHAREHOLDERS: "جمعية المساهمين",
  PARTNERS: "جمعية الشركاء",
  COMMITTEE: "لجنة منبثقة",
  CUSTOM: "مجموعة مخصصة",
};

export const GROUP_MEMBER_ROLE_LABEL: Record<string, string> = {
  SECRETARY: "أمين سر المجموعة",
  CHAIR: "رئيس المجموعة",
  VICE_CHAIR: "نائب الرئيس",
  CEO: "الرئيس التنفيذي",
  INTERNAL_AUDITOR: "المراجع الداخلي",
  MEMBER: "عضو",
  SHAREHOLDER: "مساهم",
  PARTNER: "شريك",
  OBSERVER: "مراقب",
};

export const ASSEMBLY_TYPE_LABEL: Record<string, string> = {
  ORDINARY: "جمعية عمومية عادية",
  EXTRAORDINARY: "جمعية عمومية غير عادية",
  PARTNERS: "جمعية الشركاء",
  BOARD: "اجتماع مجلس الإدارة",
  COMMITTEE: "اجتماع لجنة",
};

export const MEETING_MODE_LABEL: Record<string, string> = {
  INTERACTIVE: "اجتماع تفاعلي أون لاين (صوت وصورة للجميع)",
  BROADCAST: "بث مباشر (المذيع يبث والحضور يشاهدون)",
};

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: "مسودة",
  ACTIVE: "نشط / منعقد",
  CLOSED: "منتهي / مغلق",
  OPEN: "مفتوح للتصويت",
  PENDING: "قيد الانتظار",
  APPROVED: "معتمد",
  REJECTED: "مرفوض",
  REVOKED: "ملغي",
  PENDING_SIGNATURES: "بانتظار توقيع الأطراف",
  PENDING_SIGNATURE: "بانتظار توقيع الرئيس",
  ISSUED: "تقرير نهائي صادر وموقّع",
  FINALIZED: "معتمد وموقّع بالكامل",
  SIGNED: "تم التوقيع",
  DECLINED: "مرفوض / معاد للتعديل",
};

export const RECOMMENDATION_STATUS_LABEL: Record<string, string> = {
  ADOPTED: "معتمدة",
  IN_PROGRESS: "قيد التنفيذ",
  COMPLETED: "منفذة",
  DEFERRED: "مؤجلة",
};

export const REPORT_BODY_TYPE_LABEL: Record<string, string> = {
  BOARD: "مجلس الإدارة",
  COMMITTEE: "لجنة منبثقة",
};

export const CHOICE_LABEL: Record<string, string> = {
  APPROVE: "موافق",
  REJECT: "غير موافق",
  ABSTAIN: "متحفظ",
};

export const ROLE_LABEL: Record<string, string> = {
  PLATFORM_MANAGER: "مدير المنصة",
  COMPANY_ADMIN: "حساب الشركة الرئيسي",
  GROUP_SECRETARY: "أمين سر مجموعة",
  SECRETARY_GENERAL: "أمين السر الرئيسي",
  SECRETARY: "أمين السر",
  CEO: "الرئيس التنفيذي",
  INTERNAL_AUDITOR: "المراجع الداخلي",
  BOARD_MEMBER: "عضو مجلس الإدارة",
  SHAREHOLDER_MEMBER: "عضو جمعية المساهمين / الشركاء",
  SHAREHOLDER: "مساهم",
  PROXY: "مفوض",
  ADMIN: "مدير النظام",
};

export const GOVERNANCE_BODY_LABEL: Record<string, string> = {
  BOARD: "مجلس الإدارة",
  PARTNERS_ASSEMBLY: "جمعية الشركاء / المساهمين",
  COMMITTEE: "اللجان المنبثقة",
};

export const MEMBER_CATEGORY_LABEL: Record<string, string> = {
  CHAIR: "رئيس",
  VICE_CHAIR: "نائب الرئيس",
  EXECUTIVE: "عضو تنفيذي",
  NON_EXECUTIVE: "عضو غير تنفيذي",
  INDEPENDENT: "عضو مستقل",
  SECRETARY: "أمين السر",
  PARTNER: "شريك",
  SHAREHOLDER: "مساهم",
  MEMBER: "عضو",
};

export const DOCUMENT_CATEGORY_LABEL: Record<string, string> = {
  GOVERNANCE: "وثائق الحوكمة والنظام الأساس",
  MEETING_DOC: "مرفقات الاجتماعات",
  PROXY: "مستندات التوكيل",
  MINUTES: "محاضر الاجتماعات",
  FINANCIAL: "القوائم والتقارير المالية",
  MESSAGE_ATTACHMENT: "مرفقات المراسلات الداخلية",
  LOGO: "شعار الشركة",
};
