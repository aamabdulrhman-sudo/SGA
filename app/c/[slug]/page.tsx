import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageCompany,
  canManageCompanyUsers,
  canViewAudit,
  getSecretaryGroupIds,
  isGroupSecretary,
  isPlatformManager,
  isCompanyUser,
} from "@/lib/auth";
import { ShieldAlert } from "lucide-react";
import CompanyPortalClient from "@/components/company-portal-client";
import ShareholderRoom from "@/components/rooms/shareholder-room";
import ProxyRoom from "@/components/rooms/proxy-room";

export const dynamic = "force-dynamic";

export default async function CompanyPortal({
  params,
}: {
  params: { slug: string };
}) {
  const session = await getSession();

  if (!session) {
    redirect(`/c/${params.slug}/login?redirect=/c/${params.slug}`);
  }

  const company = await prisma.company.findUnique({
    where: { slug: params.slug },
    include: {
      groups: { orderBy: { createdAt: "asc" } },
      assemblies: {
        orderBy: { createdAt: "desc" },
        include: {
          group: { select: { id: true, name: true } },
          _count: { select: { shareholders: true, agendaItems: true } },
          minutes: { include: { signatures: true } },
        },
      },
      registerShareholders: { orderBy: { createdAt: "asc" } },
      _count: {
        select: {
          users: true,
          documents: { where: { category: { notIn: ["LOGO", "MESSAGE_ATTACHMENT"] } } },
        },
      },
    },
  });
  if (!company) notFound();

  if (!canAccessCompany(session, company.id)) {
    return (
      <AccessDenied
        text="حسابك مقيد بشركة أخرى — لا يمكنك الدخول إلى بوابة أو بيانات هذه الشركة."
        ownSlug={session.companySlug}
      />
    );
  }

  if (session.role === "SHAREHOLDER") {
    const assembly =
      company.assemblies.find((a) => a.id === session.assemblyId) ||
      company.assemblies.find(
        (a) =>
          ["ORDINARY", "EXTRAORDINARY", "PARTNERS"].includes(a.type) &&
          (a.status === "ACTIVE" || a.status === "DRAFT")
      );
    if (!assembly || !session.shareholderId) {
      return (
        <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center space-y-3">
            <h1 className="font-extrabold text-lg text-navy-800">مرحباً {session.name}</h1>
            <p className="text-sm text-slate-600 leading-7">
              حسابك مسجل كمساهم في <strong>{company.name}</strong>، ولا توجد جمعية عمومية مفتوحة حالياً.
              بمجرد فتح الجمعية من إدارة الشركة ستتمكن من الدخول والحضور والتصويت من هنا مباشرة.
            </p>
            <div className="pt-2">
              <Link
                href={`/c/${company.slug}/login`}
                className="inline-block bg-navy-800 text-white font-bold px-5 py-2.5 rounded-lg text-sm"
              >
                العودة لصفحة الدخول
              </Link>
            </div>
          </div>
        </main>
      );
    }
    return (
      <ShareholderRoom
        assemblyId={assembly.id}
        companyName={company.name}
        logoUrl={company.logoUrl}
        themeColor={company.themeColor}
      />
    );
  }

  if (session.role === "PROXY") {
    const assembly =
      company.assemblies.find((a) => a.id === session.assemblyId) ||
      company.assemblies.find((a) => a.status === "ACTIVE");
    if (!assembly) return <AccessDenied text="لا يوجد اجتماع أو جمعية مرتبطة بحسابك حالياً." />;
    return (
      <ProxyRoom
        assemblyId={assembly.id}
        companyName={company.name}
        logoUrl={company.logoUrl}
        themeColor={company.themeColor}
      />
    );
  }

  if (isCompanyUser(session.role) || isPlatformManager(session.role)) {
    const isGrpSec = isGroupSecretary(session.role);
    const secGroupIds = isGrpSec ? await getSecretaryGroupIds(session) : [];
    const secGroupSet = new Set(secGroupIds);
    const companyWideManager = canManageCompany(session, company.id);

    const visibleGroups = isGrpSec
      ? company.groups.filter((g) => secGroupSet.has(g.id))
      : company.groups;

    const visibleAssemblies = isGrpSec
      ? company.assemblies.filter((a) => a.groupId && secGroupSet.has(a.groupId))
      : company.assemblies;

    const [boardCount, partnersCount, unreadMessages, currentUser, reportsCount, pendingReportsForMe, assignedPlan] = await Promise.all([
      prisma.governanceMember.count({ where: { companyId: company.id, bodyType: "BOARD", isActive: true } }),
      prisma.governanceMember.count({
        where: { companyId: company.id, bodyType: "PARTNERS_ASSEMBLY", isActive: true },
      }),
      session.userId
        ? prisma.internalMessageRecipient.count({
            where: { recipientId: session.userId, isRead: false, message: { companyId: company.id } },
          })
        : Promise.resolve(0),
      session.userId
        ? prisma.user.findUnique({
            where: { id: session.userId },
            select: { savedSignatureUrl: true },
          })
        : Promise.resolve(null),
      prisma.annualReport.count({
        where: {
          companyId: company.id,
          ...(isGrpSec ? { groupId: { in: secGroupIds } } : {}),
        },
      }),
      prisma.annualReport.count({
        where: {
          companyId: company.id,
          status: "PENDING_SIGNATURE",
          signatureStatus: { not: "SIGNED" },
          OR: [
            ...(session.userId ? [{ signerUserId: session.userId }] : []),
            { signerNationalId: session.identifier },
          ],
        },
      }),
      company.planCode
        ? prisma.subscriptionPlan.findUnique({ where: { code: company.planCode }, select: { nameAr: true } })
        : Promise.resolve(null),
    ]);

    const assembliesDto = visibleAssemblies.map((a) => {
      const pendingMySig =
        a.minutes?.status === "PENDING_SIGNATURES" &&
        a.minutes.signatures.some(
          (s) =>
            s.status === "PENDING" &&
            ((session.userId && s.signerUserId === session.userId) ||
              s.signerNationalId === session.identifier)
        );
      return {
        id: a.id,
        groupId: a.groupId,
        groupName: a.group?.name || null,
        title: a.title,
        type: a.type,
        meetingMode: a.meetingMode,
        status: a.status,
        scheduledAt: a.scheduledAt.toISOString(),
        shareholdersCount: a._count.shareholders,
        agendaCount: a._count.agendaItems,
        minutesStatus: a.minutes?.status || null,
        pendingMySignature: !!pendingMySig,
        canManageThisMeeting: companyWideManager || (!!a.groupId && secGroupSet.has(a.groupId)),
      };
    });

    const pendingSignaturesForMe = assembliesDto.filter((a) => a.pendingMySignature).length;

    return (
      <CompanyPortalClient
        company={{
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
          planName: assignedPlan?.nameAr || null,
          planStatus: company.planStatus,
        }}
        session={{
          userId: session.userId || "",
          name: session.name,
          role: session.role,
          isPlatformManager: isPlatformManager(session.role),
          isGroupSecretary: isGrpSec,
          canManageMeetings: companyWideManager,
          canCreateGroupMeetings: isGrpSec && secGroupIds.length > 0,
          canManageUsers: canManageCompanyUsers(session, company.id),
          canCreateCompanyAdmin: isPlatformManager(session.role) || session.role === "COMPANY_ADMIN",
          canViewAudit: canViewAudit(session.role),
          savedSignatureUrl: currentUser?.savedSignatureUrl || null,
        }}
        groups={visibleGroups.map((g) => ({ id: g.id, name: g.name, groupType: g.groupType }))}
        assemblies={assembliesDto}
        registerShareholders={company.registerShareholders.map((s) => ({
          id: s.id,
          name: s.name,
          nationalId: s.nationalId,
          mobile: s.mobile,
          email: s.email,
          sharesCount: s.sharesCount,
        }))}
        counts={{
          users: company._count.users,
          groups: visibleGroups.length,
          boardMembers: boardCount,
          partnersMembers: partnersCount,
          documents: company._count.documents,
          pendingSignaturesForMe,
          unreadMessages,
          annualReports: reportsCount,
          pendingReportsForMe,
        }}
      />
    );
  }

  return <AccessDenied text="دور حسابك لا يسمح بالدخول إلى بوابة الشركة." />;
}

function AccessDenied({ text, ownSlug }: { text: string; ownSlug?: string }) {
  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 max-w-md text-center">
        <ShieldAlert className="h-12 w-12 mx-auto text-red-400 mb-3" />
        <h1 className="font-bold text-lg mb-1">وصول مرفوض — بوابة شركة معزولة</h1>
        <p className="text-sm text-slate-500 mb-5">{text}</p>
        <Link
          href={ownSlug ? `/c/${ownSlug}` : "/"}
          className="bg-emerald-600 text-white font-bold px-6 py-2.5 rounded-lg text-sm"
        >
          {ownSlug ? "الانتقال لبوابة شركتي" : "العودة للرئيسية"}
        </Link>
      </div>
    </main>
  );
}
