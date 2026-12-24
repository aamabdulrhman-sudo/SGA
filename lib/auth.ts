import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "./prisma";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "ga-platform-dev-secret"
);

export const SESSION_COOKIE = "ga_session";

export type PlatformRole = "PLATFORM_MANAGER";

export type CompanyUserRole =
  | "COMPANY_ADMIN"
  | "GROUP_SECRETARY"
  | "SECRETARY_GENERAL"
  | "SECRETARY"
  | "CEO"
  | "INTERNAL_AUDITOR"
  | "BOARD_MEMBER"
  | "SHAREHOLDER_MEMBER";

export type StaffRole = PlatformRole | CompanyUserRole;

export type SessionRole = StaffRole | "SHAREHOLDER" | "PROXY";

export type SessionData = {
  role: SessionRole;
  name: string;
  identifier: string;
  userId?: string;
  shareholderId?: string;
  proxyIds?: string[];
  assemblyId?: string;
  companyId?: string;
  companySlug?: string;
};

export const COMPANY_USER_ROLES: CompanyUserRole[] = [
  "COMPANY_ADMIN",
  "GROUP_SECRETARY",
  "SECRETARY_GENERAL",
  "SECRETARY",
  "CEO",
  "INTERNAL_AUDITOR",
  "BOARD_MEMBER",
  "SHAREHOLDER_MEMBER",
];

/** الأدوار القادرة على إدارة كامل الشركة (جميع المجموعات والاجتماعات) */
export const MEETING_MANAGER_ROLES = new Set<string>([
  "PLATFORM_MANAGER",
  "COMPANY_ADMIN",
  "SECRETARY_GENERAL",
  "SECRETARY",
]);

/** الأدوار القادرة على إدارة حسابات المستخدمين والمجموعات داخل شركتها */
export const USER_MANAGER_ROLES = new Set<string>([
  "PLATFORM_MANAGER",
  "COMPANY_ADMIN",
  "SECRETARY_GENERAL",
]);

export const GOVERNANCE_MANAGER_ROLES = new Set<string>([
  "PLATFORM_MANAGER",
  "COMPANY_ADMIN",
  "SECRETARY_GENERAL",
  "SECRETARY",
]);

export const ALL_COMPANY_ROLES = new Set<string>(COMPANY_USER_ROLES);

export function isPlatformManager(role?: string): boolean {
  return role === "PLATFORM_MANAGER";
}

export function isStaff(role?: string): boolean {
  return !!role && MEETING_MANAGER_ROLES.has(role);
}

export function isGroupSecretary(role?: string): boolean {
  return role === "GROUP_SECRETARY";
}

export function isCompanyUser(role?: string): boolean {
  return !!role && ALL_COMPANY_ROLES.has(role);
}

export function canViewAudit(role?: string): boolean {
  return (
    !!role &&
    (MEETING_MANAGER_ROLES.has(role) ||
      role === "INTERNAL_AUDITOR" ||
      role === "CEO" ||
      role === "BOARD_MEMBER")
  );
}

export function canManageUsers(role?: string): boolean {
  return !!role && USER_MANAGER_ROLES.has(role);
}

export function canManageGovernance(role?: string): boolean {
  return !!role && GOVERNANCE_MANAGER_ROLES.has(role);
}

/** القاعدة الذهبية لعزل الشركات */
export function canAccessCompany(
  session: SessionData | null,
  targetCompanyId: string
): boolean {
  if (!session) return false;
  if (session.role === "PLATFORM_MANAGER") return true;
  return !!session.companyId && session.companyId === targetCompanyId;
}

/** صلاحية الإدارة العامة على مستوى كامل الشركة */
export function canManageCompany(
  session: SessionData | null,
  targetCompanyId: string
): boolean {
  if (!session) return false;
  if (!canAccessCompany(session, targetCompanyId)) return false;
  return isStaff(session.role);
}

/** صلاحية إدارة المستخدمين والمجموعات داخل الشركة */
export function canManageCompanyUsers(
  session: SessionData | null,
  targetCompanyId: string
): boolean {
  if (!session) return false;
  if (!canAccessCompany(session, targetCompanyId)) return false;
  return canManageUsers(session.role);
}

/**
 * صلاحية أمانة السر وإدارة مجموعة محددة داخل الشركة:
 * - مدير الشركة / أمين السر الرئيسي / أمين السر العام: يدير كل مجموعات شركته.
 * - أمين سر المجموعة (GROUP_SECRETARY): يدير حصراً المجموعة المعيّن أمين سر فيها فقط!
 */
