/**
 * Import helpers for the MRP screens.
 *
 * Real sheets coming out of Excel are messy: Arabic headers, Arabic-Indic digits,
 * thousands separators, a unit typed next to the quantity, dates as serial numbers,
 * item codes that lost their leading zeros, duplicated rows and blank lines.
 * Nothing here drops a row silently: every row either becomes a stock record or is
 * returned with the sheet row number and the reason it was rejected.
 */

import { InventoryRecord, MaterialRecord } from './types';

export interface ImportRejection {
  sheetRow: number;
  code: string;
  reason: string;
}

export interface ImportWarning {
  sheetRow: number;
  code: string;
  message: string;
}

export interface InventoryImportResult {
  rows: InventoryRecord[];
  rejected: ImportRejection[];
  warnings: ImportWarning[];
  totalRows: number;
  acceptedCount: number;
}

const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

const toLatinDigits = (value: string): string =>
  value
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));

/** Header keys as Excel writes them versus as people write them. */
export const normalizeKey = (value: any): string =>
  toLatinDigits(String(value ?? ''))
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s_\-./\\()[\]]+/g, '');

/** Reads the first header that exists in the row, matching on the normalized name. */
export const pickField = (row: Record<string, any>, aliases: string[]): string => {
  const wanted = aliases.map(normalizeKey);
  const keys = Object.keys(row);
  for (const key of keys) {
    if (wanted.includes(normalizeKey(key))) {
      const raw = row[key];
      if (raw !== undefined && raw !== null && String(raw).trim() !== '') return String(raw).trim();
    }
  }
  return '';
};

/** Finds the raw header name for a field, so callers can report the exact column. */
export const headerFor = (row: Record<string, any>, aliases: string[]): string => {
  const wanted = aliases.map(normalizeKey);
  const key = Object.keys(row).find((entry) => wanted.includes(normalizeKey(entry)));
  return key ? key.trim() : '';
};

/**
 * Parses a quantity written the way people write it: 1,500 / ١٬٥٠٠ / "1 500 كجم" / (200) / 12.5.
 * Returns null when the text holds no number at all, so the caller can reject the row
 * instead of silently storing a zero.
 */
export const parseNumberLoose = (value: any): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const raw = toLatinDigits(String(value ?? '')).trim();
  if (!raw) return null;

  const negative = /^\(.*\)$/.test(raw) || /^\s*[-−–]/.test(raw);
  const cleaned = raw
    .replace(/[()]/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/[٬،\u00a0\u202f]/g, (match) => (match === '٬' || match === '،' ? ',' : ' '))
    .replace(/[^\d.,\-]/g, '')
    .replace(/-/g, '');

  if (!/\d/.test(cleaned)) return null;

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  let normalized = cleaned;
  if (hasDot && hasComma) {
    // The separator that appears last is the decimal one.
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    normalized = lastDot > lastComma ? cleaned.replace(/,/g, '') : cleaned.replace(/\./g, '').replace(/,/g, '.');
  } else if (hasComma) {
    const parts = cleaned.split(',');
    const looksLikeThousands = parts.length > 1 && parts.slice(1).every((part) => part.length === 3);
    normalized = looksLikeThousands ? cleaned.replace(/,/g, '') : cleaned.replace(/,/g, '.');
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -parsed : parsed;
};

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** Accepts a real date, an Excel serial number, or text in the shapes people type. */
export const parseDateLoose = (value: any): { date: string; ambiguous: boolean } | null => {
  if (value === null || value === undefined || String(value).trim() === '') return null;

  if (typeof value === 'number' || /^\d{5}(\.\d+)?$/.test(String(value).trim())) {
    const serial = Number(value);
    if (serial > 20000 && serial < 80000) {
      const date = new Date(EXCEL_EPOCH + serial * 86400000);
      return { date: date.toISOString().slice(0, 10), ambiguous: false };
    }
  }

  const raw = toLatinDigits(String(value)).trim();
  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    const [, year, month, day] = iso;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (!Number.isNaN(date.getTime())) return { date: date.toISOString().slice(0, 10), ambiguous: false };
  }

  const parts = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (parts) {
    const first = Number(parts[1]);
    const second = Number(parts[2]);
    const year = Number(parts[3]);
    const ambiguous = first <= 12 && second <= 12;
    // Egypt writes day first; that is the assumption when the order is not obvious.
    const day = ambiguous || first > 12 ? first : second;
    const month = ambiguous || first > 12 ? second : first;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(date.getTime())) return { date: date.toISOString().slice(0, 10), ambiguous };
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return { date: parsed.toISOString().slice(0, 10), ambiguous: false };
  return null;
};

