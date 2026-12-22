import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveIdentifier, resolveStaff, logAudit } from "@/lib/auth";
import { deliverOtp } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  const { identifier, companySlug } = await req.json();
  if (!identifier || typeof identifier !== "string") {
    return NextResponse.json({ error: "الرجاء إدخال رقم الهوية / السجل التجاري" }, { status: 400 });
  }

  const clean = identifier.trim();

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

  const code = Math.floor(1000 + Math.random() * 9000).toString();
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
  };

  const delivery = await deliverOtp(contacts, code);

  if (delivery.sent) {
    await logAudit(
      "assemblyId" in resolved ? (resolved.assemblyId ?? null) : null,
      resolved.name,
      resolved.type,
      "طلب رمز تحقق",
      `أُرسل رمز التحقق عبر: ${delivery.channels.join(", ")}`,
      undefined,
      resolved.companyId ?? null
    );
    return NextResponse.json({
      ok: true,
      role: resolved.type,
      name: resolved.name,
      sentVia: delivery.channels,
      hint: `تم إرسال رمز التحقق عبر: ${delivery.channels.join(", ")}`,
    });
  }

  const demo = process.env.DEMO_MODE === "true";
  if (demo) {
    return NextResponse.json({
      ok: true,
      role: resolved.type,
      name: resolved.name,
      demoCode: code,
      hint: "وضع التجربة: لم تُهيأ بوابة رسائل — استخدم الرمز الظاهر أو الرمز الشامل 1234",
    });
  }

  return NextResponse.json(
    { error: "خدمة إرسال رموز التحقق غير مهيأة — راجع مدير المنصة لإعداد بوابة الرسائل (SMS / البريد / واتساب)" },
    { status: 503 }
  );
}
