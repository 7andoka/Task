import React, { useEffect, useMemo, useState } from 'react';
import { Check, Factory, Info, Lock, PackageX, X } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, EmptyState, SearchInput, SectionTitle, Table, Td, Th } from '../ui';
import { ApprovalRules, PlanResult, ProductionReadiness, WorkOrderRecord } from '../types';
import { saveWorkOrder } from '../dataService';
import { canApprove } from '../permissions';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  user: UserProfile;
  records: WorkOrderRecord[];
  rules: ApprovalRules;
}

const statusTone = (status: ProductionReadiness['status']): 'emerald' | 'red' | 'amber' | 'blue' =>
  status === 'ready' ? 'emerald' : status === 'shortage' ? 'red' : status === 'delayed' ? 'red' : 'amber';

const statusLabel = (status: ProductionReadiness['status'], isRtl: boolean) => {
  switch (status) {
    case 'ready':
      return isRtl ? 'جاهز للمواد' : 'Materials ready';
    case 'shortage':
      return isRtl ? 'نقص مواد' : 'Material shortage';
    case 'delayed':
      return isRtl ? 'متأخر' : 'Delayed';
    default:
      return isRtl ? 'معرّض للتأخير' : 'At risk';
  }
};

export default function ProductionView({ lang, plan, user, records, rules }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string>('');
  const [busy, setBusy] = useState<string>('');

  const approval = useMemo(() => canApprove(user, 'production', rules), [user, rules]);

  useEffect(() => {
    setExpanded('');
  }, [plan?.runAt]);

  const keyOf = (row: ProductionReadiness) => `${plan?.runAt}__${row.itemCode}__${row.needDate}`;

  const recordFor = (row: ProductionReadiness) => records.find((entry) => entry.id === keyOf(row));

  const rows = useMemo(() => {
    if (!plan?.productionReadiness) return [];
    const needle = search.trim().toLowerCase();
    return plan.productionReadiness.filter((row) => {
      if (!needle) return true;
      return row.itemCode.toLowerCase().includes(needle) || (row.itemName || '').toLowerCase().includes(needle);
    });
  }, [plan, search]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      ready: rows.filter((row) => row.status === 'ready').length,
      short: rows.filter((row) => row.status !== 'ready').length,
      drafts: rows.filter((row) => recordFor(row)?.status === 'draft').length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, records],
  );

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<Factory size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'شغّل MRP الأول عشان تظهر أوامر الإنتاج المقترحة وتوافر موادها.' : 'Run MRP first to see suggested production orders and their material readiness.'}
        />
      </Card>
    );
  }

  const approve = async (row: ProductionReadiness) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const key = keyOf(row);
    setBusy(key);
    try {
      const workOrderNo = `WO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-5)}`;
      const payload: WorkOrderRecord = {
        id: key,
        runId: plan.runAt,
        runAt: plan.runAt,
        itemCode: row.itemCode,
        itemName: row.itemName,
        unit: row.unit,
        qty: row.qty,
        needDate: row.needDate,
        startDate: row.startDate,
        completionDate: row.completionDate,
        leadTimeDays: row.leadTimeDays,
        priority: row.priority,
        readiness: row.status,
        missing: row.missing,
        capacityConfigured: row.capacityConfigured,
        status: 'draft',
        workOrderNo,
        approvedBy: user.uid,
        approvedByName: user.displayName,
        approvedAt: new Date().toISOString(),
      };
      await saveWorkOrder(payload, user);
      toast.success(isRtl ? `اتعمل أمر إنتاج مبدئي ${workOrderNo}` : `Draft work order ${workOrderNo} created`);
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر إنشاء أمر الإنتاج' : 'Could not create the work order');
    } finally {
      setBusy('');
    }
  };

  const reject = async (row: ProductionReadiness) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const reason = window.prompt(isRtl ? 'سبب الرفض؟' : 'Reason for rejection?') || '';
    if (!reason.trim()) return;
    const key = keyOf(row);
    setBusy(key);
    try {
      await saveWorkOrder(
        {
          id: key,
          runId: plan.runAt,
          runAt: plan.runAt,
          itemCode: row.itemCode,
          itemName: row.itemName,
          unit: row.unit,
          qty: row.qty,
          needDate: row.needDate,
          startDate: row.startDate,
          completionDate: row.completionDate,
          leadTimeDays: row.leadTimeDays,
          priority: row.priority,
          readiness: row.status,
          missing: row.missing,
          capacityConfigured: row.capacityConfigured,
          status: 'rejected',
          rejectedReason: reason.trim(),
        },
        user,
      );
      toast.success(isRtl ? 'الأمر مرفوض' : 'Proposal rejected');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الرفض' : 'Could not reject');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'الإنتاج — أوامر مقترحة وجاهزية المواد' : 'Production — suggested orders and material readiness'}
          subtitle={
            isRtl
              ? 'كل أمر بيوضح تاريخ البدء والانتهاء، والمواد الناقصة بالكود والكمية قبل ما تبدأ. الاعتماد بينشئ أمر إنتاج مبدئي فقط ومش بيحرّك مخزون ولا بيأكد أي شيء نهائي.'
              : 'Each order shows start and completion dates plus the components that are short, by code and quantity, before production starts. Approval creates a draft work order only; it moves no stock and confirms nothing final.'
          }
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث بالكود أو الاسم…' : 'Search code or name…'} />
          </div>
          <Badge tone="zinc">{isRtl ? `${counts.total} أمر` : `${counts.total} orders`}</Badge>
          <Badge tone="emerald">{isRtl ? `${counts.ready} جاهز` : `${counts.ready} ready`}</Badge>
          {counts.short > 0 && <Badge tone="red">{isRtl ? `${counts.short} بنقص مواد` : `${counts.short} with shortage`}</Badge>}
          {counts.drafts > 0 && <Badge tone="blue">{isRtl ? `${counts.drafts} أمر مبدئي` : `${counts.drafts} drafts`}</Badge>}
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {approval.allowed ? <Info size={13} className="text-blue-500 shrink-0 mt-0.5" /> : <Lock size={13} className="text-amber-500 shrink-0 mt-0.5" />}
          <span>
            {approval.allowed
              ? isRtl
                ? 'الطاقة الإنتاجية غير مهيأة في النظام، فالأمر بيوضح توافر المواد بس ومش بيدّعي إن الخط فاضي. أمر الإنتاج المبدئي بيتسجل في MRP بحالة «مسودة».'
                : 'Production capacity is not configured, so each order shows material availability only and does not claim the line is free. The draft work order is stored in MRP with status “draft”.'
              : isRtl
                ? approval.reasonAr
                : approval.reasonEn}
          </span>
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<Factory size={18} />}
            title={isRtl ? 'مفيش أوامر إنتاج مقترحة' : 'No suggested production orders'}
            hint={isRtl ? 'مخزون التام المتاح بيغطي الطلب في الأفق المختار.' : 'Available finished stock covers demand inside the chosen horizon.'}
          />
        ) : (
          <Table className="[&>table]:min-w-[1050px]">
            <thead>
              <tr>
                <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                <Th>{isRtl ? 'المنتج' : 'Product'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'بدء الإنتاج' : 'Start'}</Th>
                <Th>{isRtl ? 'الانتهاء' : 'Completion'}</Th>
                <Th>{isRtl ? 'الطاقة' : 'Capacity'}</Th>
                <Th>{isRtl ? 'الجاهزية' : 'Readiness'}</Th>
                <Th>{isRtl ? 'الناقص' : 'Short'}</Th>
                <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                <Th>{isRtl ? 'إجراء' : 'Action'}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const key = keyOf(row);
                const record = recordFor(row);
                const isOpen = expanded === key;
                return (
                  <React.Fragment key={key}>
                    <tr className={row.status === 'shortage' || row.status === 'delayed' ? 'bg-red-50/40 dark:bg-red-500/5' : ''}>
                      <Td className="font-bold">{row.itemCode}</Td>
                      <Td>{row.itemName || '-'}</Td>
                      <Td className="font-bold">{row.qty.toFixed(2)} {row.unit}</Td>
                      <Td>{row.startDate}</Td>
                      <Td>{row.completionDate}</Td>
                      <Td>
                        <Badge tone="zinc">{isRtl ? 'غير مهيأة' : 'Not configured'}</Badge>
                      </Td>
                      <Td>
                        <Badge tone={statusTone(row.status)}>{statusLabel(row.status, isRtl)}</Badge>
                      </Td>
                      <Td>
                        {row.missing.length === 0 ? (
                          '-'
                        ) : (
                          <button
                            onClick={() => setExpanded(isOpen ? '' : key)}
                            className="text-[10px] font-bold text-red-600 inline-flex items-center gap-1"
                          >
                            <PackageX size={11} /> {isRtl ? `${row.missingCount} مكوّن` : `${row.missingCount} components`}
                          </button>
                        )}
                      </Td>
                      <Td>
                        {record?.status === 'draft' ? (
                          <Badge tone="blue">{record.workOrderNo || (isRtl ? 'مسودة' : 'Draft')}</Badge>
                        ) : record?.status === 'rejected' ? (
                          <Badge tone="red">{isRtl ? 'مرفوض' : 'Rejected'}</Badge>
                        ) : (
                          <Badge tone="zinc">{isRtl ? 'مقترح' : 'Suggested'}</Badge>
                        )}
                      </Td>
                      <Td>
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <button
                            onClick={() => approve(row)}
                            disabled={!approval.allowed || record?.status === 'draft' || busy === key}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-300 text-emerald-700 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Check size={11} className="inline" /> {isRtl ? 'اعتماد وإنشاء أمر' : 'Approve & create'}
                          </button>
                          <button
                            onClick={() => reject(row)}
                            disabled={!approval.allowed || record?.status === 'draft' || busy === key}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-200 text-red-600 disabled:opacity-40"
                          >
                            <X size={11} className="inline" />
                          </button>
                        </div>
                      </Td>
                    </tr>
                    {isOpen && row.missing.length > 0 && (
                      <tr>
                        <Td colSpan={10}>
                          <div className="bg-red-50/60 dark:bg-red-500/5 rounded-xl p-3">
                            <p className="text-[10px] font-extrabold text-red-700 mb-2">
                              {isRtl ? 'مكوّنات ناقصة قبل تاريخ بدء الإنتاج' : 'Components short before the production start date'}
                            </p>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                              {row.missing.map((line) => (
                                <div key={line.code} className="text-[10px] text-zinc-700 dark:text-zinc-200">
                                  <span className="font-bold">{line.code}</span> {line.name || ''}
                                  <span className="block text-red-600">
                                    {isRtl
                                      ? `مطلوب ${line.required.toFixed(2)} — متاح ${line.available.toFixed(2)} — ناقص ${line.short.toFixed(2)} ${line.unit}`
                                      : `need ${line.required.toFixed(2)} — available ${line.available.toFixed(2)} — short ${line.short.toFixed(2)} ${line.unit}`}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </Td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
