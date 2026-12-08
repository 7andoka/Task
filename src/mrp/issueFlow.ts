/**
 * The simple daily path: a sales order becomes a warehouse issue request.
 *
 * These helpers only shape what the screens show. The BOM explosion itself runs on the server
 * (same engine endpoint), and the stock check that decides how much can be issued runs inside
 * the Firestore transaction in dataService.issueMaterial, against live stock.
 */
import {
  ExplosionResponse,
  InventoryRecord,
  IssueRequestLine,
  IssueRequestRecord,
  IssueRequestStatus,
} from './types';

const round3 = (value: number) => Math.round((Number(value) || 0) * 1000) / 1000;

/** Stock the warehouse can actually issue: book quantity minus quality hold and blocked quantity. */
export const availableOf = (row: InventoryRecord): number =>
  Math.max(0, round3((Number(row.bookQty) || 0) - (Number(row.qualityQty) || 0) - (Number(row.blockedQty) || 0)));

/** Available stock for one material, summed over every warehouse row. */
export const stockFor = (inventory: InventoryRecord[], materialCode: string): number =>
  round3(
    inventory
      .filter((row) => row.itemCode === materialCode)
      .reduce((sum, row) => sum + availableOf(row), 0),
  );

/**
 * Turns the server explosion into the warehouse lines: every bought material the order needs.
 * Made-in-house and subcontract items are left out because their own materials are already in
 * the list at a deeper level, and nothing of theirs sits in the warehouse as a component.
 */
export const linesFromExplosion = (
  explosion: ExplosionResponse,
  inventory: InventoryRecord[],
): { lines: IssueRequestLine[]; skipped: string[] } => {
  const skipped: string[] = [];
  const lines: IssueRequestLine[] = [];

  (explosion.totals || []).forEach((row) => {
    const type = String(row.procurementType || '').trim();
    if (type === 'Make' || type === 'Subcontract') {
      skipped.push(row.itemCode);
      return;
    }
    const requiredQty = round3(row.qty);
    if (requiredQty <= 0) return;
    lines.push({
      lineNo: lines.length + 1,
      materialCode: row.itemCode,
      materialName: row.name || '',
      unit: row.unit || '',
      category: row.category || '',
      requiredQty,
      issuedQty: 0,
    });
  });

  return { lines, skipped };
};

export const outstandingOf = (line: IssueRequestLine): number =>
  Math.max(0, round3((Number(line.requiredQty) || 0) - (Number(line.issuedQty) || 0)));

/** Status follows the lines: nothing issued yet, some issued, or every line covered. */
export const requestStatusOf = (
  lines: IssueRequestLine[],
  current?: IssueRequestStatus,
): IssueRequestStatus => {
  if (current === 'cancelled') return 'cancelled';
  if (!lines.length) return 'open';
  const stillOpen = lines.filter((line) => outstandingOf(line) > 0);
  if (stillOpen.length === 0) return 'completed';
  const anyIssued = lines.some((line) => (Number(line.issuedQty) || 0) > 0);
  return anyIssued ? 'partial' : 'open';
};

export const requestProgress = (lines: IssueRequestLine[]) => {
  const total = lines.length;
  const done = lines.filter((line) => outstandingOf(line) <= 0).length;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
};

/** Lines that still need material the warehouse does not have enough of. */
export const shortLinesOf = (lines: IssueRequestLine[], inventory: InventoryRecord[]): IssueRequestLine[] =>
  lines.filter((line) => outstandingOf(line) > 0 && stockFor(inventory, line.materialCode) < outstandingOf(line));

export const nextRequestNo = (existing: IssueRequestRecord[]): string => {
  const today = new Date();
  const day = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const prefix = `IR-${day}-`;
  const used = existing
    .filter((record) => String(record.requestNo || '').startsWith(prefix))
    .map((record) => parseInt(String(record.requestNo || '').slice(prefix.length), 10) || 0);
  const next = (used.length ? Math.max(...used) : 0) + 1;
  return `${prefix}${String(next).padStart(3, '0')}`;
};

export const statusLabel = (status: IssueRequestStatus, isRtl: boolean): string => {
  switch (status) {
    case 'open':
      return isRtl ? 'مفتوح' : 'Open';
    case 'partial':
      return isRtl ? 'صرف جزئي' : 'Partly issued';
    case 'completed':
      return isRtl ? 'مكتمل' : 'Completed';
    case 'cancelled':
      return isRtl ? 'ملغي' : 'Cancelled';
    default:
      return String(status);
  }
};

export const statusTone = (status: IssueRequestStatus): 'emerald' | 'amber' | 'blue' | 'zinc' => {
  if (status === 'completed') return 'emerald';
  if (status === 'partial') return 'amber';
  if (status === 'cancelled') return 'zinc';
  return 'blue';
};

export const formatQty = (value: number): string =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(Number(value) || 0);

/* ------------------------------------------------------------------ *
 * Stock allocation — the arithmetic behind one issue
 * ------------------------------------------------------------------ */

export interface AllocationInput {
  id: string;
  warehouse?: string;
  available: number;
}

export interface Allocation {
  rows: { id: string; take: number }[];
  taken: number;
  outstandingAfter: number;
  /** Less was issued than the line still needed, because stock ran out. */
  partial: boolean;
  /** Less was issued than asked for, because the stock did not cover the request. */
  cappedByStock: boolean;
  /** The asked quantity was more than the line still needed, so it was capped at the outstanding. */
  cappedByOutstanding: boolean;
  stockAfter: number;
  warehouses: string[];
}

/**
 * Works out how much of one material can actually leave the warehouse.
 *
 * The quantity is capped by what the line still needs and by what is on the shelf, the stock is
 * taken from the fullest store first, and the result can never be negative: with no stock the
 * taken quantity is zero and the whole outstanding quantity stays outstanding.
 */
export const allocateIssue = (stock: AllocationInput[], wantedQty: number, outstandingQty: number): Allocation => {
  const wanted = Math.max(0, round3(wantedQty));
  const outstanding = Math.max(0, round3(outstandingQty));
  const target = Math.min(wanted, outstanding);
  const rows: { id: string; take: number }[] = [];
  const warehouses: string[] = [];
  let remaining = target;
  let taken = 0;

  [...stock]
    .filter((row) => (Number(row.available) || 0) > 0)
    .sort((a, b) => (Number(b.available) || 0) - (Number(a.available) || 0))
    .forEach((row) => {
      if (remaining <= 0) return;
      const take = Math.min(round3(row.available), remaining);
      if (take <= 0) return;
      rows.push({ id: row.id, take });
      warehouses.push(row.warehouse || 'main');
      remaining = round3(remaining - take);
      taken = round3(taken + take);
    });

  const stockAfter = round3(
    stock.reduce((sum, row) => sum + Math.max(0, Number(row.available) || 0), 0) - taken,
  );

  return {
    rows,
    taken,
    outstandingAfter: Math.max(0, round3(outstanding - taken)),
    partial: taken < outstanding,
    cappedByStock: taken < wanted,
    cappedByOutstanding: wanted > outstanding,
    stockAfter,
    warehouses: Array.from(new Set(warehouses)),
  };
};
