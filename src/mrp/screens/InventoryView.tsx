import React, { useMemo, useState } from 'react';
import { Download, Lock, PackageCheck, Pencil, Plus, Trash2, Upload, Warehouse } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  NumberInput,
  Pagination,
  SearchInput,
  SectionTitle,
  Select,
  Table,
  Td,
  TextInput,
  Th,
} from '../ui';
import { ConfirmedReceipt, InventoryRecord, MaterialRecord, Reservation } from '../types';
import { downloadTemplate, readSpreadsheetFile } from '../dataService';
import { InventoryImportResult, mapInventoryRows } from '../importUtils';
import ImportReportModal from './ImportReportModal';

interface Props {
  lang: Language;
  materials: MaterialRecord[];
  inventory: InventoryRecord[];
  reservations: Reservation[];
  receipts: ConfirmedReceipt[];
  canEdit: boolean;
  onSaveInventory: (row: InventoryRecord) => Promise<void>;
  onDeleteInventory: (id: string) => Promise<void>;
  onImportInventory: (rows: InventoryRecord[]) => Promise<void>;
  onSaveReservation: (row: Reservation) => Promise<void>;
  onDeleteReservation: (id: string) => Promise<void>;
  onSaveReceipt: (row: ConfirmedReceipt) => Promise<void>;
  onDeleteReceipt: (id: string) => Promise<void>;
}

type Segment = 'stock' | 'reservations' | 'receipts';

const blankStock = (): InventoryRecord => ({
  id: '',
  itemCode: '',
  warehouse: 'المخزن الرئيسي',
  storageLocation: '',
  batch: '',
  expiryDate: '',
  bookQty: 0,
  qualityQty: 0,
  blockedQty: 0,
  inTransitQty: 0,
});

const blankReservation = (): Reservation => ({
  id: '',
  itemCode: '',
  qty: 0,
  needDate: new Date().toISOString().slice(0, 10),
  reference: '',
  customer: '',
  status: 'open',
});

const blankReceipt = (): ConfirmedReceipt => ({
  id: '',
  itemCode: '',
  qty: 0,
  expectedDate: new Date().toISOString().slice(0, 10),
  type: 'PurchaseOrder',
  reference: '',
  supplierId: '',
  confirmed: true,
});