export async function canManageGroup(
  session: SessionData | null,
  targetCompanyId: string,
  groupId?: string | null
): Promise<boolean> {
  if (!session) return false;
  if (!canAccessCompany(session, targetCompanyId)) return false;
  if (isStaff(session.role)) return true;
  if (session.role === "GROUP_SECRETARY" && session.userId && groupId) {
    const membership = await prisma.groupMembership.findFirst({
      where: {
        groupId,
        userId: session.userId,
        memberRole: "SECRETARY",
        isActive: true,
        group: { companyId: targetCompanyId },
      },
      select: { id: true },
    });
    return !!membership;
  }
  return false;
}

/** هل يمكن للجلسة إدارة اجتماع محدد (تشمل أمين سر المجموعة التابع لها الاجتماع)؟ */
export async function canManageAssembly(
  session: SessionData | null,
  assembly: { companyId: string; groupId?: string | null }
): Promise<boolean> {
  return canManageGroup(session, assembly.companyId, assembly.groupId);
}

/** هل يمكن للجلسة عرض اجتماع محدد داخل شركتها؟ (أمين سر المجموعة لا يرى إلا اجتماعات مجموعته) */
export async function canViewAssembly(
  session: SessionData | null,
  assembly: { companyId: string; groupId?: string | null }
): Promise<boolean> {
  if (!session || !canAccessCompany(session, assembly.companyId)) return false;
  if (session.role === "GROUP_SECRETARY" && session.userId) {
    if (!assembly.groupId) return false;
    const m = await prisma.groupMembership.findFirst({
      where: {
        groupId: assembly.groupId,
        userId: session.userId,
        isActive: true,
        group: { companyId: assembly.companyId },
      },
      select: { id: true },
    });
    return !!m;
  }
  return true;
}

/** معرّفات المجموعات التي يعمل فيها المستخدم كأمين سر نشط */
export async function getSecretaryGroupIds(
  session: SessionData | null
): Promise<string[]> {
  if (!session?.userId || !session.companyId) return [];
  const rows = await prisma.groupMembership.findMany({
    where: {
      userId: session.userId,
      memberRole: "SECRETARY",
      isActive: true,
      group: { companyId: session.companyId },
    },
    select: { groupId: true },
  });
  return rows.map((r) => r.groupId);
}

export async function createSession(data: SessionData) {
  const token = await new SignJWT(data as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(SECRET);
  const cookieStore = cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function getSession(): Promise<SessionData | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as SessionData;
  } catch {
    return null;
  }
}