const ITEM_CODE_FIELDS = ['itemCode', 'code', 'materialCode', 'كود الصنف', 'الكود', 'كود المادة', 'رقم الصنف', 'كود'];
const WAREHOUSE_FIELDS = ['warehouse', 'store', 'المخزن', 'المخزن الرئيسي', 'اسم المخزن'];
const LOCATION_FIELDS = ['storageLocation', 'location', 'bin', 'الموقع', 'الموقع التخزيني', 'موقع التخزين'];
const BATCH_FIELDS = ['batch', 'lot', 'التشغيلة', 'رقم التشغيلة', 'الباتش'];
const EXPIRY_FIELDS = ['expiryDate', 'expiry', 'exp', 'الصلاحية', 'تاريخ الصلاحية', 'الانتهاء', 'تاريخ الانتهاء'];
const UNIT_FIELDS = ['unit', 'uom', 'الوحدة', 'وحدة القياس', 'وحده القياس'];
const BOOK_FIELDS = ['bookQty', 'qty', 'quantity', 'onHand', 'stock', 'الرصيد', 'الرصيد الدفتري', 'الكمية', 'المخزون', 'الرصيد الحالي'];
const QUALITY_FIELDS = ['qualityQty', 'quality', 'مخزون الفحص', 'فحص جودة', 'مخزون فحص الجودة'];
const BLOCKED_FIELDS = ['blockedQty', 'blocked', 'مخزون موقوف', 'موقوف', 'المحجوز للجودة'];
const TRANSIT_FIELDS = ['inTransitQty', 'inTransit', 'transit', 'في الطريق', 'مخزون في الطريق'];

const UNIT_ALIASES: Record<string, string> = {
  'كيلو': 'كجم',
  'كيلوجرام': 'كجم',
  'كيلو جرام': 'كجم',
  'كغ': 'كجم',
  'kg': 'كجم',
  'kgs': 'كجم',
  'طن': 'طن',
  'ton': 'طن',
  'tons': 'طن',
  'عدد': 'عدد',
  'قطعة': 'عدد',
  'pcs': 'عدد',
  'piece': 'عدد',
  'عبوة': 'عبوة',
  'علبة': 'عبوة',
  'كرتونة': 'كرتونة',
  'كرتون': 'كرتونة',
  'لتر': 'لتر',
  'liter': 'لتر',
  'litre': 'لتر',
  'متر': 'متر',
  'meter': 'متر',
};

const normalizeUnit = (value: string): string => {
  const key = normalizeKey(value);
  if (!key) return '';
  return UNIT_ALIASES[key] || UNIT_ALIASES[String(value).trim()] || String(value).trim();
};

/** Excel turns 0011000173 into 11000173; match the master by padding when that is what happened. */
const resolveCode = (
  rawCode: string,
  materials: MaterialRecord[],
): { code: string; padded: boolean; known: boolean } => {
  const code = rawCode.trim();
  if (!code) return { code: '', padded: false, known: false };
  const known = materials.some((material) => material.code === code);
  if (known || materials.length === 0) return { code, padded: false, known };

  const digitsOnly = /^\d+$/.test(code);
  if (!digitsOnly) return { code, padded: false, known: false };

  const masterCode = materials.find((material) => /^\d+$/.test(material.code) && material.code.replace(/^0+/, '') === code.replace(/^0+/, ''));
  if (masterCode) return { code: masterCode.code, padded: true, known: true };
  return { code, padded: false, known: false };
};

/**
 * Turns raw sheet rows into stock records. Every rejected row carries its sheet row
 * number (the header counts as row 1) and a reason, so nothing disappears silently.
 */
