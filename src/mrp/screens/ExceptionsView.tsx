import React, { useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Language } from '../../types';
import { Badge, Card, EmptyState, SectionTitle, Table, Td, Th } from '../ui';
import { DEPARTMENTS, EXCEPTION_LABELS } from '../constants';
import { PlanResult } from '../types';

interface Props {
  lang: Language;
  plan: PlanResult | null;
}

const ACTIONS: Record<string, { ar: string; en: string }> = {
  SHORTAGE: { ar: 'راجع أمر الشراء أو أمر الإنتاج المقترح واعتمده قبل تاريخ الإصدار', en: 'Review and approve the suggested order before its release date' },
  LATE_RELEASE: { ar: 'تاريخ الإصدار فات — عجّل الطلب أو حرّك موعد التسليم', en: 'Release date has passed — expedite or renegotiate the date' },
  MISSING_BOM: { ar: 'اعمل قائمة مكونات معتمدة للمنتج', en: 'Create an active BOM for the product' },
  MISSING_LEAD_TIME: { ar: 'سجّل مدة التوريد في ماستر المواد أو في بيانات المورد', en: 'Record the lead time on the material or supplier record' },
  MISSING_SUPPLIER: { ar: 'اربط الصنف بمورد في بيانات الموردين', en: 'Link the item to a supplier in the supplier records' },
  NO_STOCK_RECORD: { ar: 'استورد رصيد الصنف في تاب مدخلات التخطيط', en: 'Import the item stock in the planning inputs tab' },
  LOT_INFLATED: { ar: 'راجع MOQ أو حجم الدفعة — الكمية أكبر من الاحتياج', en: 'Review MOQ or lot size — quantity exceeds the requirement' },
  EXCESS_INVENTORY: { ar: 'راجع الكميات — المخزون فوق الحد الأقصى', en: 'Review quantities — stock above the maximum' },
  EXPIRY_RISK: { ar: 'استخدم التشغيلة قبل انتهاء الصلاحية أو راجع التخلص منها', en: 'Consume the batch before expiry or review disposal' },
  UNCONFIRMED_RECEIPT: { ar: 'أكّد الإمداد مع المورد قبل الاعتماد عليه', en: 'Confirm the supply with the supplier before relying on it' },
  CAPACITY_NOT_CONFIGURED: { ar: 'الطاقة الإنتاجية مش مسجلة — الأوامر بتوضح توافر المواد بس', en: 'Capacity is not recorded — orders show material availability only' },
  ALLOCATION_NOT_CONFIGURED: { ar: 'مفيش فصل مخزون MTO/MTS — التخطيط على الكميات بس', en: 'No MTO/MTS stock segregation — planning is on quantities only' },
  INVALID_DEMAND: { ar: 'صحّح سطر الطلب (كود أو كمية أو تاريخ)', en: 'Fix the demand line (code, quantity or date)' },
  INVALID_RECEIPT: { ar: 'صحّح سطر الإمداد (كود أو كمية أو تاريخ)', en: 'Fix the supply line (code, quantity or date)' },
};

export default function ExceptionsView({ lang, plan }: Props) {
  const isRtl = lang === 'ar';
  const [severity, setSeverity] = useState<'all' | 'error' | 'warning'>('all');

  const rows = useMemo(() => {
    if (!plan) return [];
    return plan.exceptions.filter((row) => (severity === 'all' ? true : row.severity === severity));
  }, [plan, severity]);

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<ShieldAlert size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'شغّل MRP عشان الاستثناءات تظهر هنا: نواقص، تواريخ إصدار فاتت، قوائم مكونات ناقصة، ومدد توريد غير مسجلة.' : 'Run MRP so exceptions appear here: shortages, passed release dates, missing BOMs and missing lead times.'}
        />
      </Card>
    );
  }

  const label = (code: string) => {
    const entry = EXCEPTION_LABELS[code];
    return entry ? (isRtl ? entry.ar : entry.en) : code;
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'استثناءات MRP' : 'MRP exceptions'}
          subtitle={isRtl ? 'كل استثناء بيقول الكمية المطلوبة والمتاحة والنقص والجهة المسؤولة والإجراء المقترح.' : 'Each exception shows required, available and shortage quantities, the responsible department and the recommended action.'}
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          {[
            { id: 'all' as const, label: isRtl ? 'الكل' : 'All', count: plan.exceptions.length },
            { id: 'error' as const, label: isRtl ? 'أخطاء' : 'Errors', count: plan.exceptions.filter((row) => row.severity === 'error').length },
            { id: 'warning' as const, label: isRtl ? 'تنبيهات' : 'Warnings', count: plan.exceptions.filter((row) => row.severity === 'warning').length },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setSeverity(item.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                severity === item.id ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'border-zinc-200 dark:border-zinc-700 text-zinc-600'
              }`}
            >
              {item.label} ({item.count})
            </button>
          ))}
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<AlertTriangle size={18} />}
            title={isRtl ? 'مفيش استثناءات في الفلتر ده' : 'No exceptions in this filter'}
            hint={isRtl ? 'التشغيل نضيف من الناحية دي.' : 'The run is clean on this side.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'النوع' : 'Type'}</Th>
                <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                <Th>{isRtl ? 'المطلوب' : 'Required'}</Th>
                <Th>{isRtl ? 'المتاح' : 'Available'}</Th>
                <Th>{isRtl ? 'النقص' : 'Shortage'}</Th>
                <Th>{isRtl ? 'التاريخ' : 'Date'}</Th>
                <Th>{isRtl ? 'المسؤول' : 'Department'}</Th>
                <Th>{isRtl ? 'الإجراء المقترح' : 'Recommended action'}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.code}-${row.itemCode}-${index}`} className={row.severity === 'error' ? 'bg-red-50/40 dark:bg-red-500/5' : ''}>
                  <Td>
                    <Badge tone={row.severity === 'error' ? 'red' : 'amber'}>{label(row.code)}</Badge>
                  </Td>
                  <Td className="font-bold">{row.itemCode || '-'}</Td>
                  <Td>{row.itemName || '-'}</Td>
                  <Td>{row.requiredQty ? row.requiredQty.toFixed(2) : '-'}</Td>
                  <Td>{row.availableQty ? row.availableQty.toFixed(2) : '-'}</Td>
                  <Td className={row.shortageQty > 0 ? 'text-red-600 font-bold' : ''}>{row.shortageQty ? row.shortageQty.toFixed(2) : '-'}</Td>
                  <Td>{row.requiredDate || '-'}</Td>
                  <Td>{DEPARTMENTS[row.department] ? (isRtl ? DEPARTMENTS[row.department].ar : DEPARTMENTS[row.department].en) : row.department || '-'}</Td>
                  <Td className="text-[10px] text-zinc-500">{ACTIONS[row.code] ? (isRtl ? ACTIONS[row.code].ar : ACTIONS[row.code].en) : '-'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
