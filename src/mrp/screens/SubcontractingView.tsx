import React, { useEffect, useMemo, useState } from 'react';
import { Check, Factory, Info, Lock, Truck, X } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, EmptyState, Field, NumberInput, SectionTitle, Table, Td, Th } from '../ui';
import { ApprovalRules, PlanResult, SubcontractOrderRecord, SubcontractProposal } from '../types';
import { saveSubcontractOrder } from '../dataService';
import { canApprove } from '../permissions';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  user: UserProfile;
  records: SubcontractOrderRecord[];
  rules: ApprovalRules;
}

interface Edit {
  sentQty: number;
  processedQty: number;
  returnedQty: number;
  lossQty: number;
  materials: Record<string, { sentQty: number; consumedQty: number }>;
}

const proposalKey = (runAt: string, row: SubcontractProposal) => `${runAt}__${row.itemCode}__${row.needDate}`;

const balanceOutside = (record: { sentQty: number; returnedQty: number; lossQty: number }) =>
  Number((record.sentQty - record.returnedQty - record.lossQty).toFixed(3));

const statusOf = (sentQty: number, returnedQty: number, lossQty: number): SubcontractOrderRecord['status'] => {
  if (sentQty <= 0) return 'approved';
  const settled = Number((returnedQty + lossQty).toFixed(3));
  if (settled >= Number(sentQty.toFixed(3))) return 'closed';
  if (settled > 0) return 'partially-returned';
  return 'sent';
};

