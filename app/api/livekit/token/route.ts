import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canAccessCompany } from "@/lib/auth";
import { createJoinToken, livekitEnabled, publicWsUrl } from "@/lib/livekit";

/** رمز دخول غرفة الاجتماع الأون لاين — معزول تماماً لكل شركة واجتماع */
export async function POST(req: NextRequest) {
  if (!livekitEnabled()) {
    return NextResponse.json(
      { error: "الاجتماع الأون لاين الداخلي غير مفعّل — يلزم ضبط LIVEKIT_API_KEY و LIVEKIT_API_SECRET" },
      { status: 503 }
    );
  }
  const { assemblyId } = await req.json().catch(() => ({}) as any);
  if (!assemblyId) return NextResponse.json({ error: "assemblyId مطلوب" }, { status: 400 });

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "يجب تسجيل الدخول" }, { status: 401 });

  const assembly = await prisma.assembly.findUnique({ where: { id: assemblyId } });
  if (!assembly) return NextResponse.json({ error: "الاجتماع غير موجود" }, { status: 404 });

  if (!canAccessCompany(session, assembly.companyId)) {
    return NextResponse.json({ error: "غير مصرح — هذا الاجتماع تابع لشركة أخرى" }, { status: 403 });
  }
  if ((session.role === "SHAREHOLDER" || session.role === "PROXY") && session.assemblyId !== assemblyId) {
    return NextResponse.json({ error: "غير مصرح — الجلسة غير مرتبطة بهذا الاجتماع" }, { status: 403 });
  }

  const token = await createJoinToken(assembly.companyId, assembly.id, assembly.meetingMode, session);
  return NextResponse.json({
    token,
    wsUrl: publicWsUrl(req),
    meetingMode: assembly.meetingMode,
  });
}
