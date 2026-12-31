import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, isPlatformManager, logAudit } from "@/lib/auth";
import { listSubscriptionPlans } from "@/lib/plan-limits";

function toLimitInt(val: unknown): number {
  if (val === "" || val === null || val === undefined) return -1;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return -1;
  return Math.floor(n);
}

function normalizeFeatures(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  return [];
}

/** عرض الباقات (للعموم: الباقات المفعّلة للعرض فقط؛ لمدير المنصة: جميع الباقات) */
export async function GET(req: NextRequest) {
  const session = await getSession();
  const wantAll = req.nextUrl.searchParams.get("all") === "1";
  const isPM = !!session && isPlatformManager(session.role);
  const plans = await listSubscriptionPlans(!(wantAll && isPM));
  return NextResponse.json({ ok: true, plans });
}

/** إنشاء باقة جديدة — مدير المنصة فقط */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "إدارة الباقات متاحة لمدير المنصة فقط" }, { status: 403 });
  }

  const body = await req.json();
  const nameAr = String(body.nameAr || "").trim();
  if (!nameAr) {
    return NextResponse.json({ error: "اسم الباقة مطلوب" }, { status: 400 });
  }

  const rawCode = String(body.code || `PLAN_${Date.now().toString(36)}`)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  const code = rawCode || `PLAN_${Date.now().toString(36).toUpperCase()}`;

  const dup = await prisma.subscriptionPlan.findUnique({ where: { code } });
  if (dup) {
    return NextResponse.json({ error: "رمز الباقة (Code) مستخدم مسبقاً — اختر رمزاً آخر" }, { status: 400 });
  }

  const features = normalizeFeatures(body.features);

  const created = await prisma.subscriptionPlan.create({
    data: {
      code,
      nameAr,
      taglineAr: body.taglineAr?.trim() || null,
      badge: body.badge?.trim() || null,
      isFeatured: !!body.isFeatured,
      isPublic: body.isPublic !== undefined ? !!body.isPublic : true,
      sortOrder: Number(body.sortOrder) || 0,
      priceMonthly: body.priceMonthly?.trim() || null,
      priceAnnual: body.priceAnnual?.trim() || null,
      maxUsers: toLimitInt(body.maxUsers),
      maxGroups: toLimitInt(body.maxGroups),
      maxMeetingsPerYear: toLimitInt(body.maxMeetingsPerYear),
      maxShareholders: toLimitInt(body.maxShareholders),
      featuresJson: JSON.stringify(features),
    },
  });

  await logAudit(null, session.name, session.role, "إنشاء باقة شركات", `${created.nameAr} (${created.code})`);
  return NextResponse.json({ ok: true, id: created.id, code: created.code });
}

/** تعديل باقة — مدير المنصة فقط */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "إدارة الباقات متاحة لمدير المنصة فقط" }, { status: 403 });
  }

  const body = await req.json();
  const id = String(body.id || "").trim();
  if (!id) return NextResponse.json({ error: "معرّف الباقة مطلوب" }, { status: 400 });

  const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "الباقة غير موجودة" }, { status: 404 });

  const data: Record<string, unknown> = {};
  if (body.nameAr?.trim()) data.nameAr = body.nameAr.trim();
  if (body.taglineAr !== undefined) data.taglineAr = body.taglineAr?.trim() || null;
  if (body.badge !== undefined) data.badge = body.badge?.trim() || null;
  if (body.isFeatured !== undefined) data.isFeatured = !!body.isFeatured;
  if (body.isPublic !== undefined) data.isPublic = !!body.isPublic;
  if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
  if (body.priceMonthly !== undefined) data.priceMonthly = body.priceMonthly?.trim() || null;
  if (body.priceAnnual !== undefined) data.priceAnnual = body.priceAnnual?.trim() || null;
  if (body.maxUsers !== undefined) data.maxUsers = toLimitInt(body.maxUsers);
  if (body.maxGroups !== undefined) data.maxGroups = toLimitInt(body.maxGroups);
  if (body.maxMeetingsPerYear !== undefined) data.maxMeetingsPerYear = toLimitInt(body.maxMeetingsPerYear);
  if (body.maxShareholders !== undefined) data.maxShareholders = toLimitInt(body.maxShareholders);
  if (body.features !== undefined) data.featuresJson = JSON.stringify(normalizeFeatures(body.features));

  const updated = await prisma.subscriptionPlan.update({ where: { id }, data });
  await logAudit(null, session.name, session.role, "تعديل باقة شركات", `${updated.nameAr} (${updated.code})`);
  return NextResponse.json({ ok: true });
}

/** حذف باقة — مدير المنصة فقط */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "إدارة الباقات متاحة لمدير المنصة فقط" }, { status: 403 });
  }

  const { id } = await req.json();
  const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "الباقة غير موجودة" }, { status: 404 });

  await prisma.company.updateMany({
    where: { planCode: existing.code },
    data: { planCode: "" },
  });
  await prisma.subscriptionPlan.delete({ where: { id } });
  await logAudit(null, session.name, session.role, "حذف باقة شركات", `${existing.nameAr} (${existing.code})`);
  return NextResponse.json({ ok: true });
}
