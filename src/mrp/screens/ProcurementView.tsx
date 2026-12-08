import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Download, Info, Lock, RefreshCw, ShoppingCart, X } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, EmptyState, SearchInput, SectionTitle, Table, Td, Th } from '../ui';
import { ApprovalRules, PlanResult, PlannedOrder, RequisitionRecord } from '../types';
import {
  createDraftPurchaseOrder,
  exportRowsToExcel,
  requisitionKey,
  saveRequisition,
} from '../dataService';
import { canApprove } from '../permissions';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  user: UserProfile;
  records: RequisitionRecord[];
  rules: ApprovalRules;
}

interface Draft {
  qty: number;
  reason: string;
}

const priorityBadge = (priority: string, isRtl: boolean) => {
  const tone = priority === 'Urgent' ? 'red' : priority === 'High' ? 'amber' : 'zinc';
  const label = priority === 'Urgent' ? (isRtl ? 'عاجل' : 'Urgent') : priority === 'High' ? (isRtl ? 'مهم' : 'High') : isRtl ? 'عادي' : 'Normal';
  return <Badge tone={tone as 'red' | 'amber' | 'zinc'}>{label}</Badge>;
};

const statusBadge = (status: RequisitionRecord['status'] | 'suggested', isRtl: boolean) => {
  switch (status) {
    case 'approved':
      return <Badge tone="blue">{isRtl ? 'معتمد' : 'Approved'}</Badge>;
    case 'converted':
      return <Badge tone="emerald">{isRtl ? 'تحوّل لأمر شراء مبدئي' : 'Draft order created'}</Badge>;
    case 'rejected':
      return <Badge tone="red">{isRtl ? 'مرفوض' : 'Rejected'}</Badge>;
    case 'adjusted':
      return <Badge tone="amber">{isRtl ? 'معدّل' : 'Adjusted'}</Badge>;
    default:
      return <Badge tone="zinc">{isRtl ? 'مقترح' : 'Suggested'}</Badge>;
  }
};

