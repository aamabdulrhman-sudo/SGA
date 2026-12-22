import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageAssembly,
  canViewAssembly,
  canViewAudit,
  isCompanyUser,
  isPlatformManager,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const assemblyId = req.nextUrl.searchParams.get("assemblyId");
  if (!assemblyId) {
    return NextResponse.json({ error: "assemblyId مطلوب" }, { status: 400 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح — سجل الدخول أولاً" }, { status: 401 });
  }

  const assembly = await prisma.assembly.findUnique({
    where: { id: assemblyId },
    include: {
      company: true,
      agendaItems: {
        orderBy: { orderIndex: "asc" },
        include: { votes: { include: { shareholder: true, proxy: true } } },
      },
      shareholders: {
        include: { proxiesAsPrincipal: true, votes: { include: { proxy: true } } },
      },
      proxies: { include: { shareholder: { include: { votes: true } } } },
      minutes: { include: { signatures: { orderBy: { createdAt: "asc" } } } },
      documents: {
        where: { category: "MEETING_DOC" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          uploadedByName: true,
          createdAt: true,
        },
      },
    },
  });

  if (!assembly) {
    return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
  }

  // عزل تام بين الشركات وبين المجموعات لأمين سر المجموعة
  if (!(await canViewAssembly(session, assembly))) {
    return NextResponse.json({ error: "غير مصرح — هذا الاجتماع خارج نطاق مجموعتك أو شركتك" }, { status: 403 });
  }

  const totalShares = assembly.shareholders.reduce((a, s) => a + s.sharesCount, 0);

  const presentOriginal = assembly.shareholders
    .filter((s) => s.isPresent)
    .reduce((a, s) => a + s.sharesCount, 0);

  const attendedProxyShareholderIds = new Set(
    assembly.proxies
      .filter((p) => p.status === "APPROVED" && p.proxyAttended)
      .map((p) => p.shareholderId)
  );

  const proxyShares = assembly.shareholders
    .filter(
      (s) =>
        !s.isPresent &&
        (attendedProxyShareholderIds.has(s.id) ||
          s.proxiesAsPrincipal.some((p) => p.status === "APPROVED" && p.proxyAttended))
    )
    .reduce((a, s) => a + s.sharesCount, 0);

  const presentTotal = presentOriginal + proxyShares;
  const quorumPct = totalShares > 0 ? (presentTotal / totalShares) * 100 : 0;

  const agenda = assembly.agendaItems.map((item) => {
    const standardVotes = item.votes.filter(() => item.votingType === "STANDARD");
    const tally = {
      approve: standardVotes.filter((v) => v.choice === "APPROVE").reduce((a, v) => a + v.sharesWeight, 0),
      reject: standardVotes.filter((v) => v.choice === "REJECT").reduce((a, v) => a + v.sharesWeight, 0),
      abstain: standardVotes.filter((v) => v.choice === "ABSTAIN").reduce((a, v) => a + v.sharesWeight, 0),
      voters: new Set(standardVotes.map((v) => v.shareholderId)).size,
    };

    const candidateMap = new Map<string, number>();
    if (item.votingType === "CUMULATIVE") {
      for (const v of item.votes) {
        candidateMap.set(v.choice, (candidateMap.get(v.choice) || 0) + v.sharesWeight);
      }
    }
    const candidates = [...candidateMap.entries()]
      .map(([name, shares]) => ({ name, shares }))
      .sort((a, b) => b.shares - a.shares);

    let configuredCandidates: string[] = [];
    if (item.candidatesJson) {
      try {
        const parsed = JSON.parse(item.candidatesJson);
        if (Array.isArray(parsed)) configuredCandidates = parsed.map(String);
      } catch {
        /* ignore */
      }
    }

    return {
      id: item.id,
      orderIndex: item.orderIndex,
      title: item.title,
      description: item.description,
      votingType: item.votingType,
      seatsCount: item.seatsCount,
      configuredCandidates,
      status: item.status,
      quorumPercentage: item.quorumPercentage,
      quorumPctAtOpen: item.quorumPctAtOpen,
      quorumMetAtOpen: item.quorumMetAtOpen,
      tally,
      candidates,
      totalCastShares: item.votes.reduce((a, v) => a + v.sharesWeight, 0),
    };
  });

  const mySignature =
    assembly.minutes?.signatures.find(
      (s) =>
        (session.userId && s.signerUserId === session.userId) ||
        s.signerNationalId === session.identifier
    ) || null;

  const base = {
    assembly: {
      id: assembly.id,
      companyId: assembly.companyId,
      title: assembly.title,
      type: assembly.type,
      meetingMode: assembly.meetingMode,
      location: assembly.location,
      status: assembly.status,
      scheduledAt: assembly.scheduledAt,
      streamUrl: assembly.streamUrl,
      internalLive: assembly.internalLive,
      quorumPercentage: assembly.quorumPercentage,
      company: {
        id: assembly.company.id,
        name: assembly.company.name,
        slug: assembly.company.slug,
        themeColor: assembly.company.themeColor,
        crNumber: assembly.company.crNumber,
        boardName: assembly.company.boardName,
        assemblyBodyName: assembly.company.assemblyBodyName,
      },
    },
    quorum: {
      totalShares,
      presentOriginal,
      proxyShares,
      presentTotal,
      percentage: quorumPct,
      met: quorumPct >= assembly.quorumPercentage,
    },
    agenda,
    documents: assembly.documents,
    minutesSummary: assembly.minutes
      ? {
          id: assembly.minutes.id,
          status: assembly.minutes.status,
          title: assembly.minutes.title,
          referenceNumber: assembly.minutes.referenceNumber,
          totalSigners: assembly.minutes.signatures.length,
          signedCount: assembly.minutes.signatures.filter((s) => s.status === "SIGNED").length,
          mySignatureStatus: mySignature?.status || null,
        }
      : null,
    serverTime: new Date().toISOString(),
  };

  const formatMyParticipant = (me: (typeof assembly.shareholders)[number]) => {
    const approvedProxy = me.proxiesAsPrincipal.find((p) => p.status === "APPROVED");
    return {
      id: me.id,
      name: me.name,
      nationalId: me.nationalId,
      memberRole: me.memberRole,
      sharesCount: me.sharesCount,
      weightPct: totalShares ? (me.sharesCount / totalShares) * 100 : 0,
      isPresent: me.isPresent,
      myVotes: me.votes.map((v) => ({
        agendaItemId: v.agendaItemId,
        choice: v.choice,
        sharesWeight: v.sharesWeight,
        castByRole: v.castByRole,
        proxyName: v.proxy?.proxyName,
      })),
      delegatedTo: approvedProxy
        ? { name: approvedProxy.proxyName, nationalId: approvedProxy.proxyNationalId }
        : null,
    };
  };

  // 1) مساهم خارجي (OTP)
  if (session.role === "SHAREHOLDER" && session.shareholderId) {
    if (session.assemblyId !== assemblyId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const me = assembly.shareholders.find((s) => s.id === session.shareholderId);
    if (me) {
      return NextResponse.json({
        ...base,
        viewer: { role: "SHAREHOLDER", name: me.name, shareholder: formatMyParticipant(me) },
      });
    }
  }

  // 2) مفوض بالوكالة (OTP)
  if (session.role === "PROXY" && session.proxyIds?.length) {
    if (session.assemblyId !== assemblyId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const myProxies = assembly.proxies.filter(
      (p) => session.proxyIds!.includes(p.id) && p.status === "APPROVED"
    );
    const principals = myProxies.map((p) => ({
      proxyId: p.id,
      shareholderId: p.shareholderId,
      name: p.shareholder.name,
      sharesCount: p.shareholder.sharesCount,
      attended: p.proxyAttended,
      votedItems: [...new Set(p.shareholder.votes.map((v) => v.agendaItemId))],
    }));
    return NextResponse.json({
      ...base,
      viewer: {
        role: "PROXY",
        name: session.name,
        principals,
        totalShares: principals.reduce((a, p) => a + p.sharesCount, 0),
      },
    });
  }

  // 3) إدارة الاجتماع (مدير الشركة / أمين سر عام / أمين سر المجموعة المعيّن / مدير المنصة)
  if ((await canManageAssembly(session, assembly)) || isPlatformManager(session.role)) {
    const matchedSelf = assembly.shareholders.find(
      (s) => (session.userId && s.userId === session.userId) || s.nationalId === session.identifier
    );
    return NextResponse.json({
      ...base,
      viewer: {
        role: session.role,
        name: session.name,
        canManage: true,
        shareholder: matchedSelf ? formatMyParticipant(matchedSelf) : null,
      },
      shareholders: assembly.shareholders
        .map((s) => ({
          id: s.id,
          name: s.name,
          nationalId: s.nationalId,
          memberRole: s.memberRole,
          mobile: s.mobile,
          email: s.email,
          sharesCount: s.sharesCount,
          weightPct: totalShares ? (s.sharesCount / totalShares) * 100 : 0,
          isPresent: s.isPresent,
          attendedAt: s.attendedAt,
          hasApprovedProxy: s.proxiesAsPrincipal.some((p) => p.status === "APPROVED"),
          proxyName: s.proxiesAsPrincipal.find((p) => p.status === "APPROVED")?.proxyName || null,
        }))
        .sort((a, b) => b.sharesCount - a.sharesCount),
      proxies: assembly.proxies
        .map((p) => ({
          id: p.id,
          principalName: p.shareholder.name,
          principalNationalId: p.shareholder.nationalId,
          principalShares: p.shareholder.sharesCount,
          proxyName: p.proxyName,
          proxyNationalId: p.proxyNationalId,
          proxyMobile: p.proxyMobile,
          proxyEmail: p.proxyEmail,
          documentUrl: p.documentUrl,
          status: p.status,
          rejectionReason: p.rejectionReason,
          approvedBy: p.approvedBy,
          approvedAt: p.approvedAt,
          proxyAttended: p.proxyAttended,
        }))
        .sort((a, b) => (a.status === "PENDING" ? -1 : b.status === "PENDING" ? 1 : 0)),
      auditLogs: (
        await prisma.auditLog.findMany({
          where: { assemblyId: assembly.id },
          orderBy: { timestamp: "desc" },
          take: 80,
        })
      ).map((l) => ({
        id: l.id,
        actorName: l.actorName,
        actorRole: l.actorRole,
        action: l.action,
        details: l.details,
        timestamp: l.timestamp,
      })),
    });
  }

  // 4) أعضاء الشركة (الرئيس التنفيذي، المراجع الداخلي، عضو مجلس الإدارة، عضو جمعية المساهمين/الشركاء)
  if (isCompanyUser(session.role)) {
    const matchedSelf = assembly.shareholders.find(
      (s) => (session.userId && s.userId === session.userId) || s.nationalId === session.identifier
    );
    const includeAudit = canViewAudit(session.role);
    const auditLogs = includeAudit
      ? (
          await prisma.auditLog.findMany({
            where: { assemblyId: assembly.id },
            orderBy: { timestamp: "desc" },
            take: 80,
          })
        ).map((l) => ({
          id: l.id,
          actorName: l.actorName,
          actorRole: l.actorRole,
          action: l.action,
          details: l.details,
          timestamp: l.timestamp,
        }))
      : [];

    return NextResponse.json({
      ...base,
      viewer: {
        role: session.role,
        name: session.name,
        canManage: false,
        canViewAudit: includeAudit,
        canVote: session.role !== "INTERNAL_AUDITOR" && !!matchedSelf,
        shareholder: matchedSelf ? formatMyParticipant(matchedSelf) : null,
      },
      shareholders: assembly.shareholders
        .map((s) => ({
          id: s.id,
          name: s.name,
          memberRole: s.memberRole,
          sharesCount: s.sharesCount,
          weightPct: totalShares ? (s.sharesCount / totalShares) * 100 : 0,
          isPresent: s.isPresent,
        }))
        .sort((a, b) => b.sharesCount - a.sharesCount),
      auditLogs,
    });
  }

  return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
}
