import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageGroup,
  getSecretaryGroupIds,
  isGroupSecretary,
  logAudit,
} from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";
import { formatDateAr } from "@/lib/utils";

export const dynamic = "force-dynamic";

export type ReportRecommendation = {
  id: string;
  sourceAssemblyId?: string | null;
  sourceMeetingTitle?: string | null;
  sourceReference?: string | null;
  meetingDate?: string | null;
  text: string;
  status: "ADOPTED" | "IN_PROGRESS" | "COMPLETED" | "DEFERRED";
  notes?: string;
};

const VALID_REC_STATUS = new Set(["ADOPTED", "IN_PROGRESS", "COMPLETED", "DEFERRED"]);

function parseRecommendations(raw?: string | null): ReportRecommendation[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * استخراج التوصيات وملخص الاجتماعات تلقائياً من محاضر الاجتماعات المعتمدة/المحررة خلال السنة المالية
 */
async function pullRecommendationsFromMinutes(params: {
  companyId: string;
  groupId: string | null;
  bodyType: string;
  bodyName: string;
  fiscalYear: number;
}) {
  const yearStart = new Date(Date.UTC(params.fiscalYear, 0, 1, 0, 0, 0));
  const yearEnd = new Date(Date.UTC(params.fiscalYear + 1, 0, 1, 0, 0, 0));

  const assemblies = await prisma.assembly.findMany({
    where: {
      companyId: params.companyId,
      scheduledAt: { gte: yearStart, lt: yearEnd },
      ...(params.groupId
        ? { groupId: params.groupId }
        : { type: params.bodyType === "COMMITTEE" ? "COMMITTEE" : "BOARD" }),
    },
    orderBy: { scheduledAt: "asc" },
    include: {
      minutes: true,
      agendaItems: { orderBy: { orderIndex: "asc" }, include: { votes: true } },
      shareholders: true,
    },
  });

  const recs: ReportRecommendation[] = [];
  const meetingLines: string[] = [];

  for (const [idx, a] of assemblies.entries()) {
    const presentCount = a.shareholders.filter((s) => s.isPresent).length;
    const totalCount = a.shareholders.length;
    const minRef = a.minutes?.referenceNumber ? ` (مرجع المحضر: ${a.minutes.referenceNumber})` : "";
    meetingLines.push(
      `${idx + 1}. ${a.title} — بتاريخ ${formatDateAr(a.scheduledAt)} — الحضور: ${presentCount}/${totalCount}${minRef}`
    );

    if (a.minutes?.resolutionsText?.trim()) {
      // تفكيك فقرات/سطور القرارات والتوصيات من المحضر بحيث يمكن تعديل كل توصية على حدة
      const blocks = a.minutes.resolutionsText
        .split(/\n{2,}|\r\n\r\n/)
        .map((b) => b.trim())
        .filter((b) => b.length > 0);

      for (const block of blocks) {
        recs.push({
          id: crypto.randomBytes(6).toString("hex"),
          sourceAssemblyId: a.id,
          sourceMeetingTitle: a.title,
          sourceReference: a.minutes.referenceNumber || null,
          meetingDate: a.scheduledAt.toISOString(),
          text: block,
          status: "ADOPTED",
          notes: "",
        });
      }
    } else if (a.agendaItems.length > 0) {
      // في حال عدم وجود نص محضر محرر بعد، نأخذ البنود التي تمت الموافقة عليها في التصويت
      for (const item of a.agendaItems) {
        if (item.votingType === "STANDARD") {
          const approve = item.votes
            .filter((v) => v.choice === "APPROVE")
            .reduce((acc, v) => acc + v.sharesWeight, 0);
          const reject = item.votes
            .filter((v) => v.choice === "REJECT")
            .reduce((acc, v) => acc + v.sharesWeight, 0);
          if (approve > reject || item.status === "CLOSED") {
            recs.push({
              id: crypto.randomBytes(6).toString("hex"),
              sourceAssemblyId: a.id,
              sourceMeetingTitle: a.title,
              sourceReference: a.minutes?.referenceNumber || null,
              meetingDate: a.scheduledAt.toISOString(),
              text: `توصية / قرار البند (${item.orderIndex}): ${item.title}${item.description ? ` — ${item.description}` : ""}`,
              status: "ADOPTED",
              notes: "",
            });
          }
        }
      }
    }
  }

  const meetingsSummary =
    assemblies.length > 0
      ? `عقدت ${params.bodyName} خلال العام المالي ${params.fiscalYear} عدد (${assemblies.length}) اجتماعاً، وفق التفصيل التالي:\n\n${meetingLines.join("\n")}`
      : `لم تُسجل اجتماعات مرتبطة بـ ${params.bodyName} خلال العام المالي ${params.fiscalYear} حتى تاريخه — يمكنك تعديل هذا الملخص وإضافة التوصيات يدوياً أو إعادة السحب بعد إعداد المحاضر.`;

  return {
    meetingsCount: assemblies.length,
    meetingsSummary,
    recommendations: recs,
  };
}

/**
 * جلب التقارير السنوية للشركة (معزول بالكامل للشركة، ولمجموعة أمين سر المجموعة)
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  if (!companyId || !canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لتقارير شركة أخرى" }, { status: 403 });
  }

  const isGrpSec = isGroupSecretary(session.role);
  const secGroups = isGrpSec ? await getSecretaryGroupIds(session) : null;

  const [reports, groups, companyUsers, govChairs, currentUser] = await Promise.all([
    prisma.annualReport.findMany({
      where: {
        companyId,
        ...(secGroups ? { groupId: { in: secGroups } } : {}),
      },
      include: {
        group: { select: { id: true, name: true, groupType: true } },
      },
      orderBy: [{ fiscalYear: "desc" }, { updatedAt: "desc" }],
    }),
    prisma.companyGroup.findMany({
      where: {
        companyId,
        isActive: true,
        groupType: { in: ["BOARD", "COMMITTEE", "CUSTOM"] },
        ...(secGroups ? { id: { in: secGroups } } : {}),
      },
      include: {
        members: {
          where: { isActive: true },
          include: {
            user: { select: { id: true, name: true, nationalId: true, role: true, title: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: { companyId, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, nationalId: true, role: true, title: true },
    }),
    prisma.governanceMember.findMany({
      where: {
        companyId,
        isActive: true,
        bodyType: { in: ["BOARD", "COMMITTEE"] },
        memberCategory: { in: ["CHAIR", "VICE_CHAIR"] },
      },
      select: {
        id: true,
        name: true,
        nationalId: true,
        positionTitle: true,
        bodyType: true,
        userId: true,
      },
    }),
    session.userId
      ? prisma.user.findUnique({
          where: { id: session.userId },
          select: { savedSignatureUrl: true },
        })
      : Promise.resolve(null),
  ]);

  const formattedReports = await Promise.all(
    reports.map(async (r) => {
      const isDesignatedSigner =
        !!r.signerNationalId &&
        ((session.userId && r.signerUserId === session.userId) ||
          r.signerNationalId === session.identifier);
      const canEdit = await canManageGroup(session, r.companyId, r.groupId);
      return {
        ...r,
        recommendations: parseRecommendations(r.recommendationsJson),
        isDesignatedSigner,
        canEdit,
      };
    })
  );

  return NextResponse.json({
    ok: true,
    reports: formattedReports,
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      groupType: g.groupType,
      chair: g.members.find((m) => m.memberRole === "CHAIR")?.user || null,
    })),
    eligibleSigners: {
      govChairs,
      users: companyUsers,
    },
    savedSignatureUrl: currentUser?.savedSignatureUrl || null,
    canSaveSignature: !!session.userId,
  });
}

/**
 * إنشاء تقرير سنوي / سحب التوصيات من المحاضر / حفظ التعديلات / إرساله لتوقيع الرئيس / إعادة فتحه للتعديل
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const body = await req.json();
  const action = String(body.action || "CREATE");

  // 1) إنشاء تقرير سنوي جديد مع سحب تلقائي للتوصيات من محاضر نفس السنة
  if (action === "CREATE") {
    const companyId = body.companyId || session.companyId;
    const groupId = body.groupId ? String(body.groupId) : null;
    const bodyType = body.bodyType === "COMMITTEE" ? "COMMITTEE" : "BOARD";
    const fiscalYear = parseInt(String(body.fiscalYear || new Date().getFullYear()), 10);

    if (!companyId || !(await canManageGroup(session, companyId, groupId))) {
      return NextResponse.json(
        { error: "غير مصرح بإنشاء تقارير سنوية لهذه الجهة أو المجموعة" },
        { status: 403 }
      );
    }
    if (isNaN(fiscalYear) || fiscalYear < 2000 || fiscalYear > 2100) {
      return NextResponse.json({ error: "السنة المالية غير صالحة" }, { status: 400 });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });

    let resolvedBodyName = body.bodyName?.trim() || (bodyType === "BOARD" ? company.boardName : "لجنة منبثقة");
    let defaultChair: { userId?: string | null; name: string; roleTitle: string; nationalId: string } | null = null;

    if (groupId) {
      const grp = await prisma.companyGroup.findFirst({
        where: { id: groupId, companyId },
        include: {
          members: {
            where: { isActive: true, memberRole: "CHAIR" },
            include: { user: true },
          },
        },
      });
      if (!grp) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });
      if (!body.bodyName?.trim()) resolvedBodyName = grp.name;
      if (grp.members[0]) {
        defaultChair = {
          userId: grp.members[0].userId,
          name: grp.members[0].user.name,
          roleTitle:
            grp.members[0].positionTitle ||
            (bodyType === "COMMITTEE" ? `رئيس ${resolvedBodyName}` : "رئيس مجلس الإدارة"),
          nationalId: grp.members[0].user.nationalId,
        };
      }
    }

    if (!defaultChair) {
      const govChair = await prisma.governanceMember.findFirst({
        where: { companyId, bodyType, memberCategory: "CHAIR", isActive: true },
        include: { user: true },
      });
      if (govChair && (govChair.nationalId || govChair.user?.nationalId)) {
        defaultChair = {
          userId: govChair.userId,
          name: govChair.name,
          roleTitle:
            govChair.positionTitle ||
            (bodyType === "COMMITTEE" ? `رئيس ${resolvedBodyName}` : "رئيس مجلس الإدارة"),
          nationalId: govChair.nationalId || govChair.user!.nationalId,
        };
      }
    }

    const pulled = await pullRecommendationsFromMinutes({
      companyId,
      groupId,
      bodyType,
      bodyName: resolvedBodyName,
      fiscalYear,
    });

    const ref =
      body.referenceNumber?.trim() ||
      `AR-${bodyType === "COMMITTEE" ? "COM" : "BRD"}-${fiscalYear}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const reportTitle =
      body.title?.trim() || `التقرير السنوي لأعمال ${resolvedBodyName} للعام المالي ${fiscalYear}`;

    const executiveSummary =
      body.executiveSummary?.trim() ||
      `يستعرض هذا التقرير السنوي أبرز أعمال ومنجزات وتوصيات ${resolvedBodyName} في شركة ${company.name} خلال العام المالي ${fiscalYear}، وما صدر عنها من قرارات وتوصيات موثّقة في محاضر اجتماعاتها الرسمية.`;

    const conclusionText =
      body.conclusionText?.trim() ||
      `يرفع هذا التقرير السنوي إلى الجمعية العامة / مجلس الإدارة للاطلاع والاعتماد، بعد مراجعته وتوقيعه إلكترونياً من قبل ${bodyType === "COMMITTEE" ? `رئيس ${resolvedBodyName}` : "رئيس مجلس الإدارة"}.`;

    const created = await prisma.annualReport.create({
      data: {
        companyId,
        groupId,
        bodyType,
        bodyName: resolvedBodyName,
        fiscalYear,
        referenceNumber: ref,
        title: reportTitle,
        executiveSummary,
        meetingsSummary: pulled.meetingsSummary,
        recommendationsJson: JSON.stringify(pulled.recommendations),
        conclusionText,
        status: "DRAFT",
        signerUserId: defaultChair?.userId || null,
        signerName: defaultChair?.name || null,
        signerRoleTitle:
          defaultChair?.roleTitle ||
          (bodyType === "COMMITTEE" ? `رئيس ${resolvedBodyName}` : "رئيس مجلس الإدارة"),
        signerNationalId: defaultChair?.nationalId || null,
        createdByName: session.name,
      },
    });

    await logAudit(
      null,
      session.name,
      session.role,
      "إنشاء مسودة تقرير سنوي",
      `${created.title} — تم سحب ${pulled.recommendations.length} توصية من ${pulled.meetingsCount} محضر اجتماع`,
      undefined,
      companyId
    );

    return NextResponse.json({
      ok: true,
      report: { ...created, recommendations: pulled.recommendations },
      pulledCount: pulled.recommendations.length,
      meetingsCount: pulled.meetingsCount,
    });
  }

  // بقية الإجراءات تتطلب reportId
  const reportId = String(body.reportId || "");
  if (!reportId) return NextResponse.json({ error: "reportId مطلوب" }, { status: 400 });

  const report = await prisma.annualReport.findUnique({ where: { id: reportId } });
  if (!report) return NextResponse.json({ error: "التقرير السنوي غير موجود" }, { status: 404 });
  if (!(await canManageGroup(session, report.companyId, report.groupId))) {
    return NextResponse.json({ error: "غير مصرح بتعديل هذا التقرير السنوي" }, { status: 403 });
  }

  // 2) إعادة سحب التوصيات من المحاضر (دمج الجديدة أو استبدالها)
  if (action === "PULL_FROM_MINUTES") {
    if (report.status !== "DRAFT") {
      return NextResponse.json({ error: "لا يمكن تعديل تقرير مقفل أو صادر" }, { status: 400 });
    }
    const pulled = await pullRecommendationsFromMinutes({
      companyId: report.companyId,
      groupId: report.groupId,
      bodyType: report.bodyType,
      bodyName: report.bodyName,
      fiscalYear: report.fiscalYear,
    });

    const existing = parseRecommendations(report.recommendationsJson);
    const mode = body.mergeMode === "REPLACE" ? "REPLACE" : "MERGE";
    let finalRecs: ReportRecommendation[];
    if (mode === "REPLACE") {
      finalRecs = pulled.recommendations;
    } else {
      const existingTexts = new Set(existing.map((r) => r.text.trim()));
      const additions = pulled.recommendations.filter((r) => !existingTexts.has(r.text.trim()));
      finalRecs = [...existing, ...additions];
    }

    const updated = await prisma.annualReport.update({
      where: { id: report.id },
      data: {
        meetingsSummary: pulled.meetingsSummary,
        recommendationsJson: JSON.stringify(finalRecs),
      },
    });

    await logAudit(
      null,
      session.name,
      session.role,
      "سحب التوصيات من المحاضر للتقرير السنوي",
      `${report.title} — إجمالي التوصيات الآن: ${finalRecs.length}`,
      undefined,
      report.companyId
    );

    return NextResponse.json({
      ok: true,
      report: { ...updated, recommendations: finalRecs },
      pulledCount: pulled.recommendations.length,
    });
  }

  // 3) حفظ تعديلات المسودة (النصوص + التوصيات بعد تعديلها + تعيين رئيس المجلس أو رئيس اللجنة الموقّع)
  if (action === "SAVE_DRAFT") {
    if (report.status !== "DRAFT") {
      return NextResponse.json(
        { error: "التقرير مقفل للتوقيع أو صادر نهائياً — أعد فتحه كمسودة للتعديل إن لم يكن صادراً" },
        { status: 400 }
      );
    }

    const cleanRecs: ReportRecommendation[] = Array.isArray(body.recommendations)
      ? body.recommendations
          .filter((r: any) => r && String(r.text || "").trim().length > 0)
          .map((r: any) => ({
            id: String(r.id || crypto.randomBytes(6).toString("hex")),
            sourceAssemblyId: r.sourceAssemblyId || null,
            sourceMeetingTitle: r.sourceMeetingTitle || null,
            sourceReference: r.sourceReference || null,
            meetingDate: r.meetingDate || null,
            text: String(r.text).trim(),
            status: VALID_REC_STATUS.has(r.status) ? r.status : "ADOPTED",
            notes: String(r.notes || "").trim(),
          }))
      : parseRecommendations(report.recommendationsJson);

    let signerUserId: string | null = report.signerUserId;
    if (body.signerUserId !== undefined) {
      if (!body.signerUserId) {
        signerUserId = null;
      } else {
        const u = await prisma.user.findUnique({ where: { id: String(body.signerUserId) } });
        if (!u || u.companyId !== report.companyId) {
          return NextResponse.json({ error: "الموقّع المختار لا ينتمي لهذه الشركة" }, { status: 400 });
        }
        signerUserId = u.id;
      }
    }

    const updated = await prisma.annualReport.update({
      where: { id: report.id },
      data: {
        referenceNumber: body.referenceNumber !== undefined ? body.referenceNumber?.trim() || null : report.referenceNumber,
        title: body.title?.trim() || report.title,
        bodyName: body.bodyName?.trim() || report.bodyName,
        executiveSummary: body.executiveSummary !== undefined ? String(body.executiveSummary) : report.executiveSummary,
        meetingsSummary: body.meetingsSummary !== undefined ? String(body.meetingsSummary) : report.meetingsSummary,
        recommendationsJson: JSON.stringify(cleanRecs),
        conclusionText: body.conclusionText !== undefined ? String(body.conclusionText) : report.conclusionText,
        signerUserId,
        signerName: body.signerName !== undefined ? body.signerName?.trim() || null : report.signerName,
        signerRoleTitle:
          body.signerRoleTitle !== undefined ? body.signerRoleTitle?.trim() || null : report.signerRoleTitle,
        signerNationalId:
          body.signerNationalId !== undefined ? body.signerNationalId?.trim() || null : report.signerNationalId,
      },
    });

    await logAudit(
      null,
      session.name,
      session.role,
      "تعديل وحفظ مسودة التقرير السنوي",
      `${updated.title} — عدد التوصيات: ${cleanRecs.length}`,
      undefined,
      report.companyId
    );

    return NextResponse.json({
      ok: true,
      report: { ...updated, recommendations: cleanRecs },
    });
  }

  // 4) قفل المسودة وإرسالها لتوقيع رئيس المجلس أو رئيس اللجنة (لا يصدر التقرير النهائي إلا بعد توقيعه!)
  if (action === "LOCK_FOR_SIGNATURE") {
    if (report.status === "ISSUED") {
      return NextResponse.json({ error: "التقرير صادر وموقّع بالفعل" }, { status: 400 });
    }
    if (!report.signerName?.trim() || !report.signerNationalId?.trim()) {
      return NextResponse.json(
        {
          error:
            report.bodyType === "COMMITTEE"
              ? "يجب تحديد «رئيس اللجنة» (الاسم ورقم الهوية) قبل إرسال التقرير للتوقيع والإصدار"
              : "يجب تحديد «رئيس مجلس الإدارة» (الاسم ورقم الهوية) قبل إرسال التقرير للتوقيع والإصدار",
        },
        { status: 400 }
      );
    }

    const canonical = JSON.stringify({
      id: report.id,
      companyId: report.companyId,
      bodyType: report.bodyType,
      bodyName: report.bodyName,
      fiscalYear: report.fiscalYear,
      referenceNumber: report.referenceNumber,
      title: report.title,
      executiveSummary: report.executiveSummary,
      meetingsSummary: report.meetingsSummary,
      recommendationsJson: report.recommendationsJson,
      conclusionText: report.conclusionText,
    });
    const contentHash = computeSha256(canonical);

    const updated = await prisma.annualReport.update({
      where: { id: report.id },
      data: {
        status: "PENDING_SIGNATURE",
        signatureStatus: "PENDING",
        declineReason: null,
        contentHash,
        lockedAt: new Date(),
      },
    });

    await logAudit(
      null,
      session.name,
      session.role,
      "إرسال التقرير السنوي لتوقيع الرئيس",
      `${report.title} — الموقّع المطلوب: ${report.signerName} (${report.signerRoleTitle}) — البصمة: ${contentHash.slice(0, 16)}`,
      undefined,
      report.companyId
    );

    return NextResponse.json({
      ok: true,
      report: { ...updated, recommendations: parseRecommendations(updated.recommendationsJson) },
    });
  }

  // 5) إعادة فتح التقرير للتعديل (فقط قبل الإصدار النهائي)
  if (action === "REOPEN_DRAFT") {
    if (report.status === "ISSUED") {
      return NextResponse.json({ error: "لا يمكن تعديل تقرير سنوي نهائي صادر وموقّع" }, { status: 400 });
    }
    const updated = await prisma.annualReport.update({
      where: { id: report.id },
      data: {
        status: "DRAFT",
        signatureStatus: "PENDING",
        contentHash: null,
        lockedAt: null,
        declineReason: null,
      },
    });
    await logAudit(
      null,
      session.name,
      session.role,
      "إعادة فتح التقرير السنوي للتعديل",
      `${report.title}`,
      undefined,
      report.companyId
    );
    return NextResponse.json({
      ok: true,
      report: { ...updated, recommendations: parseRecommendations(updated.recommendationsJson) },
    });
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}

/** حذف مسودة تقرير سنوي (لا يمكن حذف تقرير صادر وموقّع) */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { reportId } = await req.json();
  const report = await prisma.annualReport.findUnique({ where: { id: reportId } });
  if (!report) return NextResponse.json({ error: "التقرير غير موجود" }, { status: 404 });
  if (!(await canManageGroup(session, report.companyId, report.groupId))) {
    return NextResponse.json({ error: "غير مصرح بحذف هذا التقرير" }, { status: 403 });
  }
  if (report.status === "ISSUED") {
    return NextResponse.json({ error: "لا يمكن حذف تقرير سنوي نهائي صادر وموقّع" }, { status: 400 });
  }

  await prisma.annualReport.delete({ where: { id: report.id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف مسودة تقرير سنوي",
    report.title,
    undefined,
    report.companyId
  );
  return NextResponse.json({ ok: true });
}
