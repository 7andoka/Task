import { MaterialAttributes, MaterialCategory, MrpSettings, PlanningCalendar, ShiftCode } from './types';

/** MRP collections. Prefixed so nothing in the existing app is touched, same Firestore database. */
export const MRP_COLLECTIONS = {
  INVENTORY: 'mrp_inventory',
  RESERVATIONS: 'mrp_reservations',
  RECEIPTS: 'mrp_receipts',
  MATERIALS: 'mrp_materials',
  BOMS: 'mrp_boms',
  DEMAND: 'mrp_demand',
  SUPPLIERS: 'mrp_suppliers',
  SUPPLIER_ITEMS: 'mrp_supplier_items',
  CALENDAR: 'mrp_calendar',
  SETTINGS: 'mrp_settings',
  RUNS: 'mrp_runs',
  REQUISITIONS: 'mrp_requisitions',
  TRANSFERS: 'mrp_transfers',
  WORK_ORDERS: 'mrp_work_orders',
  SUBCONTRACT_ORDERS: 'mrp_subcontract_orders',
  SIMULATIONS: 'mrp_simulations',
  ISSUE_REQUESTS: 'mrp_issue_requests',
  ISSUE_RECORDS: 'mrp_issue_records',
} as const;

/** Settings documents that the existing screens already own and MRP only reads. */
export const EXISTING_SETTINGS = {
  SALES_SHEET: 'sales_orders_sheet_url',
} as const;

/** Same published sales sheet the Sales Orders screen reads, used as the fallback URL. */
export const DEFAULT_SALES_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vQN1nH0TPk6-NpHHIWN6xQ1RKnjut-nzUgga3-zzB1ydF9f2L3--JPiwu6qJHnCcFymfsZj3gTzKiIo/pub?output=csv';

export const MATERIAL_CATEGORIES: { value: MaterialCategory; ar: string; en: string }[] = [
  { value: 'Raw', ar: 'خامات', en: 'Raw Materials' },
  { value: 'Packaging', ar: 'مواد تعبئة وتغليف', en: 'Packaging Materials' },
  { value: 'SemiFinished', ar: 'منتجات نصف مصنعة', en: 'Semi-Finished Goods' },
  { value: 'Finished', ar: 'منتجات تامة', en: 'Finished Goods' },
  { value: 'SparePart', ar: 'قطع غيار', en: 'Spare Parts' },
  { value: 'Consumable', ar: 'مستلزمات تشغيل', en: 'Consumables' },
  { value: 'Subcontract', ar: 'مواد التشغيل لدى الغير', en: 'Subcontracting Materials' },
];

export const PROCUREMENT_TYPES: { value: string; ar: string; en: string }[] = [
  { value: 'Buy', ar: 'شراء', en: 'Buy' },
  { value: 'Make', ar: 'تصنيع داخلي', en: 'Make' },
  { value: 'Subcontract', ar: 'تشغيل لدى الغير', en: 'Subcontract' },
];

export const MATERIAL_STATUSES: { value: string; ar: string; en: string }[] = [
  { value: 'Active', ar: 'سارٍ', en: 'Active' },
  { value: 'Blocked', ar: 'موقوف', en: 'Blocked' },
  { value: 'Obsolete', ar: 'منتهي', en: 'Obsolete' },
];

export const MRP_TYPES: { value: string; ar: string; en: string }[] = [
  { value: 'PD', ar: 'تخطيط عادي (PD)', en: 'MRP-driven (PD)' },
  { value: 'VB', ar: 'إعادة طلب يدوي (VB)', en: 'Manual reorder (VB)' },
  { value: 'ND', ar: 'بدون تخطيط (ND)', en: 'No planning (ND)' },
  { value: 'Manual', ar: 'يدوي بالكامل', en: 'Fully manual' },
];

export const DEMAND_TYPES: { value: string; ar: string; en: string }[] = [
  { value: 'SalesOrder', ar: 'طلب عميل', en: 'Sales order' },
  { value: 'Forecast', ar: 'توقعات المبيعات', en: 'Sales forecast' },
  { value: 'ProductionPlan', ar: 'خطة إنتاج', en: 'Production plan' },
  { value: 'SpecialOrder', ar: 'طلب خاص', en: 'Special order' },
  { value: 'SafetyStock', ar: 'مخزون أمان', en: 'Safety stock' },
  { value: 'Manual', ar: 'احتياج يدوي', en: 'Manual demand' },
  { value: 'Subcontract', ar: 'تشغيل لدى الغير', en: 'Subcontracting' },
];

