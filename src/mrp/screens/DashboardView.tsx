import React, { useMemo, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Boxes, Factory, Info, ShoppingCart } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Language, PurchaseOrder } from '../../types';
import { Badge, Card, EmptyState, SectionTitle, StatCard } from '../ui';
import {
  DemandLine,
  InventoryRecord,
  MaterialRecord,
  PlanResult,
  RequisitionRecord,
  SubcontractOrderRecord,
  Supplier,
  TransferRecord,
  WorkOrderRecord,
} from '../types';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  materials: MaterialRecord[];
  inventory: InventoryRecord[];
  suppliers: Supplier[];
  demand: DemandLine[];
  purchaseOrders: PurchaseOrder[];
  requisitions: RequisitionRecord[];
  workOrders: WorkOrderRecord[];
  transfers: TransferRecord[];
  subcontractOrders: SubcontractOrderRecord[];
}

type Granularity = 'day' | 'week' | 'month';

const periodKey = (date: string, granularity: Granularity): string => {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  if (granularity === 'month') return date.slice(0, 7);
  if (granularity === 'day') return date.slice(0, 10);
  const day = parsed.getUTCDay();
  const offset = (day + 6) % 7; // week starts on Monday
  const start = new Date(parsed.getTime() - offset * 86400000);
  return start.toISOString().slice(0, 10);
};

