import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, isGroupSecretary, getSecretaryGroupIds, logAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * المراسلات الداخلية المعزولة بين حسابات نفس الشركة فقط:
 * - ?box=inbox : الوارد للمستخدم الحالي
 * - ?box=sent  : الصادر من المستخدم الحالي
 * - ?box=group&groupId=... : رسائل مجموعة محددة داخل الشركة
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !session.userId) {
    return NextResponse.json({ error: "المراسلات الداخلية متاحة لحسابات مستخدمي الشركة فقط" }, { status: 401 });
  }

  const companyId = req.nextUrl.searchParams.get("companyId") || session.companyId;
  if (!companyId || !canAccessCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح بالوصول لمراسلات شركة أخرى" }, { status: 403 });
  }

  const box = req.nextUrl.searchParams.get("box") || "inbox";
  const groupId = req.nextUrl.searchParams.get("groupId");

  // قائمة جهات الاتصال المتاحة للمراسلة (مستخدمو نفس الشركة النشطون فقط — عزل تام عن الشركات الأخرى)
  const [contacts, myGroups, unreadCount] = await Promise.all([
    prisma.user.findMany({
      where: { companyId, isActive: true, id: { not: session.userId } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, username: true, role: true, title: true },
    }),
    prisma.companyGroup.findMany({
      where: {
        companyId,
        isActive: true,
        ...(isGroupSecretary(session.role)
          ? { members: { some: { userId: session.userId, isActive: true } } }
          : {}),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, groupType: true, _count: { select: { members: true } } },
    }),
    prisma.internalMessageRecipient.count({
      where: {
        recipientId: session.userId,
        isRead: false,
        message: { companyId },
      },
    }),
  ]);

  let messages: any[] = [];

  if (box === "sent") {
    const sent = await prisma.internalMessage.findMany({
      where: { companyId, senderId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        sender: { select: { id: true, name: true, role: true, title: true } },
        group: { select: { id: true, name: true } },
        attachment: { select: { id: true, title: true, fileName: true } },
        recipients: {
          include: { recipient: { select: { id: true, name: true, role: true, title: true } } },
        },
      },
    });
    messages = sent.map((m) => ({
      id: m.id,
      subject: m.subject,
      body: m.body,
      createdAt: m.createdAt,
      sender: m.sender,
      group: m.group,
      attachment: m.attachment,
      recipients: m.recipients.map((r) => ({
        id: r.recipient.id,
        name: r.recipient.name,
        role: r.recipient.role,
        isRead: r.isRead,
      })),
      isRead: true,
    }));
  } else if (box === "group" && groupId) {
    // التحقق أن المجموعة تابعة لنفس الشركة
    const grp = await prisma.companyGroup.findFirst({ where: { id: groupId, companyId } });
    if (!grp) return NextResponse.json({ error: "المجموعة غير موجودة" }, { status: 404 });
    if (isGroupSecretary(session.role)) {
      const secGroups = await getSecretaryGroupIds(session);
      if (!secGroups.includes(groupId)) {
        return NextResponse.json({ error: "غير مصرح بالاطلاع على مراسلات مجموعة أخرى" }, { status: 403 });
      }
    }
    const groupMsgs = await prisma.internalMessage.findMany({
      where: { companyId, groupId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        sender: { select: { id: true, name: true, role: true, title: true } },
        group: { select: { id: true, name: true } },
        attachment: { select: { id: true, title: true, fileName: true } },
        recipients: {
          where: { recipientId: session.userId },
          select: { isRead: true },
        },
      },
    });
    messages = groupMsgs.map((m) => ({
      id: m.id,
      subject: m.subject,
      body: m.body,
      createdAt: m.createdAt,
      sender: m.sender,
      group: m.group,
      attachment: m.attachment,
      isRead: m.senderId === session.userId ? true : m.recipients[0]?.isRead ?? true,
    }));
  } else {
    // الوارد (inbox)
    const inbox = await prisma.internalMessageRecipient.findMany({
      where: { recipientId: session.userId, message: { companyId } },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        message: {
          include: {
            sender: { select: { id: true, name: true, role: true, title: true } },
            group: { select: { id: true, name: true } },
            attachment: { select: { id: true, title: true, fileName: true } },
          },
        },
      },
    });
    messages = inbox.map((r) => ({
      id: r.message.id,
      subject: r.message.subject,
      body: r.message.body,
      createdAt: r.message.createdAt,
      sender: r.message.sender,
      group: r.message.group,
      attachment: r.message.attachment,
      isRead: r.isRead,
      readAt: r.readAt,
    }));
  }

  return NextResponse.json({
    ok: true,
    messages,
    unreadCount,
    contacts,
    groups: myGroups,
  });
}

