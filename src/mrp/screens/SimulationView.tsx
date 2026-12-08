import React, { useMemo, useState } from 'react';
import { FlaskConical, Info, Play, Save, Trash2 } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, EmptyState, Field, NumberInput, SectionTitle, Select, Table, Td, TextInput, Th } from '../ui';
import {
  BomHeader,
  ConfirmedReceipt,
  DemandLine,
  InventoryRecord,
  MaterialRecord,
  MrpSettings,
  PlanResult,
  PlanningCalendar,
  Reservation,
  SimulationInputs,
  SimulationMetrics,
  SimulationRecord,
  Supplier,
  SupplierItem,
} from '../types';
import { planOnServer } from '../engineClient';
import { deleteSimulation, saveSimulation } from '../dataService';

export interface SimulationData {
  materials: MaterialRecord[];
  boms: BomHeader[];
  demand: DemandLine[];
  inventory: InventoryRecord[];
  reservations: Reservation[];
  receipts: ConfirmedReceipt[];
  suppliers: Supplier[];
  supplierItems: SupplierItem[];
  calendar: PlanningCalendar;
  settings: MrpSettings;
}

interface Props {
  lang: Language;
  plan: PlanResult | null;
  data: SimulationData;
  user: UserProfile;
  simulations: SimulationRecord[];
  /** Optional starting values, used when a screen opens the simulation with a scenario in mind. */
  initialInputs?: Partial<SimulationInputs>;
}

const metricsOf = (plan: PlanResult): SimulationMetrics => {
  const items = plan.items || [];
  const readiness = plan.productionReadiness || [];
  return {
    itemsPlanned: items.length,
    totalGross: Number(items.reduce((sum, row) => sum + (Number(row.totalGross) || 0), 0).toFixed(2)),
    totalNet: Number(items.reduce((sum, row) => sum + (Number(row.totalNet) || 0), 0).toFixed(2)),
    shortageItems: items.filter((row) => (Number(row.shortageQty) || 0) > 0).length,
    purchaseOrders: (plan.purchaseOrders || []).length,
    purchaseQty: Number((plan.purchaseOrders || []).reduce((sum, order) => sum + (Number(order.qtyAfterTransfer ?? order.qty) || 0), 0).toFixed(2)),
    productionOrders: (plan.productionOrders || []).length,
    productionQty: Number(readiness.reduce((sum, row) => sum + (Number(row.qty) || 0), 0).toFixed(2)),
    lateOrders: [...(plan.purchaseOrders || []), ...(plan.productionOrders || [])].filter((order) => order.late).length,
    exceptions: (plan.exceptions || []).length,
    errorCount: (plan.exceptions || []).filter((row) => row.severity === 'error').length,
    transferProposals: (plan.transfers || []).length,
    subcontractOrders: (plan.subcontractProposals || []).length,
  };
};

const METRIC_LABELS: { key: keyof SimulationMetrics; ar: string; en: string; higherIsWorse: boolean }[] = [
  { key: 'totalGross', ar: 'إجمالي الاحتياجات', en: 'Total requirements', higherIsWorse: true },
  { key: 'totalNet', ar: 'صافي الاحتياجات', en: 'Net requirements', higherIsWorse: true },
  { key: 'shortageItems', ar: 'أصناف ناقصة', en: 'Shortage items', higherIsWorse: true },
  { key: 'purchaseOrders', ar: 'أوامر شراء مخططة', en: 'Planned purchase orders', higherIsWorse: true },
  { key: 'purchaseQty', ar: 'كمية الشراء المخططة', en: 'Planned purchase quantity', higherIsWorse: true },
  { key: 'productionOrders', ar: 'أوامر إنتاج مخططة', en: 'Planned production orders', higherIsWorse: true },
  { key: 'productionQty', ar: 'كمية الإنتاج المخططة', en: 'Planned production quantity', higherIsWorse: true },
  { key: 'lateOrders', ar: 'أوامر متأخرة', en: 'Late orders', higherIsWorse: true },
  { key: 'exceptions', ar: 'استثناءات', en: 'Exceptions', higherIsWorse: true },
  { key: 'errorCount', ar: 'أخطاء', en: 'Errors', higherIsWorse: true },
  { key: 'transferProposals', ar: 'تحويلات مقترحة', en: 'Transfer proposals', higherIsWorse: false },
  { key: 'subcontractOrders', ar: 'أوامر تشغيل لدى الغير', en: 'Subcontract orders', higherIsWorse: true },
];