export const mapInventoryRows = (
  rawRows: Record<string, any>[],
  materials: MaterialRecord[],
  options: { defaultWarehouse?: string; isRtl?: boolean } = {},
): InventoryImportResult => {
  const isRtl = options.isRtl !== false;
  const defaultWarehouse = options.defaultWarehouse || (isRtl ? 'المخزن الرئيسي' : 'Main warehouse');
  const rows: InventoryRecord[] = [];
  const rejected: ImportRejection[] = [];
  const warnings: ImportWarning[] = [];
  const seen = new Map<string, { index: number; sheetRow: number }>();
  let totalRows = 0;

  rawRows.forEach((raw, index) => {
    const sheetRow = index + 2; // header is row 1
    if (!raw || Object.values(raw).every((value) => String(value ?? '').trim() === '')) return;
    totalRows += 1;

    const rawCode = pickField(raw, ITEM_CODE_FIELDS);
    if (!rawCode) {
      rejected.push({ sheetRow, code: '', reason: isRtl ? 'كود الصنف فاضي' : 'Item code is empty' });
      return;
    }

    const resolved = resolveCode(rawCode, materials);
    if (resolved.padded) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl
          ? `الكود في الملف ${rawCode} ناقص أصفار، اتطابق مع ${resolved.code} في ماستر المواد`
          : `Code ${rawCode} lost its leading zeros; matched to ${resolved.code} in the material master`,
      });
    }
    if (!resolved.known && materials.length > 0) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? 'الكود مش موجود في ماستر المواد — هيتسجل زي ما هو' : 'Code is not in the material master; it is stored as written',
      });
    }

    const material = materials.find((entry) => entry.code === resolved.code);

    const readQty = (fields: string[], label: string, required: boolean): number | null => {
      const text = pickField(raw, fields);
      if (!text) {
        if (required) return 0;
        return 0;
      }
      const parsed = parseNumberLoose(text);
      if (parsed === null) {
        rejected.push({
          sheetRow,
          code: resolved.code,
          reason: isRtl ? `${label} غير مفهومة: «${text}»` : `${label} is not a number: “${text}”`,
        });
        return null;
      }
      return parsed;
    };

    const bookQty = readQty(BOOK_FIELDS, isRtl ? 'الكمية' : 'Quantity', true);
    if (bookQty === null) return;
    const qualityQty = readQty(QUALITY_FIELDS, isRtl ? 'مخزون الفحص' : 'Quality stock', false);
    if (qualityQty === null) return;
    const blockedQty = readQty(BLOCKED_FIELDS, isRtl ? 'المخزون الموقوف' : 'Blocked stock', false);
    if (blockedQty === null) return;
    const inTransitQty = readQty(TRANSIT_FIELDS, isRtl ? 'المخزون في الطريق' : 'In transit', false);
    if (inTransitQty === null) return;

    const warehouse = pickField(raw, WAREHOUSE_FIELDS) || defaultWarehouse;

    let finalBook = bookQty;
    let finalQuality = qualityQty;
    let finalBlocked = blockedQty;
    let finalTransit = inTransitQty;

    const fileUnit = normalizeUnit(pickField(raw, UNIT_FIELDS));
    if (fileUnit && material) {
      const baseUnit = normalizeUnit(material.baseUnit || '');
      if (baseUnit && fileUnit !== baseUnit) {
        const alt = (material.altUnits || []).find((entry) => normalizeUnit(entry.unit) === fileUnit);
        if (alt && alt.factor > 0) {
          finalBook = bookQty * alt.factor;
          finalQuality = qualityQty * alt.factor;
          finalBlocked = blockedQty * alt.factor;
          finalTransit = inTransitQty * alt.factor;
          warnings.push({
            sheetRow,
            code: resolved.code,
            message: isRtl
              ? `الوحدة في الملف ${fileUnit} وتم التحويل لوحدة الصنف ${material.baseUnit} بمعامل ${alt.factor}`
              : `File unit ${fileUnit} converted to the item unit ${material.baseUnit} at factor ${alt.factor}`,
          });
        } else {
          warnings.push({
            sheetRow,
            code: resolved.code,
            message: isRtl
              ? `الوحدة في الملف ${fileUnit} مختلفة عن وحدة الصنف ${material.baseUnit} ومفيش معامل تحويل مسجل — الرقم اتسجل زي ما هو`
              : `File unit ${fileUnit} differs from the item unit ${material.baseUnit} with no conversion factor — the number is stored as written`,
          });
        }
      }
    }

    const expiryText = pickField(raw, EXPIRY_FIELDS);
    let expiryDate = '';
    if (expiryText) {
      const parsed = parseDateLoose(expiryText);
      if (!parsed) {
        warnings.push({
          sheetRow,
          code: resolved.code,
          message: isRtl ? `تاريخ الصلاحية غير مفهوم: «${expiryText}» — اتسجل بدون تاريخ` : `Expiry date is not readable: “${expiryText}” — stored without a date`,
        });
      } else {
        expiryDate = parsed.date;
        if (parsed.ambiguous) {
          warnings.push({
            sheetRow,
            code: resolved.code,
            message: isRtl ? `تاريخ الصلاحية ملتبس «${expiryText}» واتقرأ كـ ${parsed.date} (يوم/شهر/سنة)` : `Expiry date “${expiryText}” is ambiguous; read as ${parsed.date} (day/month/year)`,
          });
        }
      }
    }

    if (finalBook < 0) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? 'الرصيد بالسالب — اتسجل زي ما هو وراجعه في المخزن' : 'Negative balance — stored as written; check it in the warehouse',
      });
    }
    if (finalBook === 0 && finalQuality === 0 && finalBlocked === 0 && finalTransit === 0 && !expiryDate) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? 'صف بدون أي كمية أو تاريخ — اتسجل بأصفار' : 'Row with no quantity or date — stored as zeros',
      });
    }

    const key = `${resolved.code}__${warehouse}`;
    const record: InventoryRecord = {
      id: key,
      itemCode: resolved.code,
      itemName: material?.name || '',
      warehouse,
      storageLocation: pickField(raw, LOCATION_FIELDS),
      batch: pickField(raw, BATCH_FIELDS),
      expiryDate,
      bookQty: finalBook,
      qualityQty: finalQuality,
      blockedQty: finalBlocked,
      inTransitQty: finalTransit,
    };

    const previous = seen.get(key);
    if (previous) {
      const earlier = rows[previous.index];
      rows[previous.index] = {
        ...record,
        storageLocation: record.storageLocation || earlier.storageLocation,
        batch: record.batch || earlier.batch,
        expiryDate: record.expiryDate || earlier.expiryDate,
      };
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl
          ? `الصف مكرر لنفس الصنف والمخزن (شوف صف ${previous.sheetRow}) — الكميات الأخيرة هي المعتمدة`
          : `Duplicate row for the same item and warehouse (see row ${previous.sheetRow}); the later quantities win`,
      });
      return;
    }

    seen.set(key, { index: rows.length, sheetRow });
    rows.push(record);
  });

  return { rows, rejected, warnings, totalRows, acceptedCount: rows.length };
};

