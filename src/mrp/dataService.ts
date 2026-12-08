import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  deleteDoc,
  orderBy,
} from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { db } from '../firebase';
import { COLLECTIONS } from '../constants';
import { convertToCsvUrl } from '../utils/sharedSheetConfig';
import { parseNumberLoose } from './importUtils';
import {
  DEFAULT_SALES_SHEET_URL,
  EXISTING_SETTINGS,
  MATERIAL_CATEGORIES,
  MRP_COLLECTIONS,
  REQUIRED_MATERIAL_FIELDS,
  defaultCalendar,
  defaultSettings,
  emptyMaterial,
} from './constants';
import {
  BomHeader,
  ConfirmedReceipt,
  DemandLine,
  InventoryRecord,
  MrpRunRecord,
  Reservation,
  MaterialAttributes,
  MaterialRecord,
  MrpSettings,
  PlanningCalendar,
  Supplier,
  SupplierItem,
  ApprovalRules,
  RequisitionRecord,
  SubcontractOrderRecord,
  TransferRecord,
  WorkOrderRecord,
  SimulationRecord,
  IssueRecord,
  IssueRequestRecord,
} from './types';
import { allocateIssue, availableOf, requestStatusOf } from './issueFlow';
import { PurchaseOrder } from '../types';
import { storageService } from '../services/storageService';

const stamp = () => new Date().toISOString();
const authorOf = (user?: { displayName?: string; username?: string } | null) =>
  user?.displayName || user?.username || '';

/* ------------------------------------------------------------------ */
/* Material master: existing process_items master + MRP attributes     */
/* ------------------------------------------------------------------ */

interface ProcessItemRow {
  code: string;
  name?: string;
  type?: string;
  direction?: string;
  process?: string;
  size?: string;
}

const toMaterialRecord = (code: string, attributes: Partial<MaterialAttributes> | undefined, base?: ProcessItemRow): MaterialRecord => {
  const merged: MaterialRecord = {
    ...emptyMaterial(code),
    ...(attributes ?? {}),
    code,
    name: (base?.name || attributes?.name || '').trim(),
    processItemType: base?.type,
    process: base?.process,
    direction: base?.direction,
    size: base?.size,
    attributesOnly: !base,
    missingFields: [],
  };

  const missing: string[] = [];
  REQUIRED_MATERIAL_FIELDS.forEach((field) => {
    const value = (merged as any)[field.key];
    if (typeof value === 'string' && !value.trim()) {
      missing.push(field.ar);
      return;
    }
    if (field.key === 'leadTimeDays' && Number(value) <= 0 && merged.procurementType !== 'Make') {
      missing.push(field.ar);
      return;
    }
    if (field.key === 'shelfLifeDays' && Number(value) <= 0 && merged.expiryManaged) {
      missing.push(field.ar);
    }
  });
  merged.missingFields = missing;

  return merged;
};

/** Live material master: process_items (existing) joined with mrp_materials (MRP attributes). */
export const subscribeMaterials = (
  onData: (records: MaterialRecord[]) => void,
  onError?: (error: unknown) => void,
) => {
  let baseItems: ProcessItemRow[] = [];
  let attributes = new Map<string, Partial<MaterialAttributes>>();

  const emit = () => {
    const codes = new Set<string>([...baseItems.map((item) => item.code), ...Array.from(attributes.keys())]);
    const baseByCode = new Map(baseItems.map((item) => [item.code, item]));
    const records = Array.from(codes)
      .filter(Boolean)
      .map((code) => toMaterialRecord(code, attributes.get(code), baseByCode.get(code)))
      .sort((a, b) => a.code.localeCompare(b.code));
    onData(records);
  };

  const unsubBase = onSnapshot(
    collection(db, COLLECTIONS.PROCESS_ITEMS),
    (snapshot) => {
      baseItems = snapshot.docs.map((entry) => {
        const data = entry.data() as ProcessItemRow;
        return { ...data, code: data.code || entry.id };
      });
      emit();
    },
    (error) => onError?.(error),
  );

  const unsubAttributes = onSnapshot(
    collection(db, MRP_COLLECTIONS.MATERIALS),
    (snapshot) => {
      attributes = new Map(
        snapshot.docs.map((entry) => {
          const data = entry.data() as Partial<MaterialAttributes>;
          return [data.code || entry.id, data];
        }),
      );
      emit();
    },
    (error) => onError?.(error),
  );

  return () => {
    unsubBase();
    unsubAttributes();
  };
};