export default function ProcurementView({ lang, plan, user, records, rules }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState<string>('');

  const approval = useMemo(() => canApprove(user, 'procurement', rules), [user, rules]);
  const author = user ? { uid: user.uid, displayName: user.displayName, username: user.username } : null;

  const recordFor = (key: string) => records.find((row) => row.id === key);

  useEffect(() => {
    setDrafts({});
  }, [plan?.runAt]);

  const groups = useMemo(() => {
    if (!plan?.requisitions) return [];
    const needle = search.trim().toLowerCase();
    return plan.requisitions
      .map((group) => ({
        ...group,
        lines: group.lines.filter((line) => {
          if (!needle) return true;
          return (
            line.itemCode.toLowerCase().includes(needle) ||
            (line.itemName || '').toLowerCase().includes(needle) ||
            (group.supplierName || '').toLowerCase().includes(needle)
          );
        }),
      }))
      .filter((group) => group.lines.length > 0);
  }, [plan, search]);

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<ShoppingCart size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'شغّل MRP الأول، وبعدها طلبات الشراء المقترحة هتظهر هنا جاهزة للمراجعة والاعتماد.' : 'Run MRP first; suggested requisitions then appear here ready for review and approval.'}
        />
      </Card>
    );
  }

  const qtyOf = (line: PlannedOrder) => {
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    const draft = drafts[key];
    if (draft) return draft.qty;
    const record = recordFor(key);
    if (record && (record.status === 'adjusted' || record.status === 'approved' || record.status === 'converted')) return record.approvedQty;
    return line.qtyAfterTransfer ?? line.qty;
  };

  const reasonOf = (line: PlannedOrder) => {
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    return drafts[key]?.reason ?? recordFor(key)?.adjustReason ?? '';
  };

  const baseRecord = (line: PlannedOrder): RequisitionRecord => {
    const id = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    const existing = recordFor(id);
    if (existing) return existing;
    return {
      id,
      runId: plan.runAt,
      runAt: plan.runAt,
      supplierId: line.supplierId,
      supplierName: line.supplierName,
      itemCode: line.itemCode,
      itemName: line.itemName,
      unit: line.unit,
      netQty: line.netQty,
      suggestedQty: line.qty,
      transferQty: line.transferQty ?? 0,
      approvedQty: line.qtyAfterTransfer ?? line.qty,
      adjustReason: '',
      needDate: line.needDate,
      releaseDate: line.releaseDate,
      leadTimeDays: line.leadTimeDays,
      priority: line.priority,
      belowMoq: Boolean(line.belowMoq),
      status: 'suggested',
    };
  };

  const persist = async (record: RequisitionRecord, message: string) => {
    await saveRequisition(record, user);
    toast.success(message);
  };

  const saveAdjustment = async (line: PlannedOrder) => {
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    const draft = drafts[key];
    const qty = qtyOf(line);
    const reason = (draft?.reason ?? reasonOf(line) ?? '').trim();
    const suggested = line.qtyAfterTransfer ?? line.qty;
    if (!Number.isFinite(qty) || qty < 0) {
      toast.error(isRtl ? 'الكمية غير صحيحة' : 'Quantity is not valid');
      return;
    }
    if (Math.abs(qty - suggested) > 0.0001 && !reason) {
      toast.error(isRtl ? 'لازم تسجل سبب تعديل الكمية' : 'A reason is required when the quantity changes');
      return;
    }
    setBusy(key);
    try {
      const record = { ...baseRecord(line), approvedQty: qty, adjustReason: reason, status: Math.abs(qty - suggested) > 0.0001 ? 'adjusted' : 'suggested' } as RequisitionRecord;
      await persist(record, isRtl ? 'اتحفظ التعديل' : 'Adjustment saved');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الحفظ' : 'Could not save');
    } finally {
      setBusy('');
    }
  };

  const approveLine = async (line: PlannedOrder) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    setBusy(key);
    try {
      const record = {
        ...baseRecord(line),
        approvedQty: qtyOf(line),
        adjustReason: reasonOf(line),
        status: 'approved',
        approvedBy: user.uid,
        approvedByName: user.displayName,
        approvedAt: new Date().toISOString(),
      } as RequisitionRecord;
      await persist(record, isRtl ? 'الطلب معتمد' : 'Requisition approved');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الاعتماد' : 'Could not approve');
    } finally {
      setBusy('');
    }
  };

  const convertLine = async (line: PlannedOrder) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    const record = baseRecord(line);
    if (record.status !== 'approved' && record.status !== 'converted') {
      toast.error(isRtl ? 'اعتمد الطلب الأول قبل التحويل' : 'Approve the requisition before converting it');
      return;
    }
    if (record.status === 'converted') return;
    if (!line.supplierId && !line.supplierName) {
      toast.error(isRtl ? 'مفيش مورد محدد للصنف ده، حدد المورد الأول' : 'No supplier on this item; set the supplier first');
      return;
    }
    setBusy(key);
    try {
      const draft = await createDraftPurchaseOrder(
        {
          itemCode: line.itemCode,
          itemName: line.itemName,
          unit: line.unit,
          qty: record.approvedQty,
          supplierId: line.supplierId,
          supplierName: line.supplierName,
          needDate: line.needDate,
          runId: plan.runAt,
          note: isRtl
            ? `أمر شراء مبدئي من MRP — كود ${line.itemCode}، احتياج ${line.needDate}، تشغيل ${plan.runAt}`
            : `Draft purchase order from MRP — item ${line.itemCode}, need date ${line.needDate}, run ${plan.runAt}`,
        },
        author,
      );
      await persist(
        {
          ...record,
          status: 'converted',
          approvedQty: record.approvedQty,
          purchaseOrderId: draft.id,
          purchaseOrderNumber: draft.orderNumber,
        },
        isRtl ? `اتعمل أمر شراء مبدئي ${draft.orderNumber} في شاشة أوامر التوريد` : `Draft order ${draft.orderNumber} created in the supplier orders screen`,
      );
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر إنشاء أمر الشراء المبدئي' : 'Could not create the draft order');
    } finally {
      setBusy('');
    }
  };

  const rejectLine = async (line: PlannedOrder) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const reason = window.prompt(isRtl ? 'سبب الرفض؟' : 'Reason for rejection?') || '';
    if (!reason.trim()) return;
    const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
    setBusy(key);
    try {
      await persist(
        { ...baseRecord(line), approvedQty: qtyOf(line), status: 'rejected', rejectedReason: reason.trim() },
        isRtl ? 'الطلب مرفوض' : 'Requisition rejected',
      );
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الرفض' : 'Could not reject');
    } finally {
      setBusy('');
    }
  };

  const approveGroup = async (lines: PlannedOrder[]) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    setBusy('group');
    try {
      for (const line of lines) {
        const record = baseRecord(line);
        if (record.status === 'approved' || record.status === 'converted') continue;
        await saveRequisition(
          {
            ...record,
            approvedQty: qtyOf(line),
            adjustReason: reasonOf(line),
            status: 'approved',
            approvedBy: user.uid,
            approvedByName: user.displayName,
            approvedAt: new Date().toISOString(),
          },
          user,
        );
      }
      toast.success(isRtl ? 'كل سطور المورد معتمدة' : 'All lines for this supplier approved');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الاعتماد' : 'Could not approve');
    } finally {
      setBusy('');
    }
  };

  const totals = useMemo(() => {
    const lines = groups.flatMap((group) => group.lines);
    return {
      lines: lines.length,
      approved: lines.filter((line) => ['approved', 'converted'].includes(baseRecord(line).status)).length,
      transfers: lines.reduce((sum, line) => sum + (line.transferQty ?? 0), 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, records]);

  const exportRows = () =>
    exportRowsToExcel(
      groups.flatMap((group) =>
        group.lines.map((line) => ({
          'Item Code': line.itemCode,
          Description: line.itemName,
          Unit: line.unit,
          'Net Requirement': line.netQty,
          'Suggested Qty': line.qty,
          'Covered by transfer': line.transferQty ?? 0,
          'Purchase Qty': qtyOf(line),
          Supplier: group.supplierName || '',
          'Lead Time (days)': line.leadTimeDays,
          'Required Delivery': line.needDate,
          'Order Date': line.releaseDate,
          Priority: line.priority,
          Status: baseRecord(line).status,
          'Adjustment reason': reasonOf(line),
        })),
      ),
      'mrp_purchase_requisitions.xlsx',
      'Requisitions',
    );

  const head = (
    <tr>
      <Th>{isRtl ? 'الكود' : 'Code'}</Th>
      <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
      <Th>{isRtl ? 'صافي الاحتياج' : 'Net'}</Th>
      <Th>{isRtl ? 'مقترح' : 'Suggested'}</Th>
      <Th>{isRtl ? 'من تحويل' : 'From transfer'}</Th>
      <Th>{isRtl ? 'كمية الشراء' : 'Purchase qty'}</Th>
      <Th>{isRtl ? 'سبب التعديل' : 'Reason'}</Th>
      <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
      <Th>{isRtl ? 'التسليم المطلوب' : 'Need date'}</Th>
      <Th>{isRtl ? 'إصدار الطلب' : 'Order date'}</Th>
      <Th>{isRtl ? 'الأولوية' : 'Priority'}</Th>
      <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
      <Th>{isRtl ? 'إجراء' : 'Action'}</Th>
    </tr>
  );

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'المشتريات — مراجعة واعتماد طلبات الشراء' : 'Procurement — review and approve requisitions'}
          subtitle={
            isRtl
              ? 'الكمية المقترحة بتحترم MOQ وحجم الدفعة. لو فيه رصيد في مخزن تاني بيتقترح تحويل أولًا وبتتخصم من كمية الشراء. تقدر تعدّل الكمية بسبب مسجل، تعتمد، وبعدين تحوّلها لأمر شراء مبدئي في شاشة أوامر التوريد.'
              : 'Suggested quantity respects MOQ and lot size. Stock available in another warehouse is proposed as a transfer first and deducted from the purchase quantity. You can change the quantity with a recorded reason, approve, then convert into a draft order in the supplier orders screen.'
          }
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث بالكود أو المورد…' : 'Search code or supplier…'} />
          </div>
          <Badge tone="zinc">{isRtl ? `${totals.lines} سطر` : `${totals.lines} lines`}</Badge>
          <Badge tone="blue">{isRtl ? `${totals.approved} معتمد` : `${totals.approved} approved`}</Badge>
          {totals.transfers > 0 && <Badge tone="amber">{isRtl ? `${totals.transfers.toFixed(2)} من تحويل مخزني` : `${totals.transfers.toFixed(2)} from transfers`}</Badge>}
          <Button size="sm" variant="outline" onClick={exportRows} disabled={groups.length === 0}>
            <Download size={13} /> {isRtl ? 'تصدير Excel' : 'Export Excel'}
          </Button>
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {approval.allowed ? <Info size={13} className="text-blue-500 shrink-0 mt-0.5" /> : <Lock size={13} className="text-amber-500 shrink-0 mt-0.5" />}
          <span>
            {approval.allowed
              ? isRtl
                ? 'الاعتماد هنا بيعمل أمر شراء مبدئي بحالة «في انتظار الاعتماد» وبمن غير سعر. أمر التوريد النهائي بيتصدر من شاشة أوامر التوريد بموافقة المسؤول، ومش بيتصدر تلقائي من MRP.'
                : 'Approval here creates a draft order with status “Pending Approval” and no price. The final purchase order is issued from the supplier orders screen by the responsible user, never automatically by MRP.'
              : isRtl
                ? approval.reasonAr
                : approval.reasonEn}
          </span>
        </div>
      </Card>

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShoppingCart size={18} />}
            title={isRtl ? 'مفيش احتياجات شراء في التشغيل ده' : 'No purchase requirements in this run'}
            hint={isRtl ? 'يعني المخزون والإمدادات كافيين لتغطية الطلب في الأفق المختار.' : 'Stock and supply cover the demand inside the chosen horizon.'}
          />
        </Card>
      ) : (
        groups.map((group) => (
          <Card key={group.supplierId || group.supplierName || 'none'}>
            <div className="p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">
                  {group.supplierName || (isRtl ? 'بدون مورد محدد' : 'No supplier set')}
                </p>
                <p className="text-[10px] text-zinc-500 mt-0.5">
                  {isRtl
                    ? `${group.totalLines} صنف — إجمالي ${group.totalQty.toFixed(2)} — أقرب إصدار ${group.earliestRelease || '-'}`
                    : `${group.totalLines} items — total ${group.totalQty.toFixed(2)} — earliest release ${group.earliestRelease || '-'}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="zinc">{isRtl ? `${group.lines.length} سطر` : `${group.lines.length} lines`}</Badge>
                <Button size="sm" variant="outline" disabled={!approval.allowed || busy === 'group'} onClick={() => approveGroup(group.lines)}>
                  <Check size={13} /> {isRtl ? 'اعتماد كل السطور' : 'Approve all'}
                </Button>
              </div>
            </div>
            <Table className="[&>table]:min-w-[1120px]">
              <thead>{head}</thead>
              <tbody>
                {group.lines.map((line) => {
                  const key = requisitionKey(plan.runAt, line.supplierId, line.itemCode, line.needDate);
                  const record = baseRecord(line);
                  const status = record.status;
                  const locked = status === 'converted' || status === 'rejected';
                  return (
                    <tr key={key} className={line.late ? 'bg-red-50/40 dark:bg-red-500/5' : ''}>
                      <Td className="font-bold">{line.itemCode}</Td>
                      <Td>{line.itemName || '-'}</Td>
                      <Td>{line.netQty.toFixed(2)}</Td>
                      <Td>{line.qty.toFixed(2)}</Td>
                      <Td>
                        {line.transferQty ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                            <ArrowRightLeft size={11} /> {line.transferQty.toFixed(2)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </Td>
                      <Td>
                        <input
                          type="number"
                          disabled={locked}
                          value={qtyOf(line)}
                          onChange={(event) =>
                            setDrafts({ ...drafts, [key]: { qty: Number(event.target.value), reason: reasonOf(line) } })
                          }
                          className="w-24 px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold disabled:opacity-60"
                        />
                        {line.belowMoq && <span className="block text-[9px] text-amber-600 mt-0.5">{isRtl ? 'أقل من MOQ' : 'below MOQ'}</span>}
                      </Td>
                      <Td>
                        <input
                          value={reasonOf(line)}
                          disabled={locked}
                          placeholder={isRtl ? 'سبب التعديل' : 'Reason'}
                          onChange={(event) => setDrafts({ ...drafts, [key]: { qty: qtyOf(line), reason: event.target.value } })}
                          className="w-28 px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-[11px] disabled:opacity-60"
                        />
                      </Td>
                      <Td>{line.leadTimeDays}</Td>
                      <Td>{line.needDate}</Td>
                      <Td className={line.late ? 'text-red-600 font-bold' : ''}>{line.releaseDate}</Td>
                      <Td>{priorityBadge(line.priority, isRtl)}</Td>
                      <Td>{statusBadge(status, isRtl)}</Td>
                      <Td>
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <button
                            onClick={() => saveAdjustment(line)}
                            disabled={locked || busy === key}
                            title={isRtl ? 'حفظ التعديل' : 'Save adjustment'}
                            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 disabled:opacity-40"
                          >
                            <RefreshCw size={12} />
                          </button>
                          <button
                            onClick={() => approveLine(line)}
                            disabled={!approval.allowed || locked || status === 'approved' || busy === key}
                            title={isRtl ? 'اعتماد الطلب' : 'Approve requisition'}
                            className="p-1.5 rounded-lg border border-emerald-300 text-emerald-700 disabled:opacity-40"
                          >
                            <Check size={12} />
                          </button>
                          <button
                            onClick={() => convertLine(line)}
                            disabled={!approval.allowed || status !== 'approved' || busy === key}
                            title={isRtl ? 'تحويل لأمر شراء مبدئي' : 'Convert to draft purchase order'}
                            className="p-1.5 rounded-lg border border-blue-300 text-blue-700 disabled:opacity-40"
                          >
                            <ShoppingCart size={12} />
                          </button>
                          <button
                            onClick={() => rejectLine(line)}
                            disabled={!approval.allowed || locked || busy === key}
                            title={isRtl ? 'رفض' : 'Reject'}
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 disabled:opacity-40"
                          >
                            <X size={12} />
                          </button>
                        </div>
                        {record.purchaseOrderNumber && (
                          <span className="block text-[9px] text-emerald-600 mt-0.5">{record.purchaseOrderNumber}</span>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        ))
      )}
    </div>
  );
}