/* ------------------------------------------------------------------ */
/* Material master, BOM and demand imports                             */
/* ------------------------------------------------------------------ */

import {
  DEMAND_TYPES,
  MATERIAL_CATEGORIES,
  MATERIAL_STATUSES,
  PRIORITIES,
  PROCUREMENT_TYPES,
  emptyMaterial,
} from './constants';
import { BomHeader, BomLine, DemandLine, MaterialAttributes } from './types';

/** What every import returns, so one report screen can serve all of them. */
export interface ImportReportLike {
  totalRows: number;
  acceptedCount: number;
  rejected: ImportRejection[];
  warnings: ImportWarning[];
}

const MATERIAL_CODE_FIELDS = ['كود المادة', 'كود الصنف', 'الكود', 'code', 'material code', 'item code'];
const MATERIAL_NAME_FIELDS = ['وصف المادة', 'الوصف', 'اسم الصنف', 'اسم المادة', 'name', 'description'];
const CATEGORY_FIELDS = ['التصنيف', 'الفئة', 'category'];
const MATERIAL_TYPE_FIELDS = ['نوع المادة', 'النوع', 'type'];
const BASE_UNIT_FIELDS = ['وحدة القياس', 'الوحدة', 'unit', 'uom'];
const PROCUREMENT_FIELDS = ['نوع التوريد', 'التوريد', 'procurement', 'procurement type'];
const MRP_TYPE_FIELDS = ['نوع التخطيط', 'mrp type'];
const CONTROLLER_FIELDS = ['مسئول التخطيط', 'mrp controller'];
const LEAD_TIME_FIELDS = ['مدة التوريد', 'lead time', 'leadtime'];
const SAFETY_FIELDS = ['مخزون الأمان', 'safety stock'];
const MIN_FIELDS = ['الحد الأدنى', 'min stock'];
const MAX_FIELDS = ['الحد الأقصى', 'max stock'];
const ROP_FIELDS = ['نقطة إعادة الطلب', 'reorder point'];
const MOQ_FIELDS = ['أقل كمية شراء', 'moq'];
const MAX_ORDER_FIELDS = ['أقصى كمية شراء', 'max order'];
const LOT_FIELDS = ['حجم الدفعة', 'lot size'];
const STORAGE_FIELDS = ['موقع التخزين', 'موقع المخزن', 'storage location'];
const SHELF_FIELDS = ['مدة الصلاحية', 'shelf life'];
const STATUS_FIELDS = ['الحالة', 'status'];
const PLANT_FIELDS = ['النبات', 'المصنع', 'plant'];

/** Maps a free-text quantity field, rejecting the row when the text holds no number. */
const readQty = (
  raw: Record<string, any>,
  fields: string[],
  label: string,
  isRtl: boolean,
  fallback = 0,
): { value: number } | { error: string } => {
  const text = pickField(raw, fields);
  if (!text) return { value: fallback };
  const parsed = parseNumberLoose(text);
  if (parsed === null) {
    return { error: isRtl ? `${label} غير مفهومة: «${text}»` : `${label} is not a number: “${text}”` };
  }
  return { value: parsed };
};

export interface MaterialImportResult extends ImportReportLike {
  rows: MaterialAttributes[];
}