const fmt = (value: number, digits = 0) =>
  Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export default function DashboardView({
  lang,
  plan,
  materials,
  inventory,
  suppliers,
  demand,
  purchaseOrders,
  requisitions,
  workOrders,
  transfers,
  subcontractOrders,
}: Props) {
  const isRtl = lang === 'ar';
  const [granularity, setGranularity] = useState<Granularity>('week');

  const categoryOf = useMemo(() => {
    const map = new Map<string, string>();
    materials.forEach((material) => map.set(material.code, material.category || ''));
    return map;
  }, [materials]);

  const stock = useMemo(() => {
    const byCategory: Record<string, number> = {};
    let total = 0;
    let available = 0;
    inventory.forEach((row) => {
      const book = Number(row.bookQty) || 0;
      const usable = book - (Number(row.qualityQty) || 0) - (Number(row.blockedQty) || 0);
      total += book;
      available += usable;
      const category = categoryOf.get(row.itemCode) || 'Unclassified';
      byCategory[category] = (byCategory[category] || 0) + usable;
    });
    return { total, available, byCategory };
  }, [inventory, categoryOf]);

  const excess = useMemo(() => {
    const maxByCode = new Map<string, number>();
    materials.forEach((material) => maxByCode.set(material.code, Number(material.maxStock) || 0));
    let items = 0;
    let qty = 0;
    inventory.forEach((row) => {
      const max = maxByCode.get(row.itemCode) || 0;
      const usable = (Number(row.bookQty) || 0) - (Number(row.qualityQty) || 0) - (Number(row.blockedQty) || 0);
      if (max > 0 && usable > max) {
        items += 1;
        qty += usable - max;
      }
    });
    return { items, qty };
  }, [inventory, materials]);

  const mrpKpis = useMemo(() => {
    const items = plan?.items || [];
    const totalGross = items.reduce((sum, row) => sum + (Number(row.totalGross) || 0), 0);
    const totalNet = items.reduce((sum, row) => sum + (Number(row.totalNet) || 0), 0);
    const shortageItems = items.filter((row) => (Number(row.shortageQty) || 0) > 0);
    const lateCodes = new Set<string>();
    [...(plan?.purchaseOrders || []), ...(plan?.productionOrders || [])].forEach((order) => {
      if (order.late) lateCodes.add(order.itemCode);
    });
    const critical = shortageItems.filter((row) => lateCodes.has(row.itemCode));
    const readiness = plan?.productionReadiness || [];
    return {
      totalGross,
      totalNet,
      shortageItems: shortageItems.length,
      criticalItems: critical.length,
      requisitionLines: (plan?.requisitions || []).reduce((sum, group) => sum + group.lines.length, 0),
      purchaseOrders: plan?.purchaseOrders?.length || 0,
      productionOrders: plan?.productionOrders?.length || 0,
      latePurchase: (plan?.purchaseOrders || []).filter((order) => order.late).length,
      productionAtRisk: readiness.filter((row) => row.status === 'at-risk' || row.status === 'delayed').length,
      productionReady: readiness.filter((row) => row.status === 'ready').length,
      productionShort: readiness.filter((row) => row.status === 'shortage').length,
      productionQty: readiness.reduce((sum, row) => sum + (Number(row.qty) || 0), 0),
      purchaseQty: (plan?.purchaseOrders || []).reduce((sum, order) => sum + (Number(order.qtyAfterTransfer ?? order.qty) || 0), 0),
      exceptions: plan?.exceptions?.length || 0,
      errors: (plan?.exceptions || []).filter((row) => row.severity === 'error').length,
    };
  }, [plan]);

  const procurementKpis = useMemo(() => {
    const open = purchaseOrders.filter((order) => order.status === 'Pending Approval' || order.status === 'Approved');
    const approved = purchaseOrders.filter((order) => order.status === 'Approved');
    const leadTimes = suppliers.map((supplier) => Number(supplier.leadTimeDays) || 0).filter((value) => value > 0);
    return {
      openCount: open.length,
      openQty: open.reduce((sum, order) => sum + (Number(order.quantity) || 0), 0),
      awaitingApproval: purchaseOrders.filter((order) => order.status === 'Pending Approval').length,
      approvedAwaitingExecution: approved.length,
      averageLead: leadTimes.length ? leadTimes.reduce((sum, value) => sum + value, 0) / leadTimes.length : 0,
      suppliers: suppliers.length,
    };
  }, [purchaseOrders, suppliers]);

  const approvalKpis = useMemo(
    () => ({
      requisitionsTotal: requisitions.length,
      requisitionsApproved: requisitions.filter((row) => row.status === 'approved').length,
      requisitionsConverted: requisitions.filter((row) => row.status === 'converted').length,
      workOrders: workOrders.filter((row) => row.status === 'draft').length,
      transfers: transfers.filter((row) => row.status === 'approved').length,
      subcontracts: subcontractOrders.filter((row) => row.status !== 'rejected').length,
    }),
    [requisitions, workOrders, transfers, subcontractOrders],
  );

  const demandSeries = useMemo(() => {
    const map = new Map<string, { period: string; demand: number; purchase: number; production: number }>();
    const touch = (period: string) => {
      if (!period) return null;
      if (!map.has(period)) map.set(period, { period, demand: 0, purchase: 0, production: 0 });
      return map.get(period)!;
    };
    demand.forEach((line) => {
      const entry = touch(periodKey(line.requiredDate, granularity));
      if (entry) entry.demand += Number(line.qty) || 0;
    });
    (plan?.purchaseOrders || []).forEach((order) => {
      const entry = touch(periodKey(order.releaseDate, granularity));
      if (entry) entry.purchase += Number(order.qtyAfterTransfer ?? order.qty) || 0;
    });
    (plan?.productionOrders || []).forEach((order) => {
      const entry = touch(periodKey(order.releaseDate, granularity));
      if (entry) entry.production += Number(order.qty) || 0;
    });
    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period)).slice(0, 24);
  }, [demand, plan, granularity]);

  const topShortages = useMemo(
    () =>
      (plan?.items || [])
        .filter((row) => (Number(row.shortageQty) || 0) > 0)
        .sort((a, b) => (Number(b.shortageQty) || 0) - (Number(a.shortageQty) || 0))
        .slice(0, 8)
        .map((row) => ({ name: row.itemCode, short: Number(row.shortageQty) || 0 })),
    [plan],
  );

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<BarChart3 size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={
            isRtl
              ? 'المؤشرات بتتحسب من نتائج التشغيل. شغّل MRP من تاب «تشغيل MRP» وبعدها اللوحة هتتملى.'
              : 'The KPIs come from the run. Run MRP from the “Run MRP” tab and the dashboard fills in.'
          }
        />
      </Card>
    );
  }

  const notConfigured = isRtl ? 'غير مهيأة' : 'Not configured';

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'لوحة تحكم MRP' : 'MRP dashboard'}
          subtitle={
            isRtl
              ? `محسوبة من تشغيل ${new Date(plan.runAt).toLocaleString('ar-EG')} — أفق ${plan.horizonDays} يوم، بكِت ${plan.bucket}.`
              : `Computed from the run of ${new Date(plan.runAt).toLocaleString('en-GB')} — horizon ${plan.horizonDays} days, ${plan.bucket} buckets.`
          }
        />
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <Info size={13} className="text-blue-500 shrink-0 mt-0.5" />
          <span>
            {isRtl
              ? 'المؤشرات اللي محتاجة أسعار أو طاقة إنتاجية أو تاريخ توريدات بتظهر «غير مهيأة» بدل ما النظام يخمّن رقم. ربطها بيحتاج بيانات مش موجودة في التطبيق دلوقتي.'
              : 'Indicators that need prices, capacity or delivery history show “Not configured” instead of a guessed number. Wiring them needs data the app does not hold yet.'}
          </span>
        </div>
      </Card>

      {/* Inventory */}
      <Card className="p-4">
        <SectionTitle title={isRtl ? 'مؤشرات المخزون' : 'Inventory KPIs'} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          <StatCard label={isRtl ? 'إجمالي الكمية بالمخازن' : 'Total stock quantity'} value={fmt(stock.total, 2)} hint={isRtl ? 'دفتر المخزون' : 'book quantity'} />
          <StatCard label={isRtl ? 'الكمية المتاحة' : 'Usable quantity'} value={fmt(stock.available, 2)} hint={isRtl ? 'بعد خصم الجودة والموقوف' : 'after quality and blocked'} tone="emerald" />
          <StatCard label={isRtl ? 'قيمة المخزون' : 'Inventory value'} value={notConfigured} hint={isRtl ? 'مفيش أسعار مخزون في النظام' : 'no stock prices in the app'} tone="amber" />
          <StatCard label={isRtl ? 'مخزون راكد' : 'Slow moving'} value={notConfigured} hint={isRtl ? 'مفيش تاريخ حركة أصناف' : 'no item movement history'} tone="amber" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
          <StatCard label={isRtl ? 'خامات' : 'Raw materials'} value={fmt(stock.byCategory.Raw || 0, 2)} />
          <StatCard label={isRtl ? 'مواد تعبئة وتغليف' : 'Packaging'} value={fmt(stock.byCategory.Packaging || 0, 2)} />
          <StatCard label={isRtl ? 'نصف مصنع' : 'Semi-finished'} value={fmt(stock.byCategory.SemiFinished || 0, 2)} />
          <StatCard label={isRtl ? 'منتجات تامة' : 'Finished goods'} value={fmt(stock.byCategory.Finished || 0, 2)} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
          <StatCard label={isRtl ? 'قطع غيار' : 'Spare parts'} value={fmt(stock.byCategory.SparePart || 0, 2)} />
          <StatCard label={isRtl ? 'مستلزمات تشغيل' : 'Consumables'} value={fmt(stock.byCategory.Consumable || 0, 2)} />
          <StatCard label={isRtl ? 'أصناف فوق الحد الأقصى' : 'Items above max stock'} value={fmt(excess.items)} hint={`${fmt(excess.qty, 2)} ${isRtl ? 'زيادة' : 'excess'}`} tone={excess.items > 0 ? 'amber' : 'emerald'} />
          <StatCard label={isRtl ? 'أصناف بدون تصنيف' : 'Unclassified items'} value={fmt(stock.byCategory.Unclassified || 0, 2)} tone={stock.byCategory.Unclassified ? 'amber' : 'emerald'} />
        </div>
      </Card>

      {/* MRP */}
      <Card className="p-4">
        <SectionTitle title={isRtl ? 'مؤشرات التخطيط' : 'MRP KPIs'} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          <StatCard label={isRtl ? 'إجمالي الاحتياجات' : 'Total requirements'} value={fmt(mrpKpis.totalGross, 2)} tone="blue" />
          <StatCard label={isRtl ? 'صافي الاحتياجات' : 'Net requirements'} value={fmt(mrpKpis.totalNet, 2)} tone="blue" />
          <StatCard label={isRtl ? 'أصناف ناقصة' : 'Shortage items'} value={fmt(mrpKpis.shortageItems)} tone={mrpKpis.shortageItems ? 'red' : 'emerald'} />
          <StatCard label={isRtl ? 'نقص حرج' : 'Critical shortages'} value={fmt(mrpKpis.criticalItems)} hint={isRtl ? 'نقص مع تأخر إصدار' : 'shortage with a late release'} tone={mrpKpis.criticalItems ? 'red' : 'emerald'} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
          <StatCard label={isRtl ? 'طلبات شراء مقترحة' : 'Purchase requisitions'} value={fmt(mrpKpis.requisitionLines)} hint={`${fmt(mrpKpis.purchaseOrders)} ${isRtl ? 'أمر مخطط' : 'planned orders'}`} />
          <StatCard label={isRtl ? 'أوامر إنتاج مخططة' : 'Planned production orders'} value={fmt(mrpKpis.productionOrders)} hint={`${fmt(mrpKpis.productionQty, 2)} ${isRtl ? 'كمية' : 'qty'}`} />
          <StatCard label={isRtl ? 'طلبات شراء متأخرة' : 'Delayed purchase orders'} value={fmt(mrpKpis.latePurchase)} tone={mrpKpis.latePurchase ? 'red' : 'emerald'} />
          <StatCard label={isRtl ? 'أوامر إنتاج معرّضة' : 'Production orders at risk'} value={fmt(mrpKpis.productionAtRisk)} tone={mrpKpis.productionAtRisk ? 'amber' : 'emerald'} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
          <StatCard label={isRtl ? 'استثناءات' : 'Exceptions'} value={fmt(mrpKpis.exceptions)} hint={`${fmt(mrpKpis.errors)} ${isRtl ? 'خطأ' : 'errors'}`} tone={mrpKpis.errors ? 'red' : 'emerald'} />
          <StatCard label={isRtl ? 'تحويلات مقترحة' : 'Transfer proposals'} value={fmt(plan.transfers?.length || 0)} tone="blue" />
          <StatCard label={isRtl ? 'أوامر تشغيل لدى الغير' : 'Subcontract orders'} value={fmt(plan.subcontractProposals?.length || 0)} tone="blue" />
          <StatCard label={isRtl ? 'حجم الشراء المخطط' : 'Planned purchase qty'} value={fmt(mrpKpis.purchaseQty, 2)} hint={isRtl ? 'بعد خصم التحويلات' : 'after transfers'} />
        </div>
      </Card>

      {/* Procurement + production */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card className="p-4">
          <SectionTitle title={isRtl ? 'مؤشرات المشتريات' : 'Procurement KPIs'} />
          <div className="grid grid-cols-2 gap-2 mt-3">
            <StatCard label={isRtl ? 'أوامر شراء مفتوحة' : 'Open purchase orders'} value={fmt(procurementKpis.openCount)} hint={`${fmt(procurementKpis.openQty, 2)} ${isRtl ? 'كمية' : 'qty'}`} />
            <StatCard label={isRtl ? 'في انتظار الاعتماد' : 'Awaiting approval'} value={fmt(procurementKpis.awaitingApproval)} tone={procurementKpis.awaitingApproval ? 'amber' : 'emerald'} />
            <StatCard label={isRtl ? 'قيمة الشراء المقترحة' : 'Suggested purchasing value'} value={notConfigured} hint={isRtl ? 'مفيش أسعار على أصناف MRP' : 'no prices on MRP items'} tone="amber" />
            <StatCard label={isRtl ? 'متوسط مدة التوريد' : 'Average supplier lead time'} value={`${fmt(procurementKpis.averageLead, 1)} ${isRtl ? 'يوم' : 'days'}`} hint={`${fmt(procurementKpis.suppliers)} ${isRtl ? 'مورد' : 'suppliers'}`} />
            <StatCard label={isRtl ? 'موردين متأخرين' : 'Overdue suppliers'} value={notConfigured} hint={isRtl ? 'مفيش تاريخ تسليمات' : 'no delivery history'} tone="amber" />
            <StatCard label={isRtl ? 'التسليم في الموعد' : 'On-time delivery'} value={notConfigured} hint={isRtl ? 'مفيش تاريخ تسليمات' : 'no delivery history'} tone="amber" />
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle title={isRtl ? 'مؤشرات الإنتاج' : 'Production KPIs'} />
          <div className="grid grid-cols-2 gap-2 mt-3">
            <StatCard label={isRtl ? 'الكمية المخططة' : 'Planned production qty'} value={fmt(mrpKpis.productionQty, 2)} tone="blue" />
            <StatCard label={isRtl ? 'أوامر جاهزة' : 'Orders ready'} value={fmt(mrpKpis.productionReady)} tone="emerald" />
            <StatCard label={isRtl ? 'أوامر بنقص مواد' : 'Orders with shortage'} value={fmt(mrpKpis.productionShort)} tone={mrpKpis.productionShort ? 'red' : 'emerald'} />
            <StatCard label={isRtl ? 'استغلال الطاقة' : 'Capacity utilisation'} value={notConfigured} hint={isRtl ? 'مفيش طاقة مسجلة' : 'no capacity data'} tone="amber" />
            <StatCard label={isRtl ? 'تحقيق خطة الإنتاج' : 'Plan attainment'} value={notConfigured} hint={isRtl ? 'مفيش إنتاج فعلي مسجل' : 'no actual output recorded'} tone="amber" />
            <StatCard label={isRtl ? 'أوامر إنتاج مبدئية' : 'Draft work orders'} value={fmt(approvalKpis.workOrders)} tone="blue" />
          </div>
        </Card>
      </div>

      {/* Approvals */}
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'حالة الاعتمادات' : 'Approval state'}
          subtitle={isRtl ? 'القرارات المسجلة من المستخدمين على التشغيل الحالي' : 'Decisions users recorded on the current run'}
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Badge tone="zinc">
            {isRtl ? `طلبات شراء: ${fmt(approvalKpis.requisitionsTotal)}` : `Requisitions: ${fmt(approvalKpis.requisitionsTotal)}`}
          </Badge>
          <Badge tone="blue">{isRtl ? `معتمد: ${fmt(approvalKpis.requisitionsApproved)}` : `Approved: ${fmt(approvalKpis.requisitionsApproved)}`}</Badge>
          <Badge tone="emerald">{isRtl ? `تحوّل لأمر شراء: ${fmt(approvalKpis.requisitionsConverted)}` : `Converted: ${fmt(approvalKpis.requisitionsConverted)}`}</Badge>
          <Badge tone="blue">{isRtl ? `أوامر إنتاج مبدئية: ${fmt(approvalKpis.workOrders)}` : `Draft work orders: ${fmt(approvalKpis.workOrders)}`}</Badge>
          <Badge tone="emerald">{isRtl ? `تحويلات معتمدة: ${fmt(approvalKpis.transfers)}` : `Transfers approved: ${fmt(approvalKpis.transfers)}`}</Badge>
          <Badge tone="amber">{isRtl ? `تشغيل لدى الغير: ${fmt(approvalKpis.subcontracts)}` : `Subcontract orders: ${fmt(approvalKpis.subcontracts)}`}</Badge>
        </div>
      </Card>

      {/* Charts */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle
            title={isRtl ? 'الطلب والمخطط على الزمن' : 'Demand and planned orders over time'}
            subtitle={
              isRtl
                ? 'الطلب من سطور الاحتياج، والأوامر المخططة من تواريخ الإصدار.'
                : 'Demand from the requirement lines, planned orders by their release dates.'
            }
          />
          <div className="flex items-center gap-1">
            {(['day', 'week', 'month'] as Granularity[]).map((option) => (
              <button
                key={option}
                onClick={() => setGranularity(option)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  granularity === option ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'border-zinc-200 dark:border-zinc-700 text-zinc-600'
                }`}
              >
                {option === 'day' ? (isRtl ? 'يومي' : 'Daily') : option === 'week' ? (isRtl ? 'أسبوعي' : 'Weekly') : isRtl ? 'شهري' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>
        <div className="h-64 mt-3" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={demandSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
              <XAxis dataKey="period" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="demand" name={isRtl ? 'الطلب' : 'Demand'} fill="#0ea5e9" isAnimationActive={false} />
              <Bar dataKey="purchase" name={isRtl ? 'شراء مخطط' : 'Planned purchase'} fill="#10b981" isAnimationActive={false} />
              <Bar dataKey="production" name={isRtl ? 'إنتاج مخطط' : 'Planned production'} fill="#f59e0b" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'أكبر الأصناف نقصًا' : 'Largest shortages'}
          subtitle={isRtl ? 'أعلى ٨ أصناف بصافي النقص في التشغيل' : 'Top 8 items by net shortage in the run'}
        />
        {topShortages.length === 0 ? (
          <EmptyState icon={<AlertTriangle size={16} />} title={isRtl ? 'مفيش نقص' : 'No shortage'} hint={isRtl ? 'المخزون والإمدادات كافيين.' : 'Stock and supply cover the demand.'} />
        ) : (
          <div className="h-56 mt-3" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topShortages} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ fontSize: 11 }} />
                <Bar dataKey="short" name={isRtl ? 'النقص' : 'Shortage'} fill="#ef4444" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
        <Boxes size={12} /> {isRtl ? 'المخزون' : 'Inventory'}
        <Activity size={12} /> {isRtl ? 'التخطيط' : 'Planning'}
        <ShoppingCart size={12} /> {isRtl ? 'المشتريات' : 'Procurement'}
        <Factory size={12} /> {isRtl ? 'الإنتاج' : 'Production'}
      </div>
    </div>
  );
}
