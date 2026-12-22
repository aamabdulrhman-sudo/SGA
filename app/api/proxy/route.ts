import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, logAudit } from "@/lib/auth";

/** Shareholder submits a new proxy delegation request (OTP shareholder or logged-in company shareholder) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { proxyName, proxyNationalId, proxyMobile, proxyEmail, documentUrl, assemblyId } =
    await req.json();

  if (!proxyName?.trim() || !proxyNationalId?.trim()) {
    return NextResponse.json({ error: "اسم المفوض ورقم هويته مطلوبان" }, { status: 400 });
  }
  if (!/^\d{10}$/.test(proxyNationalId.trim())) {
    return NextResponse.json({ error: "رقم الهوية يجب أن يكون 10 أرقام" }, { status: 400 });
  }

  let shareholder = null;
  if (session.role === "SHAREHOLDER" && session.shareholderId) {
    shareholder = await prisma.shareholder.findUnique({
      where: { id: session.shareholderId },
      include: { assembly: true },
    });
  } else if (assemblyId && session.companyId) {
    shareholder = await prisma.shareholder.findFirst({
      where: {
        assemblyId,
        assembly: { companyId: session.companyId },
        OR: [
          ...(session.userId ? [{ userId: session.userId }] : []),
          { nationalId: session.identifier },
        ],
      },
      include: { assembly: true },
    });
  }

  if (!shareholder || !canAccessCompany(session, shareholder.assembly.companyId)) {
    return NextResponse.json({ error: "حساب المساهم غير موجود في هذه الجمعية" }, { status: 404 });
  }
  if (shareholder.assembly.status !== "ACTIVE") {
    return NextResponse.json({ error: "الجمعية غير نشطة" }, { status: 400 });
  }

  const activeExisting = await prisma.proxy.findFirst({
    where: {
      shareholderId: shareholder.id,
      assemblyId: shareholder.assemblyId,
      status: { in: ["PENDING", "APPROVED"] },
    },
  });
  if (activeExisting) {
    return NextResponse.json(
      { error: "لديك طلب توكيل قائم بالفعل. يجب إلغاؤه أو رفضه قبل إضافة مفوض جديد" },
      { status: 400 }
    );
  }

  const proxy = await prisma.proxy.create({
    data: {
      assemblyId: shareholder.assemblyId,
      shareholderId: shareholder.id,
      proxyName: proxyName.trim(),
      proxyNationalId: proxyNationalId.trim(),
      proxyMobile: proxyMobile?.trim() || null,
      proxyEmail: proxyEmail?.trim() || null,
      documentUrl: documentUrl || null,
      status: "PENDING",
    },
  });

  await logAudit(
    shareholder.assemblyId,
    shareholder.name,
    session.role,
    "طلب توكيل جديد",
    `تعيين: ${proxyName} (هوية: ${proxyNationalId}) — بانتظار اعتماد أمين السر`,
    undefined,
    shareholder.assembly.companyId
  );

  return NextResponse.json({ ok: true, proxyId: proxy.id });
}

/** Shareholder revokes their own proxy */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { proxyId } = await req.json();
  const proxy = await prisma.proxy.findUnique({
    where: { id: proxyId },
    include: { shareholder: true, assembly: true },
  });
  if (!proxy || !["PENDING", "APPROVED"].includes(proxy.status)) {
    return NextResponse.json({ error: "طلب غير موجود أو غير قابل للإلغاء" }, { status: 404 });
  }

  const isOwner =
    (session.role === "SHAREHOLDER" && proxy.shareholderId === session.shareholderId) ||
    (canAccessCompany(session, proxy.assembly.companyId) &&
      (proxy.shareholder.userId === session.userId || proxy.shareholder.nationalId === session.identifier));

  if (!isOwner) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

  await prisma.proxy.update({
    where: { id: proxy.id },
    data: { status: "REVOKED" },
  });

  await logAudit(
    proxy.assemblyId,
    session.name,
    session.role,
    "إلغاء توكيل",
    `إلغاء وكالة: ${proxy.proxyName} (هوية: ${proxy.proxyNationalId})`,
    undefined,
    proxy.assembly.companyId
  );

  return NextResponse.json({ ok: true });
}