/** Material master rows. A row without a code is rejected; a value that cannot be read rejects the row too. */
export const mapMaterialRows = (
  rawRows: Record<string, any>[],
  materials: MaterialRecord[],
  options: { isRtl?: boolean } = {},
): MaterialImportResult => {
  const isRtl = options.isRtl !== false;
  const rows: MaterialAttributes[] = [];
  const rejected: ImportRejection[] = [];
  const warnings: ImportWarning[] = [];
  const seen = new Map<string, number>();
  let totalRows = 0;

  rawRows.forEach((raw, index) => {
    const sheetRow = index + 2;
    if (!raw || Object.values(raw).every((value) => String(value ?? '').trim() === '')) return;
    totalRows += 1;

    const rawCode = pickField(raw, MATERIAL_CODE_FIELDS);
    if (!rawCode) {
      rejected.push({ sheetRow, code: '', reason: isRtl ? 'كود المادة فاضي' : 'Material code is empty' });
      return;
    }
    const resolved = resolveCode(rawCode, materials);
    if (resolved.padded) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? `الكود ${rawCode} ناقص أصفار، اتطابق مع ${resolved.code}` : `Code ${rawCode} lost its leading zeros; matched to ${resolved.code}`,
      });
    }

    const material = emptyMaterial(resolved.code);
    material.name = pickField(raw, MATERIAL_NAME_FIELDS);
    if (!material.name) {
      warnings.push({ sheetRow, code: resolved.code, message: isRtl ? 'الصف من غير وصف مادة' : 'Row has no description' });
    }

    const categoryText = pickField(raw, CATEGORY_FIELDS);
    const category = MATERIAL_CATEGORIES.find(
      (entry) => entry.ar === categoryText || entry.en.toLowerCase() === categoryText.toLowerCase() || entry.value.toLowerCase() === categoryText.toLowerCase(),
    );
    if (categoryText && !category) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? `التصنيف «${categoryText}» غير معروف — اتسجل فاضي` : `Category “${categoryText}” is unknown — stored empty`,
      });
    }
    material.category = (category?.value || '') as MaterialAttributes['category'];
    material.materialType = pickField(raw, MATERIAL_TYPE_FIELDS);

    const unitText = pickField(raw, BASE_UNIT_FIELDS);
    material.baseUnit = normalizeUnit(unitText) || (isRtl ? 'كجم' : 'kg');
    if (!unitText) {
      warnings.push({ sheetRow, code: resolved.code, message: isRtl ? 'وحدة القياس فاضية — اتسجلت كجم' : 'Base unit is empty — stored as kg' });
    }

    const procurementText = pickField(raw, PROCUREMENT_FIELDS);
    const procurement = PROCUREMENT_TYPES.find(
      (entry) => entry.ar === procurementText || entry.value.toLowerCase() === procurementText.toLowerCase(),
    );
    if (procurementText && !procurement) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? `نوع التوريد «${procurementText}» غير معروف — اتسجل فاضي` : `Procurement type “${procurementText}” is unknown — stored empty`,
      });
    }
    material.procurementType = (procurement?.value || '') as MaterialAttributes['procurementType'];
    material.mrpType = (pickField(raw, MRP_TYPE_FIELDS) || 'PD') as MaterialAttributes['mrpType'];
    material.mrpController = pickField(raw, CONTROLLER_FIELDS);

    const numericFields: { fields: string[]; label: string; key: keyof MaterialAttributes }[] = [
      { fields: LEAD_TIME_FIELDS, label: isRtl ? 'مدة التوريد' : 'Lead time', key: 'leadTimeDays' },
      { fields: SAFETY_FIELDS, label: isRtl ? 'مخزون الأمان' : 'Safety stock', key: 'safetyStock' },
      { fields: MIN_FIELDS, label: isRtl ? 'الحد الأدنى' : 'Minimum stock', key: 'minStock' },
      { fields: MAX_FIELDS, label: isRtl ? 'الحد الأقصى' : 'Maximum stock', key: 'maxStock' },
      { fields: ROP_FIELDS, label: isRtl ? 'نقطة إعادة الطلب' : 'Reorder point', key: 'reorderPoint' },
      { fields: MOQ_FIELDS, label: isRtl ? 'أقل كمية شراء' : 'MOQ', key: 'moq' },
      { fields: MAX_ORDER_FIELDS, label: isRtl ? 'أقصى كمية شراء' : 'Maximum order quantity', key: 'maxOrderQty' },
      { fields: LOT_FIELDS, label: isRtl ? 'حجم الدفعة' : 'Lot size', key: 'lotSize' },
      { fields: SHELF_FIELDS, label: isRtl ? 'مدة الصلاحية' : 'Shelf life', key: 'shelfLifeDays' },
    ];

    for (const field of numericFields) {
      const result = readQty(raw, field.fields, field.label, isRtl);
      if ('error' in result) {
        rejected.push({ sheetRow, code: resolved.code, reason: result.error });
        return;
      }
      (material as any)[field.key] = result.value;
    }

    material.storageLocation = pickField(raw, STORAGE_FIELDS);
    const statusText = pickField(raw, STATUS_FIELDS);
    const status = MATERIAL_STATUSES.find((entry) => entry.ar === statusText || entry.value === statusText);
    if (statusText && !status) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? `الحالة «${statusText}» غير معروفة — اتسجلت Active` : `Status “${statusText}” is unknown — stored as Active`,
      });
    }
    material.status = (status?.value || 'Active') as MaterialAttributes['status'];
    material.plant = pickField(raw, PLANT_FIELDS);

    if (!resolved.known && materials.length > 0) {
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? 'الكود مش موجود في ماستر الأصناف — هيتضاف كسجل MRP بس' : 'Code is not in the item master; it is added as an MRP-only record',
      });
    }

    const previous = seen.get(resolved.code);
    if (previous !== undefined) {
      rows[previous] = material;
      warnings.push({
        sheetRow,
        code: resolved.code,
        message: isRtl ? `الكود مكرر في الملف (شوف صف ${previous + 2}) — الصف الأخير هو المعتمد` : `Duplicate code in the file (see row ${previous + 2}); the last row wins`,
      });
      return;
    }
    seen.set(resolved.code, rows.length);
    rows.push(material);
  });

  return { rows, rejected, warnings, totalRows, acceptedCount: rows.length };
};