/**
 * Saves the MRP attributes and mirrors the descriptive fields into process_items.
 * process_items is written with merge so any field owned by the processing screen is preserved.
 */
export const saveMaterial = async (
  material: MaterialAttributes,
  user?: { displayName?: string; username?: string } | null,
) => {
  const code = material.code.trim();
  if (!code) throw new Error('MATERIAL_CODE_REQUIRED');

  const payload: MaterialAttributes = {
    ...material,
    code,
    name: (material.name || '').trim(),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };

  await setDoc(doc(db, MRP_COLLECTIONS.MATERIALS, code), payload, { merge: true });

  // Keep the existing master in step: same code, same name, so both screens show one item.
  const baseRef = doc(db, COLLECTIONS.PROCESS_ITEMS, code);
  const baseSnap = await getDoc(baseRef);
  const baseData = baseSnap.exists() ? (baseSnap.data() as ProcessItemRow) : null;

  await setDoc(
    baseRef,
    {
      code,
      name: payload.name || baseData?.name || code,
      type: baseData?.type || payload.materialType || '',
      direction: baseData?.direction || '',
      process: baseData?.process || '',
      size: baseData?.size || '',
    },
    { merge: true },
  );
};

/** Removes only the MRP attribute record. The shared process_items entry is kept so processing jobs stay intact. */
export const removeMaterialAttributes = async (code: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.MATERIALS, code));
};

/** Creates MRP attribute records for existing process_items codes that have none yet. */
export const seedMissingMaterials = async (
  records: MaterialRecord[],
  user?: { displayName?: string; username?: string } | null,
) => {
  const pending = records.filter((record) => record.attributesOnly === false && !record.updatedAt);
  let created = 0;
  for (const record of pending) {
    const payload = emptyMaterial(record.code);
    payload.name = record.name || '';
    payload.updatedAt = stamp();
    payload.updatedBy = authorOf(user);
    await setDoc(doc(db, MRP_COLLECTIONS.MATERIALS, record.code), payload, { merge: true });
    created += 1;
  }
  return created;
};

/* ------------------------------------------------------------------ */
/* BOM                                                                 */
/* ------------------------------------------------------------------ */

export const subscribeBoms = (onData: (boms: BomHeader[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.BOMS),
    (snapshot) => {
      const boms = snapshot.docs.map((entry) => ({ ...(entry.data() as BomHeader), id: entry.id }));
      boms.sort((a, b) => (a.productCode || '').localeCompare(b.productCode || '') || (a.version || '').localeCompare(b.version || ''));
      onData(boms);
    },
    (error) => onError?.(error),
  );

export const saveBom = async (
  bom: BomHeader,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = bom.id?.trim() || `${bom.productCode}__${bom.version || '1'}`;
  const payload: BomHeader = {
    ...bom,
    id,
    productCode: bom.productCode.trim(),
    version: (bom.version || '1').trim(),
    lines: (bom.lines || []).map((line, index) => ({ ...line, lineNo: index + 1 })),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
    createdAt: bom.createdAt || stamp(),
    createdBy: bom.createdBy || authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.BOMS, id), payload, { merge: true });
  return payload;
};

export const deleteBom = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.BOMS, id));
};

/* ------------------------------------------------------------------ */
/* Demand                                                              */
/* ------------------------------------------------------------------ */

