import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany } from "@/lib/auth";
import { getLiveStatus, livekitEnabled } from "@/lib/livekit";

/** حالة الاجتماع الأون لاين — معزول لكل شركة */
export async function GET(req: NextRequest) {
  const assemblyId = req.nextUrl.searchParams.get("assemblyId");
  if (!assemblyId) return NextResponse.json({ error: "assemblyId مطلوب" }, { status: 400 });
  if (!livekitEnabled()) return NextResponse.json({ enabled: false });

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول" }, { status: 401 });

  const assembly = await prisma.assembly.findUnique({ where: { id: assemblyId } });
  if (!assembly) return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });

  if (!canAccessCompany(session, assembly.companyId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  if ((session.role === "SHAREHOLDER" || session.role === "PROXY") && session.assemblyId !== assemblyId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const status = await getLiveStatus(
    assembly.companyId,
    assembly.id,
    assembly.internalLive,
    assembly.meetingMode
  );
  return NextResponse.json({ enabled: true, ...status });
}
