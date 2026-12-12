import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, History, PackageCheck, Warehouse } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Field,
  NumberInput,
  SectionTitle,
  StatCard,
  Table,
  Td,
  Th,
} from '../ui';
import { InventoryRecord, IssueRecord, IssueRequestRecord } from '../types';
import { IssueResult } from '../dataService';
import {
  formatQty,
  orderLinesOf,
  planLabel,
  outstandingOf,
  requestProgress,
  shortLinesOf,
  statusLabel,
  statusTone,
  stockFor,
} from '../issueFlow';

interface Props {
  lang: Language;
  user: UserProfile;
  requests: IssueRequestRecord[];
  records: IssueRecord[];
  inventory: InventoryRecord[];
  canIssue: boolean;
  focusId?: string | null;
  onIssue: (args: { request: IssueRequestRecord; lineNo: number; qty: number }) => Promise<IssueResult>;
}

const issueErrorText = (code: string, isRtl: boolean): string => {
  const ar: Record<string, string> = {
    ZERO_QTY: 'اكتب كمية أكبر من صفر.',
    NO_STOCK: 'مفيش رصيد متاح للمادة دي في أي مخزن، فمينفعش تصرف. العجز ظاهر على الطلب ومحتاج توريد.',
    ALREADY_COMPLETE: 'السطر ده اتصرف بالكامل خلاص.',
    LINE_NOT_FOUND: 'السطر مش موجود في الطلب.',
    LINE_MISSING: 'السطر اتغير من حد تاني، حدّث الصفحة.',
    REQUEST_MISSING: 'طلب الصرف اتشال أو اتغير، حدّث الصفحة.',
  };
  const en: Record<string, string> = {
    ZERO_QTY: 'Enter a quantity above zero.',
    NO_STOCK: 'There is no available stock for this material in any warehouse, so nothing can be issued. The shortage stays on the request until it is supplied.',
    ALREADY_COMPLETE: 'This line is already fully issued.',
    LINE_NOT_FOUND: 'That line is not on the request.',
    LINE_MISSING: 'Someone changed the request. Refresh the page.',
    REQUEST_MISSING: 'The issue request was removed or changed. Refresh the page.',
  };
  return (isRtl ? ar[code] : en[code]) || code;
};

const sortForWarehouse = (rows: IssueRequestRecord[]): IssueRequestRecord[] => {
  const rank = (status: string) => (status === 'partial' ? 0 : status === 'open' ? 1 : status === 'completed' ? 2 : 3);
  return [...rows].sort(
    (a, b) => rank(a.status) - rank(b.status) || String(a.requiredDate || '').localeCompare(String(b.requiredDate || '')),
  );
};