export async function destroySession() {
  const cookieStore = cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function setupCompleted() {
  const count = await prisma.user.count({ where: { role: "PLATFORM_MANAGER" } });
  return count > 0;
}

export async function resolveStaff(identifier: string, companySlug?: string) {
  const clean = identifier.trim();

  const byUsername = await prisma.user.findUnique({
    where: { username: clean },
    include: { company: { select: { id: true, slug: true, name: true } } },
  });
  if (byUsername) {
    if (companySlug && byUsername.company && byUsername.company.slug !== companySlug) {
      return null;
    }
    return { user: byUsername, disabled: !byUsername.isActive };
  }

  let companyId: string | undefined;
  if (companySlug) {
    const c = await prisma.company.findUnique({ where: { slug: companySlug }, select: { id: true } });
    if (!c) return null;
    companyId = c.id;
  }

  const matches = await prisma.user.findMany({
    where: {
      nationalId: clean,
      ...(companyId ? { companyId } : {}),
    },
    include: { company: { select: { id: true, slug: true, name: true } } },
  });

  if (matches.length === 0) return null;
  if (matches.length > 1 && !companyId) {
    return { ambiguous: true as const, user: matches[0], disabled: false };
  }
  const user = matches[0];
  return { user, disabled: !user.isActive };
}

export async function resolveIdentifier(identifier: string, companySlug?: string) {
  const clean = identifier.trim();

  let scopedCompanyId: string | undefined;
  if (companySlug) {
    const company = await prisma.company.findUnique({
      where: { slug: companySlug },
      select: { id: true },
    });
    if (!company) return null;
    scopedCompanyId = company.id;
  }

  const staff = await resolveStaff(clean, companySlug);
  if (staff && !("ambiguous" in staff) && !staff.disabled) {
    return {
      type: staff.user.role as StaffRole,
      name: staff.user.name,
      userId: staff.user.id,
      companyId: staff.user.companyId ?? undefined,
      companySlug: staff.user.company?.slug ?? undefined,
      mobile: staff.user.mobile,
      email: staff.user.email,
    };
  }

  const shareholder = await prisma.shareholder.findFirst({
    where: {
      nationalId: clean,
      ...(scopedCompanyId ? { assembly: { companyId: scopedCompanyId } } : {}),
    },
    include: { assembly: { include: { company: true } } },
    orderBy: [{ assembly: { status: "asc" } }, { assembly: { createdAt: "desc" } }],
  });
  if (shareholder) {
    let mobile = shareholder.mobile;
    let email = shareholder.email;
    if (!email || !mobile) {
      const reg = await prisma.companyShareholder.findFirst({
        where: { companyId: shareholder.assembly.companyId, nationalId: clean },
        select: { email: true, mobile: true },
      });
      if (!email && reg?.email) email = reg.email;
      if (!mobile && reg?.mobile) mobile = reg.mobile;
    }
    return {
      type: "SHAREHOLDER" as const,
      name: shareholder.name,
      shareholderId: shareholder.id,
      assemblyId: shareholder.assemblyId,
      companyId: shareholder.assembly.companyId,
      companySlug: shareholder.assembly.company.slug,
      mobile,
      email,
    };
  }

  // Fallback: المساهم مسجل في سجل مساهمي الشركة (حتى لو لم يُنسخ بعد لاجتماع أو أُضيف بعد إنشاء الجمعية)
  const companyShareholder = await prisma.companyShareholder.findFirst({
    where: {
      nationalId: clean,
      ...(scopedCompanyId ? { companyId: scopedCompanyId } : {}),
    },
    include: { company: true },
    orderBy: { createdAt: "desc" },
  });
  if (companyShareholder) {
    // البحث عن جمعية مفتوحة أو مسودة للشركة لربط المساهم تلقائياً
    const openAssembly = await prisma.assembly.findFirst({
      where: {
        companyId: companyShareholder.companyId,
        type: { in: ["ORDINARY", "EXTRAORDINARY", "PARTNERS"] },
        status: { in: ["ACTIVE", "DRAFT"] },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });

    let linkedShareholderId: string | undefined;
    let linkedAssemblyId: string | undefined;
    if (openAssembly) {
      const existingInAsm = await prisma.shareholder.findFirst({
        where: { assemblyId: openAssembly.id, nationalId: clean },
      });
      if (existingInAsm) {
        linkedShareholderId = existingInAsm.id;
        linkedAssemblyId = openAssembly.id;
      } else {
        const created = await prisma.shareholder.create({
          data: {
            assemblyId: openAssembly.id,
            name: companyShareholder.name,
            nationalId: companyShareholder.nationalId,
            mobile: companyShareholder.mobile,
            email: companyShareholder.email,
            memberRole: openAssembly.type === "PARTNERS" ? "شريك" : "مساهم",
            sharesCount: companyShareholder.sharesCount,
          },
        });
        linkedShareholderId = created.id;
        linkedAssemblyId = openAssembly.id;
      }
    }

    return {
      type: "SHAREHOLDER" as const,
      name: companyShareholder.name,
      shareholderId: linkedShareholderId,
      assemblyId: linkedAssemblyId,
      companyId: companyShareholder.companyId,
      companySlug: companyShareholder.company.slug,
      mobile: companyShareholder.mobile,
      email: companyShareholder.email,
    };
  }

  const proxyRecords = await prisma.proxy.findMany({
    where: {
      proxyNationalId: clean,
      status: "APPROVED",
      ...(scopedCompanyId ? { assembly: { companyId: scopedCompanyId } } : {}),
    },
    include: { assembly: { include: { company: true } } },
    orderBy: { createdAt: "desc" },
  });
  if (proxyRecords.length > 0) {
    const primary = proxyRecords[0];
    const sameAssembly = proxyRecords.filter((p) => p.assemblyId === primary.assemblyId);
    return {
      type: "PROXY" as const,
      name: primary.proxyName,
      proxyIds: sameAssembly.map((p) => p.id),
      assemblyId: primary.assemblyId,
      companyId: primary.assembly.companyId,
      companySlug: primary.assembly.company.slug,
      mobile: primary.proxyMobile,
      email: primary.proxyEmail,
    };
  }

  return null;
}

export async function logAudit(
  assemblyId: string | null,
  actorName: string,
  actorRole: string,
  action: string,
  details?: string,
  ipAddress?: string,
  companyId?: string | null
) {
  let resolvedCompanyId = companyId ?? null;
  if (!resolvedCompanyId && assemblyId) {
    const a = await prisma.assembly.findUnique({
      where: { id: assemblyId },
      select: { companyId: true },
    });
    resolvedCompanyId = a?.companyId ?? null;
  }
  await prisma.auditLog.create({
    data: {
      companyId: resolvedCompanyId,
      assemblyId,
      actorName,
      actorRole,
      action,
      details,
      ipAddress,
    },
  });
}
