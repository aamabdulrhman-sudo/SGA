import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getSession, canAccessCompany } from "@/lib/auth";
import PrintButton from "@/components/print-button";
import {
  STATUS_LABEL,
  RECOMMENDATION_STATUS_LABEL,
  REPORT_BODY_TYPE_LABEL,
  formatDateAr,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AnnualReportPrintPage({
  params,
}: {
  params: { reportId: string };
}) {
  const session = await getSession();
  if (!session) notFound();

  const report = await prisma.annualReport.findUnique({
    where: { id: params.reportId },
    include: { company: true },
  });
  if (!report || !canAccessCompany(session, report.companyId)) notFound();

  let recommendations: {
    id: string;
    sourceMeetingTitle?: string;
    sourceReference?: string;
    text: string;
    status: string;
    notes?: string;
  }[] = [];
  try {
    recommendations = JSON.parse(report.recommendationsJson || "[]");
  } catch {
    recommendations = [];
  }

  return (
    <main className="bg-white min-h-screen text-black">
      <div className="max-w-3xl mx-auto p-10" style={{ fontFamily: "Cairo, sans-serif" }}>
        <PrintButton />

        {report.status !== "ISSUED" && (
          <div className="mb-6 border-2 border-dashed border-red-600 text-red-700 text-center py-2 px-4 text-xs font-extrabold">
            مسودة غير مصدرة رسمياً — لا يُعد التقرير نهائياً إلا بعد اعتماد وتوقيع {report.signerRoleTitle || "رئيس المجلس / اللجنة"}
          </div>
        )}

        <div className="text-center border-b-4 border-double border-black pb-6 mb-8">
          {report.company.logoUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={report.company.logoUrl}
              alt={`شعار ${report.company.name}`}
              className="mx-auto mb-4 h-20 object-contain"
            />
          )}
          <h1 className="text-2xl font-extrabold">{report.company.name}</h1>
          <p className="text-sm mt-1">سجل تجاري رقم: {report.company.crNumber}</p>
          <h2 className="text-xl font-bold mt-4">{report.title}</h2>
          <p className="text-sm mt-1">
            الجهة: {REPORT_BODY_TYPE_LABEL[report.bodyType] || report.bodyType} ({report.bodyName}) — العام المالي{" "}
            <strong>{report.fiscalYear}</strong>
          </p>
          <p className="text-xs text-gray-600 mt-1">
            {report.referenceNumber ? `الرقم المرجعي: ${report.referenceNumber} • ` : ""}
            الحالة: <strong>{STATUS_LABEL[report.status] || report.status}</strong>
            {report.issuedAt ? ` • تاريخ الإصدار: ${formatDateAr(report.issuedAt)}` : ""}
          </p>
          {report.contentHash && (
            <p className="text-[10px] text-gray-500 mt-1" dir="ltr">
              SHA-256: {report.contentHash.slice(0, 28)}...
            </p>
          )}
        </div>

        {report.executiveSummary && (
          <section className="mb-8 text-sm leading-7 whitespace-pre-line">
            <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">أولاً: الملخص التنفيذي ونطاق الأعمال</h3>
            <p>{report.executiveSummary}</p>
          </section>
        )}

        {report.meetingsSummary && (
          <section className="mb-8 text-sm leading-7 whitespace-pre-line">
            <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">
              ثانياً: ملخص الاجتماعات المنعقدة خلال العام {report.fiscalYear}
            </h3>
            <p>{report.meetingsSummary}</p>
          </section>
        )}

        <section className="mb-8">
          <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">
            ثالثاً: التوصيات والقرارات المستخلصة من المحاضر ({recommendations.length})
          </h3>
          <table className="w-full text-xs border border-black" cellPadding={7}>
            <thead>
              <tr className="bg-gray-100 border-b border-black text-right">
                <th className="border-l border-black w-8">#</th>
                <th className="border-l border-black">نص التوصية</th>
                <th className="border-l border-black w-32">المصدر / المحضر</th>
                <th className="border-l border-black w-20">الحالة</th>
                <th className="w-28">ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {recommendations.map((rec, i) => (
                <tr key={rec.id || i} className="border-b border-black align-top">
                  <td className="border-l border-black text-center font-bold">{i + 1}</td>
                  <td className="border-l border-black whitespace-pre-line leading-5">{rec.text}</td>
                  <td className="border-l border-black text-[11px]">
                    {rec.sourceMeetingTitle || "-"}
                    {rec.sourceReference ? ` (${rec.sourceReference})` : ""}
                  </td>
                  <td className="border-l border-black text-center font-bold">
                    {RECOMMENDATION_STATUS_LABEL[rec.status] || rec.status}
                  </td>
                  <td className="text-[11px]">{rec.notes || "-"}</td>
                </tr>
              ))}
              {recommendations.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center py-4 text-gray-500">لا توجد توصيات مدرجة</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {report.conclusionText && (
          <section className="mb-10 text-sm leading-7 whitespace-pre-line">
            <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">رابعاً: الخاتمة والرفع للاعتماد</h3>
            <p>{report.conclusionText}</p>
          </section>
        )}

        {/* ختم وتوقيع رئيس المجلس أو رئيس اللجنة */}
        <section className="mt-12 flex justify-center">
          <div className="w-96 border-2 border-black rounded p-5 text-center text-xs space-y-2">
            <div className="font-extrabold text-base">{report.signerRoleTitle || "رئيس المجلس / اللجنة"}</div>
            <div className="font-bold text-sm">{report.signerName || "—"}</div>
            {report.signerNationalId && (
              <div className="text-gray-600" dir="ltr">هوية: {report.signerNationalId}</div>
            )}
            <div className="min-h-[72px] flex items-center justify-center border-y border-dashed border-gray-400 py-2 my-2">
              {report.signatureStatus === "SIGNED" ? (
                (report.signatureType === "DRAWN" || report.signatureType === "SAVED") && report.signatureDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={report.signatureDataUrl}
                    alt={`توقيع ${report.signerName}`}
                    className="max-h-20 object-contain"
                  />
                ) : (
                  <span className="text-xl font-extrabold italic">{report.typedSignature || report.signerName}</span>
                )
              ) : (
                <span className="text-gray-400">بانتظار التوقيع الإلكتروني للرئيس</span>
              )}
            </div>
            {report.signatureStatus === "SIGNED" && (
              <div className="text-[10px] text-gray-600 space-y-0.5">
                <div>وُقّع وصدر إلكترونياً بتاريخ: {report.signedAt ? formatDateAr(report.signedAt) : ""}</div>
                {report.verificationHash && (
                  <div dir="ltr">رمز التحقق: {report.verificationHash.slice(0, 24)}</div>
                )}
              </div>
            )}
          </div>
        </section>

        <p className="text-[10px] text-gray-400 mt-10 text-center">
          صادر إلكترونياً من منصة SGA لحوكمة الشركات — موثّق بالبصمة الرقمية وسجل التدقيق غير القابل للتعديل
        </p>
      </div>
    </main>
  );
}
