import React, { useMemo, useState } from 'react';
import { AlertTriangle, Info, Play, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import { Badge, Banner, Button, Card, Field, NumberInput, SectionTitle, Select, StatCard, Table, Td, Th } from '../ui';
import { LOT_SIZING, PLAN_BUCKETS, PLAN_HORIZONS, PLAN_SCOPES } from '../constants';
import { MaterialRecord, MrpRunRecord, PlanResult } from '../types';

export interface RunParams {
  asOfDate: string;
  horizonDays: number;
  bucket: 'day' | 'week' | 'month';
  lotSizing: 'moq' | 'lotForLot' | 'fixed' | 'period';
  scopeType: 'full' | 'item' | 'product' | 'plant';
  scopeCode: string;
}

interface Props {
  lang: Language;
  materials: MaterialRecord[];
  runs: MrpRunRecord[];
  lastRun: PlanResult | null;
  previousRun: MrpRunRecord | null;
  canEdit: boolean;
  running: boolean;
  onRun: (params: RunParams) => Promise<void>;
}

const today = () => new Date().toISOString().slice(0, 10);

const formatStamp = (iso: string | undefined, _isRtl: boolean): string => {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
export default function RunMrpView({ lang, materials, runs, lastRun, previousRun, canEdit, running, onRun }: Props) {
  const isRtl = lang === 'ar';
  const [params, setParams] = useState<RunParams>({
    asOfDate: today(),
    horizonDays: 90,
    bucket: 'week',
    lotSizing: 'moq',
    scopeType: 'full',
    scopeCode: '',
  });

  const summary = lastRun?.summary;

  const deltas = useMemo(() => {
    if (!summary || !previousRun) return null;
    const before = previousRun.summary;
    return {
      shortage: summary.itemsWithShortage - before.itemsWithShortage,
      purchase: summary.purchaseOrders - before.purchaseOrders,
      production: summary.productionOrders - before.productionOrders,
      exceptions: summary.exceptionCount - before.exceptionCount,
    };
  }, [summary, previousRun]);

  const deltaText = (value: number) => (value === 0 ? '0' : value > 0 ? `+${value}` : String(value));

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'تشغيل MRP' : 'Run MRP'}
          subtitle={
            isRtl
              ? 'المحرك بيقرأ الطلب وقوائم المكونات المعتمدة والأرصدة والحجوزات والإمدادات، ويحسب صافي الاحتياج على فترات زمنية، ويرجع أوامر شراء وإنتاج مقترحة مع الاستثناءات. الحساب كله على السيرفر.'
              : 'The engine reads demand, active BOMs, stock, reservations and supply, nets requirements across time buckets, and returns suggested purchase and production orders with exceptions. All arithmetic runs on the server.'
          }
        />

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mt-3">
          <Field label={isRtl ? 'تاريخ التشغيل' : 'As of date'}>
            <input
              type="date"
              value={params.asOfDate}
              onChange={(event) => setParams({ ...params, asOfDate: event.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
            />
          </Field>
          <Field label={isRtl ? 'أفق التخطيط (يوم)' : 'Horizon (days)'}>
            <Select
              value={String(params.horizonDays)}
              onChange={(value) => setParams({ ...params, horizonDays: Number(value) })}
              options={PLAN_HORIZONS.map((days) => ({ value: String(days), label: `${days}` }))}
            />
          </Field>
          <Field label={isRtl ? 'تجميع الفترات' : 'Buckets'}>
            <Select
              value={params.bucket}
              onChange={(value) => setParams({ ...params, bucket: value as RunParams['bucket'] })}
              options={PLAN_BUCKETS.map((item) => ({ value: item.value, label: isRtl ? item.ar : item.en }))}
            />
          </Field>
          <Field label={isRtl ? 'سياسة الكميات' : 'Lot sizing'}>
            <Select
              value={params.lotSizing}
              onChange={(value) => setParams({ ...params, lotSizing: value as RunParams['lotSizing'] })}
              options={LOT_SIZING.map((item) => ({ value: item.value, label: isRtl ? item.ar : item.en }))}
            />
          </Field>
          <Field label={isRtl ? 'نطاق التشغيل' : 'Scope'}>
            <Select
              value={params.scopeType}
              onChange={(value) => setParams({ ...params, scopeType: value as RunParams['scopeType'], scopeCode: '' })}
              options={PLAN_SCOPES.map((item) => ({ value: item.value, label: isRtl ? item.ar : item.en }))}
            />
          </Field>
          <Field
            label={isRtl ? 'كود المادة / المنتج' : 'Material / product code'}
            hint={params.scopeType === 'full' ? (isRtl ? 'التشغيل الكامل مش محتاج كود' : 'A full run needs no code') : undefined}
          >
            <input
              value={params.scopeCode}
              disabled={params.scopeType === 'full'}
              onChange={(event) => setParams({ ...params, scopeCode: event.target.value })}
              placeholder={isRtl ? 'كود الصنف' : 'Item code'}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold disabled:opacity-50"
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Button
            disabled={!canEdit || running || (params.scopeType !== 'full' && !params.scopeCode.trim())}
            onClick={async () => {
              try {
                await onRun(params);
                toast.success(isRtl ? 'التشغيل خلص واتحفظ في السجل' : 'Run finished and saved to history');
              } catch (error: any) {
                toast.error(error?.message || 'Run failed');
              }
            }}
          >
            {running ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
            {running ? (isRtl ? 'جاري التشغيل…' : 'Running…') : isRtl ? 'تشغيل MRP' : 'Run MRP'}
          </Button>
          {!canEdit && <span className="text-[11px] text-zinc-500">{isRtl ? 'محتاج صلاحية تعديل عشان تشغّل المحرك.' : 'Edit permission is required to run the engine.'}</span>}
          {materials.length === 0 && (
            <span className="text-[11px] text-amber-600 font-bold">{isRtl ? 'ماستر المواد فاضي — ابدأ من تاب المواد.' : 'Material master is empty — start from the Materials tab.'}</span>
          )}
        </div>
      </Card>

      <Card className="p-3">
        <div className="flex items-start gap-2 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
          <Info size={14} className="text-blue-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'افتراضات التشغيل دلوقتي (ظاهرة عشان تصححها)' : 'Current run assumptions (shown so you can correct them)'}</p>
            <p>
              {isRtl
                ? '1) مصدر الطلب الأساسي هو خطة الإنتاج اليدوية واستيراد Excel. استيراد شيت أوامر البيع مصدر ثانوي وغير مؤكد لحد ما يتأكد إن الشيت فيه أوامر مستقبلية مفتوحة مش إذون صرف.'
                : '1) Demand comes primarily from the manual production plan and Excel import. Sales-sheet import is a secondary, unconfirmed source until the sheet is confirmed to hold open future orders rather than dispatches.'}
            </p>
            <p>
              {isRtl
                ? '2) مفيش فصل مخزون بين MTS و MTO: التخطيط على الكميات بس، ومخزون عميل معين مش بيتحسب مخصص لحد ما يبقى فيه سجل تخصيص.'
                : '2) No MTS/MTO stock segregation: planning runs on quantities only, and customer-specific stock is not treated as allocated until an allocation record exists.'}
            </p>
            <p>
              {isRtl
                ? '3) مفيش بيانات طاقة إنتاجية: النظام بيقول توافر المواد بس، وأعمدة الطاقة بتظهر «غير مهيأة» ومش بيتم اختراع أرقام.'
                : '3) No capacity data: the system reports material availability only, capacity fields show “not configured”, and no numbers are invented.'}
            </p>
          </div>
        </div>
      </Card>

      {summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label={isRtl ? 'مواد ناقصة' : 'Items short'} value={String(summary.itemsWithShortage)} tone={summary.itemsWithShortage > 0 ? 'red' : 'emerald'} hint={isRtl ? `من ${summary.itemsPlanned} مادة اتخططت` : `of ${summary.itemsPlanned} planned`} />
            <StatCard label={isRtl ? 'أوامر شراء مقترحة' : 'Suggested PRs'} value={String(summary.purchaseOrders)} tone="blue" hint={isRtl ? `${summary.lateOrders} إصدارها فات` : `${summary.lateOrders} past release`} />
            <StatCard label={isRtl ? 'أوامر إنتاج مقترحة' : 'Suggested production'} value={String(summary.productionOrders)} tone="amber" hint={isRtl ? 'الطاقة غير مهيأة' : 'Capacity not configured'} />
            <StatCard label={isRtl ? 'استثناءات' : 'Exceptions'} value={String(summary.exceptionCount)} tone={summary.errorCount > 0 ? 'red' : 'emerald'} hint={isRtl ? `${summary.errorCount} خطأ / ${summary.warningCount} تنبيه` : `${summary.errorCount} errors / ${summary.warningCount} warnings`} />
          </div>

          {deltas && (
            <Card className="p-4">
              <SectionTitle
                title={isRtl ? 'مقارنة بالتشغيل السابق' : 'Compared with the previous run'}
                subtitle={`${isRtl ? 'السابق:' : 'Previous:'} ${formatStamp(previousRun?.runAt, isRtl)} · ${previousRun?.horizonDays} ${isRtl ? 'يوم' : 'days'}`}
              />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2 text-[11px] font-bold">
                {[
                  { label: isRtl ? 'مواد ناقصة' : 'Items short', value: deltas.shortage },
                  { label: isRtl ? 'أوامر شراء' : 'PRs', value: deltas.purchase },
                  { label: isRtl ? 'أوامر إنتاج' : 'Production orders', value: deltas.production },
                  { label: isRtl ? 'استثناءات' : 'Exceptions', value: deltas.exceptions },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2 rounded-xl border border-zinc-100 dark:border-zinc-800 p-2.5">
                    {item.value > 0 ? <TrendingUp size={14} className="text-red-500" /> : item.value < 0 ? <TrendingDown size={14} className="text-emerald-600" /> : <span className="w-3.5" />}
                    <div>
                      <p className="text-zinc-500 text-[10px]">{item.label}</p>
                      <p dir="ltr" className={item.value > 0 ? 'text-red-600' : item.value < 0 ? 'text-emerald-700' : 'text-zinc-500'}>{deltaText(item.value)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      <Card>
        <div className="p-4 pb-0">
          <SectionTitle title={isRtl ? 'سجل التشغيلات' : 'Run history'} subtitle={isRtl ? 'كل تشغيل بيتحفظ برقمه وتاريخه عشان تقارن.' : 'Every run is saved with its number and time so you can compare.'} />
        </div>
        {runs.length === 0 ? (
          <div className="p-6 text-center text-[11px] text-zinc-500">{isRtl ? 'مفيش تشغيلات محفوظة بعد.' : 'No saved runs yet.'}</div>
        ) : (
          <Table className="mt-3">
            <thead>
              <tr>
                <Th>{isRtl ? 'رقم' : 'No.'}</Th>
                <Th>{isRtl ? 'التاريخ' : 'Run at'}</Th>
                <Th>{isRtl ? 'من تاريخ' : 'As of'}</Th>
                <Th>{isRtl ? 'الأفق' : 'Horizon'}</Th>
                <Th>{isRtl ? 'النطاق' : 'Scope'}</Th>
                <Th>{isRtl ? 'مواد ناقصة' : 'Short'}</Th>
                <Th>{isRtl ? 'شراء' : 'PRs'}</Th>
                <Th>{isRtl ? 'إنتاج' : 'Prod.'}</Th>
                <Th>{isRtl ? 'استثناءات' : 'Exceptions'}</Th>
              </tr>
            </thead>
            <tbody>
              {runs.slice(0, 12).map((run) => (
                <tr key={run.id}>
                  <Td className="font-bold">{run.runNo}</Td>
                  <Td><span dir="ltr">{formatStamp(run.runAt, isRtl)}</span></Td>
                  <Td>{run.asOfDate}</Td>
                  <Td>{run.horizonDays}</Td>
                  <Td>
                    <Badge tone="zinc">
                      {run.scope?.type === 'full'
                        ? isRtl ? 'كامل' : 'Full'
                        : `${run.scope?.type}: ${run.scope?.code || ''}`}
                    </Badge>
                  </Td>
                  <Td className={run.summary?.itemsWithShortage > 0 ? 'text-red-600 font-bold' : ''}>{run.summary?.itemsWithShortage ?? 0}</Td>
                  <Td>{run.summary?.purchaseOrders ?? 0}</Td>
                  <Td>{run.summary?.productionOrders ?? 0}</Td>
                  <Td>{run.summary?.exceptionCount ?? 0}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {!lastRun && (
        <Banner tone="info">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={12} />
            {isRtl
              ? 'لسه مفيش تشغيل في الجلسة دي. اضغط «تشغيل MRP» عشان تشوف الاحتياجات والأوامر المقترحة والاستثناءات.'
              : 'No run in this session yet. Press “Run MRP” to see requirements, suggested orders and exceptions.'}
          </span>
        </Banner>
      )}
    </div>
  );
}