export default function WarehouseIssueView({
  lang,
  user,
  requests,
  records,
  inventory,
  canIssue,
  focusId,
  onIssue,
}: Props) {
  const isRtl = lang === 'ar';
  const ordered = useMemo(() => sortForWarehouse(requests), [requests]);
  const [selectedId, setSelectedId] = useState<string | null>(focusId || null);
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    if (focusId) setSelectedId(focusId);
  }, [focusId]);

  useEffect(() => {
    if (selectedId && ordered.some((request) => request.id === selectedId)) return;
    setSelectedId(ordered[0]?.id ?? null);
  }, [ordered, selectedId]);

  const selected = ordered.find((request) => request.id === selectedId) || null;
  const selectedOrderLines = selected ? orderLinesOf(selected) : [];
  const selectedIssues = selected ? records.filter((record) => record.requestId === selected.id) : [];
  const selectedShort = selected ? shortLinesOf(selected.lines || [], inventory) : [];
  const progress = selected ? requestProgress(selected.lines || []) : { total: 0, done: 0, percent: 0 };

  const openCount = requests.filter((request) => request.status === 'open' || request.status === 'partial').length;
  const readyCount = requests.filter((request) => {
    if (request.status === 'completed' || request.status === 'cancelled') return false;
    return (request.lines || []).every((line) => outstandingOf(line) <= 0 || stockFor(inventory, line.materialCode) >= outstandingOf(line));
  }).length;

  const draftFor = (request: IssueRequestRecord, lineNo: number): number => {
    const key = `${request.id}|${lineNo}`;
    if (drafts[key] !== undefined) return drafts[key];
    const line = (request.lines || []).find((entry) => entry.lineNo === lineNo);
    if (!line) return 0;
    return Math.min(outstandingOf(line), stockFor(inventory, line.materialCode));
  };

  const setDraft = (request: IssueRequestRecord, lineNo: number, value: number) => {
    setDrafts((current) => ({ ...current, [`${request.id}|${lineNo}`]: value }));
  };

  const issue = async (request: IssueRequestRecord, lineNo: number, qty: number) => {
    if (!canIssue) {
      toast.error(isRtl ? 'معندكش صلاحية الصرف من المخزن' : 'You do not have permission to issue stock');
      return;
    }
    setBusy(lineNo);
    try {
      const result = await onIssue({ request, lineNo, qty });
      const line = (request.lines || []).find((entry) => entry.lineNo === lineNo);
      const name = line ? `${line.materialCode} ${line.materialName || ''}`.trim() : '';
      if (result.partial) {
        toast.warning(
          isRtl
            ? `تم صرف ${formatQty(result.issuedQty)} من ${name} بالمتاح. الباقي ${formatQty(result.outstandingAfter)} لسه مستحق على الطلب (عجز).`
            : `Issued ${formatQty(result.issuedQty)} of ${name} from what was available. ${formatQty(result.outstandingAfter)} is still outstanding (shortfall).`,
        );
      } else if (result.cappedByOutstanding) {
        toast.success(
          isRtl
            ? `تم صرف ${formatQty(result.issuedQty)} من ${name} وده كل المتبقي على السطر.`
            : `Issued ${formatQty(result.issuedQty)} of ${name}, which clears the line.`,
        );
      } else {
        toast.success(
          isRtl
            ? `تم صرف ${formatQty(result.issuedQty)} من ${name}. المتبقي على السطر ${formatQty(result.outstandingAfter)}.`
            : `Issued ${formatQty(result.issuedQty)} of ${name}. ${formatQty(result.outstandingAfter)} still outstanding.`,
        );
      }
      setDrafts((current) => {
        const next = { ...current };
        delete next[`${request.id}|${lineNo}`];
        return next;
      });
    } catch (error: any) {
      toast.error(issueErrorText(String(error?.message || ''), isRtl));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <Banner tone="info">
        {isRtl
          ? 'شاشة المخزن: بتشوف كل مادة مطلوبة، المصروف منها، والمتبقي. بتصرف مادة مادة، وكل صرف بيتسجل والرصيد بينزل. لو المخزون أقل من المطلوب، الصرف بيتم بالمتاح والباقي يفضل مستحق ومكتوب كعجز، والرصيد عمره ما بينزل تحت الصفر.'
          : 'The warehouse screen: every required material, what has been issued, and what is still outstanding. Issue material by material; each issue is recorded and the stock goes down. If stock is short, the issue goes as far as the stock allows, the rest stays outstanding and shows as a shortfall, and the balance never goes below zero.'}
      </Banner>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={isRtl ? 'طلبات مفتوحة' : 'Open requests'} value={String(openCount)} tone="amber" />
        <StatCard label={isRtl ? 'طلبات متغطية بالمخزون' : 'Covered by stock'} value={String(readyCount)} tone="emerald" />
        <StatCard label={isRtl ? 'عمليات صرف مسجلة' : 'Issues recorded'} value={String(records.length)} tone="blue" />
        <StatCard label={isRtl ? 'طلبات مكتملة' : 'Completed'} value={String(requests.filter((request) => request.status === 'completed').length)} />
      </div>

      {requests.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            icon={<Warehouse size={18} />}
            title={isRtl ? 'مفيش طلبات صرف' : 'No issue requests'}
            hint={isRtl ? 'لما المبيعات تعمل أمر بيع، طلب الصرف بيظهر هنا تلقائي.' : 'When sales enters a sales order, its issue request appears here automatically.'}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card className="p-3 xl:col-span-1">
            <SectionTitle title={isRtl ? 'الطلبات' : 'Requests'} subtitle={isRtl ? 'المفتوح والجزئي فوق' : 'Open and partly issued first'} />
            <div className="space-y-2 mt-2 max-h-[520px] overflow-auto">
              {ordered.map((request) => {
                const requestProgressValue = requestProgress(request.lines || []);
                const short = shortLinesOf(request.lines || [], inventory).length;
                const active = request.id === selectedId;
                return (
                  <button
                    key={request.id}
                    onClick={() => setSelectedId(request.id)}
                    className={`w-full text-start p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-500/10'
                        : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold">{request.requestNo}</span>
                      <Badge tone={statusTone(request.status)}>{statusLabel(request.status, isRtl)}</Badge>
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1">
                      {(() => {
                        const lines = orderLinesOf(request);
                        const first = lines[0];
                        const label = lines.length > 1
                          ? `${first?.productName || first?.productCode} + ${lines.length - 1} ${isRtl ? 'صنف' : 'more'}`
                          : `${first?.productName || first?.productCode}`;
                        return `${label} · ${formatQty(request.qty)} ${request.unit}`;
                      })()}
                    </div>
                    <div className="text-[10px] text-zinc-500 mt-0.5">
                      {request.customer || '—'} · {request.requiredDate || '—'}
                    </div>
                    <div className="text-[10px] mt-0.5">
                      <span className="text-zinc-500">{request.plan ? (isRtl ? 'مخطط: ' : 'Planned: ') : ''}</span>
                      <span className={request.plan ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'text-amber-600'}>
                        {planLabel(request.plan, isRtl)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="h-1.5 flex-1 bg-zinc-200 dark:bg-zinc-700 rounded-full">
                        <div className="h-1.5 bg-emerald-600 rounded-full" style={{ width: `${requestProgressValue.percent}%` }} />
                      </div>
                      <span className="text-[10px] font-bold text-zinc-500">
                        {requestProgressValue.done}/{requestProgressValue.total}
                      </span>
                    </div>
                    {short > 0 && (
                      <div className="text-[10px] text-red-600 font-bold mt-1">
                        {isRtl ? `${short} مواد ناقصة في المخزن` : `${short} materials short`}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="xl:col-span-2 space-y-4">
            {selected && (
              <>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        {selectedOrderLines.length > 1
                          ? `${isRtl ? 'أمر بيع' : 'Sales order'} · ${selectedOrderLines.length} ${isRtl ? 'أصناف' : 'products'}`
                          : `${selectedOrderLines[0]?.productName || selectedOrderLines[0]?.productCode} · ${formatQty(selectedOrderLines[0]?.qty || 0)} ${selectedOrderLines[0]?.unit || ''}`}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        {isRtl ? 'طلب صرف' : 'Issue request'} <span className="font-mono">{selected.requestNo}</span>
                        {selected.salesOrderNo ? (
                          <>
                            {' · '}
                            {isRtl ? 'أمر بيع' : 'Sales order'} <span className="font-mono">{selected.salesOrderNo}</span>
                          </>
                        ) : null}
                        {selected.customer ? ` · ${selected.customer}` : ''}
                        {selected.requiredDate ? ` · ${selected.requiredDate}` : ''}
                        {selected.plan ? ` · ${isRtl ? 'مخطط' : 'planned'}: ${planLabel(selected.plan, isRtl)}` : ''}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {selectedOrderLines.map((line) => (
                          <span key={line.lineNo} className="text-[10px] px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-200">
                            <span className="font-mono">{line.productCode}</span> · {formatQty(line.qty)} {line.unit}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(selected.status)}>{statusLabel(selected.status, isRtl)}</Badge>
                      <Badge tone="zinc">
                        {progress.done}/{progress.total} {isRtl ? 'سطر' : 'lines'}
                      </Badge>
                    </div>
                  </div>

                  {selectedShort.length > 0 && (
                    <div className="mt-3">
                      <Banner tone="warning">
                        {isRtl
                          ? `${selectedShort.length} مواد مش كفاية في المخزن. الصرف هيمشي بالمتاح، والباقي يفضل مستحق على الطلب ويظهر كعجز لحد ما يتورّد. مفيش رصيد بينزل تحت الصفر.`
                          : `${selectedShort.length} materials do not have enough stock. The issue goes as far as the stock allows and the rest stays outstanding as a shortfall until it is supplied. No balance goes below zero.`}
                      </Banner>
                    </div>
                  )}

                  <Table className="[&>table]:min-w-[980px] mt-3">
                    <thead>
                      <tr>
                        <Th>#</Th>
                        <Th>{isRtl ? 'كود المادة' : 'Material'}</Th>
                        <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                        <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                        <Th>{isRtl ? 'المطلوب' : 'Required'}</Th>
                        <Th>{isRtl ? 'المصروف' : 'Issued'}</Th>
                        <Th>{isRtl ? 'المتبقي' : 'Outstanding'}</Th>
                        <Th>{isRtl ? 'المتاح' : 'Available'}</Th>
                        <Th>{isRtl ? 'كمية الصرف' : 'Issue qty'}</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {(selected.lines || []).map((line) => {
                        const outstanding = outstandingOf(line);
                        const available = stockFor(inventory, line.materialCode);
                        const done = outstanding <= 0;
                        const noStock = !done && available <= 0;
                        const short = !done && available < outstanding;
                        return (
                          <tr key={line.lineNo} className={noStock ? 'bg-red-50/60 dark:bg-red-500/10' : short ? 'bg-amber-50/60 dark:bg-amber-500/10' : undefined}>
                            <Td>{line.lineNo}</Td>
                            <Td className="font-mono text-[11px]">{line.materialCode}</Td>
                            <Td>
                              {line.materialName}
                              {line.contributions && line.contributions.length > 1 && (
                                <div className="text-[9px] text-zinc-500 mt-0.5">
                                  {isRtl ? 'من: ' : 'From: '}
                                  {line.contributions.map((part) => `${part.productCode} (${formatQty(part.qty)})`).join(' + ')}
                                </div>
                              )}
                            </Td>
                            <Td>{line.unit}</Td>
                            <Td className="font-bold">{formatQty(line.requiredQty)}</Td>
                            <Td className={line.issuedQty > 0 ? 'text-emerald-700 font-bold' : ''}>{formatQty(line.issuedQty)}</Td>
                            <Td className={done ? 'text-emerald-700 font-bold' : 'font-bold'}>{formatQty(outstanding)}</Td>
                            <Td>
                              {formatQty(available)}
                              {noStock && (
                                <div className="text-[9px] text-red-600 font-bold flex items-center gap-1 mt-0.5">
                                  <AlertTriangle size={9} /> {isRtl ? 'مفيش رصيد' : 'No stock'}
                                </div>
                              )}
                            </Td>
                            <Td>
                              {done ? (
                                <Badge tone="emerald">
                                  <PackageCheck size={11} /> {isRtl ? 'مكتمل' : 'Done'}
                                </Badge>
                              ) : (
                                <div className="w-24">
                                  <NumberInput
                                    value={draftFor(selected, line.lineNo)}
                                    onChange={(value) => setDraft(selected, line.lineNo, value)}
                                    min={0}
                                    step={1}
                                    disabled={!canIssue || noStock}
                                  />
                                </div>
                              )}
                            </Td>
                            <Td>
                              {!done && (
                                <Button
                                  size="sm"
                                  onClick={() => issue(selected, line.lineNo, draftFor(selected, line.lineNo))}
                                  disabled={!canIssue || noStock || busy === line.lineNo}
                                  title={noStock ? (isRtl ? 'مفيش رصيد متاح للصرف' : 'No available stock to issue') : undefined}
                                >
                                  {busy === line.lineNo ? (isRtl ? '...' : '...') : isRtl ? 'صرف' : 'Issue'}
                                </Button>
                              )}
                            </Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                  {!canIssue && (
                    <p className="text-[10px] text-amber-600 mt-2">
                      {isRtl ? 'معندكش صلاحية الصرف. تقدر تشوف الطلب والمتبقي بس.' : 'You cannot issue stock. You can view the request and what is outstanding.'}
                    </p>
                  )}
                </Card>

                <Card className="p-4">
                  <SectionTitle
                    title={isRtl ? 'سجل الصرف على الطلب' : 'Issues recorded for this request'}
                    subtitle={isRtl ? 'كل صرف بيتسجل بوقته وبالمخزن اللي اتصرف منه وباسم اللي صرف.' : 'Every issue is stamped with its time, the warehouse it came from and who issued it.'}
                  />
                  {selectedIssues.length === 0 ? (
                    <EmptyState
                      icon={<History size={16} />}
                      title={isRtl ? 'مفيش صرف على الطلب ده بعد' : 'Nothing issued on this request yet'}
                      hint={isRtl ? 'أول ما تصرف مادة، السطر بيظهر هنا.' : 'The first issue you record appears here.'}
                    />
                  ) : (
                    <Table className="[&>table]:min-w-[760px]">
                      <thead>
                        <tr>
                          <Th>{isRtl ? 'الوقت' : 'Time'}</Th>
                          <Th>{isRtl ? 'المادة' : 'Material'}</Th>
                          <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                          <Th>{isRtl ? 'المخزن' : 'Warehouse'}</Th>
                          <Th>{isRtl ? 'المتبقي بعدها' : 'Outstanding after'}</Th>
                          <Th>{isRtl ? 'بواسطة' : 'By'}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedIssues.map((record) => (
                          <tr key={record.id}>
                            <Td className="text-[10px]">{record.issuedAt ? new Date(record.issuedAt).toLocaleString(isRtl ? 'ar-EG' : 'en-GB') : '—'}</Td>
                            <Td>
                              <span className="font-mono text-[11px]">{record.materialCode}</span>
                              {record.materialName ? ` — ${record.materialName}` : ''}
                            </Td>
                            <Td className="font-bold">
                              {formatQty(record.qty)} {record.unit}
                              {record.partial && (
                                <Badge tone="amber" className="ms-1">
                                  {isRtl ? 'جزئي' : 'Partial'}
                                </Badge>
                              )}
                            </Td>
                            <Td>{record.warehouse}</Td>
                            <Td>{formatQty(record.outstandingAfter)}</Td>
                            <Td>{record.issuedBy || user?.displayName || '—'}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
