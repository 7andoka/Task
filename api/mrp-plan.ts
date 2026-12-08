/**
 * MRP planning engine (server side).
 *
 * All material-requirement arithmetic lives here, not in the browser:
 * multi-level BOM explosion, scrap/yield factors, where-used, BOM validation
 * and working-day arithmetic on the planning calendar.
 *
 * The endpoint is intentionally self-contained (no imports, no database access):
 * the client sends the master data snapshot it already reads from Firestore, the
 * engine returns the result. Nothing is written to the database from here, so a
 * bad request can never corrupt inventory, BOMs or demand.
 */

type Json = Record<string, any>;

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_ITEMS = 20000;
const MAX_BOMS = 5000;
const MAX_DEMAND_LINES = 20000;
const MAX_DEPTH = 15;

const toNum = (value: any, fallback = 0): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const parsed = parseFloat(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
};

const round = (value: number, precision = 3): number => {
  const factor = Math.pow(10, precision);
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const text = (value: any): string => String(value ?? '').trim();

const toDate = (value: any): Date | null => {
  const raw = text(value);
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
  const dmy = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) return new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const dayKey = (date: Date): string => date.toISOString().slice(0, 10);

/** Compares two BOM versions so that 10 > 9 (plain string compare gets this wrong). */
const compareVersion = (a: string, b: string): number => {
  const left = text(a).split(/[.\-_/]/);
  const right = text(b).split(/[.\-_/]/);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? '0';
    const r = right[i] ?? '0';
    const ln = Number(l);
    const rn = Number(r);
    if (Number.isFinite(ln) && Number.isFinite(rn)) {
      if (ln !== rn) return ln - rn;
    } else if (l !== r) {
      return l.localeCompare(r);
    }
  }
  return 0;
};

const isEffective = (bom: Json, asOf: Date | null): boolean => {
  if (!asOf) return true;
  const from = toDate(bom.effectiveFrom);
  const to = toDate(bom.effectiveTo);
  if (from && asOf.getTime() < from.getTime()) return false;
  if (to && asOf.getTime() > to.getTime()) return false;
  return true;
};

/** Effective quantity multiplier for one BOM line: extra consumption for scrap, plus process yield. */
const lineMultiplier = (line: Json): number => {
  const scrap = toNum(line.scrapPercent, 0);
  const yieldPercent = toNum(line.yieldPercent, 100);
  const yieldFactor = yieldPercent > 0 ? yieldPercent / 100 : 1;
  return (1 + scrap / 100) / yieldFactor;
};

interface EngineContext {
  items: Map<string, Json>;
  bomsByProduct: Map<string, Json[]>;
  asOf: Date | null;
  plant: string;
  line: string;
}

const buildContext = (payload: Json): EngineContext => {
  const items = new Map<string, Json>();
  (Array.isArray(payload.items) ? payload.items : []).forEach((item: Json) => {
    const code = text(item?.code ?? item?.materialCode ?? item?.id);
    if (code) items.set(code, item);
  });

  const bomsByProduct = new Map<string, Json[]>();
  (Array.isArray(payload.boms) ? payload.boms : []).forEach((bom: Json) => {
    const productCode = text(bom?.productCode);
    if (!productCode) return;
    const list = bomsByProduct.get(productCode) ?? [];
    list.push(bom);
    bomsByProduct.set(productCode, list);
  });

  return {
    items,
    bomsByProduct,
    asOf: toDate(payload.asOfDate),
    plant: text(payload.plant),
    line: text(payload.line),
  };
};

/** Picks the BOM in force for a product: active, inside its effective window, matching plant/line, newest version. */
const pickBom = (productCode: string, ctx: EngineContext): Json | null => {
  const candidates = (ctx.bomsByProduct.get(productCode) ?? []).filter((bom) => {
    if (text(bom.status) !== 'active') return false;
    if (!isEffective(bom, ctx.asOf)) return false;
    if (ctx.plant && text(bom.plant) && text(bom.plant) !== ctx.plant) return false;
    if (ctx.line && text(bom.line) && text(bom.line) !== ctx.line) return false;
    return Array.isArray(bom.lines) && bom.lines.length > 0;
  });

  if (candidates.length === 0) return null;

  return candidates.slice().sort((a, b) => {
    const byVersion = compareVersion(text(b.version), text(a.version));
    if (byVersion !== 0) return byVersion;
    const aFrom = toDate(a.effectiveFrom)?.getTime() ?? 0;
    const bFrom = toDate(b.effectiveFrom)?.getTime() ?? 0;
    return bFrom - aFrom;
  })[0];
};

const procurementOf = (item: Json | undefined): string => {
  const value = text(item?.procurementType);
  if (value === 'Buy' || value === 'Make' || value === 'Subcontract') return value;
  return '';
};

const isManufactured = (item: Json | undefined): boolean => {
  const procurement = procurementOf(item);
  return procurement === 'Make' || procurement === 'Subcontract';
};

