import React, { useMemo, useState } from 'react';
import { Plus, Upload, Download, Trash2, Truck, Package, FileSpreadsheet } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import { MaterialRecord, Supplier, SupplierItem } from '../types';
import { cell, downloadTemplate, exportRowsToExcel, numberOf, readSpreadsheetFile } from '../dataService';
import { Badge, Banner, Button, Card, EmptyState, Field, Modal, NumberInput, SearchInput, Select, StatCard, Table, Td, TextInput, Th } from '../ui';

interface Props {
  lang: Language;
  suppliers: Supplier[];
  supplierItems: SupplierItem[];
  materials: MaterialRecord[];
  canEdit: boolean;
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteSupplier: (id: string) => Promise<void>;
  onSaveSupplierItem: (row: SupplierItem) => Promise<void>;
  onDeleteSupplierItem: (id: string) => Promise<void>;
}

const blankSupplier = (): Supplier => ({ id: '', code: '', name: '', leadTimeDays: 0, status: 'Active' });

const blankSupplierItem = (): SupplierItem => ({
  id: '',
  supplierId: '',
  itemCode: '',
  purchaseUnit: 'كجم',
  conversionFactor: 1,
  price: 0,
  currency: 'ج.م',
  leadTimeDays: 0,
  moq: 0,
  lotMultiple: 0,
  isPreferred: false,
});

const SUPPLIER_ITEM_COLUMNS = ['كود المورد', 'كود الصنف', 'وحدة الشراء', 'معامل التحويل', 'السعر', 'العملة', 'مدة التوريد', 'أقل كمية', 'مضاعف الدفعة', 'مورد مفضل'];

