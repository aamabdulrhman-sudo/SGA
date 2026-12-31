import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { resolveIdentifier, resolveStaff, logAudit } from "@/lib/auth";
import { deliverOtp } from "@/lib/notifications";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`otp-req:ip:${ip}`, 15, OTP_WINDOW_MS);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `طلبات رموز تحقق كثيرة جداً — يرجى الانتظار ${Math.ceil(ipLimit.retryAfterSec / 60)} دقيقة` },
      { status: 429 }
    );
  }

  const { identifier, companySlug } = await req.json();
  if (!identifier || typeof identifier !== "string") {
    return NextResponse.json({ error: "الرجاء إدخال رقم الهوية / السجل التجاري" }, { status: 400 });
  }

  const clean = identifier.trim();

  // مهلة 60 ثانية بين كل طلب لنفس الهوية + حد أقصى 5 طلبات كل 15 دقيقة
  const cooldown = checkRateLimit(`otp-req:cool:${clean}`, 1, OTP_COOLDOWN_MS);
  if (!cooldown.allowed) {
    return NextResponse.json(
      { error: `تم إرسال رمز تحقق قبل قليل — يمكنك طلب رمز جديد بعد ${cooldown.retryAfterSec} ثانية` },
      { status: 429 }
    );
  }
  const idLimit = checkRateLimit(`otp-req:id:${clean}`, 5, OTP_WINDOW_MS);
  if (!idLimit.allowed) {
    return NextResponse.json(
      { error: `تجاوزت الحد الأقصى لطلبات رمز التحقق — حاول مرة أخرى بعد ${Math.ceil(idLimit.retryAfterSec / 60)} دقيقة` },
      { status: 429 }
    );
  }

  const staff = await resolveStaff(clean, companySlug || undefined);
  if (staff && "ambiguous" in staff && staff.ambiguous) {
    return NextResponse.json(
      { error: "رقم الهوية مرتبط بأكثر من شركة — الرجاء الدخول عبر رابط بوابة شركتك أو باسم المستخدم وكلمة المرور" },
      { status: 400 }
    );
  }
  if (staff?.disabled) {
    return NextResponse.json({ error: "هذا الحساب معطل — راجع مدير الحساب" }, { status: 403 });
  }

  const resolved = await resolveIdentifier(clean, companySlug || undefined);
  if (!resolved) {
    return NextResponse.json(
      { error: "لا يوجد حساب مرتبط بهذا الرقم في هذه الشركة أو أي جمعية مسجلة" },
      { status: 404 }
    );
  }

  let companyName: string | null = null;
  if (resolved.companyId) {
    const co = await prisma.company.findUnique({
      where: { id: resolved.companyId },
      select: { name: true },
    });
    companyName = co?.name || null;
  }

  // إبطال أي رموز قديمة غير مستخدمة لنفس الهوية وتوليد رمز عشوائي مشفّر من 6 أرقام
  await prisma.otpCode.updateMany({
    where: { identifier: clean, used: false },
    data: { used: true },
  });

  const code = crypto.randomInt(100000, 1000000).toString();
  await prisma.otpCode.create({
    data: {
      companyId: resolved.companyId ?? null,
      identifier: clean,
      code,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });

  const contacts = {
    mobile: resolved.mobile ?? null,
    email: resolved.email ?? null,
    name: resolved.name ?? null,
    companyName,
  };

  const delivery = await deliverOtp(contacts, code);

  if (delivery.sent) {
    await logAudit(
      "assemblyId" in resolved ? (resolved.assemblyId ?? null) : null,
      resolved.name,
      resolved.type,
      "طلب رمز تحقق",
      `أُرسل رمز التحقق عبر: ${delivery.channelLabels.join("، ")}${delivery.maskedEmail ? ` (${delivery.maskedEmail})` : ""}`,
      ip !== "unknown" ? ip : undefined,
      resolved.companyId ?? null
    );
    return NextResponse.json({
      ok: true,
      role: resolved.type,
      name: resolved.name,
      sentVia: delivery.channelLabels,
      maskedEmail: delivery.maskedEmail || null,
      hint: delivery.maskedEmail
        ? `تم إرسال رمز التحقق إلى بريدك الإلكتروني: ${delivery.maskedEmail}`
        : `تم إرسال رمز التحقق عبر: ${delivery.channelLabels.join("، ")}`,
    });
  }

  const demo = process.env.DEMO_MODE === "true";
  if (demo) {
    return NextResponse.json({
      ok: true,
      role: resolved.type,
      name: resolved.name,
      demoCode: code,
      hint: "وضع التجربة: لم تُهيأ بوابة رسائل — استخدم الرمز الظاهر أو الرمز 123456",
    });
  }

  if (delivery.missingEmailForEmailOnly) {
    return NextResponse.json(
      {
        error:
          "لا يوجد بريد إلكتروني مسجّل لهذا الحساب — الرجاء التواصل مع مدير الشركة أو أمين السر لإضافة بريدك الإلكتروني في سجل المساهمين/المستخدمين",
      },
      { status: 400 }
    );
  }

  if (delivery.anyChannelEnabled && delivery.lastError) {
    return NextResponse.json(
      {
        error:
          "تعذر إرسال رمز التحقق عبر البريد الإلكتروني حالياً — يرجى إبلاغ مدير المنصة لمراجعة إعدادات SMTP في الإعدادات",
      },
      { status: 502 }
    );
  }

  return NextResponse.json(
    { error: "خدمة إرسال رموز التحقق غير مهيأة — راجع مدير المنصة لإعداد البريد الإلكتروني (SMTP) من صفحة الإعدادات" },
    { status: 503 }
  );
}
