import { Suspense } from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { LoginForm } from "@/app/login/page";

export const dynamic = "force-dynamic";

/** صفحة دخول خاصة ومعزولة لكل شركة عبر رابطها المباشر /c/[slug]/login */
export default async function CompanyScopedLoginPage({
  params,
}: {
  params: { slug: string };
}) {
  const company = await prisma.company.findUnique({
    where: { slug: params.slug },
    select: { name: true, slug: true },
  });
  if (!company) notFound();

  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gradient-to-b from-navy-800 to-slate-900 flex items-center justify-center text-white">
          جارٍ التحميل...
        </main>
      }
    >
      <LoginForm scopedCompanySlug={company.slug} companyName={company.name} />
    </Suspense>
  );
}
