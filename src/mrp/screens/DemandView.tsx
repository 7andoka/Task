import React, { useMemo, useState } from 'react';
import { Plus, Upload, Download, Trash2, RefreshCw, PlayCircle, FileSpreadsheet, ShoppingCart, Factory, CalendarClock, AlertTriangle } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import { DEMAND_TYPES, PRIORITIES } from '../constants';
import { DemandLine, MaterialRecord, RequirementsResponse } from '../types';
import { SalesOrderCandidate, cell, exportRowsToExcel, fetchSalesOrderCandidates, numberOf, readSpreadsheetFile, downloadTemplate } from '../dataService';
import { ImportReportLike, mapDemandRows } from '../importUtils';
import ImportReportModal from './ImportReportModal';
import { issueText, requirementsOnServer } from '../engineClient';
import { Badge, Banner, Button, Card, EmptyState, Field, Modal, NumberInput, Pagination, SearchInput, Select, StatCard, Table, Td, TextInput, Th } from '../ui';

interface Props {
  lang: Language;
  materials: MaterialRecord[];
  demand: DemandLine[];
  canEdit: boolean;
  onSave: (line: DemandLine) => Promise<void>;
  onSaveMany: (lines: DemandLine[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const PAGE_SIZE = 25;
const DEMAND_IMPORT_COLUMNS = ['نوع الطلب', 'كود الصنف', 'اسم الصنف', 'الكمية', 'الوحدة', 'تاريخ الاحتياج', 'MTS/MTO', 'الأولوية', 'المرجع'];

const todayIso = () => new Date().toISOString().slice(0, 10);

const blankDemand = (): DemandLine => ({
  id: '',
  type: 'ProductionPlan',
  segment: 'MTS',
  itemCode: '',
  itemName: '',
  qty: 0,
  unit: 'كجم',
  requiredDate: todayIso(),
  priority: 'Normal',
  reference: '',
  customer: '',
  status: 'open',
  source: 'manual',
});

export default function DemandView({ lang, materials, demand, canEdit, onSave, onSaveMany, onDelete }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DemandLine | null>(null);
  const [saving, setSaving] = useState(false);
  const [salesCandidates, setSalesCandidates] = useState<SalesOrderCandidate[] | null>(null);
  const [salesLoading, setSalesLoading] = useState(false);
  const [salesSelected, setSalesSelected] = useState<Set<string>>(new Set());
  const [importRows, setImportRows] = useState<DemandLine[] | null>(null);
  const [importReport, setImportReport] = useState<ImportReportLike | null>(null);
  const [requirements, setRequirements] = useState<RequirementsResponse | null>(null);
  const [running, setRunning] = useState(false);

  const materialByCode = useMemo(() => new Map(materials.map((material) => [material.code, material])), [materials]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return demand.filter((line) => {
      if (typeFilter && line.type !== typeFilter) return false;
      if (segmentFilter && line.segment !== segmentFilter) return false;
      if (!term) return true;
      return `${line.itemCode} ${line.itemName || ''} ${line.reference || ''} ${line.customer || ''}`.toLowerCase().includes(term);
    });
  }, [demand, search, typeFilter, segmentFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const stats = useMemo(() => {
    const byType = DEMAND_TYPES.map((type) => ({ ...type, count: demand.filter((line) => line.type === type.value).length }));
    return {
      total: demand.length,
      mts: demand.filter((line) => line.segment === 'MTS').length,
      mto: demand.filter((line) => line.segment === 'MTO').length,
      productionPlan: byType.find((type) => type.value === 'ProductionPlan')?.count || 0,
      salesOrders: byType.find((type) => type.value === 'SalesOrder')?.count || 0,
    };
  }, [demand]);

  const handleSave = async () => {
    if (!editing) return;
    if (!editing.itemCode.trim() || editing.qty <= 0 || !editing.requiredDate) {
      toast.error(isRtl ? 'كود الصنف والكمية وتاريخ الاحتياج مطلوبين' : 'Item code, quantity and required date are required');
      return;
    }
    setSaving(true);
    try {
      const material = materialByCode.get(editing.itemCode.trim());
      await onSave({ ...editing, itemName: editing.itemName || material?.name || '' });
      toast.success(isRtl ? 'تم حفظ سطر الطلب' : 'Demand line saved');
      setEditing(null);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر الحفظ' : 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const loadSalesOrders = async () => {
    setSalesLoading(true);
    try {
      const rows = await fetchSalesOrderCandidates();
      if (rows.length === 0) {
        toast.error(isRtl ? 'الشيت رجع فاضي' : 'The sheet returned no rows');
        return;
      }
      setSalesCandidates(rows);
      setSalesSelected(new Set(rows.filter((row) => row.isOpen).map((row) => row.id)));
    } catch (error: any) {
      console.error(error);
      toast.error(
        isRtl
          ? 'تعذر قراءة شيت أوامر البيع. اتأكد إن الرابط منشور للعامة من إعدادات شاشة أوامر البيع.'
          : 'Could not read the sales sheet. Make sure the link is published from the Sales Orders settings.',
      );
    } finally {
      setSalesLoading(false);
    }
  };

  const importSalesOrders = async () => {
    if (!salesCandidates) return;
    const chosen = salesCandidates.filter((row) => salesSelected.has(row.id));
    if (chosen.length === 0) {
      toast.error(isRtl ? 'اختار سطر واحد على الأقل' : 'Select at least one row');
      return;
    }
    setSaving(true);
    try {
      const lines: DemandLine[] = chosen.map((row) => ({
        id: `so_${row.id}`,
        type: 'SalesOrder',
        segment: 'MTS',
        itemCode: row.itemCode,
        itemName: row.itemName,
        qty: row.qtyKg,
        unit: row.unit || 'كجم',
        requiredDate: todayIso(),
        priority: 'Normal',
        reference: row.salesOrder || row.id,
        customer: row.customer,
        status: 'open',
        source: 'sales_sheet',
      }));
      await onSaveMany(lines);
      toast.success(isRtl ? `تم استيراد ${lines.length} طلب` : `${lines.length} orders imported`);
      setSalesCandidates(null);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'فشل الاستيراد' : 'Import failed'));
    } finally {
      setSaving(false);
    }
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    try {
      const rawRows = await readSpreadsheetFile(file);
      if (rawRows.length === 0) {
        toast.error(isRtl ? 'الملف فاضي أو مفيهوش صفوف مقروءة' : 'The file is empty or has no readable rows');
        return;
      }
      const result = mapDemandRows(rawRows, materials, { isRtl });
      setImportReport(result);
      if (result.rows.length === 0) {
        toast.error(isRtl ? 'مفيش صف اتقبل — شوف تفاصيل الرفض' : 'No row was accepted — see the rejection details');
        return;
      }
      setImportRows(result.rows);
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر قراءة الملف' : 'Could not read the file');
    }
  };

  const confirmImport = async () => {
    if (!importRows) return;
    setSaving(true);
    try {
      await onSaveMany(importRows);
      toast.success(isRtl ? `تم استيراد ${importRows.length} سطر` : `${importRows.length} lines imported`);
      setImportRows(null);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'فشل الاستيراد' : 'Import failed'));
    } finally {
      setSaving(false);
    }
  };

  const runRequirements = async () => {
    if (demand.length === 0) {
      toast.error(isRtl ? 'مفيش طلب محفوظ بعد' : 'No demand saved yet');
      return;
    }
    setRunning(true);
    try {
      const result = await requirementsOnServer({ items: materials, boms: [], demandLines: demand }, isRtl);
      setRequirements(result);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر الحساب' : 'Calculation failed'));
    } finally {
      setRunning(false);
    }
  };

  const exportDemand = () => {
    if (filtered.length === 0) {
      toast.error(isRtl ? 'مفيش بيانات للتصدير' : 'Nothing to export');
      return;
    }
    exportRowsToExcel(
      filtered.map((line) => ({
        'نوع الطلب': DEMAND_TYPES.find((type) => type.value === line.type)?.ar || line.type,
        'كود الصنف': line.itemCode,
        'اسم الصنف': line.itemName || '',
        'الكمية': line.qty,
        'الوحدة': line.unit || '',
        'تاريخ الاحتياج': line.requiredDate,
        'MTS/MTO': line.segment,
        'الأولوية': line.priority || '',
        'المرجع': line.reference || '',
        'العميل': line.customer || '',
      })),
      `mrp-demand-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Demand',
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={isRtl ? 'سطور الطلب' : 'Demand lines'} value={String(stats.total)} />
        <StatCard label={isRtl ? 'من أوامر البيع' : 'From sales orders'} value={String(stats.salesOrders)} tone="blue" />
        <StatCard label={isRtl ? 'من خطة الإنتاج' : 'From production plan'} value={String(stats.productionPlan)} tone="amber" />
        <StatCard label={isRtl ? 'MTS / MTO' : 'MTS / MTO'} value={`${stats.mts} / ${stats.mto}`} tone="emerald" hint={isRtl ? 'مفصولين في كل الحسابات' : 'Kept separate in every calculation'} />
      </div>

      <Card>
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-56">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={isRtl ? 'بحث بالصنف أو المرجع…' : 'Search item or reference…'} />
          </div>
          <Select
            value={typeFilter}
            onChange={(value) => { setTypeFilter(value); setPage(1); }}
            placeholder={isRtl ? 'كل أنواع الطلب' : 'All demand types'}
            options={DEMAND_TYPES.map((type) => ({ value: type.value, label: isRtl ? type.ar : type.en }))}
            className="w-auto"
          />
          <Select
            value={segmentFilter}
            onChange={(value) => { setSegmentFilter(value); setPage(1); }}
            placeholder={isRtl ? 'MTS + MTO' : 'MTS + MTO'}
            options={[
              { value: 'MTS', label: 'MTS' },
              { value: 'MTO', label: 'MTO' },
            ]}
            className="w-auto"
          />
          <div className="flex items-center gap-1.5 ms-auto flex-wrap">
            <Button variant="outline" size="sm" onClick={loadSalesOrders} disabled={salesLoading}>
              <ShoppingCart size={13} className={salesLoading ? 'animate-pulse' : ''} />
              {isRtl ? 'من أوامر البيع' : 'From sales orders'}
            </Button>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
              <Upload size={13} />
              {isRtl ? 'استيراد Excel' : 'Import Excel'}
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => handleFile(event.target.files?.[0] ?? null)} disabled={!canEdit} />
            </label>
            <Button variant="outline" size="sm" onClick={exportDemand}>
              <Download size={13} /> {isRtl ? 'تصدير' : 'Export'}
            </Button>
            <Button size="sm" onClick={() => (canEdit ? setEditing(blankDemand()) : toast.error(isRtl ? 'عرض فقط' : 'Read only'))}>
              <Plus size={13} /> {isRtl ? 'احتياج يدوي' : 'Manual demand'}
            </Button>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            icon={<CalendarClock size={18} />}
            title={isRtl ? 'مفيش طلب مسجل' : 'No demand recorded'}
            hint={
              isRtl
                ? 'الطلب بييجي من تلات مصادر: أوامر البيع من الشيت اللي التطبيق بيقرأه، خطة الإنتاج اللي بتدخلها أو تستوردها، أو احتياج يدوي/توقعات. مفيش بيانات تجريبية هنا — كل سطر لازم يكون طلب حقيقي.'
                : 'Demand comes from three places: sales orders from the sheet the app already reads, a production plan you enter or import, or manual demand and forecasts. Nothing is seeded — every line is a real requirement.'
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{isRtl ? 'النوع' : 'Type'}</Th>
                  <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                  <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                  <Th>{isRtl ? 'تاريخ الاحتياج' : 'Required date'}</Th>
                  <Th>MTS/MTO</Th>
                  <Th>{isRtl ? 'الأولوية' : 'Priority'}</Th>
                  <Th>{isRtl ? 'المرجع' : 'Reference'}</Th>
                  <Th>{isRtl ? 'المصدر' : 'Source'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((line) => (
                  <tr key={line.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40">
                    <Td>
                      <Badge tone="blue">{DEMAND_TYPES.find((type) => type.value === line.type)?.[isRtl ? 'ar' : 'en'] || line.type}</Badge>
                    </Td>
                    <Td>
                      <div className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{line.itemCode}</div>
                      <div className="text-[10px] text-zinc-500">{line.itemName || materialByCode.get(line.itemCode)?.name || ''}</div>
                    </Td>
                    <Td className="font-bold">{line.qty.toLocaleString()} {line.unit}</Td>
                    <Td>{line.requiredDate}</Td>
                    <Td><Badge tone={line.segment === 'MTO' ? 'amber' : 'zinc'}>{line.segment}</Badge></Td>
                    <Td>{line.priority || '—'}</Td>
                    <Td className="text-[10px] text-zinc-500">{line.reference || '—'}</Td>
                    <Td className="text-[10px] text-zinc-400">{line.source || '—'}</Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <button onClick={() => canEdit && setEditing({ ...line })} className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-600 cursor-pointer">
                          <RefreshCw size={12} />
                        </button>
                        <button
                          onClick={async () => {
                            if (!canEdit) return;
                            if (!window.confirm(isRtl ? 'حذف سطر الطلب؟' : 'Delete this demand line?')) return;
                            await onDelete(line.id);
                          }}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={currentPage} pageCount={pageCount} total={filtered.length} onChange={setPage} isRtl={isRtl} />
          </>
        )}
      </Card>

      <Card>
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Factory size={14} className="text-emerald-600" />
              {isRtl ? 'تفجير الطلب إلى احتياجات مواد' : 'Explode demand into material requirements'}
            </span>
            <p className="text-[10px] text-zinc-500 mt-0.5">
              {isRtl ? 'الحساب بيتم على السيرفر، والمخزون مش داخل فيه لسه (ده المرحلة الثانية).' : 'Computed on the server. Stock netting comes in stage 2.'}
            </p>
          </div>
          <Button size="sm" onClick={runRequirements} disabled={running}>
            <PlayCircle size={13} /> {running ? (isRtl ? 'جاري الحساب…' : 'Calculating…') : isRtl ? 'احسب الاحتياجات' : 'Calculate'}
          </Button>
        </div>

        {!requirements ? (
          <p className="p-3 text-[11px] text-zinc-500">
            {isRtl
              ? 'اضغط «احسب الاحتياجات» عشان تشوف إجمالي كل مادة مطلوبة من كل سطور الطلب، مفصّل على MTS و MTO، مع الاستثناءات اللي لازم تتحل قبل التخطيط.'
              : 'Press Calculate to see the total requirement per material across all demand lines, split by MTS and MTO, with the exceptions that must be resolved before planning.'}
          </p>
        ) : (
          <div className="p-3 space-y-3">
            {requirements.totals.length === 0 ? (
              <Banner tone="warning">{isRtl ? 'مفيش احتياجات اتطلبت — راجع سطور الطلب وقوائم المكونات.' : 'No requirements produced — check demand lines and BOMs.'}</Banner>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{isRtl ? 'المستوى' : 'Level'}</Th>
                    <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                    <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                    <Th>{isRtl ? 'إجمالي الاحتياج' : 'Gross requirement'}</Th>
                    <Th>MTS</Th>
                    <Th>MTO</Th>
                    <Th>{isRtl ? 'التوريد' : 'Procurement'}</Th>
                  </tr>
                </thead>
                <tbody>
                  {requirements.totals.map((total) => (
                    <tr key={total.itemCode}>
                      <Td><Badge tone={total.level === 1 ? 'emerald' : 'zinc'}>{total.level}</Badge></Td>
                      <Td className="font-mono font-bold">{total.itemCode}</Td>
                      <Td>{total.name || materialByCode.get(total.itemCode)?.name || '—'}</Td>
                      <Td className="font-black text-zinc-900 dark:text-zinc-100">{total.qty.toLocaleString()} {total.unit}</Td>
                      <Td>{total.mts.toLocaleString()}</Td>
                      <Td>{total.mto.toLocaleString()}</Td>
                      <Td>{total.procurementType || '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}

            {requirements.exceptions.length > 0 && (
              <Banner tone={requirements.exceptions.some((issue) => issue.severity === 'error') ? 'error' : 'warning'}>
                {requirements.exceptions.slice(0, 20).map((issue, index) => (
                  <div key={index} className="flex items-start gap-1.5">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                    <span>
                      {issueText(issue.code, isRtl)} — {issue.itemCode}
                      {issue.detail ? ` (${issue.detail})` : ''}
                    </span>
                  </div>
                ))}
                {requirements.exceptions.length > 20 && <div>… {requirements.exceptions.length - 20} {isRtl ? 'استثناء آخر' : 'more'}</div>}
              </Banner>
            )}
          </div>
        )}
      </Card>

      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          title={editing.id ? (isRtl ? 'تعديل سطر طلب' : 'Edit demand line') : isRtl ? 'احتياج جديد' : 'New demand line'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditing(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={handleSave} disabled={saving}>{saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'حفظ' : 'Save'}</Button>
            </>
          }
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={isRtl ? 'نوع الطلب' : 'Demand type'}>
              <Select
                value={editing.type}
                onChange={(value) => setEditing({ ...editing, type: value as DemandLine['type'] })}
                options={DEMAND_TYPES.map((type) => ({ value: type.value, label: isRtl ? type.ar : type.en }))}
              />
            </Field>
            <Field label="MTS / MTO" hint={isRtl ? 'MTO بيتفصل عن مخزون المخزن' : 'MTO stays separate from stock'}>
              <Select
                value={editing.segment}
                onChange={(value) => setEditing({ ...editing, segment: value as DemandLine['segment'] })}
                options={[
                  { value: 'MTS', label: 'MTS — إنتاج للمخزون' },
                  { value: 'MTO', label: 'MTO — إنتاج لطلب عميل' },
                ]}
              />
            </Field>
            <Field label={isRtl ? 'كود الصنف' : 'Item code'} required>
              <TextInput
                value={editing.itemCode}
                onChange={(value) => setEditing({ ...editing, itemCode: value, itemName: materialByCode.get(value)?.name || editing.itemName })}
                list="mrp-demand-material-codes"
              />
            </Field>
            <Field label={isRtl ? 'اسم الصنف' : 'Item name'}>
              <TextInput value={editing.itemName || ''} onChange={(value) => setEditing({ ...editing, itemName: value })} />
            </Field>
            <Field label={isRtl ? 'الكمية' : 'Quantity'} required>
              <NumberInput value={editing.qty} onChange={(value) => setEditing({ ...editing, qty: value })} step={0.001} />
            </Field>
            <Field label={isRtl ? 'الوحدة' : 'Unit'}>
              <TextInput value={editing.unit || ''} onChange={(value) => setEditing({ ...editing, unit: value })} />
            </Field>
            <Field label={isRtl ? 'تاريخ الاحتياج' : 'Required date'} required>
              <TextInput type="date" value={editing.requiredDate} onChange={(value) => setEditing({ ...editing, requiredDate: value })} />
            </Field>
            <Field label={isRtl ? 'الأولوية' : 'Priority'}>
              <Select value={editing.priority || 'Normal'} onChange={(value) => setEditing({ ...editing, priority: value })} options={PRIORITIES.map((priority) => ({ value: priority.value, label: isRtl ? priority.ar : priority.en }))} />
            </Field>
            <Field label={isRtl ? 'المرجع' : 'Reference'} hint={isRtl ? 'رقم أمر البيع أو خطة الإنتاج' : 'Sales order or plan reference'}>
              <TextInput value={editing.reference || ''} onChange={(value) => setEditing({ ...editing, reference: value })} />
            </Field>
            <Field label={isRtl ? 'العميل' : 'Customer'}>
              <TextInput value={editing.customer || ''} onChange={(value) => setEditing({ ...editing, customer: value })} />
            </Field>
          </div>
          <datalist id="mrp-demand-material-codes">
            {materials.map((material) => (
              <option key={material.code} value={material.code} />
            ))}
          </datalist>
        </Modal>
      )}

      {salesCandidates && (
        <Modal
          open
          wide
          onClose={() => setSalesCandidates(null)}
          title={isRtl ? 'أوامر البيع من الشيت' : 'Sales orders from the sheet'}
          subtitle={isRtl ? 'دي السطور الحقيقية اللي التطبيق بيقرأها من شيت أوامر البيع. المحدد افتراضيًا هو غير المكتمل.' : 'Real rows read from the sales sheet. Rows that are not closed are pre-selected.'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setSalesCandidates(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={importSalesOrders} disabled={saving || salesSelected.size === 0}>
                {saving ? (isRtl ? 'جاري الاستيراد…' : 'Importing…') : isRtl ? `استيراد ${salesSelected.size}` : `Import ${salesSelected.size}`}
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            <Banner tone="info">
              {isRtl
                ? 'سطر الطلب بيتحول بكمية الكيلو وتاريخ الاحتياج النهارده. عدّل التاريخ بعد الاستيراد لو الطلب له تاريخ تسليم مختلف.'
                : 'Each row becomes a demand line at its kg quantity with today as the required date. Adjust the date after import if the order has a different delivery date.'}
            </Banner>
            <Table>
              <thead>
                <tr>
                  <Th>
                    <input
                      type="checkbox"
                      checked={salesSelected.size === salesCandidates.length && salesCandidates.length > 0}
                      onChange={(event) => setSalesSelected(event.target.checked ? new Set(salesCandidates.map((row) => row.id)) : new Set())}
                    />
                  </Th>
                  <Th>{isRtl ? 'أمر البيع' : 'SO'}</Th>
                  <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                  <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                  <Th>{isRtl ? 'التاريخ' : 'Date'}</Th>
                  <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                  <Th>{isRtl ? 'العميل' : 'Customer'}</Th>
                </tr>
              </thead>
              <tbody>
                {salesCandidates.slice(0, 300).map((row) => (
                  <tr key={row.id} className={row.isOpen ? '' : 'opacity-60'}>
                    <Td>
                      <input
                        type="checkbox"
                        checked={salesSelected.has(row.id)}
                        onChange={(event) => {
                          const next = new Set(salesSelected);
                          if (event.target.checked) next.add(row.id);
                          else next.delete(row.id);
                          setSalesSelected(next);
                        }}
                      />
                    </Td>
                    <Td className="font-mono">{row.salesOrder || '—'}</Td>
                    <Td>
                      <div className="font-bold">{row.itemCode}</div>
                      <div className="text-[10px] text-zinc-500">{row.itemName}</div>
                    </Td>
                    <Td className="font-bold">{row.qtyKg.toLocaleString()} {row.unit}</Td>
                    <Td>{row.date}</Td>
                    <Td><Badge tone={row.isOpen ? 'emerald' : 'zinc'}>{row.status}</Badge></Td>
                    <Td className="text-[10px]">{row.customer}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {salesCandidates.length > 300 && (
              <p className="text-[11px] text-zinc-500">{isRtl ? `معروض أول 300 سطر من ${salesCandidates.length}` : `Showing first 300 of ${salesCandidates.length}`}</p>
            )}
          </div>
        </Modal>
      )}

      {importRows && (
        <Modal
          open
          wide
          onClose={() => setImportRows(null)}
          title={isRtl ? `مراجعة الاستيراد (${importRows.length})` : `Review import (${importRows.length})`}
          footer={
            <>
              <Button variant="outline" onClick={() => downloadTemplate(DEMAND_IMPORT_COLUMNS, 'mrp-demand-template.xlsx')}>
                <FileSpreadsheet size={13} /> {isRtl ? 'تحميل القالب' : 'Template'}
              </Button>
              <Button variant="ghost" onClick={() => setImportRows(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={confirmImport} disabled={saving}>{saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'تأكيد' : 'Confirm'}</Button>
            </>
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'النوع' : 'Type'}</Th>
                <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'التاريخ' : 'Date'}</Th>
                <Th>MTS/MTO</Th>
              </tr>
            </thead>
            <tbody>
              {importRows.slice(0, 200).map((row, index) => (
                <tr key={index}>
                  <Td>{row.type}</Td>
                  <Td className="font-mono">{row.itemCode}</Td>
                  <Td>{row.qty} {row.unit}</Td>
                  <Td>{row.requiredDate}</Td>
                  <Td>{row.segment}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Modal>
      )}
      <ImportReportModal lang={lang} report={importReport} onClose={() => setImportReport(null)} />

    </div>
  );
}