export const subscribeDemand = (onData: (lines: DemandLine[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.DEMAND),
    (snapshot) => {
      const lines = snapshot.docs.map((entry) => ({ ...(entry.data() as DemandLine), id: entry.id }));
      lines.sort((a, b) => (a.requiredDate || '').localeCompare(b.requiredDate || ''));
      onData(lines);
    },
    (error) => onError?.(error),
  );

export const saveDemandLine = async (
  line: DemandLine,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = line.id || `dmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: DemandLine = {
    ...line,
    id,
    createdAt: line.createdAt || stamp(),
    createdBy: line.createdBy || authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.DEMAND, id), payload, { merge: true });
  return payload;
};

export const saveDemandLines = async (
  lines: DemandLine[],
  user?: { displayName?: string; username?: string } | null,
) => {
  const saved: DemandLine[] = [];
  for (const line of lines) {
    saved.push(await saveDemandLine(line, user));
  }
  return saved;
};

export const deleteDemandLine = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.DEMAND, id));
};

/* ------------------------------------------------------------------ */
/* Suppliers                                                           */
/* ------------------------------------------------------------------ */

export const subscribeSuppliers = (onData: (suppliers: Supplier[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.SUPPLIERS),
    (snapshot) => {
      const suppliers = snapshot.docs.map((entry) => ({ ...(entry.data() as Supplier), id: entry.id }));
      suppliers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      onData(suppliers);
    },
    (error) => onError?.(error),
  );

export const saveSupplier = async (
  supplier: Supplier,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = supplier.id || supplier.code || `sup_${Date.now()}`;
  const payload: Supplier = { ...supplier, id, updatedAt: stamp(), updatedBy: authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.SUPPLIERS, id), payload, { merge: true });
  return payload;
};

export const deleteSupplier = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.SUPPLIERS, id));
};

export const subscribeSupplierItems = (onData: (rows: SupplierItem[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.SUPPLIER_ITEMS),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as SupplierItem), id: entry.id }));
      rows.sort((a, b) => (a.itemCode || '').localeCompare(b.itemCode || ''));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveSupplierItem = async (row: SupplierItem) => {
  const id = row.id || `${row.supplierId}__${row.itemCode}`;
  const payload: SupplierItem = { ...row, id };
  await setDoc(doc(db, MRP_COLLECTIONS.SUPPLIER_ITEMS, id), payload, { merge: true });
  return payload;
};

export const deleteSupplierItem = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.SUPPLIER_ITEMS, id));
};

/* ------------------------------------------------------------------ */
/* Calendar and settings                                               */
/* ------------------------------------------------------------------ */

export const loadCalendar = async (): Promise<PlanningCalendar> => {
  const snapshot = await getDoc(doc(db, MRP_COLLECTIONS.CALENDAR, 'calendar'));
  if (!snapshot.exists()) return defaultCalendar();
  return { ...defaultCalendar(), ...(snapshot.data() as PlanningCalendar), id: 'calendar' };
};

export const saveCalendar = async (
  calendar: PlanningCalendar,
  user?: { displayName?: string; username?: string } | null,
) => {
  await setDoc(
    doc(db, MRP_COLLECTIONS.CALENDAR, 'calendar'),
    { ...calendar, id: 'calendar', updatedAt: stamp(), updatedBy: authorOf(user) },
    { merge: true },
  );
};

export const loadSettings = async (): Promise<MrpSettings> => {
  const snapshot = await getDoc(doc(db, MRP_COLLECTIONS.SETTINGS, 'settings'));
  if (!snapshot.exists()) return defaultSettings();
  return { ...defaultSettings(), ...(snapshot.data() as MrpSettings), id: 'settings' };
};

export const saveSettings = async (
  settings: MrpSettings,
  user?: { displayName?: string; username?: string } | null,
) => {
  await setDoc(
    doc(db, MRP_COLLECTIONS.SETTINGS, 'settings'),
    { ...settings, id: 'settings', updatedAt: stamp(), updatedBy: authorOf(user) },
    { merge: true },
  );
};

/* ------------------------------------------------------------------ */
/* Real sales orders (existing Google Sheet, same source the app reads) */
/* ------------------------------------------------------------------ */

export interface SalesOrderCandidate {
  id: string;
  date: string;
  status: string;
  customer: string;
  itemCode: string;
  itemName: string;
  qtyKg: number;
  unit: string;
  salesOrder: string;
  store: string;
  isOpen: boolean;
  raw: Record<string, string>;
}

const CLOSED_STATUSES = ['مكتمل', 'منتهي', 'منتهى', 'ملغي', 'ملغى', 'تم التسليم', 'تم الصرف', 'completed', 'closed', 'cancelled', 'canceled', 'delivered'];

const pickColumn = (row: Record<string, string>, keywords: string[]): string => {
  const columns = Object.keys(row);
  const clean = (value: string) => value.toLowerCase().replace(/[\s\-_()]/g, '');
  for (const keyword of keywords) {
    const target = clean(keyword);
    const exact = columns.find((column) => clean(column) === target);
    if (exact) return exact;
  }
  for (const keyword of keywords) {
    const target = clean(keyword);
    const partial = columns.find((column) => clean(column).includes(target));
    if (partial) return partial;
  }
  return '';
};

const readCell = (row: Record<string, string>, keywords: string[]): string => {
  const column = pickColumn(row, keywords);
  return column ? String(row[column] ?? '').trim() : '';
};

const parseCsv = (csvText: string): Record<string, string>[] => {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    if (inQuotes) {
      if (char === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = (cells[index] ?? '').trim();
    });
    return record;
  });
};

/** Resolves the sales sheet URL the same way the Sales Orders screen does: settings doc first, then the published default. */
export const resolveSalesSheetUrl = async (): Promise<string> => {
  try {
    const snapshot = await getDoc(doc(db, COLLECTIONS.SETTINGS, EXISTING_SETTINGS.SALES_SHEET));
    if (snapshot.exists()) {
      const data = snapshot.data() as Record<string, string>;
      const url = data?.url || data?.sheetUrl;
      if (url && url.trim()) return convertToCsvUrl(url.trim()) || url.trim();
    }
  } catch (error) {
    console.warn('MRP: could not read the sales sheet setting, using the default published sheet.', error);
  }
  return DEFAULT_SALES_SHEET_URL;
};

export const fetchSalesOrderCandidates = async (): Promise<SalesOrderCandidate[]> => {
  const url = await resolveSalesSheetUrl();
  const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`SALES_SHEET_HTTP_${response.status}`);
  const rows = parseCsv(await response.text());

  return rows
    .map((row, index) => {
      const itemCode = readCell(row, ['كود ساب', 'كود SAP', 'كود الصنف', 'كود قديم', 'الكود', 'sap code', 'item code', 'code']);
      const itemName = readCell(row, ['اسم الصنف', 'الصنف', 'الوصف', 'item name', 'description', 'item']);
      const qtyRaw = readCell(row, ['الكمية كجم', 'الكمية (كجم)', 'الكمية', 'الوزن', 'quantity', 'qty', 'kg']);
      const qty = parseFloat(qtyRaw.replace(/,/g, '')) || 0;
      const status = readCell(row, ['الحالة', 'حالة الأمر', 'حالة البيع', 'status', 'order status']);
      const date = readCell(row, ['التاريخ', 'تاريخ البيع', 'تاريخ الأمر', 'date', 'order date']);
      const customer = readCell(row, ['العميل', 'اسم العميل', 'المشتري', 'customer', 'client']);
      const salesOrder = readCell(row, ['أمر البيع', 'امر البيع', 'رقم أمر البيع', 'sales order', 'so']);
      const store = readCell(row, ['المخزن', 'مخزن الصرف', 'store', 'warehouse']);
      const unit = readCell(row, ['الوحدة', 'unit']) || 'كجم';
      const normalizedStatus = status.toLowerCase();
      const isOpen = !CLOSED_STATUSES.some((closed) => normalizedStatus.includes(closed));

      return {
        id: `so_${salesOrder || 'row'}_${itemCode || index}_${index}`.replace(/[^\w\u0600-\u06FF-]/g, '_'),
        date,
        status: status || 'معتمد',
        customer,
        itemCode: itemCode || itemName,
        itemName,
        qtyKg: qty,
        unit,
        salesOrder,
        store,
        isOpen,
        raw: row,
      } as SalesOrderCandidate;
    })
    .filter((row) => row.qtyKg > 0 && (row.itemCode || row.itemName));
};

/* ------------------------------------------------------------------ */
/* Excel import / export helpers                                       */
/* ------------------------------------------------------------------ */

export const readSpreadsheetFile = async (file: File): Promise<Record<string, any>[]> => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[];
  return rows.filter((row) => Object.values(row).some((value) => String(value ?? '').trim() !== ''));
};

export const exportRowsToExcel = (rows: Record<string, any>[], fileName: string, sheetName = 'Sheet1') => {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
};

export const downloadTemplate = (headers: string[], fileName: string) => {
  const worksheet = XLSX.utils.aoa_to_sheet([headers]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'template');
  XLSX.writeFile(workbook, fileName);
};

export const cell = (row: Record<string, any>, keys: string[]): string => {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') return String(row[key]).trim();
  }
  const lowered = Object.keys(row).map((key) => [key.trim().toLowerCase(), key] as const);
  for (const key of keys) {
    const match = lowered.find(([lower]) => lower === key.trim().toLowerCase());
    if (match && String(row[match[1]] ?? '').trim() !== '') return String(row[match[1]]).trim();
  }
  return '';
};

export const numberOf = (row: Record<string, any>, keys: string[], fallback = 0): number => {
  const value = cell(row, keys);
  if (!value) return fallback;
  const parsed = parseNumberLoose(value);
  return parsed === null ? fallback : parsed;
};

export const categoryLabel = (value: string, isRtl: boolean): string => {
  const found = MATERIAL_CATEGORIES.find((category) => category.value === value);
  if (!found) return value || (isRtl ? 'غير محدد' : 'Not set');
  return isRtl ? found.ar : found.en;
};

/* ------------------------------------------------------------------ */
/* Stage 2: planning inputs (stock snapshot, reservations, receipts)   */
/* ------------------------------------------------------------------ */

export const subscribeInventory = (onData: (rows: InventoryRecord[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.INVENTORY),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as InventoryRecord), id: entry.id }));
      rows.sort((a, b) => (a.itemCode || '').localeCompare(b.itemCode || ''));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveInventoryRow = async (
  row: InventoryRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = row.id || `${row.itemCode}__${row.warehouse || 'main'}`;
  const payload: InventoryRecord = { ...row, id, updatedAt: stamp(), updatedBy: authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.INVENTORY, id), payload, { merge: true });
  return payload;
};

export const deleteInventoryRow = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.INVENTORY, id));
};

export const saveInventoryRows = async (
  rows: InventoryRecord[],
  user?: { displayName?: string; username?: string } | null,
) => {
  for (const row of rows) {
    await saveInventoryRow(row, user);
  }
  return rows.length;
};

export const subscribeReservations = (onData: (rows: Reservation[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.RESERVATIONS),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as Reservation), id: entry.id }));
      rows.sort((a, b) => (a.needDate || '').localeCompare(b.needDate || ''));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveReservation = async (
  row: Reservation,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = row.id || `res_${Date.now()}`;
  const payload: Reservation = { ...row, id, createdAt: row.createdAt || stamp(), createdBy: row.createdBy || authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.RESERVATIONS, id), payload, { merge: true });
  return payload;
};

export const deleteReservation = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.RESERVATIONS, id));
};

export const subscribeReceipts = (onData: (rows: ConfirmedReceipt[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.RECEIPTS),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as ConfirmedReceipt), id: entry.id }));
      rows.sort((a, b) => (a.expectedDate || '').localeCompare(b.expectedDate || ''));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveReceipt = async (
  row: ConfirmedReceipt,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = row.id || `rcp_${Date.now()}`;
  const payload: ConfirmedReceipt = { ...row, id, createdAt: row.createdAt || stamp(), createdBy: row.createdBy || authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.RECEIPTS, id), payload, { merge: true });
  return payload;
};

export const deleteReceipt = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.RECEIPTS, id));
};

/* ------------------------------------------------------------------ */
/* Saved MRP runs: a header per run so runs can be compared            */
/* ------------------------------------------------------------------ */

export const subscribeRuns = (onData: (rows: MrpRunRecord[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    query(collection(db, MRP_COLLECTIONS.RUNS), orderBy('runAt', 'desc')),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as MrpRunRecord), id: entry.id }));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveRun = async (
  record: Omit<MrpRunRecord, 'id'>,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = `run_${Date.now()}`;
  const payload: MrpRunRecord = { ...record, id, createdBy: authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.RUNS, id), payload, { merge: true });
  return payload;
};

/* ------------------------------------------------------------------ */
/* Stage 3: requisitions, transfers, work orders and subcontracting     */
/* ------------------------------------------------------------------ */

const subscribeRows = <T extends { id: string }>(
  collectionName: string,
  sortKey: keyof T,
  onData: (rows: T[]) => void,
  onError?: (error: unknown) => void,
) =>
  onSnapshot(
    collection(db, collectionName),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as T), id: entry.id }));
      rows.sort((a, b) => String(a[sortKey] ?? '').localeCompare(String(b[sortKey] ?? '')));
      onData(rows);
    },
    (error) => onError?.(error),
  );

/** Document id for a requisition line: one per run, supplier, item and need date. */
export const requisitionKey = (runId: string, supplierId: string, itemCode: string, needDate: string) =>
  `${runId}__${supplierId || 'none'}__${itemCode}__${needDate}`;

export const subscribeRequisitions = (onData: (rows: RequisitionRecord[]) => void, onError?: (error: unknown) => void) =>
  subscribeRows<RequisitionRecord>(MRP_COLLECTIONS.REQUISITIONS, 'itemCode', onData, onError);

export const saveRequisition = async (
  row: RequisitionRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: RequisitionRecord = {
    ...row,
    createdAt: row.createdAt || stamp(),
    createdBy: row.createdBy || authorOf(user),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.REQUISITIONS, row.id), payload, { merge: true });
  return payload;
};

export const deleteRequisition = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.REQUISITIONS, id));
};

export const subscribeTransfers = (onData: (rows: TransferRecord[]) => void, onError?: (error: unknown) => void) =>
  subscribeRows<TransferRecord>(MRP_COLLECTIONS.TRANSFERS, 'itemCode', onData, onError);

export const saveTransfer = async (
  row: TransferRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: TransferRecord = {
    ...row,
    createdAt: row.createdAt || stamp(),
    createdBy: row.createdBy || authorOf(user),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.TRANSFERS, row.id), payload, { merge: true });
  return payload;
};

export const subscribeWorkOrders = (onData: (rows: WorkOrderRecord[]) => void, onError?: (error: unknown) => void) =>
  subscribeRows<WorkOrderRecord>(MRP_COLLECTIONS.WORK_ORDERS, 'itemCode', onData, onError);

export const saveWorkOrder = async (
  row: WorkOrderRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: WorkOrderRecord = {
    ...row,
    createdAt: row.createdAt || stamp(),
    createdBy: row.createdBy || authorOf(user),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.WORK_ORDERS, row.id), payload, { merge: true });
  return payload;
};

export const subscribeSubcontractOrders = (
  onData: (rows: SubcontractOrderRecord[]) => void,
  onError?: (error: unknown) => void,
) => subscribeRows<SubcontractOrderRecord>(MRP_COLLECTIONS.SUBCONTRACT_ORDERS, 'itemCode', onData, onError);

export const saveSubcontractOrder = async (
  row: SubcontractOrderRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: SubcontractOrderRecord = {
    ...row,
    createdAt: row.createdAt || stamp(),
    createdBy: row.createdBy || authorOf(user),
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.SUBCONTRACT_ORDERS, row.id), payload, { merge: true });
  return payload;
};

/* Approval table: which roles or departments may approve each area. */

export const loadApprovalRules = async (): Promise<ApprovalRules | null> => {
  try {
    const snapshot = await getDoc(doc(db, MRP_COLLECTIONS.SETTINGS, 'approval_rules'));
    if (!snapshot.exists()) return null;
    return snapshot.data() as ApprovalRules;
  } catch (error) {
    console.warn('MRP approval rules could not be read', error);
    return null;
  }
};

export const saveApprovalRules = async (
  rules: ApprovalRules,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: ApprovalRules = { ...rules, id: 'approval_rules', updatedAt: stamp(), updatedBy: authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.SETTINGS, 'approval_rules'), payload, { merge: true });
  return payload;
};

/**
 * Approval of a requisition creates a draft order in the existing supplier-orders screen.
 * It is written as "Pending Approval" with no price, so the final purchase order still needs
 * the approval of the responsible user inside that screen. Nothing is issued automatically.
 */
export const createDraftPurchaseOrder = async (
  line: {
    itemCode: string;
    itemName: string;
    unit: string;
    qty: number;
    supplierId: string;
    supplierName: string;
    needDate: string;
    runId: string;
    note?: string;
  },
  user?: { uid?: string; displayName?: string; username?: string } | null,
): Promise<{ id: string; orderNumber: string }> => {
  const now = new Date();
  const stampKey = now.toISOString().slice(0, 10).replace(/-/g, '');
  const id = `mrp_po_${now.getTime()}`;
  const orderNumber = `MRP-${stampKey}-${String(now.getTime()).slice(-5)}`;
  const draft: PurchaseOrder = {
    id,
    orderNumber,
    pricingDate: now.toISOString().slice(0, 10),
    region: '',
    supplierName: line.supplierName || '',
    supplierCode: line.supplierId || '',
    itemType: line.itemName || line.itemCode,
    quantity: line.qty,
    unit: line.unit || '',
    price: 0,
    subtotalAmount: 0,
    totalAmount: 0,
    currency: 'ج.م',
    notes: line.note || '',
    createdBy: user?.uid || 'mrp',
    createdByName: user?.displayName || user?.username || 'MRP',
    createdAt: now.toISOString(),
    lastUpdatedAt: now.toISOString(),
    status: 'Pending Approval',
  };
  await storageService.savePurchaseOrder(draft);
  return { id, orderNumber };
};

/* ------------------------------------------------------------------ */
/* Stage 4: simulations and a read-only view of the existing orders     */
/* ------------------------------------------------------------------ */

export const subscribeSimulations = (onData: (rows: SimulationRecord[]) => void, onError?: (error: unknown) => void) =>
  onSnapshot(
    query(collection(db, MRP_COLLECTIONS.SIMULATIONS), orderBy('createdAt', 'desc')),
    (snapshot) => {
      onData(snapshot.docs.map((entry) => ({ ...(entry.data() as SimulationRecord), id: entry.id })));
    },
    (error) => onError?.(error),
  );

export const saveSimulation = async (
  row: SimulationRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const id = row.id || `sim_${Date.now()}`;
  const payload: SimulationRecord = { ...row, id, createdBy: row.createdBy || authorOf(user) };
  await setDoc(doc(db, MRP_COLLECTIONS.SIMULATIONS, id), payload, { merge: true });
  return payload;
};

export const deleteSimulation = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.SIMULATIONS, id));
};

/** The app's own purchase orders, read only, so MRP can count and report them without owning them. */
export const subscribeExistingPurchaseOrders = (
  onData: (rows: PurchaseOrder[]) => void,
  onError?: (error: unknown) => void,
) =>
  onSnapshot(
    query(collection(db, COLLECTIONS.PURCHASE_ORDERS), orderBy('createdAt', 'desc')),
    (snapshot) => {
      onData(snapshot.docs.map((entry) => ({ ...(entry.data() as PurchaseOrder), id: entry.id })));
    },
    (error) => onError?.(error),
  );

/* ------------------------------------------------------------------ */
/* The simple daily path: issue requests and warehouse issues          */
/* ------------------------------------------------------------------ */

const round3 = (value: number) => Math.round((Number(value) || 0) * 1000) / 1000;

export const subscribeIssueRequests = (
  onData: (rows: IssueRequestRecord[]) => void,
  onError?: (error: unknown) => void,
) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.ISSUE_REQUESTS),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as IssueRequestRecord), id: entry.id }));
      rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export const saveIssueRequest = async (
  record: IssueRequestRecord,
  user?: { displayName?: string; username?: string } | null,
) => {
  const payload: IssueRequestRecord = {
    ...record,
    updatedAt: stamp(),
    updatedBy: authorOf(user),
  };
  await setDoc(doc(db, MRP_COLLECTIONS.ISSUE_REQUESTS, record.id), payload, { merge: true });
  return payload;
};

export const deleteIssueRequest = async (id: string) => {
  await deleteDoc(doc(db, MRP_COLLECTIONS.ISSUE_REQUESTS, id));
};

export const subscribeIssueRecords = (
  onData: (rows: IssueRecord[]) => void,
  onError?: (error: unknown) => void,
) =>
  onSnapshot(
    collection(db, MRP_COLLECTIONS.ISSUE_RECORDS),
    (snapshot) => {
      const rows = snapshot.docs.map((entry) => ({ ...(entry.data() as IssueRecord), id: entry.id }));
      rows.sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));
      onData(rows);
    },
    (error) => onError?.(error),
  );

export interface IssueResult {
  issuedQty: number;
  outstandingAfter: number;
  partial: boolean;
  requestedQty: number;
  /** The warehouse had less than the requested quantity, so less was issued. */
  cappedByStock: boolean;
  /** The requested quantity was more than what the line still needed, so it was capped. */
  cappedByOutstanding: boolean;
  warehouses: string[];
  stockAfter: number;
}

/**
 * Issues one material against one request line.
 *
 * Every read happens before any write, so the stock check and the update are one transaction:
 * two people issuing at the same moment cannot take the same kilos, and book quantity never goes
 * below zero. When stock cannot cover the outstanding quantity the issue is smaller than asked and
 * the shortfall stays on the line as outstanding; the call reports it as `partial`.
 *
 * Errors: ZERO_QTY, LINE_NOT_FOUND, REQUEST_MISSING, LINE_MISSING, ALREADY_COMPLETE, NO_STOCK.
 */
export const issueMaterial = async (params: {
  request: IssueRequestRecord;
  lineNo: number;
  qty: number;
  inventory: InventoryRecord[];
  note?: string;
  user?: { displayName?: string; username?: string } | null;
}): Promise<IssueResult> => {
  const { request, lineNo, qty, inventory, note, user } = params;
  const wanted = round3(qty);
  if (wanted <= 0) throw new Error('ZERO_QTY');

  const line = (request.lines || []).find((entry) => entry.lineNo === lineNo);
  if (!line) throw new Error('LINE_NOT_FOUND');

  const requestRef = doc(db, MRP_COLLECTIONS.ISSUE_REQUESTS, request.id);
  const issueRef = doc(collection(db, MRP_COLLECTIONS.ISSUE_RECORDS));
  const issuedAt = stamp();
  const issuedBy = authorOf(user);

  const candidateIds = inventory
    .filter((row) => row.itemCode === line.materialCode && availableOf(row) > 0)
    .sort((a, b) => availableOf(b) - availableOf(a))
    .map((row) => row.id);

  return runTransaction(db, async (transaction) => {
    const freshRequestSnap = await transaction.get(requestRef);
    if (!freshRequestSnap.exists()) throw new Error('REQUEST_MISSING');
    const freshRequest = freshRequestSnap.data() as IssueRequestRecord;
    const freshLine = (freshRequest.lines || []).find((entry) => entry.lineNo === lineNo);
    if (!freshLine) throw new Error('LINE_MISSING');

    const stockRows: { id: string; row: InventoryRecord }[] = [];
    for (const id of candidateIds) {
      const snap = await transaction.get(doc(db, MRP_COLLECTIONS.INVENTORY, id));
      if (snap.exists()) stockRows.push({ id, row: snap.data() as InventoryRecord });
    }

    const outstanding = Math.max(0, round3((Number(freshLine.requiredQty) || 0) - (Number(freshLine.issuedQty) || 0)));
    if (outstanding <= 0) throw new Error('ALREADY_COMPLETE');

    const allocation = allocateIssue(
      stockRows.map(({ id, row }) => ({ id, warehouse: row.warehouse, available: availableOf(row) })),
      wanted,
      outstanding,
    );
    if (allocation.taken <= 0) throw new Error('NO_STOCK');

    const writes = allocation.rows.map(({ id, take }) => {
      const row = stockRows.find((entry) => entry.id === id)!.row;
      return { id, row, take };
    });

    writes.forEach(({ id, row, take }) => {
      transaction.set(
        doc(db, MRP_COLLECTIONS.INVENTORY, id),
        {
          ...row,
          bookQty: round3((Number(row.bookQty) || 0) - take),
          updatedAt: issuedAt,
          updatedBy: issuedBy,
        },
        { merge: true },
      );
    });

    const taken = allocation.taken;
    const lines = (freshRequest.lines || []).map((entry) =>
      entry.lineNo === lineNo ? { ...entry, issuedQty: round3((Number(entry.issuedQty) || 0) + taken) } : entry,
    );
    const status = requestStatusOf(lines, freshRequest.status);
    const outstandingAfter = allocation.outstandingAfter;
    const partial = allocation.partial;
    const stockAfter = allocation.stockAfter;

    transaction.set(
      requestRef,
      { ...freshRequest, lines, status, updatedAt: issuedAt, updatedBy: issuedBy },
      { merge: true },
    );

    const issueRecord: IssueRecord = {
      id: issueRef.id,
      requestId: request.id,
      requestNo: freshRequest.requestNo || request.requestNo,
      lineNo,
      materialCode: freshLine.materialCode,
      materialName: freshLine.materialName || '',
      unit: freshLine.unit || '',
      qty: taken,
      warehouse: allocation.warehouses.join(' + ') || 'main',
      issuedAt,
      issuedBy,
      outstandingAfter,
      partial,
      note: note || '',
    };
    transaction.set(issueRef, issueRecord);

    return {
      issuedQty: taken,
      outstandingAfter,
      partial,
      requestedQty: wanted,
      cappedByStock: allocation.cappedByStock,
      cappedByOutstanding: allocation.cappedByOutstanding,
      warehouses: allocation.warehouses,
      stockAfter,
    } satisfies IssueResult;
  });
};
