import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canManageCompany, logAudit } from "@/lib/auth";
import { checkCompanyPlanLimit } from "@/lib/plan-limits";
import * as XLSX from "xlsx";

/** Add a shareholder/partner to the company register (strictly company-scoped) */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { companyId, name, nationalId, mobile, email, sharesCount } = await req.json();
  const targetCompanyId = companyId || session.companyId;
  if (!targetCompanyId || !name?.trim() || !nationalId?.trim() || !sharesCount) {
    return NextResponse.json({ error: "الشركة والاسم والهوية وعدد الأسهم مطلوبة" }, { status: 400 });
  }
  if (!canManageCompany(session, targetCompanyId)) {
    return NextResponse.json({ error: "غير مصرح بإدارة سجل هذه الشركة" }, { status: 403 });
  }
  const company = await prisma.company.findUnique({ where: { id: targetCompanyId } });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }
  const planCheck = await checkCompanyPlanLimit(targetCompanyId, "shareholders", 1);
  if (!planCheck.ok) {
    return NextResponse.json({ error: planCheck.error }, { status: 403 });
  }
  const dup = await prisma.companyShareholder.findFirst({
    where: { companyId: targetCompanyId, nationalId: nationalId.trim() },
  });
  if (dup) {
    return NextResponse.json({ error: "رقم الهوية مسجل مسبقاً في سجل الشركة" }, { status: 400 });
  }
  const sh = await prisma.companyShareholder.create({
    data: {
      companyId: targetCompanyId,
      name: name.trim(),
      nationalId: nationalId.trim(),
      mobile: mobile?.trim() || null,
      email: email?.trim() || null,
      sharesCount: Number(sharesCount),
    },
  });

  // مزامنة تلقائية للجمعيات القائمة غير المغلقة في نفس الشركة
  const openAssemblies = await prisma.assembly.findMany({
    where: {
      companyId: targetCompanyId,
      type: { in: ["ORDINARY", "EXTRAORDINARY", "PARTNERS"] },
      status: { in: ["ACTIVE", "DRAFT"] },
    },
    select: { id: true, type: true },
  });
  for (const asm of openAssemblies) {
    const exists = await prisma.shareholder.findFirst({
      where: { assemblyId: asm.id, nationalId: sh.nationalId },
      select: { id: true },
    });
    if (!exists) {
      await prisma.shareholder.create({
        data: {
          assemblyId: asm.id,
          name: sh.name,
          nationalId: sh.nationalId,
          mobile: sh.mobile,
          email: sh.email,
          memberRole: asm.type === "PARTNERS" ? "شريك" : "مساهم",
          sharesCount: sh.sharesCount,
        },
      });
    }
  }

  await logAudit(
    null,
    session.name,
    session.role,
    "إضافة مساهم لسجل الشركة",
    `${sh.name} (هوية: ${sh.nationalId}) — ${sh.sharesCount} سهم — الشركة: ${company.name}`,
    undefined,
    targetCompanyId
  );
  return NextResponse.json({ ok: true, id: sh.id });
}

/** Bulk import to the company register from Excel/CSV (strictly company-scoped) */
export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const formData = await req.formData();
  const companyId = String(formData.get("companyId") || session.companyId || "");
  const file = formData.get("file") as File;
  if (!companyId || !file) {
    return NextResponse.json({ error: "الشركة والملف مطلوبان" }, { status: 400 });
  }
  if (!canManageCompany(session, companyId)) {
    return NextResponse.json({ error: "غير مصرح باستيراد بيانات لهذه الشركة" }, { status: 403 });
  }
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return NextResponse.json({ error: "الشركة غير موجودة" }, { status: 404 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const workbook = XLSX.read(buf, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, { defval: "" });

  const HEADER_MAP: Record<string, string> = {
    "الاسم": "name",
    "الاسم الكامل": "name",
    "اسم المساهم": "name",
    "اسم الشريك": "name",
    "name": "name",
    "الهوية": "nationalId",
    "رقم الهوية": "nationalId",
    "السجل التجاري": "nationalId",
    "national_id": "nationalId",
    "nationalid": "nationalId",
    "id": "nationalId",
    "الجوال": "mobile",
    "رقم الجوال": "mobile",
    "mobile": "mobile",
    "البريد": "email",
    "البريد الإلكتروني": "email",
    "email": "email",
    "الأسهم": "sharesCount",
    "الحصص": "sharesCount",
    "عدد الأسهم": "sharesCount",
    "عدد الحصص": "sharesCount",
    "shares": "sharesCount",
    "shares_count": "sharesCount",
  };

  let imported = 0;
  const errors: string[] = [];

  for (const [i, row] of rows.entries()) {
    const mapped: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      const key = HEADER_MAP[String(k).trim().toLowerCase()] || HEADER_MAP[String(k).trim()];
      if (key) mapped[key] = String(v).trim();
    }
    if (!mapped.name || !mapped.nationalId || !mapped.sharesCount) {
      errors.push(`الصف ${i + 2}: بيانات ناقصة (الاسم/الهوية/الأسهم)`);
      continue;
    }
    const shares = parseInt(mapped.sharesCount.replace(/,/g, ""), 10);
    if (isNaN(shares) || shares <= 0) {
      errors.push(`الصف ${i + 2}: عدد أسهم غير صالح`);
      continue;
    }
    const dup = await prisma.companyShareholder.findFirst({
      where: { companyId, nationalId: mapped.nationalId },
    });
    if (dup) {
      errors.push(`الصف ${i + 2}: الهوية ${mapped.nationalId} مسجلة مسبقاً — تم التجاوز`);
      continue;
    }
    await prisma.companyShareholder.create({
      data: {
        companyId,
        name: mapped.name,
        nationalId: mapped.nationalId,
        mobile: mapped.mobile || null,
        email: mapped.email || null,
        sharesCount: shares,
      },
    });
    imported++;
  }

  await logAudit(
    null,
    session.name,
    session.role,
    "استيراد سجل مساهمي الشركة",
    `تم استيراد ${imported} مساهم من الملف ${file.name} — الشركة: ${company.name}${errors.length ? ` — تحذيرات: ${errors.length}` : ""}`,
    undefined,
    companyId
  );

  return NextResponse.json({ ok: true, imported, errors: errors.slice(0, 20) });
}