export const BOM_STATUSES: { value: string; ar: string; en: string }[] = [
  { value: 'draft', ar: 'مسودة', en: 'Draft' },
  { value: 'active', ar: 'معتمد', en: 'Active' },
  { value: 'obsolete', ar: 'منتهي', en: 'Obsolete' },
];

export const PRIORITIES: { value: string; ar: string; en: string }[] = [
  { value: 'Urgent', ar: 'عاجل', en: 'Urgent' },
  { value: 'High', ar: 'عالي', en: 'High' },
  { value: 'Normal', ar: 'عادي', en: 'Normal' },
  { value: 'Low', ar: 'منخفض', en: 'Low' },
];

export const UNITS = ['كجم', 'طن', 'عدد', 'لتر', 'علبة', 'كرتونة', 'شيكارة', 'متر', 'لفة'];

/** The fields section 1.A requires; used to flag incomplete materials instead of hiding the gaps. */
export const REQUIRED_MATERIAL_FIELDS: { key: keyof MaterialAttributes; ar: string; en: string }[] = [
  { key: 'name', ar: 'وصف المادة', en: 'Material description' },
  { key: 'category', ar: 'تصنيف المادة', en: 'Material category' },
  { key: 'materialType', ar: 'نوع المادة', en: 'Material type' },
  { key: 'baseUnit', ar: 'وحدة القياس الأساسية', en: 'Base unit' },
  { key: 'procurementType', ar: 'نوع التوريد', en: 'Procurement type' },
  { key: 'mrpType', ar: 'نوع التخطيط', en: 'MRP type' },
  { key: 'mrpController', ar: 'مسئول التخطيط', en: 'MRP controller' },
  { key: 'leadTimeDays', ar: 'مدة التوريد', en: 'Lead time' },
  { key: 'safetyStock', ar: 'مخزون الأمان', en: 'Safety stock' },
  { key: 'minStock', ar: 'الحد الأدنى', en: 'Minimum stock' },
  { key: 'maxStock', ar: 'الحد الأقصى', en: 'Maximum stock' },
  { key: 'reorderPoint', ar: 'نقطة إعادة الطلب', en: 'Reorder point' },
  { key: 'moq', ar: 'أقل كمية شراء', en: 'Minimum order quantity' },
  { key: 'maxOrderQty', ar: 'أقصى كمية شراء', en: 'Maximum order quantity' },
  { key: 'lotSize', ar: 'حجم الدفعة', en: 'Lot size' },
  { key: 'storageLocation', ar: 'موقع التخزين', en: 'Storage location' },
  { key: 'shelfLifeDays', ar: 'مدة الصلاحية', en: 'Shelf life' },
];

export const emptyMaterial = (code: string): MaterialAttributes => ({
  code,
  name: '',
  description: '',
  category: '',
  materialType: '',
  baseUnit: 'كجم',
  altUnits: [],
  procurementType: '',
  mrpType: 'PD',
  mrpController: '',
  leadTimeDays: 0,
  safetyStock: 0,
  minStock: 0,
  maxStock: 0,
  reorderPoint: 0,
  moq: 0,
  maxOrderQty: 0,
  lotSize: 0,
  preferredSupplierId: '',
  storageLocation: '',
  shelfLifeDays: 0,
  batchManaged: false,
  expiryManaged: false,
  qualityInspection: false,
  status: 'Active',
  plant: '',
  notes: '',
});

export const defaultCalendar = (): PlanningCalendar => ({
  id: 'calendar',
  workingDays: [0, 1, 2, 3, 4, 5],
  holidays: [],
  shutdowns: [],
});

/** Shifts a run can be planned on. Fixed, same three every day. */
export const PRODUCTION_SHIFTS: { value: ShiftCode; ar: string; en: string }[] = [
  { value: 'morning', ar: 'صباحي', en: 'Morning' },
  { value: 'evening', ar: 'مسائي', en: 'Evening' },
  { value: 'night', ar: 'ليلي', en: 'Night' },
];

/** The production lines planning starts with, until he edits the list in the settings. */
export const DEFAULT_PRODUCTION_LINES = ['خط 1', 'خط 2', 'خط 3'];