const BOM_PRODUCT_FIELDS = ['كود المنتج', 'كود المادة', 'product', 'product code'];
const BOM_COMPONENT_FIELDS = ['كود المكون', 'المكون', 'component', 'component code'];
const BOM_VERSION_FIELDS = ['النسخة', 'الإصدار', 'version'];
const BOM_PRODUCT_NAME_FIELDS = ['اسم المنتج', 'اسم المادة', 'product name'];
const BOM_COMPONENT_NAME_FIELDS = ['اسم المكون', 'component name'];
const BOM_QTY_FIELDS = ['الكمية', 'qty', 'quantity'];
const BOM_UNIT_FIELDS = ['الوحدة', 'unit'];
const BOM_SCRAP_FIELDS = ['الفاقد', 'الفاقد %', 'scrap'];
const BOM_YIELD_FIELDS = ['الإنتاج', 'الإنتاج %', 'yield'];
const BOM_ALT_FIELDS = ['البدائل', 'alternatives'];
const BOM_FROM_FIELDS = ['من تاريخ', 'تاريخ البداية', 'valid from'];
const BOM_TO_FIELDS = ['إلى تاريخ', 'تاريخ النهاية', 'valid to'];

export interface BomImportGroup {
  productCode: string;
  version: string;
  productName: string;
  lines: BomLine[];
}

export interface BomImportResult extends ImportReportLike {
  rows: BomImportGroup[];
}

