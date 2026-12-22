import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveIdentifier, resolveStaff, createSession, logAudit, type StaffRole } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const { identifier, code, companySlug } = await req.json();
  if (!identifier || !code) {
    return NextResponse.json({ error: "الرجاء إدخال رمز التحقق" }, { status: 400 });
  }

  const clean = identifier.trim();
  const demo = process.env.DEMO_MODE === "true";

  const staff = await resolveStaff(clean, companySlug || undefined);
  if (staff && "ambiguous" in staff && staff.ambiguous) {
    return NextResponse.json(
      { error: "رقم الهوية مرتبط بأكثر من شركة — الرجاء الدخول عبر رابط بوابة شركتك" },
      { status: 400 }
    );
  }
  if (staff?.disabled) {
    return NextResponse.json({ error: "هذا الحساب معطل — راجع مدير الحساب" }, { status: 403 });
  }

  if (!demo || code !== "1234") {
    const otp = await prisma.otpCode.findFirst({
      where: {
        identifier: clean,
        code: code.trim(),
        used: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!otp) {
      return NextResponse.json({ error: "رمز التحقق غير صحيح أو منتهي الصلاحية" }, { status: 401 });
    }
    await prisma.otpCode.update({ where: { id: otp.id }, data: { used: true } });
  }

  const resolved = await resolveIdentifier(clean, companySlug || undefined);
  if (!resolved) {
    return NextResponse.json({ error: "الحساب غير موجود" }, { status: 404 });
  }

  let redirect = "/login";
  const auditAssemblyId: string | null = "assemblyId" in resolved ? (resolved.assemblyId ?? null) : null;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

  if (resolved.type === "SHAREHOLDER") {
    await createSession({
      role: "SHAREHOLDER",
      name: resolved.name,
      identifier: clean,
      shareholderId: resolved.shareholderId,
      assemblyId: resolved.assemblyId,
      companyId: resolved.companyId,
      companySlug: resolved.companySlug,
    });
    await logAudit(
      auditAssemblyId,
      resolved.name,
      "SHAREHOLDER",
      "تسجيل دخول مساهم",
      `دخول عبر الهوية: ${clean}`,
      ip,
      resolved.companyId
    );
    redirect = resolved.companySlug ? `/c/${resolved.companySlug}` : "/";
  } else if (resolved.type === "PROXY") {
    await createSession({
      role: "PROXY",
      name: resolved.name,
      identifier: clean,
      proxyIds: resolved.proxyIds,
      assemblyId: resolved.assemblyId,
      companyId: resolved.companyId,
      companySlug: resolved.companySlug,
    });
    await logAudit(
      auditAssemblyId,
      resolved.name,
      "PROXY",
      "تسجيل دخول مفوض",
      `دخول المفوض عبر الهوية: ${clean}`,
      ip,
      resolved.companyId
    );
    redirect = resolved.companySlug ? `/c/${resolved.companySlug}` : "/";
  } else {
    // Platform manager or any company user role
    const role = resolved.type as StaffRole;
    if (role !== "PLATFORM_MANAGER" && (!resolved.companyId || !resolved.companySlug)) {
      return NextResponse.json({ error: "هذا الحساب غير مرتبط بشركة صالحة" }, { status: 403 });
    }
    await createSession({
      role,
      name: resolved.name,
      identifier: clean,
      userId: resolved.userId,
      companyId: resolved.companyId,
      companySlug: resolved.companySlug,
    });
    await logAudit(
      null,
      resolved.name,
      role,
      "تسجيل دخول",
      "دخول عبر رمز التحقق",
      ip,
      resolved.companyId ?? null
    );
    redirect = role === "PLATFORM_MANAGER" ? "/admin" : `/c/${resolved.companySlug}`;
  }

  return NextResponse.json({ ok: true, role: resolved.type, redirect });
}
