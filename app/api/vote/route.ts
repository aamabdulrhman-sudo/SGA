import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany, logAudit } from "@/lib/auth";

function getIp(req: NextRequest) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

/**
 * التصويت على بند في اجتماع أو جمعية:
 * - المساهم (OTP) أو المفوض (OTP)
 * - أو مستخدمو الشركة المسجلون في قائمة المصوتين لهذا الاجتماع (أعضاء مجلس الإدارة، الشركاء/المساهمون، الرئيس التنفيذي...)
 * مع عزل تام على مستوى الشركة.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
  }

  // المراجع الداخلي ومدير المنصة لا يصوّتان حفاظاً على الاستقلالية والحوكمة
  if (session.role === "INTERNAL_AUDITOR" || session.role === "PLATFORM_MANAGER") {
    return NextResponse.json({ error: "هذا الدور رقابي/إداري لا يحق له التصويت على البنود" }, { status: 403 });
  }

  const body = await req.json();
  const item = await prisma.agendaItem.findUnique({
    where: { id: body.agendaItemId },
    include: { assembly: true },
  });

  if (!item) return NextResponse.json({ error: "البند غير موجود" }, { status: 404 });
  if (!canAccessCompany(session, item.assembly.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا الاجتماع تابع لشركة أخرى" }, { status: 403 });
  }
  if (item.assembly.status !== "ACTIVE") {
    return NextResponse.json({ error: "الاجتماع غير نشط حالياً" }, { status: 400 });
  }
  if (item.status !== "OPEN") {
    return NextResponse.json({ error: "التصويت مغلق على هذا البند" }, { status: 400 });
  }

  const ip = getIp(req);
  let principalIds: string[] = [];

  if (session.role === "PROXY") {
    if (session.assemblyId !== item.assemblyId) {
      return NextResponse.json({ error: "غير مصرح بالتصويت في هذا الاجتماع" }, { status: 403 });
    }
    principalIds = body.principalIds || [];
  } else if (session.role === "SHAREHOLDER" && session.shareholderId) {
    if (session.assemblyId !== item.assemblyId) {
      return NextResponse.json({ error: "غير مصرح بالتصويت في هذا الاجتماع" }, { status: 403 });
    }
    principalIds = [session.shareholderId];
  } else {
    // مستخدم شركة مسجّل (عضو مجلس إدارة / عضو جمعية مساهمين / رئيس تنفيذي / مدير شركة...)
    const matched = await prisma.shareholder.findFirst({
      where: {
        assemblyId: item.assemblyId,
        OR: [
          ...(session.userId ? [{ userId: session.userId }] : []),
          { nationalId: session.identifier },
        ],
      },
    });
    if (!matched) {
      return NextResponse.json(
        { error: "حسابك غير مدرج ضمن قائمة المصوتين لهذا الاجتماع — اطلب من أمين السر مزامنة قائمة المصوتين" },
        { status: 403 }
      );
    }
    principalIds = [matched.id];
  }

  const results: { principalId: string; ok: boolean; error?: string }[] = [];

  for (const principalId of principalIds) {
    try {
      let proxyRecord: { id: string } | null = null;

      if (session.role === "PROXY") {
        const rec = await prisma.proxy.findFirst({
          where: {
            id: { in: session.proxyIds },
            shareholderId: principalId,
            status: "APPROVED",
            assemblyId: item.assemblyId,
          },
        });
        if (!rec) {
          results.push({ principalId, ok: false, error: "لا توجد وكالة معتمدة" });
          continue;
        }
        proxyRecord = rec;
        await prisma.proxy.update({
          where: { id: rec.id },
          data: { proxyAttended: true, proxyAttendedAt: new Date() },
        });
      } else {
        const approved = await prisma.proxy.findFirst({
          where: {
            shareholderId: principalId,
            status: "APPROVED",
            assemblyId: item.assemblyId,
          },
        });
        if (approved) {
          results.push({
            principalId,
            ok: false,
            error: `تم تفويض ${approved.proxyName} للتصويت نيابة عنك`,
          });
          continue;
        }
      }

      const principal = await prisma.shareholder.findUnique({
        where: { id: principalId },
      });
      if (!principal || principal.assemblyId !== item.assemblyId) {
        results.push({ principalId, ok: false, error: "المشارك غير موجود في هذا الاجتماع" });
        continue;
      }

      if (!proxyRecord) {
        await prisma.shareholder.update({
          where: { id: principalId },
          data: { isPresent: true, attendedAt: principal.attendedAt ?? new Date() },
        });
      }

      if (item.votingType === "STANDARD") {
        const choice = body.choice;
        if (!["APPROVE", "REJECT", "ABSTAIN"].includes(choice)) {
          results.push({ principalId, ok: false, error: "اختيار غير صالح" });
          continue;
        }
        const existing = await prisma.vote.findFirst({
          where: { agendaItemId: item.id, shareholderId: principalId },
        });
        if (existing) {
          results.push({ principalId, ok: false, error: "تم التصويت مسبقاً على هذا البند" });
          continue;
        }
        await prisma.vote.create({
          data: {
            agendaItemId: item.id,
            shareholderId: principalId,
            castByRole: session.role,
            proxyId: proxyRecord?.id,
            choice,
            sharesWeight: principal.sharesCount,
            ipAddress: ip,
          },
        });
        await logAudit(
          item.assemblyId,
          session.role === "PROXY" ? `${session.name} (مفوض)` : principal.name,
          session.role,
          "تصويت",
          `البند: ${item.title} | الاختيار: ${choice} | الوزن التصويتي: ${principal.sharesCount}`,
          ip,
          item.assembly.companyId
        );
        results.push({ principalId, ok: true });
      } else {
        const seats = item.seatsCount || 1;
        const maxPoints = principal.sharesCount * seats;
        const allocations: { candidate: string; shares: number }[] = body.allocations || [];
        const totalAllocated = allocations.reduce((a, x) => a + (x.shares || 0), 0);
        if (totalAllocated > maxPoints) {
          results.push({
            principalId,
            ok: false,
            error: `مجموع التوزيع (${totalAllocated}) يتجاوز رصيدك (${maxPoints} نقطة = ${principal.sharesCount} × ${seats} مقاعد)`,
          });
          continue;
        }
        if (totalAllocated !== maxPoints) {
          results.push({
            principalId,
            ok: false,
            error: `يجب توزيع كامل الرصيد (${maxPoints} نقطة)، الموزع حالياً: ${totalAllocated}`,
          });
          continue;
        }
        await prisma.vote.deleteMany({
          where: { agendaItemId: item.id, shareholderId: principalId },
        });
        await prisma.vote.createMany({
          data: allocations
            .filter((a) => a.shares > 0)
            .map((a) => ({
              agendaItemId: item.id,
              shareholderId: principalId,
              castByRole: session.role,
              proxyId: proxyRecord?.id,
              choice: a.candidate,
              sharesWeight: a.shares,
              ipAddress: ip,
            })),
        });
        await logAudit(
          item.assemblyId,
          session.role === "PROXY" ? `${session.name} (مفوض)` : principal.name,
          session.role,
          "تصويت تراكمي",
          `البند: ${item.title} | توزيع ${totalAllocated} نقطة على ${allocations.filter((a) => a.shares > 0).length} مرشح`,
          ip,
          item.assembly.companyId
        );
        results.push({ principalId, ok: true });
      }
    } catch {
      results.push({ principalId, ok: false, error: "خطأ غير متوقع" });
    }
  }

  const allOk = results.every((r) => r.ok);
  const firstError = results.find((r) => !r.ok)?.error;
  return NextResponse.json(
    { ok: allOk, results, ...(firstError ? { error: firstError } : {}) },
    { status: allOk ? 200 : 400 }
  );
}
