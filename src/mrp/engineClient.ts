import { BomHeader, ExplosionResponse, PlanResult, RequirementsResponse } from './types';

/** Everything the server engine needs. The client never does the requirement arithmetic itself. */
export interface EnginePayload {
  action: 'explode' | 'requirements' | 'validate' | 'where-used' | 'calendar' | 'plan';
  horizonDays?: number;
  bucket?: string;
  scope?: { type: string; code?: string };
  inventory?: Record<string, any>[];
  reservations?: Record<string, any>[];
  receipts?: Record<string, any>[];
  suppliers?: Record<string, any>[];
  supplierItems?: Record<string, any>[];
  settings?: Record<string, any>;
  lotSizing?: string;
  capacityConfigured?: boolean;
  items?: Record<string, any>[];
  boms?: BomHeader[];
  demandLines?: Record<string, any>[];
  productCode?: string;
  qty?: number;
  componentCode?: string;
  asOfDate?: string;
  plant?: string;
  line?: string;
  calendar?: Record<string, any>;
  date?: string;
  days?: number;
}

const ENDPOINT = '/api/mrp-plan';

export class MrpEngineError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const errorText = (code: string, isRtl: boolean): string => {
  const ar: Record<string, string> = {
    PAYLOAD_TOO_LARGE: 'حجم البيانات كبير على المحرك. قلل عدد المواد أو قوائم المكونات في التشغيل الواحد.',
    TOO_MANY_RECORDS: 'عدد السجلات أكبر من الحد المسموح للمحرك.',
    ENGINE_FAILURE: 'حصل خطأ في محرك التخطيط على السيرفر. جرّب تاني.',
    UNKNOWN_ACTION: 'نوع العملية غير معروف للمحرك.',
    NETWORK: 'تعذر الوصول لمحرك التخطيط. اتأكد إن السيرفر شغال وإن النت متاح.',
  };
  const en: Record<string, string> = {
    PAYLOAD_TOO_LARGE: 'The payload is larger than the engine allows. Reduce the number of materials or BOMs in one call.',
    TOO_MANY_RECORDS: 'The record count is above the engine limit.',
    ENGINE_FAILURE: 'The planning engine failed on the server. Try again.',
    UNKNOWN_ACTION: 'Unknown engine action.',
    NETWORK: 'Could not reach the planning engine. Check that the server is running and the network is up.',
  };
  return (isRtl ? ar[code] : en[code]) || code;
};

export const callMrpEngine = async <T,>(payload: EnginePayload, isRtl = true): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok || (body as any)?.error) {
      const code = (body as any)?.error || `HTTP_${response.status}`;
      throw new MrpEngineError(code, errorText(code, isRtl));
    }

    return (body as any).result as T;
  } catch (error: any) {
    if (error instanceof MrpEngineError) throw error;
    if (error?.name === 'AbortError') {
      throw new MrpEngineError('NETWORK', isRtl ? 'المحرك اتأخر في الرد. جرّب تقلل حجم التشغيل.' : 'The engine timed out. Try a smaller run.');
    }
    throw new MrpEngineError('NETWORK', errorText('NETWORK', isRtl));
  } finally {
    clearTimeout(timer);
  }
};

export const explodeOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<ExplosionResponse>({ ...payload, action: 'explode' }, isRtl);

export const requirementsOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<RequirementsResponse>({ ...payload, action: 'requirements' }, isRtl);

export const validateOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<{ boms: any[]; global: any[] }>({ ...payload, action: 'validate' }, isRtl);

export const whereUsedOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<{ componentCode: string; parents: any[]; topProducts: string[] }>({ ...payload, action: 'where-used' }, isRtl);

export const planOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<PlanResult>({ ...payload, action: 'plan' }, isRtl);

export const addWorkingDaysOnServer = (payload: Omit<EnginePayload, 'action'>, isRtl = true) =>
  callMrpEngine<{ date: string; days: number; result: string; error?: string }>({ ...payload, action: 'calendar' }, isRtl);

/** Issue codes the engine returns, in the two languages the app uses. */
export const issueText = (code: string, isRtl: boolean): string => {
  const ar: Record<string, string> = {
    MISSING_BOM: 'مفيش قائمة مكونات معتمدة للمادة دي',
    NO_BOM_LEAF: 'مادة مشتراة بدون قائمة مكونات (طبيعي)',
    MISSING_ITEM: 'الكود مش موجود في ماستر المواد',
    CYCLE: 'دورة في قائمة المكونات',
    DEPTH_LIMIT: 'عدد المستويات أكبر من الحد',
    ZERO_QTY: 'الكمية صفر أو أقل',
    INVALID_QTY_PER: 'كمية المكون غير صحيحة',
    INVALID_DEMAND: 'سطر طلب غير صالح',
    BLOCKED_ITEM: 'المادة موقوفة أو منتهية',
    NO_LINES: 'قائمة المكونات فاضية',
    INVALID_DATE_RANGE: 'تاريخ البداية بعد تاريخ النهاية',
    EMPTY_COMPONENT: 'سطر بدون كود مكون',
    SELF_REFERENCE: 'المادة مكوّن لنفسها',
    DUPLICATE_COMPONENT: 'نفس المكون متكرر في القائمة',
    SUSPECT_YIELD: 'نسبة الإنتاج غير منطقية',
    SUSPECT_SCRAP: 'نسبة الفاقد غير منطقية',
    OVERLAPPING_ACTIVE_VERSIONS: 'أكثر من نسخة معتمدة في نفس الوقت',
    NO_BOMS: 'مفيش قوائم مكونات مسجلة',
  };
  const en: Record<string, string> = {
    MISSING_BOM: 'No active BOM for this material',
    NO_BOM_LEAF: 'Purchased material with no BOM (expected)',
    MISSING_ITEM: 'Code is not in the material master',
    CYCLE: 'BOM cycle detected',
    DEPTH_LIMIT: 'BOM depth above the limit',
    ZERO_QTY: 'Quantity is zero or less',
    INVALID_QTY_PER: 'Invalid component quantity',
    INVALID_DEMAND: 'Invalid demand line',
    BLOCKED_ITEM: 'Material is blocked or obsolete',
    NO_LINES: 'BOM has no lines',
    INVALID_DATE_RANGE: 'Effective from is after effective to',
    EMPTY_COMPONENT: 'Line without a component code',
    SELF_REFERENCE: 'Material is a component of itself',
    DUPLICATE_COMPONENT: 'Duplicate component in the same BOM',
    SUSPECT_YIELD: 'Implausible yield percentage',
    SUSPECT_SCRAP: 'Implausible scrap percentage',
    OVERLAPPING_ACTIVE_VERSIONS: 'More than one active version at the same time',
    NO_BOMS: 'No BOMs recorded yet',
  };
  return (isRtl ? ar[code] : en[code]) || code;
};