/** BOM rows grouped per product and version. A row without a product or component, or with no usable quantity, is rejected. */
export const mapBomRows = (
  rawRows: Record<string, any>[],
  materials: MaterialRecord[],
  options: { isRtl?: boolean } = {},
): BomImportResult => {
  const isRtl = options.isRtl !== false;
  const grouped = new Map<string, BomImportGroup>();
  const rejected: ImportRejection[] = [];
  const warnings: ImportWarning[] = [];
  const seenComponents = new Set<string>();
  let totalRows = 0;

  rawRows.forEach((raw, index) => {
    const sheetRow = index + 2;
    if (!raw || Object.values(raw).every((value) => String(value ?? '').trim() === '')) return;
    totalRows += 1;

    const productCode = pickField(raw, BOM_PRODUCT_FIELDS);
    const componentCode = pickField(raw, BOM_COMPONENT_FIELDS);
    if (!productCode && !componentCode) {
      rejected.push({ sheetRow, code: '', reason: isRtl ? 'كود المنتج وكود المكون فاضيين' : 'Product and component codes are both empty' });
      return;
    }
    if (!productCode) {
      rejected.push({ sheetRow, code: componentCode, reason: isRtl ? 'كود المنتج فاضي' : 'Product code is empty' });
      return;
    }
    if (!componentCode) {
      rejected.push({ sheetRow, code: productCode, reason: isRtl ? 'كود المكون فاضي' : 'Component code is empty' });
      return;
    }
    if (productCode === componentCode) {
      rejected.push({ sheetRow, code: componentCode, reason: isRtl ? 'المنتج هو نفسه المكون (دورة)' : 'Product is the same as the component (cycle)' });
      return;
    }

    const version = pickField(raw, BOM_VERSION_FIELDS) || '1';
    const qtyResult = readQty(raw, BOM_QTY_FIELDS, isRtl ? 'الكمية' : 'Quantity', isRtl, 0);
    if ('error' in qtyResult) {
      rejected.push({ sheetRow, code: componentCode, reason: qtyResult.error });
      return;
    }
    if (qtyResult.value <= 0) {
      rejected.push({
        sheetRow,
        code: componentCode,
        reason: isRtl ? 'كمية المكون لازم تكون أكبر من صفر' : 'Component quantity must be greater than zero',
      });
      return;
    }

    const key = `${productCode}__${version}`;
    const componentKey = `${key}__${componentCode}`;
    if (seenComponents.has(componentKey)) {
      rejected.push({
        sheetRow,
        code: componentCode,
        reason: isRtl ? 'المكون مكرر في نفس القائمة والنسخة' : 'Component is duplicated in the same BOM and version',
      });
      return;
    }
    seenComponents.add(componentKey);

    const bucket = grouped.get(key) ?? {
      productCode,
      version,
      productName: pickField(raw, BOM_PRODUCT_NAME_FIELDS),
      lines: [],
    };

    const scrapResult = readQty(raw, BOM_SCRAP_FIELDS, isRtl ? 'نسبة الفاقد' : 'Scrap percent', isRtl, 0);
    const yieldResult = readQty(raw, BOM_YIELD_FIELDS, isRtl ? 'نسبة الإنتاج' : 'Yield percent', isRtl, 100);
    if ('error' in scrapResult || 'error' in yieldResult) {
      rejected.push({
        sheetRow,
        code: componentCode,
        reason: 'error' in scrapResult ? scrapResult.error : (yieldResult as { error: string }).error,
      });
      return;
    }

    const material = materials.find((entry) => entry.code === componentCode);
    const unit = normalizeUnit(pickField(raw, BOM_UNIT_FIELDS)) || material?.baseUnit || '';
    if (!unit) {
      warnings.push({
        sheetRow,
        code: componentCode,
        message: isRtl ? 'وحدة المكون فاضية ومش معروفة من ماستر المواد' : 'Component unit is empty and not known from the material master',
      });
    }

    bucket.lines.push({
      lineNo: bucket.lines.length + 1,
      componentCode,
      componentName: pickField(raw, BOM_COMPONENT_NAME_FIELDS) || material?.name || '',
      qtyPer: qtyResult.value,
      unit,
      scrapPercent: scrapResult.value,
      yieldPercent: yieldResult.value || 100,
      alternatives: pickField(raw, BOM_ALT_FIELDS)
        .split(/[,،]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => ({ code: entry, qtyPer: 0 })),
      notes: '',
    });
    grouped.set(key, bucket);

    if (!materials.some((entry) => entry.code === productCode)) {
      warnings.push({
        sheetRow,
        code: productCode,
        message: isRtl ? 'كود المنتج مش موجود في ماستر المواد' : 'Product code is not in the material master',
      });
    }
    if (!material) {
      warnings.push({
        sheetRow,
        code: componentCode,
        message: isRtl ? 'كود المكون مش موجود في ماستر المواد' : 'Component code is not in the material master',
      });
    }
    if (scrapResult.value < 0 || scrapResult.value > 100) {
      warnings.push({
        sheetRow,
        code: componentCode,
        message: isRtl ? `نسبة الفاقد ${scrapResult.value}% خارج المدى 0-100` : `Scrap percent ${scrapResult.value}% is outside 0-100`,
      });
    }
    if (yieldResult.value <= 0 || yieldResult.value > 100) {
      warnings.push({
        sheetRow,
        code: componentCode,
        message: isRtl ? `نسبة الإنتاج ${yieldResult.value}% خارج المدى` : `Yield percent ${yieldResult.value}% is out of range`,
      });
    }
  });

  const rows = Array.from(grouped.values());
  return { rows, rejected, warnings, totalRows, acceptedCount: rows.length };
};

const DEMAND_TYPE_FIELDS = ['نوع الطلب', 'النوع', 'type'];
const DEMAND_ITEM_FIELDS = ['كود الصنف', 'كود المادة', 'الكود', 'item', 'item code'];
const DEMAND_ITEM_NAME_FIELDS = ['اسم الصنف', 'الوصف', 'item name'];
const DEMAND_QTY_FIELDS = ['الكمية', 'qty', 'quantity'];
const DEMAND_UNIT_FIELDS = ['الوحدة', 'unit'];
const DEMAND_DATE_FIELDS = ['تاريخ الاحتياج', 'التاريخ', 'required date', 'date'];
const DEMAND_SEGMENT_FIELDS = ['mts/mto', 'النوع mts/mto', 'segment'];
const DEMAND_PRIORITY_FIELDS = ['الأولوية', 'priority'];
const DEMAND_REFERENCE_FIELDS = ['المرجع', 'reference', 'reference/order'];
const DEMAND_CUSTOMER_FIELDS = ['العميل', 'customer'];

export interface DemandImportResult extends ImportReportLike {
  rows: DemandLine[];
}

