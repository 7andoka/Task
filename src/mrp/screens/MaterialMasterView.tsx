import React, { useMemo, useState } from 'react';
import { Plus, Upload, Download, Pencil, Trash2, AlertTriangle, CheckCircle2, Package, RefreshCw, FileSpreadsheet, Layers } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import {
  MATERIAL_CATEGORIES,
  MATERIAL_STATUSES,
  MRP_TYPES,
  PROCUREMENT_TYPES,
  UNITS,
  emptyMaterial,
} from '../constants';
import { MaterialAttributes, MaterialRecord, Supplier } from '../types';
import { categoryLabel, cell, exportRowsToExcel, numberOf, readSpreadsheetFile, downloadTemplate } from '../dataService';
import { ImportReportLike, mapMaterialRows } from '../importUtils';
import ImportReportModal from './ImportReportModal';
import { Badge, Banner, Button, Card, EmptyState, Field, Modal, NumberInput, Pagination, SearchInput, Select, StatCard, Table, Td, TextInput, Th, Toggle } from '../ui';

interface Props {
  lang: Language;
  materials: MaterialRecord[];
  suppliers: Supplier[];
  canEdit: boolean;
  onSave: (material: MaterialAttributes) => Promise<void>;
  onRemoveAttributes: (code: string) => Promise<void>;
  onSeed: () => Promise<number>;
}

const PAGE_SIZE = 25;

const IMPORT_COLUMNS = [
  'كود المادة',
  'وصف المادة',
  'التصنيف',
  'نوع المادة',
  'وحدة القياس',
  'نوع التوريد',
  'نوع التخطيط',
  'مسئول التخطيط',
  'مدة التوريد',
  'مخزون الأمان',
  'الحد الأدنى',
  'الحد الأقصى',
  'نقطة إعادة الطلب',
  'أقل كمية شراء',
  'أقصى كمية شراء',
  'حجم الدفعة',
  'موقع التخزين',
  'مدة الصلاحية',
  'الحالة',
  'النبات',
];

const categoryFromText = (value: string): MaterialAttributes['category'] => {
  const raw = value.trim();
  if (!raw) return '';
  const match = MATERIAL_CATEGORIES.find(
    (category) => category.value.toLowerCase() === raw.toLowerCase() || category.ar === raw || category.en.toLowerCase() === raw.toLowerCase(),
  );
  return match ? match.value : '';
};