/** إرسال مراسلة داخلية (فردية أو لمجموعة كاملة داخل نفس الشركة) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !session.userId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const { companyId, subject, body, recipientIds, groupId, attachmentId, parentId } =
    await req.json();

  const targetCompanyId = companyId || session.companyId;
  if (!targetCompanyId || !canAccessCompany(session, targetCompanyId)) {
    return NextResponse.json({ error: "غير مصرح بإرسال مراسلات لشركة أخرى" }, { status: 403 });
  }
  if (!subject?.trim() || !body?.trim()) {
    return NextResponse.json({ error: "عنوان الرسالة ومحتواها مطلوبان" }, { status: 400 });
  }

  // التحقق من المرفق إن وُجد أنه يتبع لنفس الشركة
  let validAttachmentId: string | null = null;
  if (attachmentId) {
    const doc = await prisma.companyDocument.findUnique({ where: { id: attachmentId } });
    if (!doc || doc.companyId !== targetCompanyId) {
      return NextResponse.json({ error: "المرفق لا يتبع لهذه الشركة" }, { status: 400 });
    }
    validAttachmentId = doc.id;
  }

  const finalRecipientSet = new Set<string>();
  let resolvedGroupId: string | null = null;

  if (groupId) {
    const grp = await prisma.companyGroup.findFirst({
      where: { id: groupId, companyId: targetCompanyId },
      include: { members: { where: { isActive: true }, select: { userId: true } } },
    });
    if (!grp) return NextResponse.json({ error: "المجموعة غير موجودة في شركتك" }, { status: 404 });
    resolvedGroupId = grp.id;
    for (const m of grp.members) {
      if (m.userId !== session.userId) finalRecipientSet.add(m.userId);
    }
    // أيضاً نضمّن مدير حساب الشركة إن لم يكن المرسل
    const companyAdmins = await prisma.user.findMany({
      where: { companyId: targetCompanyId, role: "COMPANY_ADMIN", isActive: true },
      select: { id: true },
    });
    for (const a of companyAdmins) {
      if (a.id !== session.userId) finalRecipientSet.add(a.id);
    }
  } else if (Array.isArray(recipientIds) && recipientIds.length > 0) {
    // عزل صارم: التحقق أن جميع المستلمين ينتمون لنفس الشركة حصراً
    const validUsers = await prisma.user.findMany({
      where: {
        id: { in: recipientIds.map(String) },
        companyId: targetCompanyId,
        isActive: true,
      },
      select: { id: true },
    });
    if (validUsers.length === 0) {
      return NextResponse.json(
        { error: "لم يتم العثور على مستلمين صالحين داخل شركتك" },
        { status: 400 }
      );
    }
    for (const u of validUsers) {
      if (u.id !== session.userId) finalRecipientSet.add(u.id);
    }
  } else {
    return NextResponse.json({ error: "اختر مستلماً واحداً على الأقل أو مجموعة داخل الشركة" }, { status: 400 });
  }

  if (finalRecipientSet.size === 0) {
    return NextResponse.json({ error: "لا يوجد مستلمون آخرون في المجموعة أو الاختيار المحدد" }, { status: 400 });
  }

  const created = await prisma.internalMessage.create({
    data: {
      companyId: targetCompanyId,
      groupId: resolvedGroupId,
      senderId: session.userId,
      subject: subject.trim(),
      body: body.trim(),
      parentId: parentId || null,
      attachmentId: validAttachmentId,
      recipients: {
        create: [...finalRecipientSet].map((recipientId) => ({
          recipientId,
          isRead: false,
        })),
      },
    },
  });

  await logAudit(
    null,
    session.name,
    session.role,
    "مراسلة داخلية",
    `الموضوع: ${created.subject} — عدد المستلمين: ${finalRecipientSet.size}`,
    undefined,
    targetCompanyId
  );

  return NextResponse.json({ ok: true, id: created.id, recipientsCount: finalRecipientSet.size });
}

/** تحديث حالة القراءة لمراسلة داخلية */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const { messageId } = await req.json();
  if (!messageId) return NextResponse.json({ error: "messageId مطلوب" }, { status: 400 });

  await prisma.internalMessageRecipient.updateMany({
    where: { messageId, recipientId: session.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