export default function InventoryView({
  lang,
  materials,
  inventory,
  reservations,
  receipts,
  canEdit,
  onSaveInventory,
  onDeleteInventory,
  onImportInventory,
  onSaveReservation,
  onDeleteReservation,
  onSaveReceipt,
  onDeleteReceipt,
}: Props) {
  const isRtl = lang === 'ar';
  const [segment, setSegment] = useState<Segment>('stock');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editingStock, setEditingStock] = useState<InventoryRecord | null>(null);
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [editingReceipt, setEditingReceipt] = useState<ConfirmedReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [importReport, setImportReport] = useState<InventoryImportResult | null>(null);

  const nameOf = useMemo(() => {
    const map = new Map<string, string>();
    materials.forEach((material) => map.set(material.code, material.name || ''));
    return map;
  }, [materials]);

  const availableOf = (row: InventoryRecord) => {
    const reserved = reservations
      .filter((entry) => entry.itemCode === row.itemCode && entry.status === 'open')
      .reduce((sum, entry) => sum + (entry.qty || 0), 0);
    return (row.bookQty || 0) - (row.qualityQty || 0) - (row.blockedQty || 0) - reserved;
  };

  const filterRows = <T extends { itemCode: string }>(rows: T[]) =>
    rows.filter((row) => {
      if (!search.trim()) return true;
      const needle = search.trim().toLowerCase();
      return (
        (row.itemCode || '').toLowerCase().includes(needle) ||
        (nameOf.get(row.itemCode) || '').toLowerCase().includes(needle)
      );
    });

  const stockRows = filterRows(inventory);
  const reservationRows = filterRows(reservations);
  const receiptRows = filterRows(receipts);

  const activeRows = segment === 'stock' ? stockRows : segment === 'reservations' ? reservationRows : receiptRows;
  const pageSize = 12;
  const pageCount = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  const importStock = async (file: File | undefined) => {
    if (!file) return;
    try {
      setBusy(true);
      const rawRows = await readSpreadsheetFile(file);
      if (rawRows.length === 0) {
        toast.error(isRtl ? 'الملف فاضي أو مفيهوش صفوف مقروءة.' : 'The file is empty or has no readable rows.');
        return;
      }
      const result = mapInventoryRows(rawRows, materials, { isRtl });
      if (result.rows.length > 0) {
        await onImportInventory(result.rows);
      }
      setImportReport(result);
      if (result.rows.length === 0) {
        toast.error(isRtl ? 'مفيش صف اتقبل — شوف تفاصيل الرفض.' : 'No row was accepted — see the rejection details.');
      } else if (result.rejected.length > 0) {
        toast.warning(
          isRtl
            ? `اتسجل ${result.rows.length} صف واترفض ${result.rejected.length} — شوف التفاصيل`
            : `${result.rows.length} rows imported, ${result.rejected.length} rejected — see details`,
        );
      } else {
        toast.success(isRtl ? `اتسجل ${result.rows.length} صف من ${result.totalRows}` : `${result.rows.length} rows imported of ${result.totalRows}`);
      }
    } catch (error: any) {
      toast.error(error?.message || 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const segments: { id: Segment; label: string; count: number; icon: any }[] = [
    { id: 'stock', label: isRtl ? 'أرصدة المخزون' : 'Stock snapshot', count: inventory.length, icon: Warehouse },
    { id: 'reservations', label: isRtl ? 'الحجوزات' : 'Reservations', count: reservations.length, icon: Lock },
    { id: 'receipts', label: isRtl ? 'الإمدادات المؤكدة' : 'Confirmed supply', count: receipts.length, icon: PackageCheck },
  ];

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'مدخلات التخطيط: المخزون والحجوزات والإمدادات' : 'Planning inputs: stock, reservations and supply'}
          subtitle={
            isRtl
              ? 'المحرك بيخصم المتاح بعد الحجز ويضيف الإمدادات المؤكدة قبل ما يحسب صافي الاحتياج. الأرصدة هنا لقطة للتخطيط، مش دفتر مخزون، وبتتحدث بالاستيراد من الشيت أو يدويًا.'
              : 'The engine nets available stock after reservations and adds confirmed supply before it calculates net requirements. Stock here is a planning snapshot, not a stock ledger; it is updated by sheet import or manually.'
          }
        />

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex flex-wrap gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/60 rounded-xl">
            {segments.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setSegment(item.id);
                  setPage(1);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  segment === item.id ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 shadow-sm' : 'text-zinc-500'
                }`}
              >
                <item.icon size={12} />
                {item.label}
                {item.count > 0 && <span className="text-[9px] px-1 rounded bg-zinc-200 dark:bg-zinc-700">{item.count}</span>}
              </button>
            ))}
          </div>
          <div className="flex-1 min-w-[180px]">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={isRtl ? 'بحث بالكود أو الاسم…' : 'Search code or name…'} />
          </div>
          {canEdit && segment === 'stock' && (
            <>
              <Button size="sm" variant="outline" onClick={() => downloadTemplate(['itemCode', 'warehouse', 'bookQty', 'qualityQty', 'blockedQty', 'expiryDate'], 'mrp_inventory_template.xlsx')}>
                <Download size={13} /> {isRtl ? 'تنزيل قالب' : 'Template'}
              </Button>
              <label className="inline-flex">
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => importStock(event.target.files?.[0])} />
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800">
                  <Upload size={13} /> {busy ? (isRtl ? 'جاري الاستيراد…' : 'Importing…') : isRtl ? 'استيراد Excel' : 'Import Excel'}
                </span>
              </label>
            </>
          )}
          {canEdit && (
            <Button
              size="sm"
              onClick={() => {
                if (segment === 'stock') setEditingStock(blankStock());
                else if (segment === 'reservations') setEditingReservation(blankReservation());
                else setEditingReceipt(blankReceipt());
              }}
            >
              <Plus size={13} />
              {segment === 'stock' ? (isRtl ? 'رصيد جديد' : 'New row') : segment === 'reservations' ? (isRtl ? 'حجز جديد' : 'New reservation') : (isRtl ? 'إمداد جديد' : 'New supply')}
            </Button>
          )}
        </div>
      </Card>

      <Card>
        {activeRows.length === 0 ? (
          <EmptyState
            icon={<Warehouse size={18} />}
            title={isRtl ? 'مفيش بيانات هنا لسه' : 'Nothing here yet'}
            hint={
              segment === 'stock'
                ? isRtl
                  ? 'استورد أرصدة المخزون من Excel أو أدخلها يدويًا. من غير أرصدة المحرك هيفترض إن المتاح صفر وهيعتبر كل الاحتياج نقص.'
                  : 'Import stock from Excel or add rows manually. Without stock the engine assumes zero available and treats all demand as shortage.'
                : isRtl
                  ? 'سجّل الحجوزات والإمدادات المؤكدة عشان المحرك يخصمها ويضيفها في مكانها الصح.'
                  : 'Record reservations and confirmed supply so the engine nets and adds them correctly.'
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  {segment === 'stock' && (
                    <>
                      <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                      <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                      <Th>{isRtl ? 'المخزن' : 'Warehouse'}</Th>
                      <Th>{isRtl ? 'الموقع' : 'Location'}</Th>
                      <Th>{isRtl ? 'الرصيد الدفتري' : 'Book'}</Th>
                      <Th>{isRtl ? 'فحص جودة' : 'Quality'}</Th>
                      <Th>{isRtl ? 'موقوف' : 'Blocked'}</Th>
                      <Th>{isRtl ? 'المتاح للتخطيط' : 'Available'}</Th>
                      <Th>{isRtl ? 'الصلاحية' : 'Expiry'}</Th>
                      <Th>{''}</Th>
                    </>
                  )}
                  {segment === 'reservations' && (
                    <>
                      <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                      <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                      <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                      <Th>{isRtl ? 'تاريخ الاحتياج' : 'Need date'}</Th>
                      <Th>{isRtl ? 'المرجع' : 'Reference'}</Th>
                      <Th>{isRtl ? 'العميل' : 'Customer'}</Th>
                      <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                      <Th>{''}</Th>
                    </>
                  )}
                  {segment === 'receipts' && (
                    <>
                      <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                      <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                      <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                      <Th>{isRtl ? 'تاريخ الوصول' : 'Expected'}</Th>
                      <Th>{isRtl ? 'النوع' : 'Type'}</Th>
                      <Th>{isRtl ? 'المرجع' : 'Reference'}</Th>
                      <Th>{isRtl ? 'مؤكد؟' : 'Confirmed'}</Th>
                      <Th>{''}</Th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {activeRows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((row: any, index) => (
                  <tr key={row.id || index}>
                    <Td className="font-bold">{row.itemCode}</Td>
                    <Td>{nameOf.get(row.itemCode) || row.itemName || '-'}</Td>
                    {segment === 'stock' && (
                      <>
                        <Td>{row.warehouse}</Td>
                        <Td>{row.storageLocation || '-'}</Td>
                        <Td>{row.bookQty}</Td>
                        <Td>{row.qualityQty || 0}</Td>
                        <Td>{row.blockedQty || 0}</Td>
                        <Td className={availableOf(row) < 0 ? 'text-red-600 font-bold' : 'font-bold text-emerald-700'}>
                          {availableOf(row).toFixed(2)}
                        </Td>
                        <Td>{row.expiryDate || '-'}</Td>
                      </>
                    )}
                    {segment === 'reservations' && (
                      <>
                        <Td className="font-bold">{row.qty}</Td>
                        <Td>{row.needDate}</Td>
                        <Td>{row.reference || '-'}</Td>
                        <Td>{row.customer || '-'}</Td>
                        <Td>
                          <Badge tone={row.status === 'open' ? 'amber' : 'zinc'}>{row.status === 'open' ? (isRtl ? 'مفتوح' : 'Open') : isRtl ? 'مفرج عنه' : 'Released'}</Badge>
                        </Td>
                      </>
                    )}
                    {segment === 'receipts' && (
                      <>
                        <Td className="font-bold">{row.qty}</Td>
                        <Td>{row.expectedDate}</Td>
                        <Td>{row.type === 'PurchaseOrder' ? (isRtl ? 'أمر شراء' : 'PO') : row.type === 'ProductionOrder' ? (isRtl ? 'أمر إنتاج' : 'Prod. order') : isRtl ? 'تحويل' : 'Transfer'}</Td>
                        <Td>{row.reference || '-'}</Td>
                        <Td>
                          <Badge tone={row.confirmed ? 'emerald' : 'red'}>{row.confirmed ? (isRtl ? 'مؤكد' : 'Confirmed') : isRtl ? 'غير مؤكد' : 'Unconfirmed'}</Badge>
                        </Td>
                      </>
                    )}
                    <Td>
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button
                            className="p-1 rounded text-zinc-400 hover:text-emerald-700 cursor-pointer"
                            onClick={() => {
                              if (segment === 'stock') setEditingStock({ ...row });
                              else if (segment === 'reservations') setEditingReservation({ ...row });
                              else setEditingReceipt({ ...row });
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            className="p-1 rounded text-zinc-400 hover:text-red-600 cursor-pointer"
                            onClick={async () => {
                              try {
                                if (segment === 'stock') await onDeleteInventory(row.id);
                                else if (segment === 'reservations') await onDeleteReservation(row.id);
                                else await onDeleteReceipt(row.id);
                              } catch (error: any) {
                                toast.error(error?.message || 'Delete failed');
                              }
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={currentPage} pageCount={pageCount} total={activeRows.length} onChange={setPage} isRtl={isRtl} />
          </>
        )}
      </Card>

      {importReport && (
        <Card className="p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <Badge tone="emerald">{isRtl ? `اتسجل ${importReport.rows.length}` : `${importReport.rows.length} imported`}</Badge>
              {importReport.rejected.length > 0 && <Badge tone="red">{isRtl ? `اترفض ${importReport.rejected.length}` : `${importReport.rejected.length} rejected`}</Badge>}
              {importReport.warnings.length > 0 && <Badge tone="amber">{isRtl ? `تنبيهات ${importReport.warnings.length}` : `${importReport.warnings.length} warnings`}</Badge>}
              <span className="text-zinc-500 font-normal">
                {isRtl ? `من إجمالي ${importReport.totalRows} صف في الملف` : `of ${importReport.totalRows} rows in the file`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setImportReport(null)}>
                {isRtl ? 'إغلاق التقرير' : 'Dismiss'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <ImportReportModal lang={lang} report={importReport} onClose={() => setImportReport(null)} />

      <Modal
        open={Boolean(editingStock)}
        onClose={() => setEditingStock(null)}
        title={isRtl ? 'رصيد مخزون' : 'Stock row'}
        subtitle={isRtl ? 'الرصيد الدفتري بيتخصم منه الفحص والموقوف والحجوزات قبل التخطيط.' : 'Book stock is netted of quality, blocked and reservations before planning.'}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditingStock(null)}>
              {isRtl ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              size="sm"
              disabled={!editingStock?.itemCode}
              onClick={async () => {
                if (!editingStock) return;
                try {
                  await onSaveInventory(editingStock);
                  setEditingStock(null);
                  toast.success(isRtl ? 'تم الحفظ' : 'Saved');
                } catch (error: any) {
                  toast.error(error?.message || 'Save failed');
                }
              }}
            >
              {isRtl ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        {editingStock && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={isRtl ? 'كود الصنف' : 'Item code'} required>
              <TextInput value={editingStock.itemCode} onChange={(value) => setEditingStock({ ...editingStock, itemCode: value })} list="mrp-material-codes" />
            </Field>
            <Field label={isRtl ? 'المخزن' : 'Warehouse'}>
              <TextInput value={editingStock.warehouse} onChange={(value) => setEditingStock({ ...editingStock, warehouse: value })} />
            </Field>
            <Field label={isRtl ? 'الموقع التخزيني' : 'Storage location'}>
              <TextInput value={editingStock.storageLocation || ''} onChange={(value) => setEditingStock({ ...editingStock, storageLocation: value })} />
            </Field>
            <Field label={isRtl ? 'التشغيلة' : 'Batch'}>
              <TextInput value={editingStock.batch || ''} onChange={(value) => setEditingStock({ ...editingStock, batch: value })} />
            </Field>
            <Field label={isRtl ? 'الرصيد الدفتري' : 'Book qty'}>
              <NumberInput value={editingStock.bookQty} onChange={(value) => setEditingStock({ ...editingStock, bookQty: value })} />
            </Field>
            <Field label={isRtl ? 'مخزون فحص الجودة' : 'Quality stock'}>
              <NumberInput value={editingStock.qualityQty} onChange={(value) => setEditingStock({ ...editingStock, qualityQty: value })} />
            </Field>
            <Field label={isRtl ? 'مخزون موقوف' : 'Blocked stock'}>
              <NumberInput value={editingStock.blockedQty} onChange={(value) => setEditingStock({ ...editingStock, blockedQty: value })} />
            </Field>
            <Field label={isRtl ? 'في الطريق' : 'In transit'}>
              <NumberInput value={editingStock.inTransitQty} onChange={(value) => setEditingStock({ ...editingStock, inTransitQty: value })} />
            </Field>
            <Field label={isRtl ? 'تاريخ الصلاحية' : 'Expiry date'}>
              <TextInput type="date" value={editingStock.expiryDate || ''} onChange={(value) => setEditingStock({ ...editingStock, expiryDate: value })} />
            </Field>
            <datalist id="mrp-material-codes">
              {materials.slice(0, 500).map((material) => (
                <option key={material.code} value={material.code}>
                  {material.name}
                </option>
              ))}
            </datalist>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editingReservation)}
        onClose={() => setEditingReservation(null)}
        title={isRtl ? 'حجز مخزون' : 'Stock reservation'}
        subtitle={isRtl ? 'الكمية المحجوزة بتتخصم من المتاح فورًا لأنها متعهد بها لطلب تاني.' : 'Reserved quantity is removed from availability immediately because it is promised to another order.'}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditingReservation(null)}>
              {isRtl ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              size="sm"
              disabled={!editingReservation?.itemCode}
              onClick={async () => {
                if (!editingReservation) return;
                try {
                  await onSaveReservation(editingReservation);
                  setEditingReservation(null);
                  toast.success(isRtl ? 'تم الحفظ' : 'Saved');
                } catch (error: any) {
                  toast.error(error?.message || 'Save failed');
                }
              }}
            >
              {isRtl ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        {editingReservation && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={isRtl ? 'كود الصنف' : 'Item code'} required>
              <TextInput value={editingReservation.itemCode} onChange={(value) => setEditingReservation({ ...editingReservation, itemCode: value })} list="mrp-material-codes" />
            </Field>
            <Field label={isRtl ? 'الكمية' : 'Quantity'}>
              <NumberInput value={editingReservation.qty} onChange={(value) => setEditingReservation({ ...editingReservation, qty: value })} />
            </Field>
            <Field label={isRtl ? 'تاريخ الاحتياج' : 'Need date'}>
              <TextInput type="date" value={editingReservation.needDate} onChange={(value) => setEditingReservation({ ...editingReservation, needDate: value })} />
            </Field>
            <Field label={isRtl ? 'المرجع' : 'Reference'}>
              <TextInput value={editingReservation.reference || ''} onChange={(value) => setEditingReservation({ ...editingReservation, reference: value })} />
            </Field>
            <Field label={isRtl ? 'العميل' : 'Customer'}>
              <TextInput value={editingReservation.customer || ''} onChange={(value) => setEditingReservation({ ...editingReservation, customer: value })} />
            </Field>
            <Field label={isRtl ? 'الحالة' : 'Status'}>
              <Select
                value={editingReservation.status}
                onChange={(value) => setEditingReservation({ ...editingReservation, status: value as Reservation['status'] })}
                options={[
                  { value: 'open', label: isRtl ? 'مفتوح' : 'Open' },
                  { value: 'released', label: isRtl ? 'مفرج عنه' : 'Released' },
                ]}
              />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editingReceipt)}
        onClose={() => setEditingReceipt(null)}
        title={isRtl ? 'إمداد متوقع' : 'Expected supply'}
        subtitle={isRtl ? 'أمر شراء أو إنتاج أو تحويل متوقع وصوله. غير المؤكد بيتحسب بس عليه تنبيه.' : 'An expected purchase order, production order or transfer. Unconfirmed supply still counts but raises an exception.'}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditingReceipt(null)}>
              {isRtl ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              size="sm"
              disabled={!editingReceipt?.itemCode}
              onClick={async () => {
                if (!editingReceipt) return;
                try {
                  await onSaveReceipt(editingReceipt);
                  setEditingReceipt(null);
                  toast.success(isRtl ? 'تم الحفظ' : 'Saved');
                } catch (error: any) {
                  toast.error(error?.message || 'Save failed');
                }
              }}
            >
              {isRtl ? 'حفظ' : 'Save'}
            </Button>
          </>
        }
      >
        {editingReceipt && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={isRtl ? 'كود الصنف' : 'Item code'} required>
              <TextInput value={editingReceipt.itemCode} onChange={(value) => setEditingReceipt({ ...editingReceipt, itemCode: value })} list="mrp-material-codes" />
            </Field>
            <Field label={isRtl ? 'الكمية' : 'Quantity'}>
              <NumberInput value={editingReceipt.qty} onChange={(value) => setEditingReceipt({ ...editingReceipt, qty: value })} />
            </Field>
            <Field label={isRtl ? 'تاريخ الوصول المتوقع' : 'Expected date'}>
              <TextInput type="date" value={editingReceipt.expectedDate} onChange={(value) => setEditingReceipt({ ...editingReceipt, expectedDate: value })} />
            </Field>
            <Field label={isRtl ? 'النوع' : 'Type'}>
              <Select
                value={editingReceipt.type}
                onChange={(value) => setEditingReceipt({ ...editingReceipt, type: value as ConfirmedReceipt['type'] })}
                options={[
                  { value: 'PurchaseOrder', label: isRtl ? 'أمر شراء' : 'Purchase order' },
                  { value: 'ProductionOrder', label: isRtl ? 'أمر إنتاج' : 'Production order' },
                  { value: 'Transfer', label: isRtl ? 'تحويل بين مخازن' : 'Transfer' },
                ]}
              />
            </Field>
            <Field label={isRtl ? 'المرجع' : 'Reference'}>
              <TextInput value={editingReceipt.reference || ''} onChange={(value) => setEditingReceipt({ ...editingReceipt, reference: value })} />
            </Field>
            <Field label={isRtl ? 'مؤكد؟' : 'Confirmed?'}>
              <Select
                value={editingReceipt.confirmed ? 'yes' : 'no'}
                onChange={(value) => setEditingReceipt({ ...editingReceipt, confirmed: value === 'yes' })}
                options={[
                  { value: 'yes', label: isRtl ? 'مؤكد' : 'Confirmed' },
                  { value: 'no', label: isRtl ? 'غير مؤكد' : 'Unconfirmed' },
                ]}
              />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
