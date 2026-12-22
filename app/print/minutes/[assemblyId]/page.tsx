import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getSession, canAccessCompany } from "@/lib/auth";
import PrintButton from "@/components/print-button";
import { STATUS_LABEL, ASSEMBLY_TYPE_LABEL, formatDateAr, formatWeight } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MinutesPage({
  params,
}: {
  params: { assemblyId: string };
}) {
  const session = await getSession();
  if (!session) notFound();

  const assembly = await prisma.assembly.findUnique({
    where: { id: params.assemblyId },
    include: {
      company: true,
      agendaItems: {
        orderBy: { orderIndex: "asc" },
        include: { votes: { include: { shareholder: true, proxy: true } } },
      },
      shareholders: { include: { proxiesAsPrincipal: true } },
      minutes: { include: { signatures: { orderBy: { createdAt: "asc" } } } },
    },
  });
  if (!assembly) notFound();

  // عزل صارم بين الشركات
  if (!canAccessCompany(session, assembly.companyId)) notFound();

  const totalShares = assembly.shareholders.reduce((a, s) => a + s.sharesCount, 0);
  const attendedProxyIds = new Set(
    assembly.shareholders
      .filter((s) => s.proxiesAsPrincipal.some((p) => p.status === "APPROVED" && p.proxyAttended))
      .map((s) => s.id)
  );
  const presentOriginal = assembly.shareholders.filter((s) => s.isPresent).reduce((a, s) => a + s.sharesCount, 0);
  const proxyShares = assembly.shareholders
    .filter((s) => attendedProxyIds.has(s.id) && !s.isPresent)
    .reduce((a, s) => a + s.sharesCount, 0);
  const presentTotal = presentOriginal + proxyShares;
  const quorumPct = totalShares ? (presentTotal / totalShares) * 100 : 0;
  const quorumMet = quorumPct >= assembly.quorumPercentage;

  const mins = assembly.minutes;
  const unitLabel = assembly.type === "BOARD" || assembly.type === "COMMITTEE" ? "صوت" : "سهم / حصة";

  return (
    <main className="bg-white min-h-screen text-black">
      <div className="max-w-3xl mx-auto p-10" style={{ fontFamily: "Cairo, sans-serif" }}>
        <PrintButton />

        <div className="text-center border-b-4 border-double border-black pb-6 mb-8">
          {assembly.company.logoUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={assembly.company.logoUrl}
              alt={`شعار ${assembly.company.name}`}
              className="mx-auto mb-4 h-20 object-contain"
            />
          )}
          <h1 className="text-2xl font-extrabold">{assembly.company.name}</h1>
          <p className="text-sm mt-1">سجل تجاري رقم: {assembly.company.crNumber}</p>
          <h2 className="text-xl font-bold mt-4">{mins?.title || `محضر ${assembly.title}`}</h2>
          <p className="text-sm">
            {ASSEMBLY_TYPE_LABEL[assembly.type] || assembly.type}
            {mins?.referenceNumber ? ` • رقم مرجعي: ${mins.referenceNumber}` : ""}
          </p>
          <p className="text-sm mt-1">
            التاريخ: {formatDateAr(assembly.scheduledAt)} — وسيلة الانعقاد:{" "}
            {mins?.locationOrMode || assembly.location || "عن بُعد عبر المنصة"}
          </p>
          {mins && (
            <p className="text-xs font-bold mt-2">
              حالة المحضر: {STATUS_LABEL[mins.status] || mins.status}
              {mins.contentHash ? ` — البصمة الرقمية (SHA-256): ${mins.contentHash.slice(0, 20)}...` : ""}
            </p>
          )}
        </div>

        {/* نص المحضر المُعد داخل المنصة إن وُجد */}
        {mins?.openingText && (
          <section className="mb-8 text-sm leading-7 whitespace-pre-line">
            <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">الافتتاح والتمهيد</h3>
            <p>{mins.openingText}</p>
          </section>
        )}

        {/* النصاب القانوني والحضور */}
        <section className="mb-8">
          <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">أولاً: النصاب القانوني والحضور</h3>
          <table className="w-full text-sm border border-black" cellPadding={8}>
            <tbody>
              <tr className="border-b border-black">
                <td className="border-l border-black font-semibold">إجمالي الأوزان التصويتية</td>
                <td dir="ltr" className="text-left">{formatWeight(totalShares)} {unitLabel}</td>
              </tr>
              <tr className="border-b border-black">
                <td className="border-l border-black font-semibold">الحضور أصالة</td>
                <td dir="ltr" className="text-left">{formatWeight(presentOriginal)} {unitLabel}</td>
              </tr>
              <tr className="border-b border-black">
                <td className="border-l border-black font-semibold">الحضور بالوكالة</td>
                <td dir="ltr" className="text-left">{formatWeight(proxyShares)} {unitLabel}</td>
              </tr>
              <tr className="border-b border-black">
                <td className="border-l border-black font-semibold">إجمالي النصاب الفعلي</td>
                <td dir="ltr" className="text-left font-bold">
                  {formatWeight(presentTotal)} {unitLabel} ({quorumPct.toFixed(2)}%)
                </td>
              </tr>
              <tr>
                <td className="border-l border-black font-semibold">
                  اكتمال النصاب القانوني (الحد {assembly.quorumPercentage}%)
                </td>
                <td className="text-left font-bold">{quorumMet ? "مكتمل ✓" : "غير مكتمل ✗"}</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* المداولات إن وُجدت */}
        {mins?.discussionsText && (
          <section className="mb-8 text-sm leading-7 whitespace-pre-line">
            <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">ثانياً: ملخص المداولات والمناقشات</h3>
            <p>{mins.discussionsText}</p>
          </section>
        )}

        {/* نتائج التصويت */}
        <section className="mb-8">
          <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">
            ثالثاً: بنود جدول الأعمال ونتائج التصويت
          </h3>
          <div className="space-y-5">
            {assembly.agendaItems.map((item) => {
              const requiredQuorum = item.quorumPercentage ?? assembly.quorumPercentage;
              const quorumLine = (
                <div className="text-xs mb-2 border border-black rounded px-2 py-1 inline-block">
                  النصاب القانوني للبند: {requiredQuorum}%
                  {item.quorumPctAtOpen !== null && item.quorumPctAtOpen !== undefined && (
                    <> — عند الفتح: {item.quorumPctAtOpen.toFixed(2)}% — {item.quorumMetAtOpen ? "مكتمل ✓" : "غير مكتمل ✗"}</>
                  )}
                </div>
              );
              if (item.votingType === "STANDARD") {
                const approve = item.votes.filter((v) => v.choice === "APPROVE").reduce((a, v) => a + v.sharesWeight, 0);
                const reject = item.votes.filter((v) => v.choice === "REJECT").reduce((a, v) => a + v.sharesWeight, 0);
                const abstain = item.votes.filter((v) => v.choice === "ABSTAIN").reduce((a, v) => a + v.sharesWeight, 0);
                return (
                  <div key={item.id} className="border border-black rounded p-4 text-sm">
                    <div className="font-bold mb-1">البند {item.orderIndex}: {item.title}</div>
                    {quorumLine}
                    <table className="w-full border border-black" cellPadding={6}>
                      <thead>
                        <tr className="bg-gray-100 border-b border-black">
                          <th className="border-l border-black">موافق</th>
                          <th className="border-l border-black">غير موافق</th>
                          <th className="border-l border-black">متحفظ</th>
                          <th>النتيجة</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="text-center">
                          <td className="border-l border-black" dir="ltr">{formatWeight(approve)}</td>
                          <td className="border-l border-black" dir="ltr">{formatWeight(reject)}</td>
                          <td className="border-l border-black" dir="ltr">{formatWeight(abstain)}</td>
                          <td className="font-bold">{approve > reject ? "تمت الموافقة" : "مرفوض"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              }
              const map = new Map<string, number>();
              for (const v of item.votes) map.set(v.choice, (map.get(v.choice) || 0) + v.sharesWeight);
              const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
              return (
                <div key={item.id} className="border border-black rounded p-4 text-sm">
                  <div className="font-bold mb-1">
                    البند {item.orderIndex}: {item.title} (تصويت تراكمي — {item.seatsCount} مقاعد)
                  </div>
                  {quorumLine}
                  <table className="w-full border border-black" cellPadding={6}>
                    <thead>
                      <tr className="bg-gray-100 border-b border-black">
                        <th className="border-l border-black">الترتيب</th>
                        <th className="border-l border-black">المرشح</th>
                        <th className="border-l border-black">الأصوات المرجحة</th>
                        <th>النتيجة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map(([name, shares], i) => (
                        <tr key={name} className="text-center border-b border-black last:border-0">
                          <td className="border-l border-black">{i + 1}</td>
                          <td className="border-l border-black">{name}</td>
                          <td className="border-l border-black" dir="ltr">{formatWeight(shares)}</td>
                          <td className="font-bold">{i < (item.seatsCount || 1) ? "فائز" : "غير فائز"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </section>

        {/* كشف الحضور */}
        <section className="mb-8">
          <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">رابعاً: كشف الحضور</h3>
          <table className="w-full text-xs border border-black" cellPadding={5}>
            <thead>
              <tr className="bg-gray-100 border-b border-black text-right">
                <th className="border-l border-black">#</th>
                <th className="border-l border-black">الاسم</th>
                <th className="border-l border-black">الصفة</th>
                <th className="border-l border-black">الهوية</th>
                <th className="border-l border-black">الوزن / الأسهم</th>
                <th className="border-l border-black">الحضور</th>
                <th>المفوض</th>
              </tr>
            </thead>
            <tbody>
              {assembly.shareholders.map((s, i) => {
                const proxy = s.proxiesAsPrincipal.find((p) => p.status === "APPROVED");
                const viaProxy = proxy?.proxyAttended || false;
                const attended = s.isPresent || viaProxy;
                return (
                  <tr key={s.id} className="border-b border-black">
                    <td className="border-l border-black">{i + 1}</td>
                    <td className="border-l border-black">{s.name}</td>
                    <td className="border-l border-black">{s.memberRole || "مساهم"}</td>
                    <td className="border-l border-black" dir="ltr">{s.nationalId}</td>
                    <td className="border-l border-black" dir="ltr">{formatWeight(s.sharesCount)}</td>
                    <td className="border-l border-black">{attended ? (viaProxy && !s.isPresent ? "بالوكالة" : "أصالة") : "غائب"}</td>
                    <td>{proxy ? proxy.proxyName : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* القرارات والتوصيات والختام */}
        <section className="mb-8 text-sm leading-7 whitespace-pre-line">
          <h3 className="font-bold text-lg mb-3 border-b border-black pb-1">خامساً: القرارات والتوصيات والختام</h3>
          <p>
            {mins?.resolutionsText ||
              "بناءً على اكتمال النصاب القانوني ونتائج التصويت الموضحة أعلاه، اعتُمدت قرارات جدول الأعمال وتُحفظ ضمن سجلات الشركة الرسمية."}
          </p>
          {mins?.closingText && <p className="mt-4">{mins.closingText}</p>}
        </section>

        {/* التوقيعات الإلكترونية الموثقة للأطراف */}
        <section className="mt-10">
          <h3 className="font-bold text-lg mb-4 border-b border-black pb-1">
            سادساً: توقيعات أطراف المحضر الإلكترونية
          </h3>
          {mins && mins.signatures.length > 0 ? (
            <div className="grid grid-cols-2 gap-6">
              {mins.signatures.map((sig) => (
                <div key={sig.id} className="border border-black rounded p-4 text-center text-xs space-y-2">
                  <div className="font-bold text-sm">{sig.signerRoleTitle}</div>
                  <div className="font-semibold">{sig.signerName}</div>
                  <div className="text-gray-600" dir="ltr">هوية: {sig.signerNationalId}</div>
                  <div className="min-h-[64px] flex items-center justify-center border-y border-dashed border-gray-300 py-2">
                    {sig.status === "SIGNED" ? (
                      (sig.signatureType === "DRAWN" || sig.signatureType === "SAVED") && sig.signatureDataUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={sig.signatureDataUrl}
                          alt={`توقيع ${sig.signerName}`}
                          className="max-h-16 object-contain"
                        />
                      ) : (
                        <span className="text-lg font-extrabold italic">{sig.typedSignature || sig.signerName}</span>
                      )
                    ) : (
                      <span className="text-gray-400">
                        {sig.status === "DECLINED" ? `تحفظ: ${sig.declineReason || ""}` : "بانتظار التوقيع الإلكتروني"}
                      </span>
                    )}
                  </div>
                  {sig.status === "SIGNED" && (
                    <div className="text-[10px] text-gray-600">
                      <div>وُقّع إلكترونياً بتاريخ: {sig.signedAt ? formatDateAr(sig.signedAt) : ""}</div>
                      {sig.verificationHash && (
                        <div dir="ltr">تحقق: {sig.verificationHash.slice(0, 22)}</div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-10 mt-12 text-center text-sm">
              <div>
                <div className="border-t border-black pt-2 font-semibold">أمين السر / كاتب المحضر</div>
                <div className="text-xs text-gray-500 mt-1">الاسم والتوقيع</div>
              </div>
              <div>
                <div className="border-t border-black pt-2 font-semibold">رئيس الاجتماع</div>
                <div className="text-xs text-gray-500 mt-1">الاسم والتوقيع</div>
              </div>
            </div>
          )}
        </section>

        <p className="text-[10px] text-gray-400 mt-10 text-center">
          صادر إلكترونياً من منصة SGA لحوكمة الشركات — جميع العمليات والتوقيعات موثقة في سجل تدقيق معزول غير قابل للتعديل
        </p>
      </div>
    </main>
  );
}
