import React, { useMemo, useState } from 'react';
import {
  Plus,
  Save,
  Trash2,
  Copy,
  Network,
  Upload,
  Download,
  FileSpreadsheet,
  PlayCircle,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
} from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import { BOM_STATUSES, UNITS } from '../constants';
import { BomHeader, BomLine, ExplosionResponse, MaterialRecord } from '../types';
import { cell, exportRowsToExcel, numberOf, readSpreadsheetFile, downloadTemplate } from '../dataService';
import { ImportReportLike, mapBomRows } from '../importUtils';
import ImportReportModal from './ImportReportModal';
import { explodeOnServer, issueText, validateOnServer, whereUsedOnServer } from '../engineClient';
import { Badge, Banner, Button, Card, EmptyState, Field, Modal, NumberInput, SearchInput, Select, StatCard, Table, Td, TextInput, Th } from '../ui';

interface Props {
  lang: Language;
  materials: MaterialRecord[];
  boms: BomHeader[];
  canEdit: boolean;
  onSave: (bom: BomHeader) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const newBom = (): BomHeader => ({
  id: '',
  productCode: '',
  version: '1',
  status: 'draft',
  plant: '',
  line: '',
  effectiveFrom: new Date().toISOString().slice(0, 10),
  effectiveTo: '',
  baseOutputQty: 1,
  baseOutputUnit: 'كجم',
  lines: [],
  notes: '',
});

const BOM_IMPORT_COLUMNS = [
  'كود المنتج',
  'اسم المنتج',
  'النسخة',
  'كود المكون',
  'اسم المكون',
  'الكمية',
  'الوحدة',
  'الفاقد %',
  'الإنتاج %',
  'البدائل',
  'من تاريخ',
  'إلى تاريخ',
  'النبات',
  'خط الإنتاج',
];

export default function BomView({ lang, materials, boms, canEdit, onSave, onDelete }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<BomHeader | null>(null);
  const [saving, setSaving] = useState(false);
  const [explodeQty, setExplodeQty] = useState(1);
  const [explodeDate, setExplodeDate] = useState(new Date().toISOString().slice(0, 10));
  const [explosion, setExplosion] = useState<ExplosionResponse | null>(null);
  const [exploding, setExploding] = useState(false);
  const [whereUsedCode, setWhereUsedCode] = useState('');
  const [whereUsed, setWhereUsed] = useState<{ parents: any[]; topProducts: string[] } | null>(null);
  const [importRows, setImportRows] = useState<{ productCode: string; version: string; lines: BomLine[]; productName: string }[] | null>(null);
  const [importReport, setImportReport] = useState<ImportReportLike | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [issues, setIssues] = useState<{ code: string; severity: string; itemCode: string; detail?: string }[]>([]);

  const materialByCode = useMemo(() => new Map(materials.map((material) => [material.code, material])), [materials]);

  const filteredBoms = useMemo(() => {
    const term = search.trim().toLowerCase();
    return boms.filter((bom) => {
      if (statusFilter && bom.status !== statusFilter) return false;
      if (!term) return true;
      const haystack = `${bom.productCode} ${bom.productName || ''} ${bom.version} ${bom.plant || ''} ${bom.line || ''}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [boms, search, statusFilter]);

  const stats = useMemo(
    () => ({
      total: boms.length,
      active: boms.filter((bom) => bom.status === 'active').length,
      products: new Set(boms.map((bom) => bom.productCode)).size,
      multiLevel: boms.filter((bom) => (bom.lines || []).some((line) => boms.some((candidate) => candidate.productCode === line.componentCode))).length,
    }),
    [boms],
  );

  const openBom = (bom: BomHeader) => {
    setSelectedId(bom.id);
    setDraft({ ...bom, lines: (bom.lines || []).map((line) => ({ ...line, alternatives: line.alternatives || [] })) });
    setExplosion(null);
    setIssues([]);
  };

  const startNew = () => {
    if (!canEdit) {
      toast.error(isRtl ? 'التعديل متاح للأدمن ومدير المخزن فقط' : 'Editing is limited to Admin and Warehouse Manager');
      return;
    }
    const bom = newBom();
    setSelectedId('');
    setDraft(bom);
    setExplosion(null);
    setIssues([]);
  };

  const updateDraft = (patch: Partial<BomHeader>) => setDraft((current) => (current ? { ...current, ...patch } : current));

  const addLine = () => {
    if (!draft) return;
    updateDraft({
      lines: [
        ...draft.lines,
        { lineNo: draft.lines.length + 1, componentCode: '', qtyPer: 1, unit: 'كجم', scrapPercent: 0, yieldPercent: 100, alternatives: [] },
      ],
    });
  };

  const updateLine = (index: number, patch: Partial<BomLine>) => {
    if (!draft) return;
    const lines = draft.lines.map((line, position) => (position === index ? { ...line, ...patch } : line));
    updateDraft({ lines });
  };

  const removeLine = (index: number) => {
    if (!draft) return;
    updateDraft({ lines: draft.lines.filter((_, position) => position !== index) });
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.productCode.trim()) {
      toast.error(isRtl ? 'كود المنتج مطلوب' : 'Product code is required');
      return;
    }
    if (draft.lines.length === 0) {
      toast.error(isRtl ? 'قائمة المكونات فاضية' : 'The BOM has no lines');
      return;
    }
    if (draft.lines.some((line) => !line.componentCode.trim() || line.qtyPer <= 0)) {
      toast.error(isRtl ? 'كل سطر لازم يكون فيه كود مكون وكمية أكبر من صفر' : 'Every line needs a component code and a quantity above zero');
      return;
    }

    setSaving(true);
    try {
      const candidate: BomHeader = {
        ...draft,
        id: draft.id || `${draft.productCode.trim()}__${draft.version.trim() || '1'}`,
        productName: draft.productName || materialByCode.get(draft.productCode)?.name || '',
      };

      // Cycle and completeness checks run on the server, against the whole BOM set.
      const others = boms.filter((bom) => bom.id !== candidate.id);
      const validation = await validateOnServer({ items: materials, boms: [...others, candidate] }, isRtl);
      const mine = validation.boms.find((entry: any) => entry.bomId === candidate.id);
      const errors = (mine?.errors ?? []).filter((issue: any) => issue.severity === 'error');
      setIssues([...(mine?.errors ?? []), ...(mine?.warnings ?? [])]);

      if (errors.length > 0) {
        toast.error(isRtl ? 'فيه أخطاء في القائمة، راجعها قبل الحفظ' : 'The BOM has errors, review them before saving');
        return;
      }

      await onSave(candidate);
      setSelectedId(candidate.id);
      setDraft(candidate);
      toast.success(isRtl ? 'تم حفظ قائمة المكونات' : 'BOM saved');
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر الحفظ' : 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const handleNewVersion = () => {
    if (!draft) return;
    const numeric = parseFloat(draft.version) || 1;
    const next = String(Math.round(numeric * 10 + 1) / 10);
    setDraft({ ...draft, id: '', version: next, status: 'draft', createdAt: '', createdBy: '' });
    setSelectedId('');
    setExplosion(null);
    toast.info(isRtl ? `نسخة جديدة ${next} — احفظها لما تخلص` : `New version ${next} — save when ready`);
  };

  const handleDelete = async () => {
    if (!draft?.id) return;
    if (!window.confirm(isRtl ? 'هتتحذف القائمة نهائيًا. تكمل؟' : 'This deletes the BOM permanently. Continue?')) return;
    await onDelete(draft.id);
    setDraft(null);
    setSelectedId('');
    toast.success(isRtl ? 'تم حذف القائمة' : 'BOM deleted');
  };

  const runExplosion = async () => {
    if (!draft) return;
    if (!draft.productCode.trim()) {
      toast.error(isRtl ? 'حدد كود المنتج الأول' : 'Set the product code first');
      return;
    }
    setExploding(true);
    try {
      const candidate: BomHeader = {
        ...draft,
        id: draft.id || `${draft.productCode.trim()}__${draft.version.trim() || '1'}`,
      };
      const others = boms.filter((bom) => bom.id !== candidate.id);
      const result = await explodeOnServer(
        {
          items: materials,
          boms: [...others, candidate],
          productCode: candidate.productCode,
          qty: explodeQty,
          asOfDate: explodeDate,
          plant: candidate.plant,
          line: candidate.line,
        },
        isRtl,
      );
      setExplosion(result);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر تشغيل التفجير' : 'Explosion failed'));
    } finally {
      setExploding(false);
    }
  };

  const runWhereUsed = async () => {
    if (!whereUsedCode.trim()) return;
    try {
      const result = await whereUsedOnServer({ items: materials, boms, componentCode: whereUsedCode.trim() }, isRtl);
      setWhereUsed(result);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر حساب الاستخدام' : 'Where-used failed'));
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
      const result = mapBomRows(rawRows, materials, { isRtl });
      setImportReport(result);
      if (result.rows.length === 0) {
        toast.error(isRtl ? 'مفيش صف اتقبل — شوف تفاصيل الرفض' : 'No row was accepted — see the rejection details');
        return;
      }
      setImportRows(result.rows);
    } catch (error) {
      console.error('BOM import error', error);
      toast.error(isRtl ? 'تعذر قراءة الملف' : 'Could not read the file');
    }
  };

  const confirmImport = async () => {
    if (!importRows) return;
    setSaving(true);
    let count = 0;
    try {
      for (const group of importRows) {
        const existing = boms.find((bom) => bom.productCode === group.productCode && bom.version === group.version);
        await onSave({
          ...(existing ?? newBom()),
          id: existing?.id || `${group.productCode}__${group.version}`,
          productCode: group.productCode,
          productName: group.productName || materialByCode.get(group.productCode)?.name || '',
          version: group.version,
          status: existing?.status || 'draft',
          baseOutputQty: existing?.baseOutputQty ?? 1,
          baseOutputUnit: existing?.baseOutputUnit || 'كجم',
          lines: group.lines,
        });
        count += 1;
      }
      toast.success(isRtl ? `تم استيراد ${count} قائمة مكونات كمسودة` : `${count} BOMs imported as drafts`);
      setImportRows(null);
      setShowImport(false);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'فشل الاستيراد' : 'Import failed'));
    } finally {
      setSaving(false);
    }
  };

  const exportBoms = () => {
    if (boms.length === 0) {
      toast.error(isRtl ? 'مفيش قوائم للتصدير' : 'No BOMs to export');
      return;
    }
    const rows = boms.flatMap((bom) =>
      (bom.lines || []).map((line) => ({
        'كود المنتج': bom.productCode,
        'اسم المنتج': bom.productName || materialByCode.get(bom.productCode)?.name || '',
        'النسخة': bom.version,
        'الحالة': bom.status,
        'كود المكون': line.componentCode,
        'اسم المكون': line.componentName || materialByCode.get(line.componentCode)?.name || '',
        'الكمية': line.qtyPer,
        'الوحدة': line.unit,
        'الفاقد %': line.scrapPercent,
        'الإنتاج %': line.yieldPercent,
        'البدائل': (line.alternatives || []).map((alt) => alt.code).join(', '),
        'من تاريخ': bom.effectiveFrom || '',
        'إلى تاريخ': bom.effectiveTo || '',
        'النبات': bom.plant || '',
        'خط الإنتاج': bom.line || '',
      })),
    );
    exportRowsToExcel(rows, `mrp-boms-${new Date().toISOString().slice(0, 10)}.xlsx`, 'BOMs');
  };

  const componentOptions = materials.map((material) => material.code);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={isRtl ? 'قوائم المكونات' : 'BOMs'} value={String(stats.total)} />
        <StatCard label={isRtl ? 'معتمدة' : 'Active'} value={String(stats.active)} tone="emerald" />
        <StatCard label={isRtl ? 'منتجات لها قوائم' : 'Products with BOMs'} value={String(stats.products)} tone="blue" />
        <StatCard label={isRtl ? 'قوائم متعددة المستويات' : 'Multi-level BOMs'} value={String(stats.multiLevel)} tone="amber" hint={isRtl ? 'فيها مكون له قائمة تانية' : 'Contain a component that has its own BOM'} />
      </div>

      <div className="grid lg:grid-cols-[320px_1fr] gap-4">
        <Card className="overflow-hidden">
          <div className="p-3 space-y-2 border-b border-zinc-100 dark:border-zinc-800">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث بمنتج أو نسخة…' : 'Search product or version…'} />
            <div className="flex items-center gap-1.5">
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                placeholder={isRtl ? 'كل الحالات' : 'All statuses'}
                options={BOM_STATUSES.map((status) => ({ value: status.value, label: isRtl ? status.ar : status.en }))}
                className="flex-1"
              />
              <Button size="sm" onClick={startNew} disabled={!canEdit}>
                <Plus size={13} />
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={exportBoms} className="flex-1">
                <Download size={12} /> {isRtl ? 'تصدير' : 'Export'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowImport(true)} disabled={!canEdit} className="flex-1">
                <Upload size={12} /> {isRtl ? 'استيراد' : 'Import'}
              </Button>
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-zinc-50 dark:divide-zinc-800/60">
            {filteredBoms.length === 0 ? (
              <EmptyState
                icon={<GitBranch size={18} />}
                title={isRtl ? 'مفيش قوائم مكونات' : 'No BOMs yet'}
                hint={isRtl ? 'ابدأ بإضافة قائمة لمنتج، أو استورد ملف Excel فيه كود المنتج وكود المكون.' : 'Create a BOM for a product, or import an Excel file with product and component codes.'}
              />
            ) : (
              filteredBoms.map((bom) => (
                <button
                  key={bom.id}
                  onClick={() => openBom(bom)}
                  className={`w-full text-start px-3 py-2.5 transition-colors cursor-pointer ${
                    selectedId === bom.id ? 'bg-emerald-50 dark:bg-emerald-500/10' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-100">{bom.productCode}</span>
                    <Badge tone={bom.status === 'active' ? 'emerald' : bom.status === 'draft' ? 'amber' : 'zinc'}>
                      {BOM_STATUSES.find((status) => status.value === bom.status)?.[isRtl ? 'ar' : 'en'] || bom.status}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">{bom.productName || materialByCode.get(bom.productCode)?.name || '—'}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {isRtl ? 'نسخة' : 'v'} {bom.version} • {bom.lines?.length || 0} {isRtl ? 'مكون' : 'lines'}
                    {bom.line ? ` • ${bom.line}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-4">
          {!draft ? (
            <Card>
              <EmptyState
                icon={<Layers size={18} />}
                title={isRtl ? 'اختار قائمة مكونات من القايمة' : 'Pick a BOM from the list'}
                hint={isRtl ? 'أو اضغط + لإضافة قائمة جديدة لمنتج.' : 'Or press + to create one for a product.'}
                action={
                  <Button size="sm" onClick={startNew} disabled={!canEdit}>
                    <Plus size={13} /> {isRtl ? 'قائمة جديدة' : 'New BOM'}
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <Card>
                <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-zinc-900 dark:text-zinc-100">
                      {draft.id ? (isRtl ? 'تعديل قائمة مكونات' : 'Edit BOM') : isRtl ? 'قائمة مكونات جديدة' : 'New BOM'}
                    </span>
                    {draft.id && <Badge tone="zinc">{draft.id}</Badge>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {draft.id && (
                      <Button variant="outline" size="sm" onClick={handleNewVersion} disabled={!canEdit}>
                        <Copy size={12} /> {isRtl ? 'نسخة جديدة' : 'New version'}
                      </Button>
                    )}
                    {draft.id && draft.status !== 'active' && (
                      <Button variant="outline" size="sm" onClick={() => updateDraft({ status: 'active' })} disabled={!canEdit}>
                        <CheckCircle2 size={12} /> {isRtl ? 'تعتمد' : 'Activate'}
                      </Button>
                    )}
                    {draft.id && (
                      <Button variant="ghost" size="sm" onClick={handleDelete} disabled={!canEdit} className="text-red-600">
                        <Trash2 size={12} />
                      </Button>
                    )}
                    <Button size="sm" onClick={handleSave} disabled={!canEdit || saving}>
                      <Save size={12} /> {saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'حفظ' : 'Save'}
                    </Button>
                  </div>
                </div>

                <div className="p-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Field label={isRtl ? 'كود المنتج' : 'Product code'} required>
                    <TextInput
                      value={draft.productCode}
                      onChange={(value) => {
                        const material = materialByCode.get(value.trim());
                        updateDraft({ productCode: value, productName: material?.name || draft.productName });
                      }}
                      list="mrp-material-codes"
                      placeholder="11000173"
                      disabled={!canEdit}
                    />
                  </Field>
                  <Field label={isRtl ? 'اسم المنتج' : 'Product name'}>
                    <TextInput value={draft.productName || ''} onChange={(value) => updateDraft({ productName: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'النسخة' : 'Version'}>
                    <TextInput value={draft.version} onChange={(value) => updateDraft({ version: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'الحالة' : 'Status'}>
                    <Select
                      value={draft.status}
                      onChange={(value) => updateDraft({ status: value as BomHeader['status'] })}
                      options={BOM_STATUSES.map((status) => ({ value: status.value, label: isRtl ? status.ar : status.en }))}
                      disabled={!canEdit}
                    />
                  </Field>
                  <Field label={isRtl ? 'النبات' : 'Plant'}>
                    <TextInput value={draft.plant || ''} onChange={(value) => updateDraft({ plant: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'خط الإنتاج' : 'Production line'}>
                    <TextInput value={draft.line || ''} onChange={(value) => updateDraft({ line: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'سارية من' : 'Effective from'}>
                    <TextInput type="date" value={draft.effectiveFrom || ''} onChange={(value) => updateDraft({ effectiveFrom: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'سارية إلى' : 'Effective to'}>
                    <TextInput type="date" value={draft.effectiveTo || ''} onChange={(value) => updateDraft({ effectiveTo: value })} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'الكمية الأساسية للناتج' : 'Base output quantity'} hint={isRtl ? 'المكونات بتحسب لكل كمية ناتج دي' : 'Components are per this output quantity'}>
                    <NumberInput value={draft.baseOutputQty} onChange={(value) => updateDraft({ baseOutputQty: value })} step={0.001} min={0.001} disabled={!canEdit} />
                  </Field>
                  <Field label={isRtl ? 'وحدة الناتج' : 'Output unit'}>
                    <Select value={draft.baseOutputUnit} onChange={(value) => updateDraft({ baseOutputUnit: value })} options={UNITS.map((unit) => ({ value: unit, label: unit }))} disabled={!canEdit} />
                  </Field>
                </div>
              </Card>

              <Card>
                <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100">
                    {isRtl ? 'المكونات' : 'Components'} <Badge tone="zinc">{draft.lines.length}</Badge>
                  </span>
                  <Button size="sm" variant="outline" onClick={addLine} disabled={!canEdit}>
                    <Plus size={12} /> {isRtl ? 'إضافة مكون' : 'Add component'}
                  </Button>
                </div>

                {draft.lines.length === 0 ? (
                  <EmptyState icon={<Layers size={18} />} title={isRtl ? 'مفيش مكونات' : 'No components'} hint={isRtl ? 'ضيف أول مكون للقائمة.' : 'Add the first component.'} />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th className="w-10">#</Th>
                        <Th>{isRtl ? 'كود المكون' : 'Component'}</Th>
                        <Th>{isRtl ? 'الاسم' : 'Name'}</Th>
                        <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                        <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                        <Th>{isRtl ? 'الفاقد %' : 'Scrap %'}</Th>
                        <Th>{isRtl ? 'الإنتاج %' : 'Yield %'}</Th>
                        <Th>{isRtl ? 'البدائل' : 'Alternatives'}</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.lines.map((line, index) => (
                        <tr key={index} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30">
                          <Td className="text-zinc-400">{index + 1}</Td>
                          <Td className="min-w-[140px]">
                            <TextInput
                              value={line.componentCode}
                              onChange={(value) => {
                                const material = materialByCode.get(value.trim());
                                updateLine(index, { componentCode: value, componentName: material?.name || line.componentName, unit: material?.baseUnit || line.unit });
                              }}
                              list="mrp-material-codes"
                              disabled={!canEdit}
                            />
                          </Td>
                          <Td className="min-w-[160px]">
                            <TextInput value={line.componentName || ''} onChange={(value) => updateLine(index, { componentName: value })} disabled={!canEdit} />
                          </Td>
                          <Td className="w-24">
                            <NumberInput value={line.qtyPer} onChange={(value) => updateLine(index, { qtyPer: value })} step={0.0001} disabled={!canEdit} />
                          </Td>
                          <Td className="w-24">
                            <Select value={line.unit} onChange={(value) => updateLine(index, { unit: value })} options={UNITS.map((unit) => ({ value: unit, label: unit }))} disabled={!canEdit} />
                          </Td>
                          <Td className="w-20">
                            <NumberInput value={line.scrapPercent} onChange={(value) => updateLine(index, { scrapPercent: value })} step={0.1} disabled={!canEdit} />
                          </Td>
                          <Td className="w-20">
                            <NumberInput value={line.yieldPercent} onChange={(value) => updateLine(index, { yieldPercent: value })} step={0.1} disabled={!canEdit} />
                          </Td>
                          <Td className="min-w-[120px]">
                            <TextInput
                              value={(line.alternatives || []).map((alt) => alt.code).join(', ')}
                              onChange={(value) =>
                                updateLine(index, {
                                  alternatives: value
                                    .split(/[,،]/)
                                    .map((entry) => entry.trim())
                                    .filter(Boolean)
                                    .map((entry) => ({ code: entry, qtyPer: 0 })),
                                })
                              }
                              placeholder={isRtl ? 'أكواد مفصولة بفاصلة' : 'Comma separated codes'}
                              disabled={!canEdit}
                            />
                          </Td>
                          <Td className="w-10">
                            <button onClick={() => removeLine(index)} disabled={!canEdit} className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer disabled:opacity-40">
                              <Trash2 size={13} />
                            </button>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>

              {issues.length > 0 && (
                <Banner tone={issues.some((issue) => issue.severity === 'error') ? 'error' : 'warning'}>
                  {issues.map((issue, index) => (
                    <div key={index}>
                      • {issueText(issue.code, isRtl)}
                      {issue.itemCode ? ` — ${issue.itemCode}` : ''}
                      {issue.detail ? ` (${issue.detail})` : ''}
                    </div>
                  ))}
                </Banner>
              )}

              <Card>
                <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-end gap-2">
                  <span className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <Network size={14} className="text-emerald-600" />
                    {isRtl ? 'تفجير القائمة (على السيرفر)' : 'Explode (server side)'}
                  </span>
                  <div className="w-28">
                    <Field label={isRtl ? 'الكمية' : 'Quantity'}>
                      <NumberInput value={explodeQty} onChange={setExplodeQty} step={1} min={0.001} />
                    </Field>
                  </div>
                  <div className="w-36">
                    <Field label={isRtl ? 'تاريخ الاحتياج' : 'Requirement date'}>
                      <TextInput type="date" value={explodeDate} onChange={setExplodeDate} />
                    </Field>
                  </div>
                  <Button size="sm" onClick={runExplosion} disabled={exploding}>
                    <PlayCircle size={13} /> {exploding ? (isRtl ? 'جاري الحساب…' : 'Calculating…') : isRtl ? 'تفجير' : 'Explode'}
                  </Button>
                </div>

                {explosion ? (
                  <div className="p-3 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                      <Badge tone="blue">{isRtl ? 'المنتج' : 'Product'} {explosion.productCode}</Badge>
                      <Badge tone="zinc">{isRtl ? 'الكمية' : 'Qty'} {explosion.qty}</Badge>
                      <Badge tone="zinc">{isRtl ? 'القائمة' : 'BOM'} {explosion.bomId || '—'}</Badge>
                      <span>{isRtl ? 'المستويات' : 'Levels'}: {Math.max(0, ...explosion.rows.map((row) => row.level))}</span>
                    </div>

                    {explosion.rows.length === 0 ? (
                      <Banner tone="warning">{isRtl ? 'مفيش مكونات اتطلبت — راجع القائمة.' : 'No components required — check the BOM.'}</Banner>
                    ) : (
                      <Table>
                        <thead>
                          <tr>
                            <Th>{isRtl ? 'المستوى' : 'Level'}</Th>
                            <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                            <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                            <Th>{isRtl ? 'الكمية المطلوبة' : 'Required qty'}</Th>
                            <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                            <Th>{isRtl ? 'المسار' : 'Path'}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {explosion.rows.map((row, index) => (
                            <tr key={index} className={row.level === 1 ? 'bg-zinc-50/50 dark:bg-zinc-800/20' : ''}>
                              <Td><Badge tone={row.level === 1 ? 'emerald' : 'zinc'}>{row.level}</Badge></Td>
                              <Td className="font-mono font-bold">{row.itemCode}</Td>
                              <Td style={{ paddingInlineStart: `${8 + row.level * 12}px` }}>{row.name || '—'}</Td>
                              <Td className="font-black text-zinc-900 dark:text-zinc-100">{row.qty.toLocaleString()}</Td>
                              <Td>{row.unit}</Td>
                              <Td className="text-[10px] text-zinc-400">{row.path}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}

                    {explosion.totals.length > 0 && (
                      <div>
                        <p className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 mb-1.5">{isRtl ? 'الإجمالي لكل مادة' : 'Total per material'}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {explosion.totals.map((total) => (
                            <Badge key={total.itemCode} tone="blue">
                              {total.itemCode}: {total.qty.toLocaleString()} {total.unit}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {explosion.exceptions.length > 0 && (
                      <Banner tone={explosion.exceptions.some((issue) => issue.severity === 'error') ? 'error' : 'warning'}>
                        {explosion.exceptions.map((issue, index) => (
                          <div key={index}>
                            • {issueText(issue.code, isRtl)} — {issue.itemCode}
                          </div>
                        ))}
                      </Banner>
                    )}
                  </div>
                ) : (
                  <p className="p-3 text-[11px] text-zinc-500">
                    {isRtl
                      ? 'التفجير بيحسب كل المكونات على كل المستويات، ويضرب نسبة الفاقد ويقسم على نسبة الإنتاج، والنتيجة جاية من محرك على السيرفر مش من المتصفح.'
                      : 'The explosion walks every level, applies scrap and yield, and the result comes from the server engine, not the browser.'}
                  </p>
                )}
              </Card>

              <Card>
                <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-end gap-2">
                  <span className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <GitBranch size={14} className="text-emerald-600" />
                    {isRtl ? 'فين المادة دي بتستخدم؟' : 'Where is this material used?'}
                  </span>
                  <div className="w-40">
                    <TextInput value={whereUsedCode} onChange={setWhereUsedCode} list="mrp-material-codes" placeholder={isRtl ? 'كود المادة' : 'Material code'} />
                  </div>
                  <Button size="sm" variant="outline" onClick={runWhereUsed}>
                    {isRtl ? 'احسب' : 'Check'}
                  </Button>
                </div>
                <div className="p-3">
                  {!whereUsed ? (
                    <p className="text-[11px] text-zinc-500">{isRtl ? 'اكتب كود مادة عشان تعرف أي قوائم مكونات بتستخدمها.' : 'Enter a material code to see which BOMs use it.'}</p>
                  ) : whereUsed.parents.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">{isRtl ? 'المادة دي مش مستخدمة في أي قائمة مكونات.' : 'This material is not used in any BOM.'}</p>
                  ) : (
                    <div className="space-y-2">
                      <Table>
                        <thead>
                          <tr>
                            <Th>{isRtl ? 'المنتج' : 'Product'}</Th>
                            <Th>{isRtl ? 'النسخة' : 'Version'}</Th>
                            <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                            <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {whereUsed.parents.map((parent, index) => (
                            <tr key={index}>
                              <Td className="font-mono font-bold">{parent.productCode} — {parent.productName || ''}</Td>
                              <Td>{parent.version}</Td>
                              <Td>{parent.qtyPer} {parent.unit}</Td>
                              <Td>{parent.status}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                      <p className="text-[11px] text-zinc-500">
                        {isRtl ? 'المنتجات النهائية اللي بتوصل لها: ' : 'Top-level products: '}
                        <span className="font-bold text-zinc-700 dark:text-zinc-200">{whereUsed.topProducts.join(', ') || '—'}</span>
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>
      </div>

      <datalist id="mrp-material-codes">
        {componentOptions.map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>

      <Modal
        open={showImport}
        onClose={() => { setShowImport(false); setImportRows(null); }}
        title={isRtl ? 'استيراد قوائم المكونات من Excel' : 'Import BOMs from Excel'}
        subtitle={isRtl ? 'كل سطر = مكون واحد. السطور بتتجمع حسب كود المنتج والنسخة.' : 'One row per component. Rows are grouped by product code and version.'}
        wide
        footer={
          <>
            <Button variant="outline" onClick={() => downloadTemplate(BOM_IMPORT_COLUMNS, 'mrp-bom-template.xlsx')}>
              <FileSpreadsheet size={13} /> {isRtl ? 'تحميل القالب' : 'Download template'}
            </Button>
            <Button variant="ghost" onClick={() => { setShowImport(false); setImportRows(null); }}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={confirmImport} disabled={!importRows || saving}>
              {saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'تأكيد الاستيراد' : 'Confirm import'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 cursor-pointer hover:border-emerald-400">
            <Upload size={20} className="text-emerald-600" />
            <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">{isRtl ? 'اختار ملف Excel أو CSV' : 'Choose an Excel or CSV file'}</span>
            <span className="text-[10px] text-zinc-400">{isRtl ? 'الأعمدة: كود المنتج، النسخة، كود المكون، الكمية، الوحدة، الفاقد، الإنتاج' : 'Columns: product code, version, component code, qty, unit, scrap, yield'}</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => handleFile(event.target.files?.[0] ?? null)} />
          </label>

          {importRows && (
            <>
              <Banner tone="info">
                {isRtl
                  ? `اتقرأ ${importRows.length} قائمة مكونات. هتتحفظ كمسودة، ومش هتشتغل في التخطيط غير لما تعتمدها.`
                  : `${importRows.length} BOMs parsed. They are saved as drafts and stay out of planning until activated.`}
              </Banner>
              <Table>
                <thead>
                  <tr>
                    <Th>{isRtl ? 'المنتج' : 'Product'}</Th>
                    <Th>{isRtl ? 'النسخة' : 'Version'}</Th>
                    <Th>{isRtl ? 'عدد المكونات' : 'Components'}</Th>
                    <Th>{isRtl ? 'أول مكونات' : 'First components'}</Th>
                  </tr>
                </thead>
                <tbody>
                  {importRows.map((group) => (
                    <tr key={`${group.productCode}__${group.version}`}>
                      <Td className="font-mono font-bold">{group.productCode}</Td>
                      <Td>{group.version}</Td>
                      <Td>{group.lines.length}</Td>
                      <Td className="text-[10px] text-zinc-500">{group.lines.slice(0, 4).map((line) => line.componentCode).join(', ')}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}

          {!importRows && (
            <Banner tone="warning">
              <span className="flex items-center gap-1.5">
                <AlertTriangle size={12} />
                {isRtl
                  ? 'لو مفيش عندك ملف جاهز، ابدأ بقائمة واحدة يدوي وشوف التفجير بيطلع صح، وبعدها استورد الباقي.'
                  : 'If you have no file yet, build one BOM by hand and check the explosion, then import the rest.'}
              </span>
            </Banner>
          )}
        </div>
      </Modal>
      <ImportReportModal lang={lang} report={importReport} onClose={() => setImportReport(null)} />

    </div>
  );
}