export default function MaterialMasterView({ lang, materials, suppliers, canEdit, onSave, onRemoveAttributes, onSeed }: Props) {
  const isRtl = lang === 'ar';
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [procurementFilter, setProcurementFilter] = useState('');
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<(MaterialAttributes & { missingFields?: string[] }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [importRows, setImportRows] = useState<MaterialAttributes[] | null>(null);
  const [importReport, setImportReport] = useState<ImportReportLike | null>(null);
  const [seeding, setSeeding] = useState(false);

  const stats = useMemo(() => {
    const total = materials.length;
    const complete = materials.filter((material) => material.missingFields.length === 0).length;
    const byCategory = MATERIAL_CATEGORIES.map((category) => ({
      ...category,
      count: materials.filter((material) => material.category === category.value).length,
    }));
    const withoutBomAttributes = materials.filter((material) => !material.updatedAt).length;
    return { total, complete, byCategory, withoutBomAttributes };
  }, [materials]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return materials.filter((material) => {
      if (term) {
        const haystack = `${material.code} ${material.name} ${material.processItemType || ''} ${material.size || ''}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (categoryFilter && material.category !== categoryFilter) return false;
      if (statusFilter && material.status !== statusFilter) return false;
      if (procurementFilter && material.procurementType !== procurementFilter) return false;
      if (incompleteOnly && material.missingFields.length === 0) return false;
      return true;
    });
  }, [materials, search, categoryFilter, statusFilter, procurementFilter, incompleteOnly]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const openNew = () => {
    if (!canEdit) {
      toast.error(isRtl ? 'التعديل متاح للأدمن ومدير المخزن فقط' : 'Editing is limited to Admin and Warehouse Manager');
      return;
    }
    setEditing(emptyMaterial(''));
  };

  const handleSave = async () => {
    if (!editing) return;
    if (!editing.code.trim() || !editing.name?.trim()) {
      toast.error(isRtl ? 'كود المادة ووصفها مطلوبين' : 'Material code and description are required');
      return;
    }
    setSaving(true);
    try {
      await onSave(editing);
      toast.success(isRtl ? 'تم حفظ المادة' : 'Material saved');
      setEditing(null);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر الحفظ' : 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      toast.error(isRtl ? 'مفيش بيانات للتصدير' : 'Nothing to export');
      return;
    }
    exportRowsToExcel(
      filtered.map((material) => ({
        'كود المادة': material.code,
        'وصف المادة': material.name,
        'التصنيف': categoryLabel(material.category, true),
        'نوع المادة': material.materialType || '',
        'وحدة القياس': material.baseUnit,
        'نوع التوريد': PROCUREMENT_TYPES.find((type) => type.value === material.procurementType)?.ar || '',
        'نوع التخطيط': material.mrpType,
        'مسئول التخطيط': material.mrpController || '',
        'مدة التوريد': material.leadTimeDays,
        'مخزون الأمان': material.safetyStock,
        'الحد الأدنى': material.minStock,
        'الحد الأقصى': material.maxStock,
        'نقطة إعادة الطلب': material.reorderPoint,
        'أقل كمية شراء': material.moq,
        'أقصى كمية شراء': material.maxOrderQty,
        'حجم الدفعة': material.lotSize,
        'موقع التخزين': material.storageLocation || '',
        'مدة الصلاحية': material.shelfLifeDays,
        'الحالة': material.status,
        'النبات': material.plant || '',
        'حقول ناقصة': material.missingFields.join(' / '),
      })),
      `material-master-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'MaterialMaster',
    );
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    try {
      const rawRows = await readSpreadsheetFile(file);
      if (rawRows.length === 0) {
        toast.error(isRtl ? 'الملف فاضي أو مفيهوش صفوف مقروءة' : 'The file is empty or has no readable rows');
        return;
      }
      const result = mapMaterialRows(rawRows, materials, { isRtl });
      setImportReport(result);
      if (result.rows.length === 0) {
        toast.error(isRtl ? 'مفيش صف اتقبل — شوف تفاصيل الرفض' : 'No row was accepted — see the rejection details');
        return;
      }
      setImportRows(result.rows);
    } catch (error) {
      console.error('Material import error', error);
      toast.error(isRtl ? 'تعذر قراءة الملف' : 'Could not read the file');
    }
  };

  const confirmImport = async () => {
    if (!importRows) return;
    setSaving(true);
    let saved = 0;
    try {
      for (const row of importRows) {
        await onSave(row);
        saved += 1;
      }
      toast.success(isRtl ? `تم استيراد ${saved} مادة` : `${saved} materials imported`);
      setImportRows(null);
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'فشل الاستيراد' : 'Import failed'));
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const created = await onSeed();
      toast.success(
        created > 0
          ? isRtl
            ? `تم إنشاء ${created} سجل مواد من الأصناف الموجودة، كمّل بياناتها`
            : `${created} material records created from existing items`
          : isRtl
            ? 'كل الأصناف الموجودة عندها سجل بالفعل'
            : 'Every existing item already has a record',
      );
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر إنشاء السجلات' : 'Could not create records'));
    } finally {
      setSeeding(false);
    }
  };

  const update = (patch: Partial<MaterialAttributes>) => setEditing((current) => (current ? { ...current, ...patch } : current));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={isRtl ? 'إجمالي المواد' : 'Materials'} value={String(stats.total)} hint={isRtl ? 'من ماستر الأصناف الحالي + إضافات MRP' : 'Existing item master + MRP additions'} />
        <StatCard
          label={isRtl ? 'بيانات مكتملة' : 'Complete records'}
          value={`${stats.complete}/${stats.total || 0}`}
          tone={stats.complete === stats.total && stats.total > 0 ? 'emerald' : 'amber'}
          hint={isRtl ? 'كل حقول قسم 1.A' : 'All section 1.A fields'}
        />
        <StatCard label={isRtl ? 'بدون سجل MRP' : 'No MRP record'} value={String(stats.withoutBomAttributes)} tone="blue" hint={isRtl ? 'موجودة في ماستر الأصناف بس' : 'Exist in the item master only'} />
        <StatCard label={isRtl ? 'موردين' : 'Suppliers'} value={String(suppliers.length)} tone="blue" hint={isRtl ? 'لاختيار المورد المفضل' : 'For preferred supplier'} />
      </div>

      <Card>
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-64">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={isRtl ? 'بحث بالكود أو الوصف…' : 'Search code or description…'} />
          </div>
          <Select
            value={categoryFilter}
            onChange={(value) => { setCategoryFilter(value); setPage(1); }}
            placeholder={isRtl ? 'كل التصنيفات' : 'All categories'}
            options={MATERIAL_CATEGORIES.map((category) => ({ value: category.value, label: isRtl ? category.ar : category.en }))}
            className="w-auto"
          />
          <Select
            value={procurementFilter}
            onChange={(value) => { setProcurementFilter(value); setPage(1); }}
            placeholder={isRtl ? 'كل أنواع التوريد' : 'All procurement types'}
            options={PROCUREMENT_TYPES.map((type) => ({ value: type.value, label: isRtl ? type.ar : type.en }))}
            className="w-auto"
          />
          <Select
            value={statusFilter}
            onChange={(value) => { setStatusFilter(value); setPage(1); }}
            placeholder={isRtl ? 'كل الحالات' : 'All statuses'}
            options={MATERIAL_STATUSES.map((status) => ({ value: status.value, label: isRtl ? status.ar : status.en }))}
            className="w-auto"
          />
          <Toggle checked={incompleteOnly} onChange={(value) => { setIncompleteOnly(value); setPage(1); }} label={isRtl ? 'الناقص بس' : 'Incomplete only'} />

          <div className="flex items-center gap-1.5 ms-auto">
            <Button variant="outline" size="sm" onClick={handleSeed} disabled={!canEdit || seeding}>
              <RefreshCw size={13} className={seeding ? 'animate-spin' : ''} />
              {isRtl ? 'توليد سجلات للأصناف الحالية' : 'Seed from existing items'}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download size={13} />
              {isRtl ? 'تصدير' : 'Export'}
            </Button>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
              <Upload size={13} />
              {isRtl ? 'استيراد Excel' : 'Import Excel'}
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => handleFile(event.target.files?.[0] ?? null)} disabled={!canEdit} />
            </label>
            <Button size="sm" onClick={openNew} disabled={!canEdit}>
              <Plus size={13} />
              {isRtl ? 'مادة جديدة' : 'New material'}
            </Button>
          </div>
        </div>

        {!canEdit && (
          <div className="p-3">
            <Banner tone="info">{isRtl ? 'انت في وضع العرض فقط. التعديل على ماستر المواد متاح للأدمن ومدير المخزن.' : 'Read-only view. Editing the material master is limited to Admin and Warehouse Manager.'}</Banner>
          </div>
        )}

        {pageRows.length === 0 ? (
          <EmptyState
            icon={<Package size={18} />}
            title={isRtl ? 'مافيش مواد مطابقة' : 'No matching materials'}
            hint={
              isRtl
                ? 'ماستر المواد بيبني على الأصناف الموجودة عندك في شاشة التشغيل لدى الغير. اضغط «توليد سجلات للأصناف الحالية» عشان تبدأ من بياناتك الحقيقية، وبعدها كمّل التصنيف ومدة التوريد ومخزون الأمان.'
                : 'The master builds on the items already in your processing screen. Use “Seed from existing items” to start from real data, then complete category, lead time and safety stock.'
            }
            action={
              <Button size="sm" onClick={handleSeed} disabled={!canEdit || seeding}>
                <RefreshCw size={13} />
                {isRtl ? 'توليد السجلات' : 'Seed records'}
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                  <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                  <Th>{isRtl ? 'التصنيف' : 'Category'}</Th>
                  <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                  <Th>{isRtl ? 'التوريد' : 'Procurement'}</Th>
                  <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
                  <Th>{isRtl ? 'مخزون الأمان' : 'Safety stock'}</Th>
                  <Th>{isRtl ? 'أقل كمية' : 'MOQ'}</Th>
                  <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                  <Th>{isRtl ? 'الاكتمال' : 'Completeness'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((material) => (
                  <tr key={material.code} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40">
                    <Td className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{material.code}</Td>
                    <Td>
                      <div className="font-bold text-zinc-800 dark:text-zinc-100">{material.name || <span className="text-amber-600">{isRtl ? 'بدون وصف' : 'No description'}</span>}</div>
                      {(material.size || material.processItemType) && (
                        <div className="text-[10px] text-zinc-400">
                          {[material.processItemType, material.size].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </Td>
                    <Td>{categoryLabel(material.category, isRtl)}</Td>
                    <Td>{material.baseUnit}</Td>
                    <Td>{PROCUREMENT_TYPES.find((type) => type.value === material.procurementType)?.[isRtl ? 'ar' : 'en'] || '—'}</Td>
                    <Td>{material.leadTimeDays || '—'}</Td>
                    <Td>{material.safetyStock || '—'}</Td>
                    <Td>{material.moq || '—'}</Td>
                    <Td>
                      <Badge tone={material.status === 'Active' ? 'emerald' : material.status === 'Blocked' ? 'amber' : 'zinc'}>
                        {MATERIAL_STATUSES.find((status) => status.value === material.status)?.[isRtl ? 'ar' : 'en'] || material.status}
                      </Badge>
                    </Td>
                    <Td>
                      {material.missingFields.length === 0 ? (
                        <Badge tone="emerald">
                          <CheckCircle2 size={10} /> {isRtl ? 'مكتمل' : 'Complete'}
                        </Badge>
                      ) : (
                        <Badge tone="amber" className="cursor-help" >
                          <AlertTriangle size={10} /> {material.missingFields.length} {isRtl ? 'ناقص' : 'missing'}
                        </Badge>
                      )}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            if (!canEdit) {
                              toast.error(isRtl ? 'التعديل متاح للأدمن ومدير المخزن فقط' : 'Editing is limited to Admin and Warehouse Manager');
                              return;
                            }
                            setEditing({ ...emptyMaterial(material.code), ...material });
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 cursor-pointer"
                          title={isRtl ? 'تعديل' : 'Edit'}
                        >
                          <Pencil size={13} />
                        </button>
                        {material.updatedAt && (
                          <button
                            onClick={async () => {
                              if (!canEdit) return;
                              if (!window.confirm(isRtl ? 'هيتشال سجل خصائص MRP للمادة دي. الصنف نفسه في ماستر الأصناف هيفضل موجود. تكمل؟' : 'This removes the MRP attribute record. The item itself stays in the item master. Continue?')) return;
                              await onRemoveAttributes(material.code);
                              toast.success(isRtl ? 'تم حذف سجل خصائص MRP' : 'MRP attribute record removed');
                            }}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                            title={isRtl ? 'حذف خصائص MRP' : 'Remove MRP attributes'}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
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

      {editing && (
        <Modal
          open
          wide
          onClose={() => setEditing(null)}
          title={editing.code ? (isRtl ? `مادة ${editing.code}` : `Material ${editing.code}`) : isRtl ? 'مادة جديدة' : 'New material'}
          subtitle={isRtl ? 'كل حقول قسم 1.A — البيانات الأساسية للمواد' : 'All section 1.A fields — material master data'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditing(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={handleSave} disabled={saving}>{saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'حفظ' : 'Save'}</Button>
            </>
          }
        >
          <div className="space-y-5">
            <div>
              <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase mb-2">{isRtl ? 'التوصيف' : 'Identification'}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Field label={isRtl ? 'كود المادة' : 'Material code'} required hint={isRtl ? 'هو نفسه كود الصنف في ماستر الأصناف' : 'Same code as the item master'}>
                  <TextInput value={editing.code} onChange={(value) => update({ code: value })} disabled={Boolean(editing.updatedAt)} placeholder="11000173" />
                </Field>
                <Field label={isRtl ? 'وصف المادة' : 'Material description'} required className="sm:col-span-2">
                  <TextInput value={editing.name || ''} onChange={(value) => update({ name: value })} placeholder={isRtl ? 'زيتون كالاماتا شرائح' : 'Kalamata olives sliced'} />
                </Field>
                <Field label={isRtl ? 'تصنيف المادة' : 'Material category'}>
                  <Select
                    value={editing.category}
                    onChange={(value) => update({ category: value as MaterialAttributes['category'] })}
                    placeholder={isRtl ? 'اختر التصنيف' : 'Select category'}
                    options={MATERIAL_CATEGORIES.map((category) => ({ value: category.value, label: isRtl ? category.ar : category.en }))}
                  />
                </Field>
                <Field label={isRtl ? 'نوع المادة' : 'Material type'}>
                  <TextInput value={editing.materialType || ''} onChange={(value) => update({ materialType: value })} placeholder={isRtl ? 'مثال: زيتون / فلفل / كرتون' : 'e.g. olive / pepper / carton'} />
                </Field>
                <Field label={isRtl ? 'حالة المادة' : 'Material status'}>
                  <Select
                    value={editing.status}
                    onChange={(value) => update({ status: value as MaterialAttributes['status'] })}
                    options={MATERIAL_STATUSES.map((status) => ({ value: status.value, label: isRtl ? status.ar : status.en }))}
                  />
                </Field>
                <Field label={isRtl ? 'ملاحظات' : 'Notes'} className="sm:col-span-2 lg:col-span-3">
                  <TextInput value={editing.notes || ''} onChange={(value) => update({ notes: value })} />
                </Field>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase mb-2">{isRtl ? 'وحدات القياس' : 'Units of measure'}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Field label={isRtl ? 'وحدة القياس الأساسية' : 'Base unit'} required>
                  <Select value={editing.baseUnit} onChange={(value) => update({ baseUnit: value })} options={UNITS.map((unit) => ({ value: unit, label: unit }))} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label={isRtl ? 'وحدات بديلة' : 'Alternative units'} hint={isRtl ? 'مثال: طن = 1000 كجم' : 'e.g. ton = 1000 kg'}>
                    <div className="space-y-1.5">
                      {editing.altUnits.map((alt, index) => (
                        <div key={index} className="flex items-center gap-1.5">
                          <TextInput
                            value={alt.unit}
                            onChange={(value) => {
                              const next = [...editing.altUnits];
                              next[index] = { ...next[index], unit: value };
                              update({ altUnits: next });
                            }}
                            placeholder={isRtl ? 'الوحدة' : 'Unit'}
                          />
                          <NumberInput
                            value={alt.factor}
                            onChange={(value) => {
                              const next = [...editing.altUnits];
                              next[index] = { ...next[index], factor: value };
                              update({ altUnits: next });
                            }}
                            step={0.001}
                          />
                          <Button variant="ghost" size="sm" onClick={() => update({ altUnits: editing.altUnits.filter((_, i) => i !== index) })}>
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      ))}
                      <Button variant="outline" size="sm" onClick={() => update({ altUnits: [...editing.altUnits, { unit: '', factor: 1 }] })}>
                        <Plus size={12} /> {isRtl ? 'إضافة وحدة' : 'Add unit'}
                      </Button>
                    </div>
                  </Field>
                </div>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase mb-2">{isRtl ? 'التخطيط' : 'Planning'}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={isRtl ? 'نوع التوريد' : 'Procurement type'}>
                  <Select
                    value={editing.procurementType}
                    onChange={(value) => update({ procurementType: value as MaterialAttributes['procurementType'] })}
                    placeholder={isRtl ? 'اختر' : 'Select'}
                    options={PROCUREMENT_TYPES.map((type) => ({ value: type.value, label: isRtl ? type.ar : type.en }))}
                  />
                </Field>
                <Field label={isRtl ? 'نوع التخطيط' : 'MRP type'}>
                  <Select value={editing.mrpType} onChange={(value) => update({ mrpType: value as MaterialAttributes['mrpType'] })} options={MRP_TYPES.map((type) => ({ value: type.value, label: isRtl ? type.ar : type.en }))} />
                </Field>
                <Field label={isRtl ? 'مسئول التخطيط' : 'MRP controller'}>
                  <TextInput value={editing.mrpController || ''} onChange={(value) => update({ mrpController: value })} />
                </Field>
                <Field label={isRtl ? 'مدة التوريد (أيام)' : 'Lead time (days)'}>
                  <NumberInput value={editing.leadTimeDays} onChange={(value) => update({ leadTimeDays: value })} min={0} />
                </Field>
                <Field label={isRtl ? 'مخزون الأمان' : 'Safety stock'}>
                  <NumberInput value={editing.safetyStock} onChange={(value) => update({ safetyStock: value })} step={0.001} />
                </Field>
                <Field label={isRtl ? 'الحد الأدنى' : 'Minimum stock'}>
                  <NumberInput value={editing.minStock} onChange={(value) => update({ minStock: value })} step={0.001} />
                </Field>
                <Field label={isRtl ? 'الحد الأقصى' : 'Maximum stock'}>
                  <NumberInput value={editing.maxStock} onChange={(value) => update({ maxStock: value })} step={0.001} />
                </Field>
                <Field label={isRtl ? 'نقطة إعادة الطلب' : 'Reorder point'}>
                  <NumberInput value={editing.reorderPoint} onChange={(value) => update({ reorderPoint: value })} step={0.001} />
                </Field>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase mb-2">{isRtl ? 'الشراء' : 'Purchasing'}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={isRtl ? 'المورد المفضل' : 'Preferred supplier'} className="sm:col-span-2">
                  <Select
                    value={editing.preferredSupplierId || ''}
                    onChange={(value) => update({ preferredSupplierId: value })}
                    placeholder={isRtl ? 'بدون' : 'None'}
                    options={suppliers.map((supplier) => ({ value: supplier.id, label: `${supplier.code} — ${supplier.name}` }))}
                  />
                </Field>
                <Field label={isRtl ? 'أقل كمية شراء' : 'Minimum order qty'}>
                  <NumberInput value={editing.moq} onChange={(value) => update({ moq: value })} step={0.001} />
                </Field>
                <Field label={isRtl ? 'أقصى كمية شراء' : 'Maximum order qty'}>
                  <NumberInput value={editing.maxOrderQty} onChange={(value) => update({ maxOrderQty: value })} step={0.001} />
                </Field>
                <Field label={isRtl ? 'حجم الدفعة' : 'Lot size'} hint={isRtl ? 'المضاعف اللي الكمية بتقرب له' : 'Quantity rounds up to this multiple'}>
                  <NumberInput value={editing.lotSize} onChange={(value) => update({ lotSize: value })} step={0.001} />
                </Field>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase mb-2">{isRtl ? 'التخزين والجودة' : 'Storage and quality'}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={isRtl ? 'موقع التخزين' : 'Storage location'}>
                  <TextInput value={editing.storageLocation || ''} onChange={(value) => update({ storageLocation: value })} placeholder={isRtl ? 'مثال: مخزن الخامات' : 'e.g. raw store'} />
                </Field>
                <Field label={isRtl ? 'مدة الصلاحية (أيام)' : 'Shelf life (days)'}>
                  <NumberInput value={editing.shelfLifeDays} onChange={(value) => update({ shelfLifeDays: value })} min={0} />
                </Field>
                <Field label={isRtl ? 'النبات' : 'Plant'}>
                  <TextInput value={editing.plant || ''} onChange={(value) => update({ plant: value })} />
                </Field>
                <div className="flex flex-col gap-1.5 justify-end">
                  <Toggle checked={editing.batchManaged} onChange={(value) => update({ batchManaged: value })} label={isRtl ? 'إدارة الباتش' : 'Batch management'} />
                  <Toggle checked={editing.expiryManaged} onChange={(value) => update({ expiryManaged: value })} label={isRtl ? 'إدارة الصلاحية' : 'Expiry management'} />
                  <Toggle checked={editing.qualityInspection} onChange={(value) => update({ qualityInspection: value })} label={isRtl ? 'فحص جودة مطلوب' : 'Quality inspection'} />
                </div>
              </div>
            </div>

            {(editing.missingFields?.length ?? 0) > 0 && (
              <Banner tone="warning">
                {isRtl ? 'حقول ناقصة: ' : 'Missing fields: '}
                {(editing.missingFields ?? []).join(' • ')}
              </Banner>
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
          subtitle={isRtl ? 'الملف اتقرأ. راجع قبل الحفظ — الأكواد الموجودة هتتحدّث.' : 'File parsed. Review before saving — existing codes are updated.'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setImportRows(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button variant="outline" onClick={() => downloadTemplate(IMPORT_COLUMNS, 'mrp-materials-template.xlsx')}>
                <FileSpreadsheet size={13} /> {isRtl ? 'تحميل القالب' : 'Template'}
              </Button>
              <Button onClick={confirmImport} disabled={saving}>{saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'تأكيد الاستيراد' : 'Confirm import'}</Button>
            </>
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                <Th>{isRtl ? 'التصنيف' : 'Category'}</Th>
                <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                <Th>{isRtl ? 'التوريد' : 'Procurement'}</Th>
                <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
              </tr>
            </thead>
            <tbody>
              {importRows.slice(0, 200).map((row) => (
                <tr key={row.code}>
                  <Td className="font-mono font-bold">{row.code}</Td>
                  <Td>{row.name}</Td>
                  <Td>{categoryLabel(row.category, isRtl)}</Td>
                  <Td>{row.baseUnit}</Td>
                  <Td>{row.procurementType || '—'}</Td>
                  <Td>{row.leadTimeDays}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {importRows.length > 200 && (
            <p className="text-[11px] text-zinc-500 mt-2">{isRtl ? `معروض أول 200 سطر من ${importRows.length}` : `Showing first 200 of ${importRows.length}`}</p>
          )}
        </Modal>
      )}

      <Card className="p-3">
        <div className="flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <Layers size={14} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            {isRtl
              ? 'ماستر المواد هنا مبني على ماستر الأصناف الموجود فعلاً في التطبيق (نفس الأكواد)، وبيضيف عليه حقول التخطيط والمشتريات من قسم 1.A. أي صنف بتضيفه هنا بيظهر كمان في شاشة التشغيل لدى الغير، لأنها نفس القائمة.'
              : 'This master builds on the item master already in the app (same codes) and adds the planning and purchasing fields from section 1.A. A material added here also appears in the processing screen, because it is the same list.'}
          </div>
        </div>
      </Card>
      <ImportReportModal lang={lang} report={importReport} onClose={() => setImportReport(null)} />

    </div>
  );
}
