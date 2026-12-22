import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canManageAssembly, logAudit } from "@/lib/auth";

/** Company staff approves or rejects a proxy delegation request (strictly company-scoped) */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { proxyId, decision, rejectionReason } = await req.json();

  const proxy = await prisma.proxy.findUnique({
    where: { id: proxyId },
    include: { shareholder: true, assembly: true },
  });
  if (!proxy) return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
  if (!(await canManageAssembly(session, proxy.assembly))) {
    return NextResponse.json({ error: "غير مصرح — هذا الطلب خارج نطاق مجموعتك أو شركتك" }, { status: 403 });
  }

  if (decision === "APPROVE") {
    await prisma.proxy.update({
      where: { id: proxy.id },
      data: {
        status: "APPROVED",
        approvedBy: session.name,
        approvedAt: new Date(),
        rejectionReason: null,
      },
    });
    await logAudit(
      proxy.assemblyId,
      session.name,
      session.role,
      "اعتماد توكيل",
      `اعتماد الوكالة: ${proxy.proxyName} (هوية: ${proxy.proxyNationalId}) نيابة عن المساهم ${proxy.shareholder.name} (${proxy.shareholder.sharesCount} سهم).`,
      req.headers.get("x-forwarded-for")?.split(",")[0],
      proxy.assembly.companyId
    );
    return NextResponse.json({
      ok: true,
      message: `تم اعتماد الوكالة وتوليد حساب دخول للمفوض ${proxy.proxyName} — الدخول: رقم الهوية ${proxy.proxyNationalId} + رمز التحقق`,
    });
  }

  if (decision === "REJECT") {
    if (!rejectionReason?.trim()) {
      return NextResponse.json({ error: "يجب ذكر سبب الرفض" }, { status: 400 });
    }
    await prisma.proxy.update({
      where: { id: proxy.id },
      data: { status: "REJECTED", rejectionReason: rejectionReason.trim() },
    });
    await logAudit(
      proxy.assemblyId,
      session.name,
      session.role,
      "رفض توكيل",
      `رفض وكالة: ${proxy.proxyName} نيابة عن ${proxy.shareholder.name} — السبب: ${rejectionReason.trim()}`,
      undefined,
      proxy.assembly.companyId
    );
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "قرار غير معروف" }, { status: 400 });
}