const defaultInputs = (plan: PlanResult | null): SimulationInputs => ({
  name: '',
  demandAdjustPercent: 0,
  safetyStockAdjustPercent: 0,
  leadTimeDeltaDays: 0,
  horizonDays: plan?.horizonDays ?? 90,
  bucket: plan?.bucket ?? 'week',
  lotSizing: plan?.lotSizing ?? 'moq',
  excludeItemCode: '',
});

export default function SimulationView({ lang, plan, data, user, simulations, initialInputs }: Props) {
  const isRtl = lang === 'ar';
  const [inputs, setInputs] = useState<SimulationInputs>({ ...defaultInputs(plan), ...(initialInputs || {}) });
  const [running, setRunning] = useState(false);
  const [scenario, setScenario] = useState<{ plan: PlanResult; metrics: SimulationMetrics } | null>(null);
  const [saving, setSaving] = useState(false);

  const baseMetrics = useMemo(() => (plan ? metricsOf(plan) : null), [plan]);

  const set = <K extends keyof SimulationInputs>(key: K, value: SimulationInputs[K]) =>
    setInputs((current) => ({ ...current, [key]: value }));

  const buildPayload = () => {
    const demandFactor = 1 + inputs.demandAdjustPercent / 100;
    const safetyFactor = 1 + inputs.safetyStockAdjustPercent / 100;
    const demandLines = data.demand
      .filter((line) => (inputs.excludeItemCode ? line.itemCode !== inputs.excludeItemCode.trim() : true))
      .map((line) => ({ ...line, qty: Number((line.qty * demandFactor).toFixed(3)) }));
    const items = data.materials.map((material) => ({
      ...material,
      safetyStock: Number((material.safetyStock * safetyFactor).toFixed(3)),
      leadTimeDays: Math.max(0, material.leadTimeDays + inputs.leadTimeDeltaDays),
    }));
    const supplierItems = data.supplierItems.map((row) => ({
      ...row,
      leadTimeDays: Math.max(0, row.leadTimeDays + inputs.leadTimeDeltaDays),
    }));
    return {
      asOfDate: plan?.asOfDate,
      horizonDays: inputs.horizonDays,
      bucket: inputs.bucket,
      lotSizing: inputs.lotSizing,
      scope: { type: 'full', code: '' },
      items,
      boms: data.boms,
      demandLines,
      inventory: data.inventory,
      reservations: data.reservations,
      receipts: data.receipts,
      suppliers: data.suppliers,
      supplierItems,
      calendar: data.calendar,
      settings: { ...data.settings, lotSizing: inputs.lotSizing },
    };
  };

  const runScenario = async () => {
    setRunning(true);
    try {
      const result = await planOnServer(buildPayload() as any, isRtl);
      setScenario({ plan: result, metrics: metricsOf(result) });
      toast.success(isRtl ? 'السيناريو اتحسب — الأرصدة والأوامر الحقيقية مش اتلمست' : 'Scenario computed — real balances and orders untouched');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر حساب السيناريو' : 'Could not compute the scenario');
    } finally {
      setRunning(false);
    }
  };

  const saveScenario = async () => {
    if (!plan || !scenario || !baseMetrics) return;
    const name = inputs.name.trim();
    if (!name) {
      toast.error(isRtl ? 'اكتب اسم للسيناريو الأول' : 'Give the scenario a name first');
      return;
    }
    setSaving(true);
    try {
      await saveSimulation(
        {
          id: `sim_${Date.now()}`,
          name,
          createdAt: new Date().toISOString(),
          baseRunAt: plan.runAt,
          inputs: { ...inputs, name },
          base: baseMetrics,
          scenario: scenario.metrics,
        },
        user,
      );
      toast.success(isRtl ? 'السيناريو اتحفظ للمقارنة' : 'Scenario saved for comparison');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الحفظ' : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteSimulation(id);
      toast.success(isRtl ? 'اتحذف' : 'Deleted');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الحذف' : 'Could not delete');
    }
  };

  if (!plan || !baseMetrics) {
    return (
      <Card>
        <EmptyState
          icon={<FlaskConical size={18} />}
          title={isRtl ? 'مفيش خطة أساسية بعد' : 'No base plan yet'}
          hint={
            isRtl
              ? 'المحاكاة بتتقارن بخطة أساسية. شغّل MRP الأول وبعدها جرّب السيناريوهات.'
              : 'Simulation is compared against a base plan. Run MRP first, then try scenarios.'
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'محاكاة التخطيط' : 'Planning simulation'}
          subtitle={
            isRtl
              ? 'جرّب سيناريو قبل اعتماد أي خطة. المحاكاة بتتحسب على السيرفر بنفس المحرك، ومش بتكتب أي رصيد أو أمر شراء أو أمر إنتاج حقيقي.'
              : 'Try a scenario before approving a plan. It runs on the server through the same engine and writes no real balance, purchase order or production order.'
          }
        />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          <Field label={isRtl ? 'اسم السيناريو' : 'Scenario name'}>
            <TextInput value={inputs.name} onChange={(value) => set('name', value)} placeholder={isRtl ? 'مثال: زيادة الخطة ٢٠٪' : 'e.g. plan +20%'} />
          </Field>
          <Field label={isRtl ? 'تغيير الطلب %' : 'Demand change %'} hint={isRtl ? '٢٠ = زيادة، -١٥ = انخفاض' : '20 = increase, -15 = decrease'}>
            <NumberInput value={inputs.demandAdjustPercent} onChange={(value) => set('demandAdjustPercent', value)} step={5} />
          </Field>
          <Field label={isRtl ? 'تغيير مخزون الأمان %' : 'Safety stock change %'}>
            <NumberInput value={inputs.safetyStockAdjustPercent} onChange={(value) => set('safetyStockAdjustPercent', value)} step={5} />
          </Field>
          <Field label={isRtl ? 'تأخير المورد (يوم)' : 'Supplier delay (days)'} hint={isRtl ? 'بيتضاف على مدة توريد كل صنف ومورد' : 'added to every item and supplier lead time'}>
            <NumberInput value={inputs.leadTimeDeltaDays} onChange={(value) => set('leadTimeDeltaDays', value)} step={1} />
          </Field>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
          <Field label={isRtl ? 'أفق التخطيط (يوم)' : 'Horizon (days)'}>
            <NumberInput value={inputs.horizonDays} onChange={(value) => set('horizonDays', value)} step={7} min={1} />
          </Field>
          <Field label={isRtl ? 'حجم البكِت' : 'Bucket'}>
            <Select
              value={inputs.bucket}
              onChange={(value) => set('bucket', value)}
              options={[
                { value: 'day', label: isRtl ? 'يوم' : 'Day' },
                { value: 'week', label: isRtl ? 'أسبوع' : 'Week' },
                { value: 'month', label: isRtl ? 'شهر' : 'Month' },
              ]}
            />
          </Field>
          <Field label={isRtl ? 'سياسة الدفعة' : 'Lot sizing'}>
            <Select
              value={inputs.lotSizing}
              onChange={(value) => set('lotSizing', value)}
              options={[
                { value: 'moq', label: isRtl ? 'MOQ' : 'MOQ' },
                { value: 'lotForLot', label: isRtl ? 'كمية الاحتياج' : 'Lot for lot' },
                { value: 'fixed', label: isRtl ? 'دفعة ثابتة' : 'Fixed multiple' },
                { value: 'period', label: isRtl ? 'تجميع فترة' : 'Period grouping' },
              ]}
            />
          </Field>
          <Field label={isRtl ? 'إيقاف صنف (كود)' : 'Stop an item (code)'} hint={isRtl ? 'بيتشال طلبه من السيناريو' : 'its demand is removed from the scenario'}>
            <TextInput value={inputs.excludeItemCode} onChange={(value) => set('excludeItemCode', value)} placeholder="31000002" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Button size="sm" onClick={runScenario} disabled={running}>
            <Play size={13} /> {running ? (isRtl ? 'بيتحسب…' : 'Computing…') : isRtl ? 'تشغيل السيناريو' : 'Run scenario'}
          </Button>
          <Button size="sm" variant="outline" onClick={saveScenario} disabled={!scenario || saving}>
            <Save size={13} /> {isRtl ? 'حفظ للمقارنة' : 'Save for comparison'}
          </Button>
          <Badge tone="zinc">{isRtl ? `الأساس: تشغيل ${new Date(plan.runAt).toLocaleDateString('ar-EG')}` : `Base: run of ${new Date(plan.runAt).toLocaleDateString('en-GB')}`}</Badge>
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <Info size={13} className="text-blue-500 shrink-0 mt-0.5" />
          <span>
            {isRtl
              ? 'التكلفة التقديرية مش بتتحسب لأن مفيش أسعار على أصناف MRP. أي سيناريو بيحفظ نتيجة الأرقام بس، ومش بيلمس المخزون ولا الأوامر الحقيقية.'
              : 'The cost estimate is not calculated because MRP items carry no prices. A saved scenario stores the numbers only and touches no real stock or orders.'}
          </span>
        </div>
      </Card>

      {scenario && (
        <Card>
          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'الأساس مقابل السيناريو' : 'Base versus scenario'}</p>
            <Badge tone="blue">{isRtl ? `أفق ${scenario.plan.horizonDays} يوم` : `${scenario.plan.horizonDays}-day horizon`}</Badge>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'المؤشر' : 'Metric'}</Th>
                <Th>{isRtl ? 'الأساس' : 'Base'}</Th>
                <Th>{isRtl ? 'السيناريو' : 'Scenario'}</Th>
                <Th>{isRtl ? 'الفرق' : 'Delta'}</Th>
                <Th>{isRtl ? 'النسبة' : '%'}</Th>
              </tr>
            </thead>
            <tbody>
              {METRIC_LABELS.map((row) => {
                const baseValue = Number(baseMetrics[row.key]) || 0;
                const scenarioValue = Number(scenario.metrics[row.key]) || 0;
                const delta = Number((scenarioValue - baseValue).toFixed(2));
                const percent = baseValue ? (delta / baseValue) * 100 : 0;
                const tone = delta === 0 ? 'zinc' : delta > 0 === row.higherIsWorse ? 'red' : 'emerald';
                return (
                  <tr key={row.key}>
                    <Td className="font-bold">{isRtl ? row.ar : row.en}</Td>
                    <Td>{baseValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}</Td>
                    <Td>{scenarioValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}</Td>
                    <Td>
                      <Badge tone={tone as 'red' | 'emerald' | 'zinc'}>{delta > 0 ? `+${delta}` : delta}</Badge>
                    </Td>
                    <Td>{baseValue ? `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%` : '-'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <Card>
        <div className="p-3">
          <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">{isRtl ? 'سيناريوهات محفوظة' : 'Saved scenarios'}</p>
        </div>
        {simulations.length === 0 ? (
          <EmptyState icon={<FlaskConical size={16} />} title={isRtl ? 'مفيش سيناريوهات محفوظة' : 'No saved scenarios'} hint={isRtl ? 'شغّل سيناريو واحفظه عشان تقارنه بالخطة الأساسية.' : 'Run a scenario and save it to compare against the base plan.'} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{isRtl ? 'الاسم' : 'Name'}</Th>
                <Th>{isRtl ? 'التاريخ' : 'Saved'}</Th>
                <Th>{isRtl ? 'الطلب %' : 'Demand %'}</Th>
                <Th>{isRtl ? 'الأمان %' : 'Safety %'}</Th>
                <Th>{isRtl ? 'تأخير المورد' : 'Supplier delay'}</Th>
                <Th>{isRtl ? 'صافي الاحتياج' : 'Net requirement'}</Th>
                <Th>{isRtl ? 'الفرق' : 'Delta'}</Th>
                <Th>{isRtl ? 'حذف' : 'Delete'}</Th>
              </tr>
            </thead>
            <tbody>
              {simulations.map((row) => {
                const delta = Number((row.scenario.totalNet - row.base.totalNet).toFixed(2));
                return (
                  <tr key={row.id}>
                    <Td className="font-bold">{row.name}</Td>
                    <Td>{new Date(row.createdAt).toLocaleDateString(isRtl ? 'ar-EG' : 'en-GB')}</Td>
                    <Td>{row.inputs.demandAdjustPercent}</Td>
                    <Td>{row.inputs.safetyStockAdjustPercent}</Td>
                    <Td>{row.inputs.leadTimeDeltaDays}</Td>
                    <Td>{row.scenario.totalNet.toLocaleString('en-US', { maximumFractionDigits: 2 })}</Td>
                    <Td>
                      <Badge tone={delta === 0 ? 'zinc' : delta > 0 ? 'red' : 'emerald'}>{delta > 0 ? `+${delta}` : delta}</Badge>
                    </Td>
                    <Td>
                      <button onClick={() => remove(row.id)} className="text-red-600" title={isRtl ? 'حذف' : 'Delete'}>
                        <Trash2 size={13} />
                      </button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