interface ExplosionRow {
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

interface EngineIssue {
  code: string;
  severity: 'error' | 'warning';
  itemCode: string;
  path: string;
  detail?: string;
}

interface ExplosionResult {
  productCode: string;
  qty: number;
  bomId: string;
  rows: ExplosionRow[];
  exceptions: EngineIssue[];
}

/** Explodes one demanded product through every BOM level. */
const explodeProduct = (productCode: string, qty: number, ctx: EngineContext): ExplosionResult => {
  const rows: ExplosionRow[] = [];
  const exceptions: EngineIssue[] = [];
  const rootItem = ctx.items.get(productCode);
  const rootBom = pickBom(productCode, ctx);

  if (!rootBom) {
    exceptions.push({
      code: isManufactured(rootItem) ? 'MISSING_BOM' : 'NO_BOM_LEAF',
      severity: isManufactured(rootItem) ? 'error' : 'warning',
      itemCode: productCode,
      path: productCode,
      detail: text(rootItem?.name),
    });
    return { productCode, qty, bomId: '', rows, exceptions };
  }

  if (toNum(qty, 0) <= 0) {
    exceptions.push({ code: 'ZERO_QTY', severity: 'error', itemCode: productCode, path: productCode });
    return { productCode, qty, bomId: text(rootBom.id), rows, exceptions };
  }

  const walk = (parentCode: string, parentQty: number, bom: Json, level: number, path: string[]): void => {
    if (level >= MAX_DEPTH) {
      exceptions.push({
        code: 'DEPTH_LIMIT',
        severity: 'error',
        itemCode: parentCode,
        path: path.join(' > '),
      });
      return;
    }

    const baseOutputQty = toNum(bom.baseOutputQty, 0) > 0 ? toNum(bom.baseOutputQty, 1) : 1;
    const lines = (Array.isArray(bom.lines) ? bom.lines : []).slice().sort((a: Json, b: Json) => toNum(a.lineNo, 0) - toNum(b.lineNo, 0));

    lines.forEach((line: Json) => {
      const componentCode = text(line.componentCode);
      if (!componentCode) return;

      const componentItem = ctx.items.get(componentCode);
      const componentPath = [...path, componentCode];
      const pathText = componentPath.join(' > ');
      const qtyPer = toNum(line.qtyPer, 0);

      if (qtyPer <= 0) {
        exceptions.push({ code: 'INVALID_QTY_PER', severity: 'error', itemCode: componentCode, path: pathText });
        return;
      }

      // A component already on its own path would be counted twice, so the cycle is
      // reported before the row is added.
      if (path.includes(componentCode)) {
        exceptions.push({ code: 'CYCLE', severity: 'error', itemCode: componentCode, path: componentPath.join(' > ') });
        return;
      }

      const requiredQty = round((parentQty / baseOutputQty) * qtyPer * lineMultiplier(line), 3);

      rows.push({
        level,
        itemCode: componentCode,
        name: text(componentItem?.name ?? line.componentName),
        unit: text(line.unit ?? componentItem?.baseUnit),
        qty: requiredQty,
        path: pathText,
        bomId: text(bom.id),
        procurementType: procurementOf(componentItem),
        category: text(componentItem?.category),
        alternatives: Array.isArray(line.alternatives)
          ? line.alternatives.map((alt: Json) => text(alt?.code ?? alt)).filter(Boolean)
          : [],
      });

      if (!componentItem) {
        exceptions.push({ code: 'MISSING_ITEM', severity: 'warning', itemCode: componentCode, path: pathText });
      }

      const componentBom = pickBom(componentCode, ctx);
      if (componentBom) {
        walk(componentCode, requiredQty, componentBom, level + 1, componentPath);
      } else if (isManufactured(componentItem)) {
        exceptions.push({ code: 'MISSING_BOM', severity: 'error', itemCode: componentCode, path: pathText });
      }
    });
  };

  walk(productCode, toNum(qty, 0), rootBom, 1, [productCode]);

  return { productCode, qty: toNum(qty, 0), bomId: text(rootBom.id), rows, exceptions };
};

const aggregateTotals = (rows: ExplosionRow[], demandId?: string) => {
  const map = new Map<string, { itemCode: string; name: string; unit: string; qty: number; level: number; procurementType: string; category: string; demandId?: string }>();
  rows.forEach((row) => {
    const key = `${row.itemCode}|${demandId ?? ''}`;
    const current = map.get(key);
    if (current) {
      current.qty = round(current.qty + row.qty, 3);
      current.level = Math.min(current.level, row.level);
    } else {
      map.set(key, {
        itemCode: row.itemCode,
        name: row.name,
        unit: row.unit,
        qty: row.qty,
        level: row.level,
        procurementType: row.procurementType,
        category: row.category,
        demandId,
      });
    }
  });
  return Array.from(map.values()).sort((a, b) => a.level - b.level || a.itemCode.localeCompare(b.itemCode));
};

const validateBoms = (ctx: EngineContext) => {
  const results: Json[] = [];
  const globalIssues: EngineIssue[] = [];

  ctx.bomsByProduct.forEach((boms, productCode) => {
    const activeBoms = boms.filter((bom) => text(bom.status) === 'active');
    const overlapKeys = new Map<string, string[]>();
    activeBoms.forEach((bom) => {
      const key = `${text(bom.plant)}|${text(bom.line)}`;
      const versions = overlapKeys.get(key) ?? [];
      versions.push(text(bom.version));
      overlapKeys.set(key, versions);
    });

    boms.forEach((bom) => {
      const errors: EngineIssue[] = [];
      const warnings: EngineIssue[] = [];
      const bomId = text(bom.id);
      const lines = Array.isArray(bom.lines) ? bom.lines : [];
      const seenComponents = new Set<string>();

      if (lines.length === 0) {
        errors.push({ code: 'NO_LINES', severity: 'error', itemCode: productCode, path: productCode });
      }

      const from = toDate(bom.effectiveFrom);
      const to = toDate(bom.effectiveTo);
      if (from && to && from.getTime() > to.getTime()) {
        errors.push({ code: 'INVALID_DATE_RANGE', severity: 'error', itemCode: productCode, path: productCode });
      }

      lines.forEach((line: Json) => {
        const componentCode = text(line.componentCode);
        if (!componentCode) {
          errors.push({ code: 'EMPTY_COMPONENT', severity: 'error', itemCode: productCode, path: productCode });
          return;
        }
        if (componentCode === productCode) {
          errors.push({ code: 'SELF_REFERENCE', severity: 'error', itemCode: componentCode, path: componentCode });
        }
        if (seenComponents.has(componentCode)) {
          warnings.push({ code: 'DUPLICATE_COMPONENT', severity: 'warning', itemCode: componentCode, path: componentCode });
        }
        seenComponents.add(componentCode);

        if (toNum(line.qtyPer, 0) <= 0) {
          errors.push({ code: 'INVALID_QTY_PER', severity: 'error', itemCode: componentCode, path: componentCode });
        }
        const yieldPercent = toNum(line.yieldPercent, 100);
        if (yieldPercent <= 0 || yieldPercent > 100) {
          warnings.push({ code: 'SUSPECT_YIELD', severity: 'warning', itemCode: componentCode, path: componentCode, detail: String(yieldPercent) });
        }
        const scrap = toNum(line.scrapPercent, 0);
        if (scrap < 0 || scrap >= 100) {
          warnings.push({ code: 'SUSPECT_SCRAP', severity: 'warning', itemCode: componentCode, path: componentCode, detail: String(scrap) });
        }
        if (!ctx.items.get(componentCode)) {
          warnings.push({ code: 'MISSING_ITEM', severity: 'warning', itemCode: componentCode, path: componentCode });
        }
      });

      if (text(bom.status) === 'active') {
        const key = `${text(bom.plant)}|${text(bom.line)}`;
        const siblings = overlapKeys.get(key) ?? [];
        if (siblings.length > 1) {
          warnings.push({
            code: 'OVERLAPPING_ACTIVE_VERSIONS',
            severity: 'warning',
            itemCode: productCode,
            path: productCode,
            detail: siblings.join(', '),
          });
        }
        const explosion = explodeProduct(productCode, 1, ctx);
        explosion.exceptions
          .filter((issue) => issue.severity === 'error' && (issue.code === 'CYCLE' || issue.code === 'DEPTH_LIMIT'))
          .forEach((issue) => errors.push(issue));
      }

      results.push({ bomId, productCode, version: text(bom.version), status: text(bom.status), errors, warnings });
    });
  });

  if (ctx.bomsByProduct.size === 0) {
    globalIssues.push({ code: 'NO_BOMS', severity: 'warning', itemCode: '', path: '' });
  }

  return { boms: results, global: globalIssues };
};

const whereUsed = (componentCode: string, ctx: EngineContext) => {
  const parents: Json[] = [];
  const usesMap = new Map<string, string[]>();
  const products = new Set<string>();

  ctx.bomsByProduct.forEach((boms, productCode) => {
    boms.forEach((bom) => {
      const lines = Array.isArray(bom.lines) ? bom.lines : [];
      lines.forEach((line: Json) => {
        const used = text(line.componentCode);
        if (!used) return;
        const users = usesMap.get(used) ?? [];
        if (!users.includes(productCode)) users.push(productCode);
        usesMap.set(used, users);

        if (used === componentCode) {
          parents.push({
            productCode,
            productName: text(ctx.items.get(productCode)?.name),
            bomId: text(bom.id),
            version: text(bom.version),
            status: text(bom.status),
            qtyPer: toNum(line.qtyPer, 0),
            unit: text(line.unit),
          });
        }
      });
    });
  });

  // Walk up the "used by" graph; a product nobody uses is a top-level product.
  const climb = (code: string, seen: Set<string>): void => {
    const users = usesMap.get(code) ?? [];
    if (users.length === 0) {
      products.add(code);
      return;
    }
    users.forEach((parent) => {
      if (seen.has(parent)) return;
      seen.add(parent);
      climb(parent, seen);
    });
  };

  climb(componentCode, new Set([componentCode]));

  return { componentCode, parents, topProducts: Array.from(products) };
};

const addWorkingDays = (payload: Json) => {
  const calendar = payload.calendar ?? {};
  const workingDays: number[] = Array.isArray(calendar.workingDays) && calendar.workingDays.length > 0
    ? calendar.workingDays.map((day: any) => Number(day))
    : [0, 1, 2, 3, 4];
  const holidays = new Set(
    (Array.isArray(calendar.holidays) ? calendar.holidays : []).map((holiday: any) => dayKey(toDate(holiday?.date ?? holiday) ?? new Date(NaN))),
  );
  const start = toDate(payload.date);
  const days = Math.trunc(toNum(payload.days, 0));

  if (!start || Number.isNaN(start.getTime())) {
    return { error: 'INVALID_DATE' };
  }

  const cursor = new Date(start.getTime());
  const step = days >= 0 ? 1 : -1;
  let remaining = Math.abs(days);
  let guard = 0;

  while (remaining > 0 && guard < 4000) {
    cursor.setUTCDate(cursor.getUTCDate() + step);
    guard += 1;
    const weekday = cursor.getUTCDay();
    if (!workingDays.includes(weekday)) continue;
    if (holidays.has(dayKey(cursor))) continue;
    remaining -= 1;
  }

  return { date: dayKey(start), days, result: dayKey(cursor) };
};

const requirements = (payload: Json, ctx: EngineContext) => {
  const demandLines: Json[] = Array.isArray(payload.demandLines) ? payload.demandLines : [];
  const perDemand: Json[] = [];
  const exceptions: EngineIssue[] = [];
  const totals = new Map<string, { itemCode: string; name: string; unit: string; qty: number; mts: number; mto: number; level: number; procurementType: string }>();

  demandLines.forEach((demand) => {
    const itemCode = text(demand.itemCode);
    const qty = toNum(demand.qty, 0);
    if (!itemCode || qty <= 0) {
      exceptions.push({ code: 'INVALID_DEMAND', severity: 'error', itemCode, path: text(demand.id) });
      return;
    }

    const item = ctx.items.get(itemCode);
    if (!item) {
      exceptions.push({ code: 'MISSING_ITEM', severity: 'warning', itemCode, path: text(demand.id) });
    }
    if (text(item?.status) === 'Blocked' || text(item?.status) === 'Obsolete') {
      exceptions.push({ code: 'BLOCKED_ITEM', severity: 'error', itemCode, path: text(demand.id), detail: text(item?.status) });
    }

    const explosion = explodeProduct(itemCode, qty, ctx);
    const lineTotals = aggregateTotals(explosion.rows, text(demand.id));
    const segment = text(demand.segment) === 'MTO' ? 'mto' : 'mts';

    lineTotals.forEach((total) => {
      const current = totals.get(total.itemCode);
      if (current) {
        current.qty = round(current.qty + total.qty, 3);
        current[segment] = round(current[segment] + total.qty, 3);
        current.level = Math.min(current.level, total.level);
      } else {
        totals.set(total.itemCode, {
          itemCode: total.itemCode,
          name: total.name,
          unit: total.unit,
          qty: total.qty,
          mts: segment === 'mts' ? total.qty : 0,
          mto: segment === 'mto' ? total.qty : 0,
          level: total.level,
          procurementType: total.procurementType,
        });
      }
    });

    perDemand.push({
      demandId: text(demand.id),
      itemCode,
      itemName: text(item?.name ?? demand.itemName),
      qty,
      requiredDate: text(demand.requiredDate),
      segment: text(demand.segment) || 'MTS',
      type: text(demand.type),
      reference: text(demand.reference),
      bomId: explosion.bomId,
      totals: lineTotals,
      exceptions: explosion.exceptions,
    });

    explosion.exceptions.forEach((issue) => {
      const duplicate = exceptions.some(
        (existing) => existing.code === issue.code && existing.itemCode === issue.itemCode && existing.path === issue.path,
      );
      if (!duplicate) exceptions.push(issue);
    });
  });

  return {
    demandCount: demandLines.length,
    totals: Array.from(totals.values()).sort((a, b) => a.level - b.level || a.itemCode.localeCompare(b.itemCode)),
    lines: perDemand,
    exceptions,
  };
};


/* ============================================================
 * Stage 2 — time-phased MRP engine.
 * Net requirements against stock, reservations and confirmed
 * receipts, multi-level explosion, lot sizing, lead-time offsetting
 * on the planning calendar, suggested orders and exceptions.
 * ============================================================ */

const PLAN_MAX_BUCKETS = 400;
const PLAN_MAX_ORDERS = 4000;

const dayStart = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

interface PlanCalendar {
  workingDays: number[];
  blocked: Set<string>;
}

const calendarOf = (payload: Json): PlanCalendar => {
  const calendar = payload.calendar ?? {};
  const workingDays: number[] =
    Array.isArray(calendar.workingDays) && calendar.workingDays.length > 0
      ? calendar.workingDays.map((day: any) => Number(day))
      : [0, 1, 2, 3, 4];
  const blocked = new Set<string>();
  (Array.isArray(calendar.holidays) ? calendar.holidays : []).forEach((holiday: any) => {
    const date = toDate(holiday?.date ?? holiday);
    if (date) blocked.add(dayKey(date));
  });
  (Array.isArray(calendar.shutdowns) ? calendar.shutdowns : []).forEach((shutdown: any) => {
    const from = toDate(shutdown?.from);
    const to = toDate(shutdown?.to);
    if (!from || !to) return;
    const cursor = new Date(from.getTime());
    let guard = 0;
    while (cursor.getTime() <= to.getTime() && guard < 400) {
      blocked.add(dayKey(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      guard += 1;
    }
  });
  return { workingDays, blocked };
};

/** Moves a date by N working days on the planning calendar (negative = backwards). */
const shiftWorkDays = (date: Date, days: number, cal: PlanCalendar): Date => {
  if (!days) return new Date(date.getTime());
  const cursor = new Date(date.getTime());
  const step = days >= 0 ? 1 : -1;
  let remaining = Math.abs(Math.trunc(days));
  let guard = 0;
  while (remaining > 0 && guard < 5000) {
    cursor.setUTCDate(cursor.getUTCDate() + step);
    guard += 1;
    if (!cal.workingDays.includes(cursor.getUTCDay())) continue;
    if (cal.blocked.has(dayKey(cursor))) continue;
    remaining -= 1;
  }
  return cursor;
};

interface PlanBucketWindow {
  from: Date;
  to: Date;
  label: string;
}

const buildBuckets = (start: Date, horizonDays: number, bucket: string): PlanBucketWindow[] => {
  const out: PlanBucketWindow[] = [];
  const end = new Date(start.getTime() + horizonDays * 86400000);

  if (bucket === 'month') {
    let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (cursor.getTime() <= end.getTime() && out.length < 24) {
      const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
      const from = cursor.getTime() < start.getTime() ? dayStart(start) : cursor;
      const to = monthEnd.getTime() > end.getTime() ? dayStart(end) : monthEnd;
      out.push({
        from: dayStart(from),
        to: dayStart(to),
        label: `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}`,
      });
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    }
    return out;
  }

  const size = bucket === 'week' ? 7 : 1;
  let cursor = dayStart(start);
  while (cursor.getTime() <= end.getTime() && out.length < PLAN_MAX_BUCKETS) {
    const to = new Date(cursor.getTime() + (size - 1) * 86400000);
    out.push({ from: new Date(cursor.getTime()), to, label: dayKey(cursor) });
    cursor = new Date(cursor.getTime() + size * 86400000);
  }
  return out;
};

/** Low-level codes: how deep an item sits in the BOM structure. Items never used as a component are level 0. */
const computeLevels = (ctx: EngineContext): Map<string, number> => {
  const levels = new Map<string, number>();
  ctx.items.forEach((_item, code) => levels.set(code, 0));

  let changed = true;
  let rounds = 0;
  while (changed && rounds < 30) {
    changed = false;
    rounds += 1;
    ctx.bomsByProduct.forEach((boms, productCode) => {
      const active = boms.filter((bom) => text(bom.status) === 'active');
      const productLevel = levels.get(productCode) ?? 0;
      active.forEach((bom) => {
        (Array.isArray(bom.lines) ? bom.lines : []).forEach((line: Json) => {
          const component = text(line.componentCode);
          if (!component) return;
          const next = productLevel + 1;
          if ((levels.get(component) ?? 0) < next) {
            levels.set(component, next);
            changed = true;
          }
        });
      });
    });
  }
  return levels;
};

const plan = (payload: Json, ctx: EngineContext) => {
  const asOf = dayStart(ctx.asOf ?? new Date());
  const horizonDays = Math.max(1, Math.min(730, Math.trunc(toNum(payload.horizonDays, 90))));
  const bucket = ['day', 'week', 'month'].includes(text(payload.bucket)) ? text(payload.bucket) : 'week';
  const cal = calendarOf(payload);
  const settings = payload.settings ?? {};
  const lotSizing = ['lotForLot', 'moq', 'fixed', 'period'].includes(text(settings.lotSizing))
    ? text(settings.lotSizing)
    : 'moq';
  const buckets = buildBuckets(asOf, horizonDays, bucket);
  const horizonEnd = new Date(asOf.getTime() + horizonDays * 86400000);
  const exceptions: Json[] = [];
  const scope = payload.scope ?? {};
  const scopeType = text(scope.type) || 'full';
  const scopeCode = text(scope.code);

  const pushException = (row: Json) => {
    if (exceptions.length >= 2000) return;
    exceptions.push(row);
  };

  /* ---------- stock, reservations, receipts ---------- */

  const stock = new Map<string, { onHand: number; quality: number; blocked: number; expiry: string }>();
  (Array.isArray(payload.inventory) ? payload.inventory : []).forEach((row: Json) => {
    const code = text(row.itemCode ?? row.code);
    if (!code) return;
    const entry = stock.get(code) ?? { onHand: 0, quality: 0, blocked: 0, expiry: '' };
    entry.onHand += toNum(row.bookQty ?? row.onHandQty ?? row.qty, 0);
    entry.quality += toNum(row.qualityQty, 0);
    entry.blocked += toNum(row.blockedQty, 0);
    const expiry = text(row.expiryDate);
    if (expiry && !entry.expiry) entry.expiry = expiry;
    stock.set(code, entry);
  });

  const reserved = new Map<string, number>();
  (Array.isArray(payload.reservations) ? payload.reservations : []).forEach((row: Json) => {
    if (text(row.status) === 'released' || text(row.status) === 'closed') return;
    const code = text(row.itemCode);
    if (!code) return;
    reserved.set(code, round((reserved.get(code) ?? 0) + toNum(row.qty, 0), 3));
  });

  const receipts = new Map<string, { date: Date; qty: number; confirmed: boolean; type: string; reference: string }[]>();
  (Array.isArray(payload.receipts) ? payload.receipts : []).forEach((row: Json) => {
    const code = text(row.itemCode);
    const date = toDate(row.expectedDate);
    const qty = toNum(row.qty, 0);
    if (!code || !date || qty <= 0) {
      if (code) pushException({ code: 'INVALID_RECEIPT', severity: 'warning', itemCode: code, detail: text(row.id) });
      return;
    }
    const list = receipts.get(code) ?? [];
    list.push({
      date: dayStart(date),
      qty,
      confirmed: row.confirmed !== false,
      type: text(row.type) || 'PurchaseOrder',
      reference: text(row.reference ?? row.id),
    });
    receipts.set(code, list);
    if (row.confirmed === false) {
      pushException({
        code: 'UNCONFIRMED_RECEIPT',
        severity: 'warning',
        itemCode: code,
        itemName: text(ctx.items.get(code)?.name),
        requiredDate: dayKey(date),
        requiredQty: qty,
        availableQty: 0,
        shortageQty: 0,
        department: 'purchasing',
        detail: text(row.reference ?? row.id),
      });
    }
  });

  /* ---------- independent demand ---------- */

  const demand = new Map<string, { date: Date; qty: number; source: string; segment: string }[]>();
  const addDemand = (code: string, date: Date, qty: number, source: string, segment: string) => {
    if (!code || qty <= 0) return;
    const clamped = date.getTime() < asOf.getTime() ? new Date(asOf.getTime()) : dayStart(date);
    const list = demand.get(code) ?? [];
    list.push({ date: clamped, qty: round(qty, 3), source, segment });
    demand.set(code, list);
  };

  const demandLines = (Array.isArray(payload.demandLines) ? payload.demandLines : []).filter((line: Json) => {
    if (text(line.status) === 'closed') return false;
    if (scopeType === 'item' || scopeType === 'product') return text(line.itemCode) === scopeCode;
    if (scopeType === 'plant' && scopeCode) return text(line.plant) === scopeCode || !text(line.plant);
    return true;
  });

  demandLines.forEach((line: Json) => {
    const code = text(line.itemCode);
    const qty = toNum(line.qty, 0);
    const date = toDate(line.requiredDate);
    if (!code || qty <= 0 || !date) {
      pushException({ code: 'INVALID_DEMAND', severity: 'warning', itemCode: code, detail: text(line.id) });
      return;
    }
    addDemand(code, date, qty, text(line.type) || 'Manual', text(line.segment) || 'MTS');
  });

  /* ---------- levels and processing order ---------- */

  const levels = computeLevels(ctx);
  const order = Array.from(levels.entries())
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([code]) => code);

  const itemsOut: Json[] = [];
  const purchaseOrders: Json[] = [];
  const productionOrders: Json[] = [];
  const processed = new Set<string>();

  const supplierFor = (code: string): { id: string; name: string; leadTimeDays: number } | null => {
    const preferred = text(ctx.items.get(code)?.preferredSupplierId);
    const supplierItems: Json[] = Array.isArray(payload.supplierItems) ? payload.supplierItems : [];
    const rows = supplierItems.filter((row) => text(row.itemCode) === code);
    const chosen =
      rows.find((row) => preferred && text(row.supplierId) === preferred) ||
      rows.find((row) => row.isPreferred === true) ||
      rows[0];
    if (!chosen) return null;
    const suppliers: Json[] = Array.isArray(payload.suppliers) ? payload.suppliers : [];
    const supplier = suppliers.find((row) => text(row.id) === text(chosen.supplierId));
    return {
      id: text(chosen.supplierId),
      name: text(supplier?.name ?? chosen.supplierName),
      leadTimeDays: toNum(chosen.leadTimeDays, 0),
    };
  };

  const lotQty = (need: number, item: Json, periodNeed: number): number => {
    const moq = toNum(item.moq, 0);
    const lotSize = toNum(item.lotSize, 0);
    const maxOrderQty = toNum(item.maxOrderQty, 0);
    let qty = need;
    if (lotSizing === 'period' && periodNeed > need) qty = periodNeed;
    if (lotSizing === 'moq' || lotSizing === 'period') qty = Math.max(qty, moq);
    if (lotSize > 0) qty = Math.ceil(qty / lotSize) * lotSize;
    if (maxOrderQty > 0 && qty > maxOrderQty) qty = maxOrderQty;
    return round(qty, 3);
  };

  order.forEach((code) => {
    const item = ctx.items.get(code) ?? { code };
    if (processed.has(code)) return;
    processed.add(code);

    const itemDemand = demand.get(code) ?? [];
    const itemReceipts = (receipts.get(code) ?? []).filter((row) => row.date.getTime() <= horizonEnd.getTime());
    const stockRow = stock.get(code);
    const onHand = round((stockRow?.onHand ?? 0) - (stockRow?.quality ?? 0) - (stockRow?.blocked ?? 0), 3);
    const reservedQty = round(reserved.get(code) ?? 0, 3);
    const available = round(onHand - reservedQty, 3);
    const safetyStock = toNum(item.safetyStock, 0);
    const leadTimeDays = Math.trunc(toNum(item.leadTimeDays, 0));
    const procurement = procurementOf(item);
    const manufactured = isManufactured(item);
    const bom = manufactured ? pickBom(code, ctx) : null;

    if (!stockRow && procurement === 'Buy') {
      pushException({
        code: 'NO_STOCK_RECORD',
        severity: 'warning',
        itemCode: code,
        itemName: text(item.name),
        requiredQty: 0,
        availableQty: 0,
        shortageQty: 0,
        requiredDate: '',
        department: 'warehouse',
      });
    }
    if (manufactured && !bom) {
      pushException({
        code: 'MISSING_BOM',
        severity: 'error',
        itemCode: code,
        itemName: text(item.name),
        requiredQty: 0,
        availableQty: 0,
        shortageQty: 0,
        requiredDate: '',
        department: 'production',
      });
    }
    if (procurement === 'Buy' && leadTimeDays <= 0) {
      pushException({
        code: 'MISSING_LEAD_TIME',
        severity: 'warning',
        itemCode: code,
        itemName: text(item.name),
        requiredQty: 0,
        availableQty: 0,
        shortageQty: 0,
        requiredDate: '',
        department: 'purchasing',
      });
    }

    // Bucket the demand and the scheduled receipts.
    const bucketRows: Json[] = [];
    let projected = available;
    let totalGross = 0;
    let totalNet = 0;
    let shortageQty = 0;
    let firstShortageDate = '';
    const orders: Json[] = [];

    buckets.forEach((window) => {
      const gross = round(
        itemDemand.filter((row) => row.date.getTime() >= window.from.getTime() && row.date.getTime() <= window.to.getTime())
          .reduce((sum, row) => sum + row.qty, 0),
        3,
      );
      const incoming = round(
        itemReceipts.filter((row) => row.date.getTime() >= window.from.getTime() && row.date.getTime() <= window.to.getTime())
          .reduce((sum, row) => sum + row.qty, 0),
        3,
      );
      const opening = round(projected, 3);
      projected = round(projected + incoming - gross, 3);
      let net = 0;
      let planned = 0;
      let releaseDate = '';
      let needDate = '';

      if (gross > 0 || projected < safetyStock) {
        if (projected < safetyStock) {
          net = round(safetyStock - projected, 3);
          planned = lotQty(net, item, net);
          projected = round(projected + planned, 3);
          needDate = dayKey(window.from.getTime() < asOf.getTime() ? asOf : window.from);
          const release = shiftWorkDays(new Date(needDate), -leadTimeDays, cal);
          releaseDate = dayKey(release);
        }
      }

      totalGross = round(totalGross + gross, 3);
      totalNet = round(totalNet + net, 3);
      if (net > 0) {
        shortageQty = round(shortageQty + net, 3);
        if (!firstShortageDate) firstShortageDate = needDate;
      }

      bucketRows.push({
        from: dayKey(window.from),
        to: dayKey(window.to),
        label: window.label,
        gross,
        receipts: incoming,
        opening,
        projected: round(projected, 3),
        net,
        planned,
        needDate,
        releaseDate,
      });

      if (planned > 0) {
        const supplier = procurement === 'Buy' ? supplierFor(code) : null;
        const effectiveLeadTime = procurement === 'Buy' && supplier && supplier.leadTimeDays > 0 ? supplier.leadTimeDays : leadTimeDays;
        const release = shiftWorkDays(new Date(needDate), -effectiveLeadTime, cal);
        const late = release.getTime() < asOf.getTime();
        const priority = late ? 'Urgent' : net > 0 && window.from.getTime() - asOf.getTime() < 7 * 86400000 ? 'High' : 'Normal';
        const orderRow = {
          itemCode: code,
          itemName: text(item.name),
          unit: text(item.baseUnit),
          type: procurement === 'Subcontract' ? 'SUBCONTRACT' : procurement === 'Make' ? 'PROD' : 'PR',
          qty: planned,
          netQty: net,
          needDate,
          releaseDate: dayKey(release),
          leadTimeDays: effectiveLeadTime,
          supplierId: supplier?.id ?? '',
          supplierName: supplier?.name ?? '',
          priority,
          late,
          bucket: window.label,
        };
        orders.push(orderRow);
        if (orderRow.type === 'PR') purchaseOrders.push(orderRow);
        else productionOrders.push(orderRow);

        if (procurement === 'Buy' && !supplier) {
          pushException({
            code: 'MISSING_SUPPLIER',
            severity: 'warning',
            itemCode: code,
            itemName: text(item.name),
            requiredQty: planned,
            availableQty: 0,
            shortageQty: net,
            requiredDate: needDate,
            department: 'purchasing',
          });
        }
        if (procurement === 'Buy' && effectiveLeadTime <= 0) {
          pushException({
            code: 'MISSING_LEAD_TIME',
            severity: 'warning',
            itemCode: code,
            itemName: text(item.name),
            requiredQty: planned,
            availableQty: 0,
            shortageQty: net,
            requiredDate: needDate,
            department: 'purchasing',
          });
        }
        if (late) {
          pushException({
            code: 'LATE_RELEASE',
            severity: 'error',
            itemCode: code,
            itemName: text(item.name),
            requiredQty: planned,
            availableQty: 0,
            shortageQty: net,
            requiredDate: needDate,
            department: procurement === 'Buy' ? 'purchasing' : 'production',
            detail: dayKey(release),
          });
        }
        const inflated = net > 0 && planned > net * 1.2;
        if (inflated) {
          pushException({
            code: 'LOT_INFLATED',
            severity: 'warning',
            itemCode: code,
            itemName: text(item.name),
            requiredQty: net,
            availableQty: 0,
            shortageQty: planned - net,
            requiredDate: needDate,
            department: procurement === 'Buy' ? 'purchasing' : 'production',
            detail: String(planned),
          });
        }

        // Dependent demand for the next level down: components must be there when production starts.
        if (manufactured && bom) {
          const baseOutputQty = toNum(bom.baseOutputQty, 0) > 0 ? toNum(bom.baseOutputQty, 1) : 1;
          (Array.isArray(bom.lines) ? bom.lines : []).forEach((line: Json) => {
            const componentCode = text(line.componentCode);
            const qtyPer = toNum(line.qtyPer, 0);
            if (!componentCode || qtyPer <= 0) return;
            if (componentCode === code) return;
            const componentQty = round((planned / baseOutputQty) * qtyPer * lineMultiplier(line), 3);
            addDemand(componentCode, release, componentQty, `PARENT:${code}`, 'MTS');
          });
        }
      }
    });

    if (shortageQty > 0) {
      pushException({
        code: 'SHORTAGE',
        severity: 'error',
        itemCode: code,
        itemName: text(item.name),
        requiredQty: totalGross,
        availableQty: available,
        shortageQty,
        requiredDate: firstShortageDate,
        department: procurement === 'Buy' ? 'purchasing' : 'production',
      });
    }

    const lastProjected = bucketRows.length > 0 ? toNum(bucketRows[bucketRows.length - 1].projected, 0) : available;
    const maxStock = toNum(item.maxStock, 0);
    if (maxStock > 0 && lastProjected > maxStock) {
      pushException({
        code: 'EXCESS_INVENTORY',
        severity: 'warning',
        itemCode: code,
        itemName: text(item.name),
        requiredQty: 0,
        availableQty: lastProjected,
        shortageQty: round(lastProjected - maxStock, 3),
        requiredDate: '',
        department: 'warehouse',
      });
    }

    if (stockRow?.expiry) {
      const expiry = toDate(stockRow.expiry);
      if (expiry && expiry.getTime() - asOf.getTime() <= 30 * 86400000 && onHand > 0) {
        pushException({
          code: 'EXPIRY_RISK',
          severity: 'warning',
          itemCode: code,
          itemName: text(item.name),
          requiredQty: 0,
          availableQty: onHand,
          shortageQty: 0,
          requiredDate: dayKey(expiry),
          department: 'warehouse',
        });
      }
    }

    if (itemDemand.length === 0 && orders.length === 0 && !stockRow) return;

    itemsOut.push({
      itemCode: code,
      itemName: text(item.name),
      unit: text(item.baseUnit),
      category: text(item.category),
      level: levels.get(code) ?? 0,
      procurementType: procurement,
      onHand,
      reserved: reservedQty,
      available,
      safetyStock,
      leadTimeDays,
      moq: toNum(item.moq, 0),
      lotSize: toNum(item.lotSize, 0),
      stockValue: 0,
      hasStockRecord: Boolean(stockRow),
      totalGross,
      totalNet,
      shortageQty,
      projected: lastProjected,
      orders,
      buckets: bucketRows,
    });
  });

  /* ------------------------------------------------------------------ *
   * Stage 3 — transfer-first proposals, production readiness, subcontract
   * All of it is advisory: nothing here changes the stage 2 numbers above.
   * ------------------------------------------------------------------ */

  const itemsById = new Map<string, Json>();
  itemsOut.forEach((row) => itemsById.set(text(row.itemCode), row));

  // Per-warehouse availability, so a shortage in one store can be covered from another.
  const stockByWarehouse = new Map<string, Map<string, number>>();
  (Array.isArray(payload.inventory) ? payload.inventory : []).forEach((row: Json) => {
    const code = text(row.itemCode ?? row.code);
    const warehouse = text(row.warehouse ?? row.store ?? row.location);
    if (!code || !warehouse) return;
    const availableQty = round(
      toNum(row.bookQty ?? row.onHandQty ?? row.qty, 0) - toNum(row.qualityQty, 0) - toNum(row.blockedQty, 0),
      3,
    );
    const map = stockByWarehouse.get(code) ?? new Map<string, number>();
    map.set(warehouse, round((map.get(warehouse) ?? 0) + availableQty, 3));
    stockByWarehouse.set(code, map);
  });

  const transferLeadDays = Math.max(0, Math.trunc(toNum(settings.transferLeadTimeDays, 2)));

  const destinationWarehouse = (code: string, map: Map<string, number>): string => {
    const preferred = text(ctx.items.get(code)?.storageLocation);
    if (preferred && map.has(preferred)) return preferred;
    let best = '';
    let bestQty = -Infinity;
    map.forEach((qty, warehouse) => {
      if (qty > bestQty) {
        bestQty = qty;
        best = warehouse;
      }
    });
    return best;
  };

  const transfers: Json[] = [];
  purchaseOrders.forEach((order: Json) => {
    const code = text(order.itemCode);
    const map = stockByWarehouse.get(code);
    const purchaseQty = toNum(order.qty, 0);
    if (!map || map.size < 2) {
      order.qtyAfterTransfer = purchaseQty;
      order.transferQty = 0;
      return;
    }
    const destination = destinationWarehouse(code, map);
    const keep = toNum(itemsById.get(code)?.safetyStock, 0) || toNum(ctx.items.get(code)?.safetyStock, 0);
    let remaining = purchaseQty;
    let moved = 0;
    const sources = Array.from(map.entries())
      .filter(([warehouse]) => warehouse !== destination)
      .map(([warehouse, qty]) => ({ warehouse, surplus: round(qty - keep, 3) }))
      .filter((row) => row.surplus > 0)
      .sort((a, b) => b.surplus - a.surplus);

    const rowsForOrder: Json[] = [];
    sources.forEach((source) => {
      if (remaining <= 0) return;
      const qty = round(Math.min(remaining, source.surplus), 3);
      if (qty <= 0) return;
      remaining = round(remaining - qty, 3);
      moved = round(moved + qty, 3);
      const needDate = text(order.needDate) || dayKey(asOf);
      const transferBy = dayKey(shiftWorkDays(new Date(needDate), -transferLeadDays, cal));
      const row = {
        itemCode: code,
        itemName: text(order.itemName),
        unit: text(order.unit),
        fromWarehouse: source.warehouse,
        toWarehouse: destination,
        qty,
        leadTimeDays: transferLeadDays,
        availableAtSource: round(map.get(source.warehouse) ?? 0, 3),
        keepInSource: keep,
        needDate,
        transferBy,
        purchaseQty,
        purchaseQtyAfterTransfer: 0,
        priority: text(order.priority),
      };
      rowsForOrder.push(row);
      transfers.push(row);
    });

    rowsForOrder.forEach((row) => {
      row.purchaseQtyAfterTransfer = remaining;
    });
    order.transferQty = moved;
    order.qtyAfterTransfer = remaining;
    const moq = toNum(itemsById.get(code)?.moq, 0) || toNum(ctx.items.get(code)?.moq, 0);
    order.belowMoq = remaining > 0 && moq > 0 && remaining < moq;
  });

  // Production readiness: name the components that are not there when production starts.
  const productionReadiness: Json[] = [];
  const subcontractProposals: Json[] = [];
  productionOrders.forEach((order: Json) => {
    const code = text(order.itemCode);
    const startDate = text(order.releaseDate) || text(order.needDate);
    const start = toDate(startDate) ?? asOf;
    let explosionRows: Json[] = [];
    try {
      explosionRows = explodeProduct(code, toNum(order.qty, 0), ctx).rows as unknown as Json[];
    } catch (error) {
      explosionRows = [];
    }

    const componentNeeds = new Map<string, { name: string; unit: string; qty: number }>();
    explosionRows.forEach((row) => {
      const componentCode = text(row.itemCode);
      if (!componentCode || componentCode === code) return;
      const entry = componentNeeds.get(componentCode) ?? { name: text(row.name), unit: text(row.unit), qty: 0 };
      entry.qty = round(entry.qty + toNum(row.qty, 0), 3);
      componentNeeds.set(componentCode, entry);
    });

    const missing: Json[] = [];
    let needsLateReceipt = false;
    componentNeeds.forEach((need, componentCode) => {
      const itemRow = itemsById.get(componentCode);
      const stockRow = stock.get(componentCode);
      const availableNow = itemRow
        ? toNum(itemRow.available, 0)
        : round(
            (stockRow?.onHand ?? 0) - (stockRow?.quality ?? 0) - (stockRow?.blocked ?? 0) - (reserved.get(componentCode) ?? 0),
            3,
          );
      const incomingByStart = (receipts.get(componentCode) ?? [])
        .filter((row) => row.date.getTime() <= start.getTime())
        .reduce((sum, row) => sum + row.qty, 0);
      const availableAtStart = round(availableNow + incomingByStart, 3);
      if (availableAtStart < need.qty) {
        missing.push({
          code: componentCode,
          name: need.name,
          unit: need.unit,
          required: need.qty,
          available: availableAtStart,
          short: round(need.qty - availableAtStart, 3),
        });
      } else if (availableNow < need.qty) {
        needsLateReceipt = true;
      }
    });

    const readiness = missing.length > 0 ? (order.late ? 'delayed' : 'shortage') : needsLateReceipt ? 'at-risk' : 'ready';
    productionReadiness.push({
      itemCode: code,
      itemName: text(order.itemName),
      unit: text(order.unit),
      qty: toNum(order.qty, 0),
      needDate: text(order.needDate),
      startDate,
      completionDate: text(order.needDate),
      leadTimeDays: toNum(order.leadTimeDays, 0),
      status: readiness,
      missing: missing.slice(0, 40),
      missingCount: missing.length,
      capacityConfigured: Boolean(payload.capacityConfigured),
      priority: text(order.priority),
    });

    if (text(order.type) === 'SUBCONTRACT') {
      const processor = supplierFor(code);
      subcontractProposals.push({
        itemCode: code,
        itemName: text(order.itemName),
        unit: text(order.unit),
        qty: toNum(order.qty, 0),
        needDate: text(order.needDate),
        releaseDate: text(order.releaseDate),
        processorId: processor?.id ?? '',
        processorName: processor?.name ?? '',
        leadTimeDays: toNum(order.leadTimeDays, 0),
        materials: Array.from(componentNeeds.entries()).map(([componentCode, need]) => ({
          code: componentCode,
          name: need.name,
          unit: need.unit,
          requiredQty: need.qty,
          availableQty: round(toNum(itemsById.get(componentCode)?.available, 0), 3),
        })),
      });
    }
  });

  // Requisitions grouped per supplier, carrying the quantity left after the transfer proposal.
  const requisitions: Json[] = [];
  const requisitionGroups = new Map<string, Json>();
  purchaseOrders.forEach((order: Json) => {
    const key = text(order.supplierId) || 'none';
    const group = requisitionGroups.get(key) ?? {
      supplierId: text(order.supplierId),
      supplierName: text(order.supplierName),
      lines: [] as Json[],
    };
    (group.lines as Json[]).push(order);
    requisitionGroups.set(key, group);
  });
  requisitionGroups.forEach((group) => {
    const lines = group.lines as Json[];
    requisitions.push({
      supplierId: text(group.supplierId),
      supplierName: text(group.supplierName),
      lines,
      totalLines: lines.length,
      totalQty: round(lines.reduce((sum, line) => sum + toNum(line.qtyAfterTransfer ?? line.qty, 0), 0), 3),
      earliestRelease: lines.map((line) => text(line.releaseDate)).filter(Boolean).sort()[0] ?? '',
      earliestNeed: lines.map((line) => text(line.needDate)).filter(Boolean).sort()[0] ?? '',
    });
  });

  const itemsWithShortage = itemsOut.filter((row) => toNum(row.shortageQty, 0) > 0).length;
  const lateOrders = [...purchaseOrders, ...productionOrders].filter((row) => row.late).length;
  const mtoDemand = demandLines.some((line: Json) => text(line.segment) === 'MTO');
  const capacityConfigured = Boolean(payload.capacityConfigured);

  if (mtoDemand) {
    pushException({
      code: 'ALLOCATION_NOT_CONFIGURED',
      severity: 'warning',
      itemCode: '',
      itemName: '',
      requiredQty: 0,
      availableQty: 0,
      shortageQty: 0,
      requiredDate: '',
      department: 'planning',
    });
  }
  if (productionOrders.length > 0 && !capacityConfigured) {
    pushException({
      code: 'CAPACITY_NOT_CONFIGURED',
      severity: 'warning',
      itemCode: '',
      itemName: '',
      requiredQty: productionOrders.length,
      availableQty: 0,
      shortageQty: 0,
      requiredDate: '',
      department: 'production',
    });
  }

  const severityOf = (code: string) =>
    ['SHORTAGE', 'LATE_RELEASE', 'MISSING_BOM', 'INVALID_DEMAND'].includes(code) ? 'error' : 'warning';

  const deduped: Json[] = [];
  const seen = new Set<string>();
  exceptions.forEach((row) => {
    const key = `${text(row.code)}|${text(row.itemCode)}`;
    if (seen.has(key)) {
      const existing = deduped.find((entry) => `${text(entry.code)}|${text(entry.itemCode)}` === key);
      if (existing && toNum(existing.shortageQty, 0) === 0 && toNum(row.shortageQty, 0) > 0) {
        Object.assign(existing, row);
      }
      return;
    }
    seen.add(key);
    deduped.push({ ...row, severity: text(row.severity) || severityOf(text(row.code)) });
  });

  const sortedExceptions = deduped.sort((a, b) => {
    const rank = (row: Json) => (text(row.severity) === 'error' ? 0 : 1);
    return rank(a) - rank(b) || text(a.itemCode).localeCompare(text(b.itemCode));
  });

  return {
    runAt: new Date().toISOString(),
    asOfDate: dayKey(asOf),
    horizonDays,
    bucket,
    lotSizing,
    scope: { type: scopeType, code: scopeCode },
    summary: {
      itemsPlanned: itemsOut.length,
      demandLines: demandLines.length,
      itemsWithShortage,
      purchaseOrders: purchaseOrders.length,
      productionOrders: productionOrders.length,
      lateOrders,
      exceptionCount: sortedExceptions.length,
      errorCount: sortedExceptions.filter((row) => severityOf(text(row.code)) === 'error').length,
      warningCount: sortedExceptions.filter((row) => severityOf(text(row.code)) !== 'error').length,
      earliestRelease: [...purchaseOrders, ...productionOrders]
        .map((row) => text(row.releaseDate))
        .filter(Boolean)
        .sort()[0] ?? '',
      capacityConfigured,
      allocationConfigured: false,
      transferProposals: transfers.length,
      requisitions: requisitions.length,
      subcontractOrders: subcontractProposals.length,
    },
    items: itemsOut.sort((a, b) => toNum(a.level, 0) - toNum(b.level, 0) || text(a.itemCode).localeCompare(text(b.itemCode))),
    purchaseOrders: purchaseOrders.slice(0, PLAN_MAX_ORDERS),
    productionOrders: productionOrders.slice(0, PLAN_MAX_ORDERS),
    transfers,
    productionReadiness,
    subcontractProposals,
    requisitions,
    exceptions: sortedExceptions,
  };
};

const run = (payload: Json) => {
  const action = text(payload.action);
  const ctx = buildContext(payload);

  switch (action) {
    case 'explode': {
      const productCode = text(payload.productCode);
      const result = explodeProduct(productCode, toNum(payload.qty, 0), ctx);
      return {
        ...result,
        totals: aggregateTotals(result.rows),
      };
    }
    case 'requirements':
      return requirements(payload, ctx);
    case 'validate':
      return validateBoms(ctx);
    case 'where-used':
      return whereUsed(text(payload.componentCode), ctx);
    case 'plan':
      return plan(payload, ctx);
    case 'calendar':
      return addWorkingDays(payload);
    default:
      return { error: 'UNKNOWN_ACTION', action };
  }
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({ status: 'ok', actions: ['explode', 'requirements', 'validate', 'where-used', 'calendar', 'plan'] });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
    }

    const payload: Json = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {});

    const itemCount = Array.isArray(payload.items) ? payload.items.length : 0;
    const bomCount = Array.isArray(payload.boms) ? payload.boms.length : 0;
    const demandCount = Array.isArray(payload.demandLines) ? payload.demandLines.length : 0;

    if (itemCount > MAX_ITEMS || bomCount > MAX_BOMS || demandCount > MAX_DEMAND_LINES) {
      return res.status(413).json({ error: 'TOO_MANY_RECORDS', itemCount, bomCount, demandCount });
    }

    const started = Date.now();
    const result = run(payload);
    if ((result as Json).error) {
      return res.status(400).json(result);
    }

    return res.status(200).json({ status: 'ok', elapsedMs: Date.now() - started, result });
  } catch (error: any) {
    console.error('MRP engine error:', error);
    return res.status(500).json({ error: 'ENGINE_FAILURE', message: error?.message ?? 'unknown' });
  }
}
