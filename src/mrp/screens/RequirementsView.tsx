import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import { Language } from '../../types';
import { Badge, Card, EmptyState, SearchInput, SectionTitle, Table, Td, Th } from '../ui';
import { PlanResult } from '../types';

const stamp = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

interface Props {
  lang: Language;
  plan: PlanResult | null;
}

export default function RequirementsView({ lang, plan }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [onlyShortage, setOnlyShortage] = useState(false);

  const rows = useMemo(() => {
    if (!plan) return [];
    return plan.items.filter((item) => {
      if (onlyShortage && item.shortageQty <= 0) return false;
      if (!search.trim()) return true;
      const needle = search.trim().toLowerCase();
      return item.itemCode.toLowerCase().includes(needle) || (item.itemName || '').toLowerCase().includes(needle);
    });
  }, [plan, search, onlyShortage]);

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<Layers size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'روح تاب «تشغيل MRP» واضغط تشغيل، وبعدها الاحتياجات هتظهر هنا مفصّلة على فترات.' : 'Open the Run MRP tab and start a run; requirements then appear here broken down by time bucket.'}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'احتياجات المواد (تخطيط زمني)' : 'Material requirements (time-phased)'}
          subtitle={
            isRtl
              ? `تشغيل ${stamp(plan.runAt)} · أفق ${plan.horizonDays} يوم · تجميع ${plan.bucket} · من ${plan.asOfDate}`
              : `Run ${stamp(plan.runAt)} · horizon ${plan.horizonDays} days · ${plan.bucket} buckets · as of ${plan.asOfDate}`
          }
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث بالكود أو الاسم…' : 'Search code or name…'} />
          </div>
          <button
            onClick={() => setOnlyShortage(!onlyShortage)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
              onlyShortage ? 'bg-red-50 border-red-300 text-red-700' : 'border-zinc-200 dark:border-zinc-700 text-zinc-600'
            }`}
          >
            {isRtl ? 'النواقص بس' : 'Shortages only'}
          </button>
          <Badge tone="zinc">{isRtl ? `${rows.length} مادة` : `${rows.length} items`}</Badge>
        </div>
      </Card>

      <Card>
        <Table>
          <thead>
            <tr>
              <Th>{isRtl ? 'المستوى' : 'Lvl'}</Th>
              <Th>{isRtl ? 'الكود' : 'Code'}</Th>
              <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
              <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
              <Th>{isRtl ? 'المتاح' : 'Available'}</Th>
              <Th>{isRtl ? 'مخزون الأمان' : 'Safety'}</Th>
              <Th>{isRtl ? 'إجمالي الاحتياج' : 'Gross'}</Th>
              <Th>{isRtl ? 'صافي الاحتياج' : 'Net'}</Th>
              <Th>{isRtl ? 'النقص' : 'Shortage'}</Th>
              <Th>{isRtl ? 'آخر رصيد متوقع' : 'End projected'}</Th>
              <Th>{''}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <React.Fragment key={item.itemCode}>
                <tr className={item.shortageQty > 0 ? 'bg-red-50/40 dark:bg-red-500/5' : ''}>
                  <Td>
                    <Badge tone={item.level === 0 ? 'blue' : 'zinc'}>{item.level}</Badge>
                  </Td>
                  <Td className="font-bold">{item.itemCode}</Td>
                  <Td>{item.itemName || '-'}</Td>
                  <Td>{item.unit}</Td>
                  <Td>{item.available.toFixed(2)}</Td>
                  <Td>{item.safetyStock}</Td>
                  <Td>{item.totalGross.toFixed(2)}</Td>
                  <Td className="font-bold">{item.totalNet.toFixed(2)}</Td>
                  <Td className={item.shortageQty > 0 ? 'text-red-600 font-extrabold' : ''}>{item.shortageQty.toFixed(2)}</Td>
                  <Td>{item.projected.toFixed(2)}</Td>
                  <Td>
                    <button
                      className="p-1 rounded text-zinc-400 hover:text-emerald-700 cursor-pointer"
                      onClick={() => setOpenCode(openCode === item.itemCode ? null : item.itemCode)}
                    >
                      {openCode === item.itemCode ? <ChevronDown size={13} /> : isRtl ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
                    </button>
                  </Td>
                </tr>
                {openCode === item.itemCode && (
                  <tr>
                    <Td colSpan={11} className="bg-zinc-50/70 dark:bg-zinc-800/30">
                      <div className="py-2">
                        <p className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 mb-2">
                          {isRtl ? 'التفصيل الزمني' : 'Time-phased detail'} — {item.itemCode}
                        </p>
                        <div className="overflow-x-auto">
                          <table className="w-full text-[10px]">
                            <thead>
                              <tr>
                                <Th>{isRtl ? 'من' : 'From'}</Th>
                                <Th>{isRtl ? 'إلى' : 'To'}</Th>
                                <Th>{isRtl ? 'رصيد أول المدة' : 'Opening'}</Th>
                                <Th>{isRtl ? 'احتياج' : 'Gross'}</Th>
                                <Th>{isRtl ? 'إمدادات' : 'Receipts'}</Th>
                                <Th>{isRtl ? 'الرصيد المتوقع' : 'Projected'}</Th>
                                <Th>{isRtl ? 'صافي' : 'Net'}</Th>
                                <Th>{isRtl ? 'أمر مخطط' : 'Planned'}</Th>
                                <Th>{isRtl ? 'تاريخ الاحتياج' : 'Need date'}</Th>
                                <Th>{isRtl ? 'تاريخ الإصدار' : 'Release date'}</Th>
                              </tr>
                            </thead>
                            <tbody>
                              {item.buckets.map((bucket) => (
                                <tr key={`${bucket.from}-${bucket.to}`} className={bucket.net > 0 ? 'bg-amber-50/50 dark:bg-amber-500/5' : ''}>
                                  <Td>{bucket.from}</Td>
                                  <Td>{bucket.to}</Td>
                                  <Td>{bucket.opening.toFixed(2)}</Td>
                                  <Td>{bucket.gross.toFixed(2)}</Td>
                                  <Td>{bucket.receipts.toFixed(2)}</Td>
                                  <Td className={bucket.projected < item.safetyStock ? 'text-red-600 font-bold' : ''}>{bucket.projected.toFixed(2)}</Td>
                                  <Td>{bucket.net.toFixed(2)}</Td>
                                  <Td className="font-bold">{bucket.planned.toFixed(2)}</Td>
                                  <Td>{bucket.needDate || '-'}</Td>
                                  <Td>{bucket.releaseDate || '-'}</Td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </Td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </Table>
        {rows.length === 0 && <div className="p-6 text-center text-[11px] text-zinc-500">{isRtl ? 'مفيش مواد مطابقة للفلتر.' : 'No items match the filter.'}</div>}
      </Card>
    </div>
  );
}
