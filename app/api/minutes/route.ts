import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSession,
  canAccessCompany,
  canManageAssembly,
  canViewAssembly,
  getSecretaryGroupIds,
  isGroupSecretary,
  logAudit,
} from "@/lib/auth";
import { computeSha256 } from "@/lib/storage";
import { ASSEMBLY_TYPE_LABEL, formatDateAr, formatWeight } from "@/lib/utils";

/**
 * جلب المحضر والتوقيعات:
 * - ?assemblyId=... : محضر اجتماع محدد + أطراف التوقيع + قائمة المؤهلين للتوقيع داخل الشركة
 * - ?companyId=...  : قائمة جميع محاضر الشركة + التوقيعات المطلوبة من المستخدم الحالي
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const assemblyId = req.nextUrl.searchParams.get("assemblyId");
  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;

  if (assemblyId) {
    const assembly = await prisma.assembly.findUnique({
      where: { id: assemblyId },
      include: {
        company: true,
        minutes: {
          include: { signatures: { orderBy: { createdAt: "asc" } } },
        },
        shareholders: true,
      },
    });
    if (!assembly) return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
    if (!(await canViewAssembly(session, assembly))) {
      return NextResponse.json({ error: "غير مصرح بالوصول لمحضر خارج نطاق مجموعتك أو شركتك" }, { status: 403 });
    }

    const [companyUsers, govMembers, currentUser] = await Promise.all([
      prisma.user.findMany({
        where: { companyId: assembly.companyId, isActive: true },
        select: { id: true, name: true, nationalId: true, role: true, title: true },
      }),
      prisma.governanceMember.findMany({
        where: { companyId: assembly.companyId, isActive: true },
        select: { id: true, name: true, nationalId: true, positionTitle: true, bodyType: true, userId: true },
      }),
      session.userId
        ? prisma.user.findUnique({
            where: { id: session.userId },
            select: { savedSignatureUrl: true, savedSignatureUpdatedAt: true },
          })
        : Promise.resolve(null),
    ]);

    const mySignature = assembly.minutes?.signatures.find(
      (s) =>
        (session.userId && s.signerUserId === session.userId) ||
        s.signerNationalId === session.identifier
    );

    return NextResponse.json({
      ok: true,
      minutes: assembly.minutes,
      mySignature: mySignature || null,
      savedSignatureUrl: currentUser?.savedSignatureUrl || null,
      canSaveSignature: !!session.userId,
      canEdit: await canManageAssembly(session, assembly),
      eligibleSigners: {
        users: companyUsers,
        governanceMembers: govMembers,
        participants: assembly.shareholders.map((s) => ({
          id: s.id,
          userId: s.userId,
          name: s.name,
          nationalId: s.nationalId,
          memberRole: s.memberRole || "مساهم / شريك",
          isPresent: s.isPresent,
        })),
      },
    });
  }

  if (!companyId || !canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const secGroups = isGroupSecretary(session.role) ? await getSecretaryGroupIds(session) : null;
  const allMinutes = await prisma.meetingMinutes.findMany({
    where: {
      companyId,
      ...(secGroups ? { assembly: { groupId: { in: secGroups } } } : {}),
    },
    include: {
      assembly: { select: { id: true, title: true, type: true, scheduledAt: true, status: true, groupId: true } },
      signatures: { orderBy: { createdAt: "asc" } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const pendingForMe = allMinutes.filter((m) =>
    m.status === "PENDING_SIGNATURES" &&
    m.signatures.some(
      (s) =>
        s.status === "PENDING" &&
        ((session.userId && s.signerUserId === session.userId) ||
          s.signerNationalId === session.identifier)
    )
  );

  return NextResponse.json({
    ok: true,
    minutesList: allMinutes,
    pendingForMeCount: pendingForMe.length,
  });
}

/**
 * إنشاء / توليد تلقائي / حفظ مسودة / إرسال للتوقيع / إعادة فتح مسودة المحضر
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const body = await req.json();
  const { assemblyId, action } = body;
  if (!assemblyId) return NextResponse.json({ error: "assemblyId مطلوب" }, { status: 400 });

  const assembly = await prisma.assembly.findUnique({
    where: { id: assemblyId },
    include: {
      company: true,
      agendaItems: {
        orderBy: { orderIndex: "asc" },
        include: { votes: true },
      },
      shareholders: { include: { proxiesAsPrincipal: true } },
      proxies: true,
      minutes: { include: { signatures: true } },
    },
  });
  if (!assembly) return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });
  if (!(await canManageAssembly(session, assembly))) {
    return NextResponse.json({ error: "غير مصرح بإعداد محاضر خارج نطاق مجموعتك أو شركتك" }, { status: 403 });
  }

  // 1) التوليد التلقائي لمسودة المحضر من الحضور والنصاب ونتائج التصويت الفعلية
  if (action === "AUTO_GENERATE") {
    if (assembly.minutes && assembly.minutes.status === "FINALIZED") {
      return NextResponse.json({ error: "المحضر معتمد وموقّع بالكامل ولا يمكن تعديله" }, { status: 400 });
    }

    const totalShares = assembly.shareholders.reduce((a, s) => a + s.sharesCount, 0);
    const attendedProxyIds = new Set(
      assembly.proxies.filter((p) => p.status === "APPROVED" && p.proxyAttended).map((p) => p.shareholderId)
    );
    const presentOriginal = assembly.shareholders
      .filter((s) => s.isPresent)
      .reduce((a, s) => a + s.sharesCount, 0);
    const proxyShares = assembly.shareholders
      .filter((s) => !s.isPresent && attendedProxyIds.has(s.id))
      .reduce((a, s) => a + s.sharesCount, 0);
    const presentTotal = presentOriginal + proxyShares;
    const quorumPct = totalShares > 0 ? (presentTotal / totalShares) * 100 : 0;
    const quorumMet = quorumPct >= assembly.quorumPercentage;
    const presentCount = assembly.shareholders.filter(
      (s) => s.isPresent || attendedProxyIds.has(s.id)
    ).length;

    const unitLabel = assembly.type === "BOARD" || assembly.type === "COMMITTEE" ? "صوت" : "سهم/حصة";
    const year = new Date(assembly.scheduledAt).getFullYear();
    const refNumber = assembly.minutes?.referenceNumber || `MIN-${year}-${assembly.id.slice(-4).toUpperCase()}`;

    const openingText = [
      `الحمد لله والصلاة والسلام على رسول الله،`,
      `في تمام الساعة المحددة بتاريخ ${formatDateAr(assembly.scheduledAt)}، عُقد ${ASSEMBLY_TYPE_LABEL[assembly.type] || "الاجتماع"} لشركة ${assembly.company.name} (سجل تجاري رقم ${assembly.company.crNumber}) ${assembly.location ? `— ${assembly.location}` : "عن بُعد عبر المنصة الإلكترونية"}.`,
      `وبعد التحقق من الحضور، بلغ عدد الحاضرين (${presentCount}) من أصل (${assembly.shareholders.length}) بوزن تصويتي قدره (${formatWeight(presentTotal)} ${unitLabel}) من إجمالي (${formatWeight(totalShares)} ${unitLabel})، أي بنسبة حضور (${quorumPct.toFixed(2)}%)، وبذلك يكون النصاب القانوني (${assembly.quorumPercentage}%) ${quorumMet ? "مكتملاً نظاماً، وأُعلن افتتاح الاجتماع" : "غير مكتمل"}.`,
    ].join("\n\n");

    const discussionsLines: string[] = [];
    const resolutionsLines: string[] = [];

    for (const item of assembly.agendaItems) {
      discussionsLines.push(`• البند (${item.orderIndex}): ${item.title}${item.description ? ` — ${item.description}` : ""}`);
      if (item.votingType === "STANDARD") {
        const approve = item.votes.filter((v) => v.choice === "APPROVE").reduce((a, v) => a + v.sharesWeight, 0);
        const reject = item.votes.filter((v) => v.choice === "REJECT").reduce((a, v) => a + v.sharesWeight, 0);
        const abstain = item.votes.filter((v) => v.choice === "ABSTAIN").reduce((a, v) => a + v.sharesWeight, 0);
        const passed = approve > reject;
        resolutionsLines.push(
          `قرار البند (${item.orderIndex}) — ${item.title}:\n` +
            `النتيجة: ${passed ? "تمت الموافقة واعتماد البند" : "لم تتم الموافقة / مرفوض"} ` +
            `(موافق: ${formatWeight(approve)} | غير موافق: ${formatWeight(reject)} | متحفظ: ${formatWeight(abstain)}).`
        );
      } else {
        const map = new Map<string, number>();
        for (const v of item.votes) map.set(v.choice, (map.get(v.choice) || 0) + v.sharesWeight);
        const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
        const seats = item.seatsCount || 1;
        const winners = sorted.slice(0, seats).map(([n, w], idx) => `${idx + 1}. ${n} (${formatWeight(w)} صوت)`);
        resolutionsLines.push(
          `قرار البند (${item.orderIndex}) — ${item.title} (تصويت تراكمي — ${seats} مقاعد):\n` +
            (winners.length > 0 ? `الفائزون: ${winners.join("، ")}.` : "لم تُسجل أصوات على هذا البند بعد.")
        );
      }
    }

    const discussionsText =
      discussionsLines.length > 0
        ? `جرى استعراض ومناقشة بنود جدول الأعمال التالية:\n\n${discussionsLines.join("\n")}`
        : "تم استعراض جدول الأعمال ومناقشة الموضوعات المدرجة والرد على استفسارات الحضور.";

    const resolutionsText =
      resolutionsLines.length > 0
        ? resolutionsLines.join("\n\n")
        : "بناءً على المداولات، أُثبتت التوصيات والقرارات المتخذة في الاجتماع.";

    const closingText =
      "وبعد استيفاء جميع بنود جدول الأعمال والرد على الاستفسارات، أُعلن ختام الاجتماع، وأُعدّ هذا المحضر إلكترونياً لاعتماده وتوقيعه من قبل الأطراف المعنية عبر المنصة وحفظه ضمن سجلات الشركة الرسمية.";

    const minutes = await prisma.meetingMinutes.upsert({
      where: { assemblyId: assembly.id },
      create: {
        assemblyId: assembly.id,
        companyId: assembly.companyId,
        referenceNumber: refNumber,
        title: `محضر ${assembly.title}`,
        locationOrMode: assembly.location || "عن بُعد عبر المنصة الإلكترونية",
        openingText,
        discussionsText,
        resolutionsText,
        closingText,
        status: "DRAFT",
        createdByName: session.name,
      },
      update: {
        referenceNumber: refNumber,
        title: assembly.minutes?.title || `محضر ${assembly.title}`,
        locationOrMode: assembly.location || "عن بُعد عبر المنصة الإلكترونية",
        openingText,
        discussionsText,
        resolutionsText,
        closingText,
        status: "DRAFT",
        contentHash: null,
        lockedAt: null,
      },
      include: { signatures: true },
    });

    await logAudit(
      assembly.id,
      session.name,
      session.role,
      "توليد مسودة المحضر إلكترونياً",
      `رقم المحضر: ${refNumber}`,
      undefined,
      assembly.companyId
    );
    return NextResponse.json({ ok: true, minutes });
  }

  // 2) اعتماد المسودة وإرسالها للأطراف للتوقيع الإلكتروني
  if (action === "LOCK_FOR_SIGNING") {
    const existing = assembly.minutes;
    if (!existing) {
      return NextResponse.json({ error: "يجب إعداد وحفظ مسودة المحضر أولاً" }, { status: 400 });
    }
    if (existing.status === "FINALIZED") {
      return NextResponse.json({ error: "المحضر معتمد وموقّع بالكامل بالفعل" }, { status: 400 });
    }
    if (existing.signatures.length === 0) {
      return NextResponse.json(
        { error: "يجب تحديد طرف واحد على الأقل للتوقيع قبل إرسال المحضر للتوقيع" },
        { status: 400 }
      );
    }

    const canonical = JSON.stringify({
      id: existing.id,
      assemblyId: existing.assemblyId,
      companyId: existing.companyId,
      referenceNumber: existing.referenceNumber,
      title: existing.title,
      locationOrMode: existing.locationOrMode,
      openingText: existing.openingText,
      discussionsText: existing.discussionsText,
      resolutionsText: existing.resolutionsText,
      closingText: existing.closingText,
    });
    const contentHash = computeSha256(canonical);

    const updated = await prisma.meetingMinutes.update({
      where: { id: existing.id },
      data: {
        status: "PENDING_SIGNATURES",
        contentHash,
        lockedAt: new Date(),
      },
      include: { signatures: { orderBy: { createdAt: "asc" } } },
    });

    await logAudit(
      assembly.id,
      session.name,
      session.role,
      "إرسال المحضر للتوقيع الإلكتروني",
      `عدد أطراف التوقيع: ${updated.signatures.length} — البصمة الرقمية: ${contentHash.slice(0, 16)}...`,
      undefined,
      assembly.companyId
    );
    return NextResponse.json({ ok: true, minutes: updated });
  }

  // 3) إعادة فتح المسودة للتعديل (يبطل أي توقيعات جزئية سابقة حمايةً لسلامة المحضر)
  if (action === "REOPEN_DRAFT") {
    const existing = assembly.minutes;
    if (!existing) return NextResponse.json({ error: "لا يوجد محضر" }, { status: 404 });
    if (existing.status === "FINALIZED") {
      return NextResponse.json({ error: "لا يمكن إعادة فتح محضر معتمد وموقّع بالكامل" }, { status: 400 });
    }
    await prisma.$transaction([
      prisma.minutesSignature.updateMany({
        where: { minutesId: existing.id },
        data: {
          status: "PENDING",
          signatureType: null,
          signatureDataUrl: null,
          typedSignature: null,
          verificationHash: null,
          declineReason: null,
          signedAt: null,
        },
      }),
      prisma.meetingMinutes.update({
        where: { id: existing.id },
        data: { status: "DRAFT", contentHash: null, lockedAt: null },
      }),
    ]);

    await logAudit(
      assembly.id,
      session.name,
      session.role,
      "إعادة فتح مسودة المحضر للتعديل",
      `تمت إعادة تعيين التوقيعات إلى قيد الانتظار لضمان مطابقة النسخة النهائية`,
      undefined,
      assembly.companyId
    );
    return NextResponse.json({ ok: true });
  }

  // 4) حفظ/تحديث مسودة المحضر + قائمة أطراف التوقيع
  if (assembly.minutes && assembly.minutes.status !== "DRAFT") {
    return NextResponse.json(
      { error: "المحضر مقفل للتوقيع — أعد فتحه كمسودة إذا رغبت في تعديله" },
      { status: 400 }
    );
  }

  const {
    referenceNumber,
    title,
    locationOrMode,
    openingText,
    discussionsText,
    resolutionsText,
    closingText,
    signatories,
  } = body;

  const saved = await prisma.meetingMinutes.upsert({
    where: { assemblyId: assembly.id },
    create: {
      assemblyId: assembly.id,
      companyId: assembly.companyId,
      referenceNumber: referenceNumber?.trim() || null,
      title: title?.trim() || `محضر ${assembly.title}`,
      locationOrMode: locationOrMode?.trim() || assembly.location || "عن بُعد عبر المنصة الإلكترونية",
      openingText: String(openingText || ""),
      discussionsText: String(discussionsText || ""),
      resolutionsText: String(resolutionsText || ""),
      closingText: String(closingText || ""),
      status: "DRAFT",
      createdByName: session.name,
    },
    update: {
      referenceNumber: referenceNumber?.trim() || null,
      title: title?.trim() || `محضر ${assembly.title}`,
      locationOrMode: locationOrMode?.trim() || "عن بُعد عبر المنصة الإلكترونية",
      openingText: String(openingText || ""),
      discussionsText: String(discussionsText || ""),
      resolutionsText: String(resolutionsText || ""),
      closingText: String(closingText || ""),
    },
  });

  if (Array.isArray(signatories)) {
    // إعادة بناء قائمة أطراف التوقيع في مرحلة المسودة مع التحقق من انتماء أي userId لنفس الشركة
    const companyUserIds = new Set(
      (
        await prisma.user.findMany({
          where: { companyId: assembly.companyId },
          select: { id: true },
        })
      ).map((u) => u.id)
    );

    const seenNid = new Set<string>();
    const cleanSigners: {
      minutesId: string;
      companyId: string;
      signerUserId: string | null;
      signerShareholderId: string | null;
      signerName: string;
      signerRoleTitle: string;
      signerNationalId: string;
      status: string;
    }[] = [];

    for (const s of signatories) {
      const nid = String(s.signerNationalId || "").trim();
      const sName = String(s.signerName || "").trim();
      const sRole = String(s.signerRoleTitle || "عضو").trim();
      if (!nid || !sName || seenNid.has(nid)) continue;
      seenNid.add(nid);
      cleanSigners.push({
        minutesId: saved.id,
        companyId: assembly.companyId,
        signerUserId: s.signerUserId && companyUserIds.has(s.signerUserId) ? s.signerUserId : null,
        signerShareholderId: s.signerShareholderId || null,
        signerName: sName,
        signerRoleTitle: sRole,
        signerNationalId: nid,
        status: "PENDING",
      });
    }

    await prisma.$transaction([
      prisma.minutesSignature.deleteMany({ where: { minutesId: saved.id } }),
      ...(cleanSigners.length > 0
        ? [prisma.minutesSignature.createMany({ data: cleanSigners })]
        : []),
    ]);
  }

  const full = await prisma.meetingMinutes.findUnique({
    where: { id: saved.id },
    include: { signatures: { orderBy: { createdAt: "asc" } } },
  });

  await logAudit(
    assembly.id,
    session.name,
    session.role,
    "حفظ مسودة المحضر",
    `عنوان المحضر: ${saved.title}`,
    undefined,
    assembly.companyId
  );

  return NextResponse.json({ ok: true, minutes: full });
}
