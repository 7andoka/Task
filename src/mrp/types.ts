/** MRP module types. Kept separate from src/types.ts so the existing app types are untouched. */

export type MaterialCategory =
  | 'Raw'
  | 'Packaging'
  | 'SemiFinished'
  | 'Finished'
  | 'SparePart'
  | 'Consumable'
  | 'Subcontract';

export type ProcurementType = 'Buy' | 'Make' | 'Subcontract' | '';
export type MaterialStatus = 'Active' | 'Blocked' | 'Obsolete';
export type MrpType = 'PD' | 'VB' | 'ND' | 'Manual';
export type BomStatus = 'draft' | 'active' | 'obsolete';
export type DemandSegment = 'MTS' | 'MTO';
export type DemandType =
  | 'SalesOrder'
  | 'Forecast'
  | 'ProductionPlan'
  | 'SpecialOrder'
  | 'SafetyStock'
  | 'Manual'
  | 'Subcontract';

export interface AlternativeUnit {
  unit: string;
  /** How many base units one alternative unit holds. */
  factor: number;
}

/** MRP attributes for a material. Stored in mrp_materials, keyed by the same code as process_items. */
export interface MaterialAttributes {
  code: string;
  name?: string;
  description?: string;
  category: MaterialCategory | '';
  materialType?: string;
  baseUnit: string;
  altUnits: AlternativeUnit[];
  procurementType: ProcurementType;
  mrpType: MrpType;
  mrpController?: string;
  leadTimeDays: number;
  safetyStock: number;
  minStock: number;
  maxStock: number;
  reorderPoint: number;
  moq: number;
  maxOrderQty: number;
  lotSize: number;
  preferredSupplierId?: string;
  storageLocation?: string;
  shelfLifeDays: number;
  batchManaged: boolean;
  expiryManaged: boolean;
  qualityInspection: boolean;
  status: MaterialStatus;
  plant?: string;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** One row of the material master: the existing process_items record joined with its MRP attributes. */
export interface MaterialRecord extends MaterialAttributes {
  /** Fields that come from the existing master (process_items). */
  processItemType?: string;
  process?: string;
  direction?: string;
  size?: string;
  /** True when the code exists only in mrp_materials (created from MRP). */
  attributesOnly?: boolean;
  /** Count of empty fields that section 1.A requires, so the screen can flag incomplete rows. */
  missingFields: string[];
}

export interface BomLine {
  lineNo: number;
  componentCode: string;
  componentName?: string;
  qtyPer: number;
  unit: string;
  scrapPercent: number;
  yieldPercent: number;
  substituteGroup?: string;
  alternatives: { code: string; qtyPer: number }[];
  notes?: string;
}

export interface BomHeader {
  id: string;
  productCode: string;
  productName?: string;
  version: string;
  status: BomStatus;
  plant?: string;
  line?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  baseOutputQty: number;
  baseOutputUnit: string;
  lines: BomLine[];
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DemandLine {
  id: string;
  type: DemandType;
  segment: DemandSegment;
  itemCode: string;
  itemName?: string;
  qty: number;
  unit?: string;
  requiredDate: string;
  plant?: string;
  line?: string;
  priority?: string;
  reference?: string;
  customer?: string;
  status?: 'open' | 'closed';
  source?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  leadTimeDays: number;
  contactName?: string;
  phone?: string;
  email?: string;
  paymentTerms?: string;
  country?: string;
  status: 'Active' | 'Blocked';
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SupplierItem {
  id: string;
  supplierId: string;
  supplierName?: string;
  itemCode: string;
  itemName?: string;
  purchaseUnit: string;
  conversionFactor: number;
  price: number;
  currency: string;
  leadTimeDays: number;
  moq: number;
  lotMultiple: number;
  isPreferred: boolean;
  validFrom?: string;
  lastPrice?: number;
  lastPoDate?: string;
  notes?: string;
}

export interface Holiday {
  date: string;
  name?: string;
}

export interface PlanningCalendar {
  id: string;
  workingDays: number[];
  holidays: Holiday[];
  shutdowns: { from: string; to: string; name?: string }[];
  supplierCalendarNote?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface MrpSettings {
  id: string;
  horizonDays: number;
  bucket: 'day' | 'week' | 'month';
  defaultSafetyStockDays: number;
  lotSizing: 'lot-for-lot' | 'moq' | 'multiple' | 'period';
  periodDays: number;
  defaultPlant?: string;
  defaultLine?: string;
  /** Days a stock transfer takes between warehouses; used by the transfer proposals. */
  transferLeadTimeDays?: number;
  /** Editable list of production lines the planning step offers. Seeded with three lines. */
  productionLines?: string[];
  updatedAt?: string;
  updatedBy?: string;
}

/** Row returned by the server-side explosion endpoint. */
export interface ExplosionRow {
  level: number;
  itemCode: string;
  name: string;
  unit: string;
  qty: number;
  path: string;
  bomId: string;
  procurementType: string;
  category: string;
  alternatives: string[];
}

export interface EngineIssue {
  code: string;
  severity: 'error' | 'warning';
  itemCode: string;
  path: string;
  detail?: string;
}

export interface ExplosionResponse {
  productCode: string;
  qty: number;
  bomId: string;
  rows: ExplosionRow[];
  totals: { itemCode: string; name: string; unit: string; qty: number; level: number; procurementType: string; category: string }[];
  exceptions: EngineIssue[];
}

export interface RequirementsResponse {
  demandCount: number;
  totals: { itemCode: string; name: string; unit: string; qty: number; mts: number; mto: number; level: number; procurementType: string }[];
  lines: {
    demandId: string;
    itemCode: string;
    itemName: string;
    qty: number;
    requiredDate: string;
    segment: string;
    type: string;
    reference: string;
    bomId: string;
    totals: { itemCode: string; name: string; unit: string; qty: number; level: number }[];
    exceptions: EngineIssue[];
  }[];
  exceptions: EngineIssue[];
}

/* ------------------------------------------------------------------ *
 * Stage 2 — inventory snapshot, reservations, receipts and the MRP run
 * ------------------------------------------------------------------ */

export interface InventoryRecord {
  id: string;
  itemCode: string;
  itemName?: string;
  warehouse: string;
  storageLocation?: string;
  batch?: string;
  expiryDate?: string;
  bookQty: number;
  qualityQty: number;
  blockedQty: number;
  inTransitQty: number;
  reportedReservedQty?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Reservation {
  id: string;
  itemCode: string;
  itemName?: string;
  qty: number;
  needDate: string;
  reference?: string;
  customer?: string;
  status: 'open' | 'released';
  createdAt?: string;
  createdBy?: string;
}

export interface ConfirmedReceipt {
  id: string;
  itemCode: string;
  itemName?: string;
  qty: number;
  expectedDate: string;
  type: 'PurchaseOrder' | 'ProductionOrder' | 'Transfer';
  reference?: string;
  supplierId?: string;
  confirmed: boolean;
  createdAt?: string;
  createdBy?: string;
}

export interface PlanBucket {
  from: string;
  to: string;
  label: string;
  gross: number;
  receipts: number;
  opening: number;
  projected: number;
  net: number;
  planned: number;
  needDate: string;
  releaseDate: string;
}

export interface PlannedOrder {
  itemCode: string;
  itemName: string;
  unit: string;
  type: 'PR' | 'PROD' | 'SUBCONTRACT';
  qty: number;
  netQty: number;
  needDate: string;
  releaseDate: string;
  leadTimeDays: number;
  supplierId: string;
  supplierName: string;
  priority: 'Urgent' | 'High' | 'Normal';
  late: boolean;
  bucket: string;
  /** Stage 3: quantity that can be covered from another warehouse instead of buying. */
  transferQty?: number;
  /** Stage 3: purchase quantity left after the transfer proposal. */
  qtyAfterTransfer?: number;
  /** Stage 3: the quantity left after the transfer is below the material's MOQ. */
  belowMoq?: boolean;
}

export interface PlanItemRow {
  itemCode: string;
  itemName: string;
  unit: string;
  category: string;
  level: number;
  procurementType: string;
  onHand: number;
  reserved: number;
  available: number;
  safetyStock: number;
  leadTimeDays: number;
  moq: number;
  lotSize: number;
  hasStockRecord: boolean;
  totalGross: number;
  totalNet: number;
  shortageQty: number;
  projected: number;
  orders: PlannedOrder[];
  buckets: PlanBucket[];
}

export interface PlanException {
  code: string;
  severity: 'error' | 'warning';
  itemCode: string;
  itemName?: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  requiredDate: string;
  department: string;
  recommendedAction?: string;
  detail?: string;
}

export interface PlanSummary {
  itemsPlanned: number;
  demandLines: number;
  itemsWithShortage: number;
  purchaseOrders: number;
  productionOrders: number;
  lateOrders: number;
  exceptionCount: number;
  errorCount: number;
  warningCount: number;
  earliestRelease: string;
  capacityConfigured: boolean;
  allocationConfigured: boolean;
  transferProposals?: number;
  requisitions?: number;
  subcontractOrders?: number;
}

export interface PlanResult {
  runAt: string;
  asOfDate: string;
  horizonDays: number;
  bucket: string;
  lotSizing: string;
  scope: { type: string; code: string };
  summary: PlanSummary;
  items: PlanItemRow[];
  purchaseOrders: PlannedOrder[];
  productionOrders: PlannedOrder[];
  transfers?: TransferProposal[];
  productionReadiness?: ProductionReadiness[];
  subcontractProposals?: SubcontractProposal[];
  requisitions?: RequisitionGroup[];
  exceptions: PlanException[];
}

export interface MrpRunRecord {
  id: string;
  runNo: number;
  runAt: string;
  asOfDate: string;
  horizonDays: number;
  bucket: string;
  lotSizing: string;
  scope: { type: string; code: string };
  summary: PlanSummary;
  createdBy?: string;
}

/* ------------------------------------------------------------------ *
 * Stage 3 — proposals that become approved action only by a user
 * ------------------------------------------------------------------ */

export type ApprovalArea = 'procurement' | 'production' | 'transfer' | 'subcontract';

/** Who may approve which area. Stored in mrp_settings/approval_rules; Admin always may. */
export interface ApprovalRules {
  id: string;
  areas: Record<ApprovalArea, { roles: string[]; departments: string[] }>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TransferProposal {
  itemCode: string;
  itemName: string;
  unit: string;
  fromWarehouse: string;
  toWarehouse: string;
  qty: number;
  leadTimeDays: number;
  availableAtSource: number;
  keepInSource: number;
  needDate: string;
  transferBy: string;
  purchaseQty: number;
  purchaseQtyAfterTransfer: number;
  priority: string;
}

export interface ProductionReadiness {
  itemCode: string;
  itemName: string;
  unit: string;
  qty: number;
  needDate: string;
  startDate: string;
  completionDate: string;
  leadTimeDays: number;
  status: 'ready' | 'shortage' | 'delayed' | 'at-risk';
  missing: { code: string; name: string; unit: string; required: number; available: number; short: number }[];
  missingCount: number;
  capacityConfigured: boolean;
  priority: string;
}

export interface SubcontractProposal {
  itemCode: string;
  itemName: string;
  unit: string;
  qty: number;
  needDate: string;
  releaseDate: string;
  processorId: string;
  processorName: string;
  leadTimeDays: number;
  materials: { code: string; name: string; unit: string; requiredQty: number; availableQty: number }[];
}

export interface RequisitionGroup {
  supplierId: string;
  supplierName: string;
  lines: PlannedOrder[];
  totalLines: number;
  totalQty: number;
  earliestRelease: string;
  earliestNeed: string;
}

/** A requisition line kept in mrp_requisitions: suggested, adjusted, approved, converted. */
export interface RequisitionRecord {
  id: string;
  runId: string;
  runAt: string;
  supplierId: string;
  supplierName: string;
  itemCode: string;
  itemName: string;
  unit: string;
  netQty: number;
  suggestedQty: number;
  transferQty: number;
  approvedQty: number;
  adjustReason: string;
  needDate: string;
  releaseDate: string;
  leadTimeDays: number;
  priority: string;
  belowMoq: boolean;
  status: 'suggested' | 'adjusted' | 'approved' | 'rejected' | 'converted';
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedReason?: string;
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TransferRecord {
  id: string;
  runId: string;
  runAt: string;
  itemCode: string;
  itemName: string;
  unit: string;
  fromWarehouse: string;
  toWarehouse: string;
  qty: number;
  leadTimeDays: number;
  availableAtSource: number;
  keepInSource: number;
  needDate: string;
  transferBy: string;
  purchaseQty: number;
  purchaseQtyAfterTransfer: number;
  status: 'suggested' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** A production proposal that became a draft work order after approval. */
export interface WorkOrderRecord {
  id: string;
  runId: string;
  runAt: string;
  itemCode: string;
  itemName: string;
  unit: string;
  qty: number;
  needDate: string;
  startDate: string;
  completionDate: string;
  leadTimeDays: number;
  priority: string;
  readiness: 'ready' | 'shortage' | 'delayed' | 'at-risk';
  missing: { code: string; name: string; unit: string; required: number; available: number; short: number }[];
  capacityConfigured: boolean;
  status: 'suggested' | 'approved' | 'draft' | 'rejected';
  workOrderNo?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedReason?: string;
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** Materials sent outside the company to a processor, tracked separately from in-house stock. */
export interface SubcontractMaterialLine {
  code: string;
  name: string;
  unit: string;
  requiredQty: number;
  sentQty: number;
  consumedQty: number;
}

export interface SubcontractOrderRecord {
  id: string;
  runId: string;
  runAt: string;
  itemCode: string;
  itemName: string;
  unit: string;
  processorId: string;
  processorName: string;
  qtyToProcess: number;
  needDate: string;
  releaseDate: string;
  materials: SubcontractMaterialLine[];
  sentQty: number;
  processedQty: number;
  returnedQty: number;
  lossQty: number;
  status: 'suggested' | 'approved' | 'sent' | 'partially-returned' | 'closed' | 'rejected';
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}


/* ------------------------------------------------------------------ *
 * Stage 4 — simulation, dashboard and reports
 * ------------------------------------------------------------------ */

export interface SimulationInputs {
  name: string;
  demandAdjustPercent: number;
  safetyStockAdjustPercent: number;
  leadTimeDeltaDays: number;
  horizonDays: number;
  bucket: string;
  lotSizing: string;
  excludeItemCode: string;
}

/** The numbers a scenario is compared on. */
export interface SimulationMetrics {
  itemsPlanned: number;
  totalGross: number;
  totalNet: number;
  shortageItems: number;
  purchaseOrders: number;
  purchaseQty: number;
  productionOrders: number;
  productionQty: number;
  lateOrders: number;
  exceptions: number;
  errorCount: number;
  transferProposals: number;
  subcontractOrders: number;
}

export interface SimulationRecord {
  id: string;
  name: string;
  createdAt: string;
  createdBy?: string;
  baseRunAt: string;
  inputs: SimulationInputs;
  base: SimulationMetrics;
  scenario: SimulationMetrics;
  notes?: string;
}

/* ------------------------------------------------------------------ *
 * The simple daily path — sales order, warehouse issue request, issues
 * ------------------------------------------------------------------ */

export type IssueRequestStatus = 'open' | 'partial' | 'completed' | 'cancelled';

export type ShiftCode = 'morning' | 'evening' | 'night';

/** What planning decided for an order: which day it runs, on which line, on which shift. */
export interface ProductionPlan {
  productionDate: string;
  line: string;
  shift: ShiftCode;
}

/** One product line on the sales order behind an issue request. */
export interface IssueOrderLine {
  lineNo: number;
  productCode: string;
  productName?: string;
  qty: number;
  unit: string;
  bomId?: string;
}

/** One material on a warehouse issue request: what the BOM says and what the warehouse has issued. */
export interface IssueRequestLine {
  lineNo: number;
  materialCode: string;
  materialName: string;
  unit: string;
  category?: string;
  requiredQty: number;
  issuedQty: number;
  /** How much of this material each product line on the order needs, so the warehouse can see where it comes from. */
  contributions?: { productCode: string; productName?: string; qty: number }[];
}

/** A sales order turned into a warehouse issue request. Created from the app form or from the sales sheet. */
export interface IssueRequestRecord {
  id: string;
  requestNo: string;
  salesOrderNo: string;
  customer?: string;
  productCode: string;
  productName?: string;
  qty: number;
  unit: string;
  requiredDate: string;
  source: 'app' | 'sheet';
  bomId?: string;
  status: IssueRequestStatus;
  /** The product lines of the sales order. One request can cover several products. */
  orderLines?: IssueOrderLine[];
  /** Set by planning before the explosion: the run this request feeds. */
  plan?: ProductionPlan;
  lines: IssueRequestLine[];
  demandLineId?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  notes?: string;
}

/** One warehouse issue against one line, written in the same transaction that lowers the stock. */
export interface IssueRecord {
  id: string;
  requestId: string;
  requestNo: string;
  lineNo: number;
  materialCode: string;
  materialName?: string;
  unit: string;
  qty: number;
  warehouse: string;
  issuedAt: string;
  issuedBy?: string;
  outstandingAfter: number;
  /** True when stock could not cover the whole outstanding quantity on that line. */
  partial: boolean;
  note?: string;
}