export const defaultSettings = (): MrpSettings => ({
  id: 'settings',
  horizonDays: 90,
  bucket: 'week',
  defaultSafetyStockDays: 0,
  lotSizing: 'moq',
  periodDays: 7,
  transferLeadTimeDays: 2,
  productionLines: [...DEFAULT_PRODUCTION_LINES],
});

export const WEEK_DAYS = [
  { value: 6, ar: 'السبت', en: 'Saturday' },
  { value: 0, ar: 'الأحد', en: 'Sunday' },
  { value: 1, ar: 'الاثنين', en: 'Monday' },
  { value: 2, ar: 'الثلاثاء', en: 'Tuesday' },
  { value: 3, ar: 'الأربعاء', en: 'Wednesday' },
  { value: 4, ar: 'الخميس', en: 'Thursday' },
  { value: 5, ar: 'الجمعة', en: 'Friday' },
];

/* ----------------------------- Stage 2 ----------------------------- */

export const PLAN_HORIZONS = [7, 14, 30, 60, 90, 180];
export const PLAN_BUCKETS: { value: 'day' | 'week' | 'month'; ar: string; en: string }[] = [
  { value: 'day', ar: 'يومي', en: 'Daily' },
  { value: 'week', ar: 'أسبوعي', en: 'Weekly' },
  { value: 'month', ar: 'شهري', en: 'Monthly' },
];
export const PLAN_SCOPES: { value: 'full' | 'item' | 'product' | 'plant'; ar: string; en: string }[] = [
  { value: 'full', ar: 'تشغيل كامل', en: 'Full run' },
  { value: 'item', ar: 'مادة واحدة', en: 'Single material' },
  { value: 'product', ar: 'منتج واحد', en: 'Single product' },
  { value: 'plant', ar: 'مصنع / موقع', en: 'Plant' },
];
export const LOT_SIZING: { value: 'moq' | 'lotForLot' | 'fixed' | 'period'; ar: string; en: string }[] = [
  { value: 'moq', ar: 'أقل كمية شراء (MOQ)', en: 'MOQ' },
  { value: 'lotForLot', ar: 'كمية الاحتياج بالظبط', en: 'Lot for lot' },
  { value: 'fixed', ar: 'مضاعفات حجم الدفعة', en: 'Fixed lot multiple' },
  { value: 'period', ar: 'تجميع الفترة', en: 'Period grouping' },
];

export const EXCEPTION_LABELS: Record<string, { ar: string; en: string }> = {
  SHORTAGE: { ar: 'نقص مادة', en: 'Material shortage' },
  LATE_RELEASE: { ar: 'تاريخ إصدار فات', en: 'Release date already passed' },
  MISSING_BOM: { ar: 'مفيش قائمة مكونات معتمدة', en: 'No active BOM' },
  MISSING_LEAD_TIME: { ar: 'مدة توريد غير مسجلة', en: 'Missing lead time' },
  MISSING_SUPPLIER: { ar: 'مفيش مورد مسجل للصنف', en: 'No supplier for the item' },
  NO_STOCK_RECORD: { ar: 'مفيش رصيد مسجل للصنف', en: 'No stock record' },
  LOT_INFLATED: { ar: 'الكمية أكبر من الاحتياج بسبب MOQ', en: 'Order quantity inflated by MOQ' },
  EXCESS_INVENTORY: { ar: 'مخزون أعلى من الحد الأقصى', en: 'Stock above maximum' },
  EXPIRY_RISK: { ar: 'صلاحية قريبة الانتهاء', en: 'Near expiry' },
  UNCONFIRMED_RECEIPT: { ar: 'إمداد غير مؤكد', en: 'Unconfirmed supply' },
  INVALID_DEMAND: { ar: 'سطر طلب غير صالح', en: 'Invalid demand line' },
  INVALID_RECEIPT: { ar: 'إمداد غير صالح', en: 'Invalid supply line' },
  CAPACITY_NOT_CONFIGURED: { ar: 'الطاقة الإنتاجية غير مهيأة', en: 'Capacity not configured' },
  ALLOCATION_NOT_CONFIGURED: { ar: 'تخصيص MTO/MTS غير مهيأ', en: 'MTO/MTS allocation not configured' },
};

export const DEPARTMENTS: Record<string, { ar: string; en: string }> = {
  purchasing: { ar: 'المشتريات', en: 'Purchasing' },
  production: { ar: 'الإنتاج', en: 'Production' },
  warehouse: { ar: 'المخازن', en: 'Warehouse' },
  planning: { ar: 'التخطيط', en: 'Planning' },
};
