import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { resolveStaff, createSession, logAudit, type StaffRole } from "@/lib/auth";
import { checkRateLimit, peekRateLimit, resetRateLimit, getClientIp } from "@/lib/rate-limit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_USER = 8;
const MAX_ATTEMPTS_PER_IP = 30;

/** Staff / Company user login with username or national ID + password (rate-limited) */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`login:ip:${ip}`, MAX_ATTEMPTS_PER_IP, LOGIN_WINDOW_MS);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `محاولات تسجيل دخول كثيرة جداً — يرجى الانتظار ${Math.ceil(ipLimit.retryAfterSec / 60)} دقيقة ثم المحاولة مرة أخرى` },
      { status: 429 }
    );
  }

  const { identifier, password, companySlug } = await req.json();
  if (!identifier?.trim() || !password) {
    return NextResponse.json(
      { error: "اسم المستخدم / رقم الهوية وكلمة المرور مطلوبة" },
      { status: 400 }
    );
  }

  const cleanId = identifier.trim().toLowerCase();
  const userFailKey = `login:fail:${ip}:${cleanId}`;
  const failCheck = peekRateLimit(userFailKey, MAX_FAILS_PER_USER);
  if (!failCheck.allowed) {
    return NextResponse.json(
      { error: `تم تجميد المحاولة مؤقتاً بسبب تكرار الخطأ — حاول بعد ${Math.ceil(failCheck.retryAfterSec / 60)} دقيقة` },
      { status: 429 }
    );
  }

  const staff = await resolveStaff(identifier, companySlug || undefined);
  if (!staff) {
    checkRateLimit(userFailKey, MAX_FAILS_PER_USER, LOGIN_WINDOW_MS);
    return NextResponse.json({ error: "بيانات الدخول غير صحيحة" }, { status: 401 });
  }
  if ("ambiguous" in staff && staff.ambiguous) {
    return NextResponse.json(
      { error: "رقم الهوية مرتبط بأكثر من شركة — الرجاء الدخول باسم المستخدم الخاص بشركتك أو عبر رابط الشركة" },
      { status: 400 }
    );
  }
  if (staff.disabled) {
    return NextResponse.json({ error: "هذا الحساب معطل — راجع مدير الحساب" }, { status: 403 });
  }

  const valid = await bcrypt.compare(password, staff.user.passwordHash);
  if (!valid) {
    checkRateLimit(userFailKey, MAX_FAILS_PER_USER, LOGIN_WINDOW_MS);
    return NextResponse.json({ error: "بيانات الدخول غير صحيحة" }, { status: 401 });
  }

  const role = staff.user.role as StaffRole;
  // أي دور غير مدير المنصة يجب أن يكون مرتبطاً بشركة محددة لضمان العزل الكامل
  if (role !== "PLATFORM_MANAGER" && (!staff.user.companyId || !staff.user.company)) {
    return NextResponse.json(
      { error: "هذا الحساب غير مرتبط بشركة صالحة — راجع مدير المنصة" },
      { status: 403 }
    );
  }

  resetRateLimit(userFailKey);

  await createSession({
    role,
    name: staff.user.name,
    identifier: staff.user.nationalId,
    userId: staff.user.id,
    companyId: staff.user.companyId ?? undefined,
    companySlug: staff.user.company?.slug ?? undefined,
  });

  await logAudit(
    null,
    staff.user.name,
    role,
    "تسجيل دخول",
    `دخول الحساب: ${staff.user.username}`,
    ip !== "unknown" ? ip : undefined,
    staff.user.companyId
  );

  const redirect =
    role === "PLATFORM_MANAGER" ? "/admin" : `/c/${staff.user.company!.slug}`;

  return NextResponse.json({ ok: true, role, redirect, companySlug: staff.user.company?.slug || null });
}
