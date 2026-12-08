import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Info, Lock, Warehouse, X } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Card, EmptyState, SearchInput, SectionTitle, Table, Td, Th } from '../ui';
import { ApprovalRules, PlanResult, TransferProposal, TransferRecord } from '../types';
import { saveTransfer } from '../dataService';
import { canApprove } from '../permissions';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  user: UserProfile;
  records: TransferRecord[];
  rules: ApprovalRules;
}

const transferKey = (runAt: string, row: TransferProposal) =>
  `${runAt}__${row.itemCode}__${row.fromWarehouse}__${row.toWarehouse}`;

export default function TransfersView({ lang, plan, user, records, rules }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');

  const approval = useMemo(() => canApprove(user, 'transfer', rules), [user, rules]);

  const rows = useMemo(() => {
    if (!plan?.transfers) return [];
    const needle = search.trim().toLowerCase();
    return plan.transfers.filter((row) => {
      if (!needle) return true;
      return (
        row.itemCode.toLowerCase().includes(needle) ||
        (row.itemName || '').toLowerCase().includes(needle) ||
        row.fromWarehouse.toLowerCase().includes(needle) ||
        row.toWarehouse.toLowerCase().includes(needle)
      );
    });
  }, [plan, search]);

  const recordFor = (row: TransferProposal) => records.find((entry) => entry.id === transferKey(plan!.runAt, row));

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<ArrowRightLeft size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'شغّل MRP الأول عشان تظهر التحويلات المقترحة بين المخازن.' : 'Run MRP first to see suggested transfers between warehouses.'}
        />
      </Card>
    );
  }

  const approve = async (row: TransferProposal) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const key = transferKey(plan.runAt, row);
    setBusy(key);
    try {
      await saveTransfer(
        {
          id: key,
          runId: plan.runAt,
          runAt: plan.runAt,
          itemCode: row.itemCode,
          itemName: row.itemName,
          unit: row.unit,
          fromWarehouse: row.fromWarehouse,
          toWarehouse: row.toWarehouse,
          qty: row.qty,
          leadTimeDays: row.leadTimeDays,
          availableAtSource: row.availableAtSource,
          keepInSource: row.keepInSource,
          needDate: row.needDate,
          transferBy: row.transferBy,
          purchaseQty: row.purchaseQty,
          purchaseQtyAfterTransfer: row.purchaseQtyAfterTransfer,
          status: 'approved',
          approvedBy: user.uid,
          approvedByName: user.displayName,
          approvedAt: new Date().toISOString(),
        },
        user,
      );
      toast.success(isRtl ? 'التحويل معتمد — التنفيذ من شاشة المخزن' : 'Transfer approved — execution stays in the warehouse screen');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الاعتماد' : 'Could not approve');
    } finally {
      setBusy('');
    }
  };

  const reject = async (row: TransferProposal) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const reason = window.prompt(isRtl ? 'سبب الرفض؟' : 'Reason for rejection?') || '';
    if (!reason.trim()) return;
    const key = transferKey(plan.runAt, row);
    setBusy(key);
    try {
      await saveTransfer(
        {
          id: key,
          runId: plan.runAt,
          runAt: plan.runAt,
          itemCode: row.itemCode,
          itemName: row.itemName,
          unit: row.unit,
          fromWarehouse: row.fromWarehouse,
          toWarehouse: row.toWarehouse,
          qty: row.qty,
          leadTimeDays: row.leadTimeDays,
          availableAtSource: row.availableAtSource,
          keepInSource: row.keepInSource,
          needDate: row.needDate,
          transferBy: row.transferBy,
          purchaseQty: row.purchaseQty,
          purchaseQtyAfterTransfer: row.purchaseQtyAfterTransfer,
          status: 'rejected',
          notes: reason.trim(),
        },
        user,
      );
      toast.success(isRtl ? 'التحويل مرفوض' : 'Transfer rejected');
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
          title={isRtl ? 'التحويلات المخزنية المقترحة' : 'Suggested stock transfers'}
          subtitle={
            isRtl
              ? 'لما صنف يكون ناقص في مخزن وفيه رصيد في مخزن تاني، النظام بيقترح نقل الأول وبيقلل كمية الشراء بالفرق. مخزون الأمان في المخزن المصدر بيتحفظ ومش بيتحوّل.'
              : 'When an item is short in one warehouse but available in another, the system proposes the transfer first and reduces the purchase quantity by that amount. The safety stock in the source warehouse is kept and never transferred.'
          }
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث بالكود أو المخزن…' : 'Search code or warehouse…'} />
          </div>
          <Badge tone="zinc">{isRtl ? `${rows.length} تحويل` : `${rows.length} transfers`}</Badge>
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {approval.allowed ? <Info size={13} className="text-blue-500 shrink-0 mt-0.5" /> : <Lock size={13} className="text-amber-500 shrink-0 mt-0.5" />}
          <span>
            {approval.allowed
              ? isRtl
                ? 'الاعتماد هنا بيسجل قرار التحويل بس. مفيش أي حركة مخزنية بتتنفذ من MRP — التحويل الفعلي بيتعمل من شاشة المخزن بعد الاعتماد.'
                : 'Approval records the decision only. MRP performs no stock movement; the actual transfer is done from the warehouse screen after approval.'
              : isRtl
                ? approval.reasonAr
                : approval.reasonEn}
          </span>
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<Warehouse size={18} />}
            title={isRtl ? 'مفيش تحويلات مقترحة' : 'No suggested transfers'}
            hint={
              isRtl
                ? 'مفيش صنف ناقص في مخزن وعنده فايض في مخزن تاني في التشغيل ده.'
                : 'No item is short in one warehouse while having a surplus in another in this run.'
            }
          />
        ) : (
          <Table className="[&>table]:min-w-[1150px]">
            <thead>
              <tr>
                <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                <Th>{isRtl ? 'من مخزن' : 'From'}</Th>
                <Th>{isRtl ? 'إلى مخزن' : 'To'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'المتاح بالمصدر' : 'At source'}</Th>
                <Th>{isRtl ? 'مخزون أمان بيتحفظ' : 'Safety kept'}</Th>
                <Th>{isRtl ? 'مدة النقل' : 'Lead time'}</Th>
                <Th>{isRtl ? 'التحويل قبل' : 'Transfer by'}</Th>
                <Th>{isRtl ? 'شراء قبل' : 'Purchase before'}</Th>
                <Th>{isRtl ? 'شراء بعد' : 'Purchase after'}</Th>
                <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                <Th>{isRtl ? 'إجراء' : 'Action'}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const key = transferKey(plan.runAt, row);
                const record = recordFor(row);
                return (
                  <tr key={key}>
                    <Td className="font-bold">{row.itemCode}</Td>
                    <Td>{row.itemName || '-'}</Td>
                    <Td>{row.fromWarehouse}</Td>
                    <Td>{row.toWarehouse || '-'}</Td>
                    <Td className="font-bold">{row.qty.toFixed(2)} {row.unit}</Td>
                    <Td>{row.availableAtSource.toFixed(2)}</Td>
                    <Td>{row.keepInSource.toFixed(2)}</Td>
                    <Td>{row.leadTimeDays}</Td>
                    <Td>{row.transferBy}</Td>
                    <Td>{row.purchaseQty.toFixed(2)}</Td>
                    <Td>{row.purchaseQtyAfterTransfer.toFixed(2)}</Td>
                    <Td>
                      {record?.status === 'approved' ? (
                        <Badge tone="emerald">{isRtl ? 'معتمد' : 'Approved'}</Badge>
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
                          disabled={!approval.allowed || record?.status === 'approved' || busy === key}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-300 text-emerald-700 disabled:opacity-40"
                        >
                          <Check size={11} className="inline" /> {isRtl ? 'اعتماد' : 'Approve'}
                        </button>
                        <button
                          onClick={() => reject(row)}
                          disabled={!approval.allowed || record?.status === 'approved' || busy === key}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-200 text-red-600 disabled:opacity-40"
                        >
                          <X size={11} className="inline" />
                        </button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
