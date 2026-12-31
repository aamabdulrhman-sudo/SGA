import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveIdentifier, resolveStaff, createSession, logAudit, type StaffRole } from "@/lib/auth";
import { checkRateLimit, peekRateLimit, resetRateLimit, getClientIp } from "@/lib/rate-limit";

const VERIFY_WINDOW_MS = 10 * 60 * 1000;
const MAX_OTP_FAILS = 5;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`otp-ver:ip:${ip}`, 25, VERIFY_WINDOW_MS);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `محاولات تحقق كثيرة جداً — يرجى الانتظار ${Math.ceil(ipLimit.retryAfterSec / 60)} دقيقة` },
      { status: 429 }
    );
  }

  const { identifier, code, companySlug } = await req.json();
  if (!identifier || !code) {
    return NextResponse.json({ error: "الرجاء إدخال رمز التحقق" }, { status: 400 });
  }

  const clean = String(identifier).trim();
  const cleanCode = String(code).trim();
  const demo = process.env.DEMO_MODE === "true";

  const failKey = `otp-ver:fail:${clean}`;
  const failPeek = peekRateLimit(failKey, MAX_OTP_FAILS);
  if (!failPeek.allowed) {
    return NextResponse.json(
      { error: "تم إبطال الرمز بسبب تجاوز عدد المحاولات المسموح بها — اطلب رمز تحقق جديداً" },
      { status: 429 }
    );
  }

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

  if (!demo || (cleanCode !== "123456" && cleanCode !== "1234")) {
    const otp = await prisma.otpCode.findFirst({
      where: {
        identifier: clean,
        code: cleanCode,
        used: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!otp) {
      const attempt = checkRateLimit(failKey, MAX_OTP_FAILS, VERIFY_WINDOW_MS);
      if (attempt.remaining === 0) {
        // إبطال جميع الرموز النشطة فوراً بعد 5 محاولات خاطئة لمنع التخمين نهائياً
        await prisma.otpCode.updateMany({
          where: { identifier: clean, used: false },
          data: { used: true },
        });
        return NextResponse.json(
          { error: "تجاوزت عدد المحاولات الخاطئة (5) وتم إبطال الرمز — اطلب رمز تحقق جديداً" },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: `رمز التحقق غير صحيح أو منتهي الصلاحية (المتبقي ${attempt.remaining} محاولات)` },
        { status: 401 }
      );
    }
    await prisma.otpCode.update({ where: { id: otp.id }, data: { used: true } });
  }

  resetRateLimit(failKey);

  const resolved = await resolveIdentifier(clean, companySlug || undefined);
  if (!resolved) {
    return NextResponse.json({ error: "الحساب غير موجود" }, { status: 404 });
  }

  let redirect = "/login";
  const auditAssemblyId: string | null = "assemblyId" in resolved ? (resolved.assemblyId ?? null) : null;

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
      ip !== "unknown" ? ip : undefined,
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
      ip !== "unknown" ? ip : undefined,
      resolved.companyId
    );
    redirect = resolved.companySlug ? `/c/${resolved.companySlug}` : "/";
  } else {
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
      ip !== "unknown" ? ip : undefined,
      resolved.companyId ?? null
    );
    redirect = role === "PLATFORM_MANAGER" ? "/admin" : `/c/${resolved.companySlug}`;
  }

  return NextResponse.json({ ok: true, role: resolved.type, redirect });
}