/** Update a shareholder in the company register (and sync contact info to open assemblies) */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { id, name, mobile, email, sharesCount } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "معرّف المساهم مطلوب" }, { status: 400 });
  }
  const sh = await prisma.companyShareholder.findUnique({ where: { id }, include: { company: true } });
  if (!sh) {
    return NextResponse.json({ error: "المساهم غير موجود في السجل" }, { status: 404 });
  }
  if (!canManageCompany(session, sh.companyId)) {
    return NextResponse.json({ error: "غير مصرح بتعديل مساهمي شركة أخرى" }, { status: 403 });
  }

  const nextName = name?.trim() || sh.name;
  const nextMobile = mobile !== undefined ? mobile?.trim() || null : sh.mobile;
  const nextEmail = email !== undefined ? email?.trim() || null : sh.email;
  const nextShares = sharesCount !== undefined && Number(sharesCount) > 0 ? Number(sharesCount) : sh.sharesCount;

  const updated = await prisma.companyShareholder.update({
    where: { id: sh.id },
    data: {
      name: nextName,
      mobile: nextMobile,
      email: nextEmail,
      sharesCount: nextShares,
    },
  });

  // تحديث بيانات التواصل والأسهم في الجمعيات المفتوحة/المسودة لنفس الشركة
  const openAssemblies = await prisma.assembly.findMany({
    where: {
      companyId: sh.companyId,
      status: { in: ["ACTIVE", "DRAFT"] },
    },
    select: { id: true },
  });
  if (openAssemblies.length > 0) {
    await prisma.shareholder.updateMany({
      where: {
        assemblyId: { in: openAssemblies.map((a) => a.id) },
        nationalId: sh.nationalId,
      },
      data: {
        name: updated.name,
        mobile: updated.mobile,
        email: updated.email,
      },
    });
  }

  await logAudit(
    null,
    session.name,
    session.role,
    "تحديث بيانات مساهم",
    `${updated.name} (هوية: ${updated.nationalId}) — البريد: ${updated.email || "غير محدد"} — الشركة: ${sh.company.name}`,
    undefined,
    sh.companyId
  );
  return NextResponse.json({ ok: true });
}

/** Remove a shareholder from the company register (strictly company-scoped) */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const { id } = await req.json();
  const sh = await prisma.companyShareholder.findUnique({ where: { id }, include: { company: true } });
  if (!sh) {
    return NextResponse.json({ error: "المساهم غير موجود في السجل" }, { status: 404 });
  }
  if (!canManageCompany(session, sh.companyId)) {
    return NextResponse.json({ error: "غير مصرح بحذف مساهمي شركة أخرى" }, { status: 403 });
  }
  await prisma.companyShareholder.delete({ where: { id: sh.id } });
  await logAudit(
    null,
    session.name,
    session.role,
    "حذف مساهم من سجل الشركة",
    `${sh.name} (هوية: ${sh.nationalId}) — الشركة: ${sh.company.name}`,
    undefined,
    sh.companyId
  );
  return NextResponse.json({ ok: true });
}
