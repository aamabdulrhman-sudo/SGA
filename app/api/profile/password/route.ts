import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSession, logAudit } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/** تغيير كلمة المرور الخاصة بالمستخدم الحالي بعد التحقق من كلمة المرور الحالية */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !session.userId) {
    return NextResponse.json({ error: "يجب تسجيل الدخول بحساب مستخدم" }, { status: 401 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`pwd-chg:${session.userId}:${ip}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `محاولات كثيرة جداً — حاول مرة أخرى بعد ${Math.ceil(rl.retryAfterSec / 60)} دقيقة` },
      { status: 429 }
    );
  }

  const { currentPassword, newPassword } = await req.json();
  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: "كلمة المرور الحالية والجديدة مطلوبتان" }, { status: 400 });
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return NextResponse.json({ error: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" }, { status: 400 });
  }
  if (currentPassword === newPassword) {
    return NextResponse.json({ error: "كلمة المرور الجديدة يجب أن تختلف عن الحالية" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "الحساب غير موجود أو معطل" }, { status: 404 });
  }

  const valid = await bcrypt.compare(String(currentPassword), user.passwordHash);
  if (!valid) {
    return NextResponse.json({ error: "كلمة المرور الحالية غير صحيحة" }, { status: 401 });
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: newHash },
  });

  await logAudit(
    null,
    user.name,
    user.role,
    "تغيير كلمة المرور",
    `قام المستخدم ${user.username} بتحديث كلمة مروره بنجاح`,
    ip !== "unknown" ? ip : undefined,
    user.companyId
  );

  return NextResponse.json({ ok: true, message: "تم تغيير كلمة المرور بنجاح" });
}