export default function SuppliersView({
  lang,
  suppliers,
  supplierItems,
  materials,
  canEdit,
  onSaveSupplier,
  onDeleteSupplier,
  onSaveSupplierItem,
  onDeleteSupplierItem,
}: Props) {
  const isRtl = lang === 'ar';
  const [tab, setTab] = useState<'suppliers' | 'items'>('suppliers');
  const [search, setSearch] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editingItem, setEditingItem] = useState<SupplierItem | null>(null);
  const [importRows, setImportRows] = useState<SupplierItem[] | null>(null);
  const [saving, setSaving] = useState(false);

  const supplierById = useMemo(() => new Map(suppliers.map((supplier) => [supplier.id, supplier])), [suppliers]);
  const materialByCode = useMemo(() => new Map(materials.map((material) => [material.code, material])), [materials]);

  const filteredSuppliers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return suppliers;
    return suppliers.filter((supplier) => `${supplier.code} ${supplier.name} ${supplier.contactName || ''}`.toLowerCase().includes(term));
  }, [suppliers, search]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return supplierItems;
    return supplierItems.filter((row) =>
      `${row.itemCode} ${row.itemName || ''} ${supplierById.get(row.supplierId)?.name || ''}`.toLowerCase().includes(term),
    );
  }, [supplierItems, search, supplierById]);

  const saveSupplier = async () => {
    if (!editingSupplier) return;
    if (!editingSupplier.code.trim() || !editingSupplier.name.trim()) {
      toast.error(isRtl ? 'كود المورد واسمه مطلوبين' : 'Supplier code and name are required');
      return;
    }
    setSaving(true);
    try {
      await onSaveSupplier(editingSupplier);
      toast.success(isRtl ? 'تم حفظ المورد' : 'Supplier saved');
      setEditingSupplier(null);
    } catch (error: any) {
      toast.error(error?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const saveItem = async () => {
    if (!editingItem) return;
    if (!editingItem.supplierId || !editingItem.itemCode.trim()) {
      toast.error(isRtl ? 'اختار المورد وكود الصنف' : 'Pick a supplier and an item code');
      return;
    }
    setSaving(true);
    try {
      await onSaveSupplierItem({ ...editingItem, supplierName: supplierById.get(editingItem.supplierId)?.name || '' });
      toast.success(isRtl ? 'تم حفظ سعر/مدة التوريد' : 'Supplier item saved');
      setEditingItem(null);
    } catch (error: any) {
      toast.error(error?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    try {
      const rows = await readSpreadsheetFile(file);
      const parsed = rows
        .map((row) => {
          const supplierCode = cell(row, ['كود المورد', 'المورد', 'supplier']);
          const itemCode = cell(row, ['كود الصنف', 'الصنف', 'item']);
          if (!itemCode) return null;
          const supplier = suppliers.find((entry) => entry.code === supplierCode || entry.name === supplierCode || entry.id === supplierCode);
          if (!supplier) return null;
          return {
            ...blankSupplierItem(),
            supplierId: supplier.id,
            supplierName: supplier.name,
            itemCode,
            purchaseUnit: cell(row, ['وحدة الشراء', 'الوحدة', 'unit']) || 'كجم',
            conversionFactor: numberOf(row, ['معامل التحويل', 'conversion'], 1) || 1,
            price: numberOf(row, ['السعر', 'price'], 0),
            currency: cell(row, ['العملة', 'currency']) || 'ج.م',
            leadTimeDays: numberOf(row, ['مدة التوريد', 'lead time'], 0),
            moq: numberOf(row, ['أقل كمية', 'moq'], 0),
            lotMultiple: numberOf(row, ['مضاعف الدفعة', 'multiple'], 0),
            isPreferred: ['1', 'true', 'نعم', 'yes'].includes(cell(row, ['مورد مفضل', 'preferred']).toLowerCase()),
          } as SupplierItem;
        })
        .filter(Boolean) as SupplierItem[];
      if (parsed.length === 0) {
        toast.error(isRtl ? 'مفيش سطور مطابقة لموردين مسجلين. سجّل الموردين الأول.' : 'No rows matched a registered supplier. Add suppliers first.');
        return;
      }
      setImportRows(parsed);
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر قراءة الملف' : 'Could not read the file');
    }
  };

  const confirmImport = async () => {
    if (!importRows) return;
    setSaving(true);
    try {
      for (const row of importRows) await onSaveSupplierItem(row);
      toast.success(isRtl ? `تم استيراد ${importRows.length} سطر` : `${importRows.length} rows imported`);
      setImportRows(null);
    } catch (error: any) {
      toast.error(error?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={isRtl ? 'الموردين' : 'Suppliers'} value={String(suppliers.length)} />
        <StatCard label={isRtl ? 'موردين نشطين' : 'Active suppliers'} value={String(suppliers.filter((supplier) => supplier.status === 'Active').length)} tone="emerald" />
        <StatCard label={isRtl ? 'أصناف بمدة توريد' : 'Supplier-item records'} value={String(supplierItems.length)} tone="blue" />
        <StatCard
          label={isRtl ? 'متوسط مدة التوريد' : 'Average lead time'}
          value={`${suppliers.length ? Math.round(suppliers.reduce((sum, supplier) => sum + (supplier.leadTimeDays || 0), 0) / suppliers.length) : 0} ${isRtl ? 'يوم' : 'days'}`}
          tone="amber"
        />
      </div>

      <Card>
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
            <button
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 text-[11px] font-bold cursor-pointer ${tab === 'suppliers' ? 'bg-emerald-600 text-white' : 'text-zinc-600 dark:text-zinc-300'}`}
            >
              {isRtl ? 'الموردين' : 'Suppliers'}
            </button>
            <button
              onClick={() => setTab('items')}
              className={`px-3 py-1.5 text-[11px] font-bold cursor-pointer ${tab === 'items' ? 'bg-emerald-600 text-white' : 'text-zinc-600 dark:text-zinc-300'}`}
            >
              {isRtl ? 'أسعار ومدد التوريد' : 'Prices and lead times'}
            </button>
          </div>
          <div className="w-full sm:w-56">
            <SearchInput value={search} onChange={setSearch} placeholder={isRtl ? 'بحث…' : 'Search…'} />
          </div>
          <div className="flex items-center gap-1.5 ms-auto">
            {tab === 'suppliers' ? (
              <>
                <Button variant="outline" size="sm" onClick={() => exportRowsToExcel(suppliers.map((supplier) => ({ 'كود المورد': supplier.code, 'الاسم': supplier.name, 'مدة التوريد': supplier.leadTimeDays, 'الهاتف': supplier.phone || '', 'الحالة': supplier.status })), 'mrp-suppliers.xlsx', 'Suppliers')}>
                  <Download size={13} /> {isRtl ? 'تصدير' : 'Export'}
                </Button>
                <Button size="sm" onClick={() => (canEdit ? setEditingSupplier(blankSupplier()) : toast.error(isRtl ? 'عرض فقط' : 'Read only'))}>
                  <Plus size={13} /> {isRtl ? 'مورد جديد' : 'New supplier'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => downloadTemplate(SUPPLIER_ITEM_COLUMNS, 'mrp-supplier-items-template.xlsx')}>
                  <FileSpreadsheet size={13} /> {isRtl ? 'القالب' : 'Template'}
                </Button>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                  <Upload size={13} />
                  {isRtl ? 'استيراد' : 'Import'}
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => handleFile(event.target.files?.[0] ?? null)} disabled={!canEdit} />
                </label>
                <Button size="sm" onClick={() => (canEdit ? setEditingItem(blankSupplierItem()) : toast.error(isRtl ? 'عرض فقط' : 'Read only'))}>
                  <Plus size={13} /> {isRtl ? 'سطر جديد' : 'New record'}
                </Button>
              </>
            )}
          </div>
        </div>

        {tab === 'suppliers' ? (
          filteredSuppliers.length === 0 ? (
            <EmptyState
              icon={<Truck size={18} />}
              title={isRtl ? 'مفيش موردين مسجلين' : 'No suppliers yet'}
              hint={
                isRtl
                  ? 'التطبيق الحالي بيستخدم اسم مركز التكلفة في شيت الفريش واسم حر في أمر التوريد. MRP محتاج مورد بكود ومدة توريد عشان يحسب تاريخ إصدار طلب الشراء. سجّل الموردين اللي بتتعامل معاهم فعلاً.'
                  : 'The app currently uses the cost-centre name from the fresh sheet and free text on purchase orders. MRP needs a supplier with a code and a lead time to back-calculate the order date. Add the suppliers you actually buy from.'
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                  <Th>{isRtl ? 'الاسم' : 'Name'}</Th>
                  <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
                  <Th>{isRtl ? 'جهة الاتصال' : 'Contact'}</Th>
                  <Th>{isRtl ? 'السداد' : 'Payment'}</Th>
                  <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((supplier) => (
                  <tr key={supplier.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40">
                    <Td className="font-mono font-bold">{supplier.code}</Td>
                    <Td className="font-bold">{supplier.name}</Td>
                    <Td>{supplier.leadTimeDays} {isRtl ? 'يوم' : 'd'}</Td>
                    <Td className="text-[10px]">{[supplier.contactName, supplier.phone].filter(Boolean).join(' • ') || '—'}</Td>
                    <Td>{supplier.paymentTerms || '—'}</Td>
                    <Td><Badge tone={supplier.status === 'Active' ? 'emerald' : 'red'}>{supplier.status === 'Active' ? (isRtl ? 'نشط' : 'Active') : (isRtl ? 'موقوف' : 'Blocked')}</Badge></Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <button onClick={() => canEdit && setEditingSupplier({ ...supplier })} className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-600 cursor-pointer">
                          <Package size={12} />
                        </button>
                        <button
                          onClick={async () => {
                            if (!canEdit) return;
                            if (!window.confirm(isRtl ? 'حذف المورد؟' : 'Delete supplier?')) return;
                            await onDeleteSupplier(supplier.id);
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
          )
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon={<Package size={18} />}
            title={isRtl ? 'مفيش أسعار أو مدد توريد مسجلة' : 'No supplier prices or lead times'}
            hint={isRtl ? 'لكل مورد وصنف: وحدة الشراء ومعامل التحويل والسعر ومدة التوريد وأقل كمية ومضاعف الدفعة. دي اللي المحرك هيبني عليها تاريخ إصدار الطلب.' : 'Per supplier and item: purchase unit, conversion, price, lead time, MOQ and lot multiple. The engine uses these for the order date.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'المورد' : 'Supplier'}</Th>
                <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                <Th>{isRtl ? 'السعر' : 'Price'}</Th>
                <Th>{isRtl ? 'وحدة الشراء' : 'Purchase unit'}</Th>
                <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
                <Th>{isRtl ? 'أقل كمية' : 'MOQ'}</Th>
                <Th>{isRtl ? 'المضاعف' : 'Multiple'}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((row) => (
                <tr key={row.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40">
                  <Td className="font-bold">{supplierById.get(row.supplierId)?.name || row.supplierName || row.supplierId}</Td>
                  <Td>
                    <div className="font-mono font-bold">{row.itemCode}</div>
                    <div className="text-[10px] text-zinc-500">{row.itemName || materialByCode.get(row.itemCode)?.name || ''}</div>
                  </Td>
                  <Td className="font-bold">{row.price.toLocaleString()} {row.currency}</Td>
                  <Td>{row.purchaseUnit} {row.conversionFactor !== 1 ? `(× ${row.conversionFactor})` : ''}</Td>
                  <Td>{row.leadTimeDays}</Td>
                  <Td>{row.moq || '—'}</Td>
                  <Td>{row.lotMultiple || '—'}</Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      {row.isPreferred && <Badge tone="emerald">{isRtl ? 'مفضل' : 'Preferred'}</Badge>}
                      <button onClick={() => canEdit && setEditingItem({ ...row })} className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-600 cursor-pointer">
                        <Package size={12} />
                      </button>
                      <button
                        onClick={async () => {
                          if (!canEdit) return;
                          await onDeleteSupplierItem(row.id);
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
        )}
      </Card>

      {editingSupplier && (
        <Modal
          open
          onClose={() => setEditingSupplier(null)}
          title={editingSupplier.id ? isRtl ? 'تعديل مورد' : 'Edit supplier' : isRtl ? 'مورد جديد' : 'New supplier'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditingSupplier(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={saveSupplier} disabled={saving}>{isRtl ? 'حفظ' : 'Save'}</Button>
            </>
          }
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={isRtl ? 'كود المورد' : 'Supplier code'} required>
              <TextInput value={editingSupplier.code} onChange={(value) => setEditingSupplier({ ...editingSupplier, code: value })} />
            </Field>
            <Field label={isRtl ? 'اسم المورد' : 'Supplier name'} required>
              <TextInput value={editingSupplier.name} onChange={(value) => setEditingSupplier({ ...editingSupplier, name: value })} />
            </Field>
            <Field label={isRtl ? 'مدة التوريد (أيام)' : 'Lead time (days)'}>
              <NumberInput value={editingSupplier.leadTimeDays} onChange={(value) => setEditingSupplier({ ...editingSupplier, leadTimeDays: value })} min={0} />
            </Field>
            <Field label={isRtl ? 'الحالة' : 'Status'}>
              <Select value={editingSupplier.status} onChange={(value) => setEditingSupplier({ ...editingSupplier, status: value as Supplier['status'] })} options={[{ value: 'Active', label: isRtl ? 'نشط' : 'Active' }, { value: 'Blocked', label: isRtl ? 'موقوف' : 'Blocked' }]} />
            </Field>
            <Field label={isRtl ? 'جهة الاتصال' : 'Contact'}>
              <TextInput value={editingSupplier.contactName || ''} onChange={(value) => setEditingSupplier({ ...editingSupplier, contactName: value })} />
            </Field>
            <Field label={isRtl ? 'الهاتف' : 'Phone'}>
              <TextInput value={editingSupplier.phone || ''} onChange={(value) => setEditingSupplier({ ...editingSupplier, phone: value })} />
            </Field>
            <Field label={isRtl ? 'طريقة السداد' : 'Payment terms'}>
              <TextInput value={editingSupplier.paymentTerms || ''} onChange={(value) => setEditingSupplier({ ...editingSupplier, paymentTerms: value })} />
            </Field>
            <Field label={isRtl ? 'ملاحظات' : 'Notes'}>
              <TextInput value={editingSupplier.notes || ''} onChange={(value) => setEditingSupplier({ ...editingSupplier, notes: value })} />
            </Field>
          </div>
        </Modal>
      )}

      {editingItem && (
        <Modal
          open
          onClose={() => setEditingItem(null)}
          title={isRtl ? 'سعر ومدة توريد' : 'Supplier item'}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditingItem(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={saveItem} disabled={saving}>{isRtl ? 'حفظ' : 'Save'}</Button>
            </>
          }
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={isRtl ? 'المورد' : 'Supplier'} required>
              <Select
                value={editingItem.supplierId}
                onChange={(value) => setEditingItem({ ...editingItem, supplierId: value })}
                placeholder={isRtl ? 'اختار المورد' : 'Select supplier'}
                options={suppliers.map((supplier) => ({ value: supplier.id, label: `${supplier.code} — ${supplier.name}` }))}
              />
            </Field>
            <Field label={isRtl ? 'كود الصنف' : 'Item code'} required>
              <TextInput value={editingItem.itemCode} onChange={(value) => setEditingItem({ ...editingItem, itemCode: value })} list="mrp-supplier-item-codes" />
            </Field>
            <Field label={isRtl ? 'السعر' : 'Price'}>
              <NumberInput value={editingItem.price} onChange={(value) => setEditingItem({ ...editingItem, price: value })} step={0.01} />
            </Field>
            <Field label={isRtl ? 'العملة' : 'Currency'}>
              <TextInput value={editingItem.currency} onChange={(value) => setEditingItem({ ...editingItem, currency: value })} />
            </Field>
            <Field label={isRtl ? 'وحدة الشراء' : 'Purchase unit'}>
              <TextInput value={editingItem.purchaseUnit} onChange={(value) => setEditingItem({ ...editingItem, purchaseUnit: value })} />
            </Field>
            <Field label={isRtl ? 'معامل التحويل للوحدة الأساسية' : 'Conversion to base unit'}>
              <NumberInput value={editingItem.conversionFactor} onChange={(value) => setEditingItem({ ...editingItem, conversionFactor: value })} step={0.001} />
            </Field>
            <Field label={isRtl ? 'مدة التوريد (أيام)' : 'Lead time (days)'}>
              <NumberInput value={editingItem.leadTimeDays} onChange={(value) => setEditingItem({ ...editingItem, leadTimeDays: value })} min={0} />
            </Field>
            <Field label={isRtl ? 'أقل كمية شراء' : 'MOQ'}>
              <NumberInput value={editingItem.moq} onChange={(value) => setEditingItem({ ...editingItem, moq: value })} step={0.001} />
            </Field>
            <Field label={isRtl ? 'مضاعف الدفعة' : 'Lot multiple'}>
              <NumberInput value={editingItem.lotMultiple} onChange={(value) => setEditingItem({ ...editingItem, lotMultiple: value })} step={0.001} />
            </Field>
            <Field label={isRtl ? 'مورد مفضل' : 'Preferred'}>
              <Select
                value={editingItem.isPreferred ? '1' : '0'}
                onChange={(value) => setEditingItem({ ...editingItem, isPreferred: value === '1' })}
                options={[
                  { value: '1', label: isRtl ? 'نعم' : 'Yes' },
                  { value: '0', label: isRtl ? 'لا' : 'No' },
                ]}
              />
            </Field>
          </div>
          <datalist id="mrp-supplier-item-codes">
            {materials.map((material) => (
              <option key={material.code} value={material.code} />
            ))}
          </datalist>
        </Modal>
      )}

      {importRows && (
        <Modal
          open
          onClose={() => setImportRows(null)}
          title={isRtl ? `مراجعة الاستيراد (${importRows.length})` : `Review import (${importRows.length})`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setImportRows(null)}>{isRtl ? 'إلغاء' : 'Cancel'}</Button>
              <Button onClick={confirmImport} disabled={saving}>{isRtl ? 'تأكيد' : 'Confirm'}</Button>
            </>
          }
        >
          <Banner tone="info">{isRtl ? 'كل سطر بيرتبط بمورد مسجل بالكود أو الاسم. السطور اللي ملهاش مورد بتتجاهل.' : 'Each row must match a registered supplier by code or name; unmatched rows are skipped.'}</Banner>
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'المورد' : 'Supplier'}</Th>
                <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                <Th>{isRtl ? 'السعر' : 'Price'}</Th>
                <Th>{isRtl ? 'مدة التوريد' : 'Lead time'}</Th>
              </tr>
            </thead>
            <tbody>
              {importRows.slice(0, 100).map((row, index) => (
                <tr key={index}>
                  <Td>{supplierById.get(row.supplierId)?.name}</Td>
                  <Td className="font-mono">{row.itemCode}</Td>
                  <Td>{row.price} {row.currency}</Td>
                  <Td>{row.leadTimeDays}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Modal>
      )}
    </div>
  );
}