export default function SubcontractingView({ lang, plan, user, records, rules }: Props) {
  const isRtl = lang === 'ar';
  const [busy, setBusy] = useState('');
  const [edits, setEdits] = useState<Record<string, Edit>>({});

  const approval = useMemo(() => canApprove(user, 'subcontract', rules), [user, rules]);

  useEffect(() => {
    setEdits({});
  }, [plan?.runAt]);

  const editOf = (record: SubcontractOrderRecord): Edit =>
    edits[record.id] ?? {
      sentQty: record.sentQty,
      processedQty: record.processedQty,
      returnedQty: record.returnedQty,
      lossQty: record.lossQty,
      materials: Object.fromEntries(
        (record.materials || []).map((line) => [line.code, { sentQty: line.sentQty, consumedQty: line.consumedQty }]),
      ),
    };

  const patch = (record: SubcontractOrderRecord, changes: Partial<Edit>) =>
    setEdits({ ...edits, [record.id]: { ...editOf(record), ...changes } });

  const patchMaterial = (record: SubcontractOrderRecord, code: string, changes: Partial<{ sentQty: number; consumedQty: number }>) => {
    const current = editOf(record);
    const line = current.materials[code] ?? { sentQty: 0, consumedQty: 0 };
    patch(record, { materials: { ...current.materials, [code]: { ...line, ...changes } } });
  };

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<Truck size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'شغّل MRP الأول عشان تظهر احتياجات التشغيل لدى الغير.' : 'Run MRP first to see subcontracting requirements.'}
        />
      </Card>
    );
  }

  const proposals = plan.subcontractProposals ?? [];
  const active = records.filter((record) => record.status !== 'rejected');

  const approveProposal = async (row: SubcontractProposal) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const key = proposalKey(plan.runAt, row);
    setBusy(key);
    try {
      await saveSubcontractOrder(
        {
          id: key,
          runId: plan.runAt,
          runAt: plan.runAt,
          itemCode: row.itemCode,
          itemName: row.itemName,
          unit: row.unit,
          processorId: row.processorId,
          processorName: row.processorName,
          qtyToProcess: row.qty,
          needDate: row.needDate,
          releaseDate: row.releaseDate,
          materials: (row.materials || []).map((line) => ({
            code: line.code,
            name: line.name,
            unit: line.unit,
            requiredQty: line.requiredQty,
            sentQty: 0,
            consumedQty: 0,
          })),
          sentQty: 0,
          processedQty: 0,
          returnedQty: 0,
          lossQty: 0,
          status: 'approved',
          approvedBy: user.uid,
          approvedByName: user.displayName,
          approvedAt: new Date().toISOString(),
        },
        user,
      );
      toast.success(isRtl ? 'أمر التشغيل معتمد — سجّل الكميات المرسلة بعد الإرسال' : 'Subcontract order approved — record the sent quantities after dispatch');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الاعتماد' : 'Could not approve');
    } finally {
      setBusy('');
    }
  };

  const rejectProposal = async (row: SubcontractProposal) => {
    if (!approval.allowed) {
      toast.error(isRtl ? approval.reasonAr : approval.reasonEn);
      return;
    }
    const reason = window.prompt(isRtl ? 'سبب الرفض؟' : 'Reason for rejection?') || '';
    if (!reason.trim()) return;
    const key = proposalKey(plan.runAt, row);
    setBusy(key);
    try {
      await saveSubcontractOrder(
        {
          id: key,
          runId: plan.runAt,
          runAt: plan.runAt,
          itemCode: row.itemCode,
          itemName: row.itemName,
          unit: row.unit,
          processorId: row.processorId,
          processorName: row.processorName,
          qtyToProcess: row.qty,
          needDate: row.needDate,
          releaseDate: row.releaseDate,
          materials: [],
          sentQty: 0,
          processedQty: 0,
          returnedQty: 0,
          lossQty: 0,
          status: 'rejected',
          notes: reason.trim(),
        },
        user,
      );
      toast.success(isRtl ? 'الأمر مرفوض' : 'Rejected');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الرفض' : 'Could not reject');
    } finally {
      setBusy('');
    }
  };

  const saveTracking = async (record: SubcontractOrderRecord) => {
    const edit = editOf(record);
    const settled = Number((edit.returnedQty + edit.lossQty).toFixed(3));
    if (settled > edit.sentQty) {
      toast.error(isRtl ? 'المرتجع + الفاقد أكبر من الكمية المرسلة' : 'Returned + loss is greater than what was sent');
      return;
    }
    if (edit.processedQty > edit.sentQty) {
      toast.error(isRtl ? 'الكمية المشغّلة أكبر من المرسلة' : 'Processed quantity is greater than what was sent');
      return;
    }
    setBusy(record.id);
    try {
      await saveSubcontractOrder(
        {
          ...record,
          sentQty: edit.sentQty,
          processedQty: edit.processedQty,
          returnedQty: edit.returnedQty,
          lossQty: edit.lossQty,
          materials: (record.materials || []).map((line) => ({
            ...line,
            sentQty: edit.materials[line.code]?.sentQty ?? line.sentQty,
            consumedQty: edit.materials[line.code]?.consumedQty ?? line.consumedQty,
          })),
          status: statusOf(edit.sentQty, edit.returnedQty, edit.lossQty),
        },
        user,
      );
      toast.success(isRtl ? 'اتحفظت الكميات' : 'Quantities saved');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الحفظ' : 'Could not save');
    } finally {
      setBusy('');
    }
  };

  const statusBadge = (status: SubcontractOrderRecord['status']) => {
    switch (status) {
      case 'approved':
        return <Badge tone="blue">{isRtl ? 'معتمد' : 'Approved'}</Badge>;
      case 'sent':
        return <Badge tone="amber">{isRtl ? 'مرسل للغير' : 'Sent out'}</Badge>;
      case 'partially-returned':
        return <Badge tone="amber">{isRtl ? 'مرتجع جزئي' : 'Partly returned'}</Badge>;
      case 'closed':
        return <Badge tone="emerald">{isRtl ? 'مقفول' : 'Closed'}</Badge>;
      case 'rejected':
        return <Badge tone="red">{isRtl ? 'مرفوض' : 'Rejected'}</Badge>;
      default:
        return <Badge tone="zinc">{isRtl ? 'مقترح' : 'Suggested'}</Badge>;
    }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'التشغيل لدى الغير' : 'Subcontracting'}
          subtitle={
            isRtl
              ? 'المواد اللي بتتبعت للمشغّل الخارجي بكمياتها، والمرتجع، والفاقد، والرصيد الباقي بره الشركة — منفصل تمامًا عن مخزون المخازن الداخلية.'
              : 'Materials sent to the outside processor with their quantities, what comes back, the loss, and the balance still held outside the company — kept fully separate from in-house stock.'
          }
        />
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {approval.allowed ? <Info size={13} className="text-blue-500 shrink-0 mt-0.5" /> : <Lock size={13} className="text-amber-500 shrink-0 mt-0.5" />}
          <span>
            {approval.allowed
              ? isRtl
                ? 'الاعتماد بيسجل أمر التشغيل بس. الكميات المرسلة والمستهلكة بتتسجل هنا كمتابعة، ومفيش أي حركة مخزنية أو مالية بتتنفذ من الشاشة دي.'
                : 'Approval records the subcontract order only. Sent and consumed quantities are tracked here; no stock or financial movement is executed from this screen.'
              : isRtl
                ? approval.reasonAr
                : approval.reasonEn}
          </span>
        </div>
      </Card>

      <Card>
        <div className="p-3">
          <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'أوامر تشغيل مقترحة' : 'Suggested subcontract orders'}</p>
        </div>
        {proposals.length === 0 ? (
          <EmptyState
            icon={<Factory size={18} />}
            title={isRtl ? 'مفيش احتياج تشغيل لدى الغير' : 'No subcontracting requirement'}
            hint={
              isRtl
                ? 'مفيش أصناف نوع التوريد بتاعها «تشغيل لدى الغير» عليها نقص في التشغيل ده.'
                : 'No material with procurement type “subcontract” is short in this run.'
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'جهة التشغيل' : 'Processor'}</Th>
                <Th>{isRtl ? 'الإرسال قبل' : 'Send by'}</Th>
                <Th>{isRtl ? 'الاحتياج' : 'Need date'}</Th>
                <Th>{isRtl ? 'مواد هتتبعت' : 'Materials to send'}</Th>
                <Th>{isRtl ? 'إجراء' : 'Action'}</Th>
              </tr>
            </thead>
            <tbody>
              {proposals.map((row) => {
                const key = proposalKey(plan.runAt, row);
                const existing = records.find((record) => record.id === key);
                return (
                  <tr key={key}>
                    <Td className="font-bold">{row.itemCode}</Td>
                    <Td>{row.itemName || '-'}</Td>
                    <Td className="font-bold">{row.qty.toFixed(2)} {row.unit}</Td>
                    <Td>{row.processorName || <Badge tone="red">{isRtl ? 'غير محدد' : 'Missing'}</Badge>}</Td>
                    <Td>{row.releaseDate}</Td>
                    <Td>{row.needDate}</Td>
                    <Td>
                      <div className="text-[10px] text-zinc-600 dark:text-zinc-300 space-y-0.5">
                        {(row.materials || []).slice(0, 6).map((line) => (
                          <div key={line.code}>
                            <span className="font-bold">{line.code}</span> {line.requiredQty.toFixed(2)} {line.unit}
                            {line.availableQty < line.requiredQty && (
                              <span className="text-red-600"> ({isRtl ? 'متاح' : 'avail'} {line.availableQty.toFixed(2)})</span>
                            )}
                          </div>
                        ))}
                        {(row.materials || []).length > 6 && <div>+{(row.materials || []).length - 6}</div>}
                      </div>
                    </Td>
                    <Td>
                      {existing ? (
                        statusBadge(existing.status)
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => approveProposal(row)}
                            disabled={!approval.allowed || busy === key}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-300 text-emerald-700 disabled:opacity-40"
                          >
                            <Check size={11} className="inline" /> {isRtl ? 'اعتماد' : 'Approve'}
                          </button>
                          <button
                            onClick={() => rejectProposal(row)}
                            disabled={!approval.allowed || busy === key}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-200 text-red-600 disabled:opacity-40"
                          >
                            <X size={11} className="inline" />
                          </button>
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {active.length > 0 && (
        <div className="space-y-3">
          <SectionTitle
            title={isRtl ? 'متابعة الكميات والرصيد بره الشركة' : 'Quantity tracking and balance held outside'}
            subtitle={
              isRtl
                ? 'الرصيد بره = المرسل − المرتجع − الفاقد. ونسبة الفاقد = الفاقد ÷ المرسل. الكميات دي متابعة ورقية ومش بتتحرك في مخزون المخازن.'
                : 'Balance outside = sent − returned − loss, and loss % = loss ÷ sent. These figures are tracking only and never move warehouse stock.'
            }
          />
          {active.map((record) => {
            const edit = editOf(record);
            const balance = balanceOutside({ sentQty: edit.sentQty, returnedQty: edit.returnedQty, lossQty: edit.lossQty });
            const lossPercent = edit.sentQty > 0 ? (edit.lossQty / edit.sentQty) * 100 : 0;
            return (
              <Card key={record.id}>
                <div className="p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">
                      {record.itemCode} — {record.itemName || '-'}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      {isRtl
                        ? `${record.processorName || 'بدون جهة تشغيل'} — مطلوب تشغيله ${record.qtyToProcess.toFixed(2)} ${record.unit} — احتياج ${record.needDate}`
                        : `${record.processorName || 'No processor'} — to process ${record.qtyToProcess.toFixed(2)} ${record.unit} — need ${record.needDate}`}
                    </p>
                  </div>
                  {statusBadge(record.status)}
                </div>
                <div className="px-3 pb-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                  <Field label={isRtl ? 'المرسل' : 'Sent'}>
                    <NumberInput value={edit.sentQty} onChange={(value) => patch(record, { sentQty: value })} />
                  </Field>
                  <Field label={isRtl ? 'الكمية المشغّلة' : 'Processed'}>
                    <NumberInput value={edit.processedQty} onChange={(value) => patch(record, { processedQty: value })} />
                  </Field>
                  <Field label={isRtl ? 'المرتجع' : 'Returned'}>
                    <NumberInput value={edit.returnedQty} onChange={(value) => patch(record, { returnedQty: value })} />
                  </Field>
                  <Field label={isRtl ? 'الفاقد' : 'Loss'}>
                    <NumberInput value={edit.lossQty} onChange={(value) => patch(record, { lossQty: value })} />
                  </Field>
                </div>
                <div className="px-3 pb-3 flex flex-wrap items-center gap-3 text-[11px]">
                  <Badge tone={balance > 0 ? 'amber' : 'emerald'}>
                    {isRtl ? `الرصيد بره الشركة: ${balance.toFixed(2)} ${record.unit}` : `Balance outside: ${balance.toFixed(2)} ${record.unit}`}
                  </Badge>
                  <Badge tone={lossPercent > 5 ? 'red' : 'zinc'}>
                    {isRtl ? `نسبة الفاقد: ${lossPercent.toFixed(1)}%` : `Loss: ${lossPercent.toFixed(1)}%`}
                  </Badge>
                  <Button size="sm" variant="outline" disabled={busy === record.id} onClick={() => saveTracking(record)}>
                    {isRtl ? 'حفظ الكميات' : 'Save quantities'}
                  </Button>
                </div>
                {(record.materials || []).length > 0 && (
                  <Table>
                    <thead>
                      <tr>
                        <Th>{isRtl ? 'كود المادة' : 'Material'}</Th>
                        <Th>{isRtl ? 'الاسم' : 'Name'}</Th>
                        <Th>{isRtl ? 'المطلوب' : 'Required'}</Th>
                        <Th>{isRtl ? 'المرسل' : 'Sent'}</Th>
                        <Th>{isRtl ? 'المستهلك' : 'Consumed'}</Th>
                        <Th>{isRtl ? 'الباقي عند الغير' : 'Balance outside'}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {(record.materials || []).map((line) => {
                        const lineEdit = edit.materials[line.code] ?? { sentQty: line.sentQty, consumedQty: line.consumedQty };
                        const lineBalance = Number((lineEdit.sentQty - lineEdit.consumedQty).toFixed(3));
                        return (
                          <tr key={line.code}>
                            <Td className="font-bold">{line.code}</Td>
                            <Td>{line.name || '-'}</Td>
                            <Td>{line.requiredQty.toFixed(2)} {line.unit}</Td>
                            <Td>
                              <NumberInput value={lineEdit.sentQty} onChange={(value) => patchMaterial(record, line.code, { sentQty: value })} />
                            </Td>
                            <Td>
                              <NumberInput value={lineEdit.consumedQty} onChange={(value) => patchMaterial(record, line.code, { consumedQty: value })} />
                            </Td>
                            <Td className={lineBalance > 0 ? 'text-amber-600 font-bold' : ''}>{lineBalance.toFixed(2)}</Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