/** Demand rows: an order needs an item code, a positive quantity and a readable required date. */
export const mapDemandRows = (
  rawRows: Record<string, any>[],
  materials: MaterialRecord[],
  options: { isRtl?: boolean } = {},
): DemandImportResult => {
  const isRtl = options.isRtl !== false;
  const rows: DemandLine[] = [];
  const rejected: ImportRejection[] = [];
  const warnings: ImportWarning[] = [];
  let totalRows = 0;

  rawRows.forEach((raw, index) => {
    const sheetRow = index + 2;
    if (!raw || Object.values(raw).every((value) => String(value ?? '').trim() === '')) return;
    totalRows += 1;

    const itemCode = pickField(raw, DEMAND_ITEM_FIELDS);
    if (!itemCode) {
      rejected.push({ sheetRow, code: '', reason: isRtl ? 'كود الصنف فاضي' : 'Item code is empty' });
      return;
    }

    const qtyResult = readQty(raw, DEMAND_QTY_FIELDS, isRtl ? 'الكمية' : 'Quantity', isRtl, 0);
    if ('error' in qtyResult) {
      rejected.push({ sheetRow, code: itemCode, reason: qtyResult.error });
      return;
    }
    if (qtyResult.value <= 0) {
      rejected.push({ sheetRow, code: itemCode, reason: isRtl ? 'الكمية لازم تكون أكبر من صفر' : 'Quantity must be greater than zero' });
      return;
    }

    const dateText = pickField(raw, DEMAND_DATE_FIELDS);
    if (!dateText) {
      rejected.push({ sheetRow, code: itemCode, reason: isRtl ? 'تاريخ الاحتياج فاضي' : 'Required date is empty' });
      return;
    }
    const date = parseDateLoose(dateText);
    if (!date) {
      rejected.push({
        sheetRow,
        code: itemCode,
        reason: isRtl ? `تاريخ الاحتياج غير مفهوم: «${dateText}»` : `Required date is not readable: “${dateText}”`,
      });
      return;
    }
    if (date.ambiguous) {
      warnings.push({
        sheetRow,
        code: itemCode,
        message: isRtl ? `التاريخ «${dateText}» ملتبس واتقرأ ${date.date} (يوم/شهر/سنة)` : `Date “${dateText}” is ambiguous; read as ${date.date} (day/month/year)`,
      });
    }

    const typeText = pickField(raw, DEMAND_TYPE_FIELDS);
    const type = DEMAND_TYPES.find((entry) => entry.ar === typeText || entry.value.toLowerCase() === typeText.toLowerCase());
    if (typeText && !type) {
      warnings.push({
        sheetRow,
        code: itemCode,
        message: isRtl ? `نوع الطلب «${typeText}» غير معروف — اتسجل خطة إنتاج` : `Demand type “${typeText}” is unknown — stored as production plan`,
      });
    }

    const segmentText = pickField(raw, DEMAND_SEGMENT_FIELDS).toUpperCase();
    const segment = segmentText === 'MTO' ? 'MTO' : 'MTS';
    if (segmentText && segmentText !== 'MTO' && segmentText !== 'MTS') {
      warnings.push({
        sheetRow,
        code: itemCode,
        message: isRtl ? `نوع التخصيص «${segmentText}» غير معروف — اتسجل MTS` : `Segment “${segmentText}” is unknown — stored as MTS`,
      });
    }

    const priorityText = pickField(raw, DEMAND_PRIORITY_FIELDS);
    const priority = PRIORITIES.find((entry) => entry.ar === priorityText || entry.value === priorityText);

    const material = materials.find((entry) => entry.code === itemCode);
    if (!material) {
      warnings.push({
        sheetRow,
        code: itemCode,
        message: isRtl ? 'كود الصنف مش موجود في ماستر المواد — المحرك هيطلّع عليه تنبيه' : 'Item code is not in the material master; the engine will flag it',
      });
    }

    rows.push({
      id: `imp_${Date.now()}_${index}`,
      type: (type?.value || 'ProductionPlan') as DemandLine['type'],
      segment,
      itemCode,
      itemName: pickField(raw, DEMAND_ITEM_NAME_FIELDS) || material?.name || '',
      qty: qtyResult.value,
      unit: normalizeUnit(pickField(raw, DEMAND_UNIT_FIELDS)) || material?.baseUnit || '',
      requiredDate: date.date,
      priority: priority?.value || 'Normal',
      reference: pickField(raw, DEMAND_REFERENCE_FIELDS),
      customer: pickField(raw, DEMAND_CUSTOMER_FIELDS),
      status: 'open',
      source: 'excel',
    });
  });

  return { rows, rejected, warnings, totalRows, acceptedCount: rows.length };
};
