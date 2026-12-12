import React, { useEffect, useMemo, useState } from 'react';
import { Boxes, Package, GitBranch, CalendarClock, Truck, LayoutDashboard, CheckCircle2, Circle, AlertTriangle, Info, Warehouse, PlayCircle, ListChecks, ShoppingCart, Factory, ShieldAlert, ArrowRightLeft, PackageOpen, FlaskConical, FileSpreadsheet, ShieldCheck, ClipboardList, PackageCheck } from 'lucide-react';
import { Language, PurchaseOrder, UserProfile } from '../types';
import { toast } from 'sonner';
import { Badge, Banner, Card, SectionTitle, StatCard, cn } from './ui';
import { defaultCalendar, defaultSettings } from './constants';
import { ApprovalRules, BomHeader, ConfirmedReceipt, DemandLine, InventoryRecord, IssueRecord, IssueRequestRecord, MaterialRecord, MrpRunRecord, MrpSettings, PlanResult, PlanningCalendar, Reservation, RequisitionRecord, SimulationRecord, SubcontractOrderRecord, Supplier, SupplierItem, TransferRecord, WorkOrderRecord } from './types';
import { planOnServer } from './engineClient';
import {
  deleteBom,
  deleteInventoryRow,
  deleteReceipt,
  deleteReservation,
  deleteDemandLine,
  deleteSupplier,
  deleteSupplierItem,
  loadCalendar,
  loadSettings,
  saveInventoryRow,
  saveInventoryRows,
  saveReceipt,
  saveReservation,
  saveRun,
  subscribeInventory,
  subscribeReceipts,
  subscribeReservations,
  subscribeRuns,
  removeMaterialAttributes,
  saveBom,
  saveCalendar,
  saveDemandLine,
  saveDemandLines,
  saveMaterial,
  saveSettings,
  saveSupplier,
  saveSupplierItem,
  seedMissingMaterials,
  subscribeBoms,
  subscribeDemand,
  subscribeMaterials,
  subscribeSupplierItems,
  subscribeSuppliers,
  subscribeRequisitions,
  subscribeTransfers,
  subscribeWorkOrders,
  subscribeSubcontractOrders,
  loadApprovalRules,
  subscribeSimulations,
  saveApprovalRules,
  subscribeExistingPurchaseOrders,
  subscribeIssueRequests,
  subscribeIssueRecords,
  saveIssueRequest,
  issueMaterial,
} from './dataService';
import type { IssueResult } from './dataService';
import { defaultApprovalRules } from './permissions';
import { orderLinesOf, productionLinesOf } from './issueFlow';
import MaterialMasterView from './screens/MaterialMasterView';
import BomView from './screens/BomView';
import DemandView from './screens/DemandView';
import SuppliersView from './screens/SuppliersView';
import CalendarSettingsView from './screens/CalendarSettingsView';
import InventoryView from './screens/InventoryView';
import RunMrpView, { RunParams } from './screens/RunMrpView';
import RequirementsView from './screens/RequirementsView';
import ProcurementView from './screens/ProcurementView';
import ProductionView from './screens/ProductionView';
import ExceptionsView from './screens/ExceptionsView';
import TransfersView from './screens/TransfersView';
import SubcontractingView from './screens/SubcontractingView';
import DashboardView from './screens/DashboardView';
import SimulationView from './screens/SimulationView';
import ReportsView from './screens/ReportsView';
import ApprovalRulesView from './screens/ApprovalRulesView';
import SalesOrderIssueView from './screens/SalesOrderIssueView';
import WarehouseIssueView from './screens/WarehouseIssueView';

interface Props {
  lang: Language;
  user: UserProfile;
}

type TabId =
  | 'dashboard'
  | 'sales'
  | 'issue'
  | 'overview'
  | 'materials'
  | 'bom'
  | 'demand'
  | 'suppliers'
  | 'calendar'
  | 'inputs'
  | 'run'
  | 'requirements'
  | 'procurement'
  | 'production'
  | 'transfers'
  | 'subcontracting'
  | 'simulation'
  | 'reports'
  | 'roles'
  | 'exceptions';

export default function MrpModule({ lang, user }: Props) {
  const isRtl = lang === 'ar';
  const [tab, setTab] = useState<TabId>('sales');
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [boms, setBoms] = useState<BomHeader[]>([]);
  const [demand, setDemand] = useState<DemandLine[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierItems, setSupplierItems] = useState<SupplierItem[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [receipts, setReceipts] = useState<ConfirmedReceipt[]>([]);
  const [runs, setRuns] = useState<MrpRunRecord[]>([]);
  const [requisitions, setRequisitions] = useState<RequisitionRecord[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRecord[]>([]);
  const [subcontractOrders, setSubcontractOrders] = useState<SubcontractOrderRecord[]>([]);
  const [approvalRules, setApprovalRules] = useState<ApprovalRules>(defaultApprovalRules());
  const [simulations, setSimulations] = useState<SimulationRecord[]>([]);
  const [existingOrders, setExistingOrders] = useState<PurchaseOrder[]>([]);
  const [issueRequests, setIssueRequests] = useState<IssueRequestRecord[]>([]);
  const [issueRecords, setIssueRecords] = useState<IssueRecord[]>([]);
  const [issueFocus, setIssueFocus] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<PlanResult | null>(null);
  const [running, setRunning] = useState(false);
  const [calendar, setCalendar] = useState<PlanningCalendar>(defaultCalendar());
  const [settings, setSettings] = useState<MrpSettings>(defaultSettings());
  const [error, setError] = useState<string | null>(null);

  const roles = user?.roles || (user?.role ? [user.role] : []);
  const canEdit = roles.includes('Admin') || roles.includes('Warehouse Manager');

  useEffect(() => {
    const report = (source: string) => (err: unknown) => {
      console.error(`MRP ${source} subscription failed`, err);
      setError(
        isRtl
          ? 'تعذر قراءة بيانات MRP من قاعدة البيانات. اتأكد من الاتصال.'
          : 'Could not read MRP data from the database. Check the connection.',
      );
    };

    const unsubMaterials = subscribeMaterials(setMaterials, report('materials'));
    const unsubBoms = subscribeBoms(setBoms, report('boms'));
    const unsubDemand = subscribeDemand(setDemand, report('demand'));
    const unsubSuppliers = subscribeSuppliers(setSuppliers, report('suppliers'));
    const unsubSupplierItems = subscribeSupplierItems(setSupplierItems, report('supplier items'));

    const unsubInventory = subscribeInventory(setInventory, report('inventory'));
    const unsubReservations = subscribeReservations(setReservations, report('reservations'));
    const unsubReceipts = subscribeReceipts(setReceipts, report('receipts'));
    const unsubRuns = subscribeRuns(setRuns, report('runs'));
    const unsubRequisitions = subscribeRequisitions(setRequisitions, report('requisitions'));
    const unsubTransfers = subscribeTransfers(setTransfers, report('transfers'));
    const unsubWorkOrders = subscribeWorkOrders(setWorkOrders, report('work orders'));
    const unsubSubcontract = subscribeSubcontractOrders(setSubcontractOrders, report('subcontract orders'));
    const unsubSimulations = subscribeSimulations(setSimulations, report('simulations'));
    const unsubExistingOrders = subscribeExistingPurchaseOrders(setExistingOrders, report('purchase orders'));
    const unsubIssueRequests = subscribeIssueRequests(setIssueRequests, report('issue requests'));
    const unsubIssueRecords = subscribeIssueRecords(setIssueRecords, report('issue records'));

    loadCalendar().then(setCalendar).catch(() => undefined);
    loadSettings().then(setSettings).catch(() => undefined);
    loadApprovalRules()
      .then((rules) => {
        if (rules?.areas) setApprovalRules(rules);
      })
      .catch(() => undefined);

    return () => {
      unsubMaterials();
      unsubBoms();
      unsubDemand();
      unsubSuppliers();
      unsubSupplierItems();
      unsubInventory();
      unsubReservations();
      unsubReceipts();
      unsubRuns();
      unsubRequisitions();
      unsubTransfers();
      unsubWorkOrders();
      unsubSubcontract();
      unsubSimulations();
      unsubExistingOrders();
      unsubIssueRequests();
      unsubIssueRecords();
    };
  }, [isRtl]);

  const stats = useMemo(
    () => ({
      materials: materials.length,
      complete: materials.filter((material) => material.missingFields.length === 0).length,
      boms: boms.length,
      activeBoms: boms.filter((bom) => bom.status === 'active').length,
      demand: demand.length,
      suppliers: suppliers.length,
    }),
    [materials, boms, demand, suppliers],
  );

  const checklist = [
    {
      done: stats.materials > 0,
      title: isRtl ? 'ابدأ من ماستر المواد' : 'Start with the material master',
      body: isRtl
        ? 'اضغط «توليد سجلات للأصناف الحالية» في شاشة المواد عشان تجيب الأكواد الحقيقية من ماستر الأصناف، وبعدها كمّل التصنيف ووحدة القياس ونوع التوريد ومدة التوريد.'
        : 'Use “Seed from existing items” on the Materials screen to pull your real codes from the item master, then complete category, base unit, procurement type and lead time.',
    },
    {
      done: stats.activeBoms > 0,
      title: isRtl ? 'اعمل قائمة مكونات لمنتج واحد' : 'Build one BOM',
      body: isRtl
        ? 'ابدأ بمنتج واحد بسيط، جرّب التفجير، ولما تتأكد إن الأرقام صح اعتمد القائمة وبعدها استورد الباقي من Excel.'
        : 'Start with one simple product, run the explosion, and once the numbers look right activate it and import the rest from Excel.',
    },
    {
      done: stats.suppliers > 0,
      title: isRtl ? 'سجّل الموردين ومدد التوريد' : 'Register suppliers and lead times',
      body: isRtl
        ? 'من غير مدة توريد المحرك مش هيقدر يقولك إمتى تصدر طلب الشراء. سجّل الموردين، وبعدها السعر ومدة التوريد لكل صنف.'
        : 'Without a lead time the engine cannot tell you when to release a purchase order. Add suppliers, then price and lead time per item.',
    },
    {
      done: stats.demand > 0,
      title: isRtl ? 'حمّل الطلب' : 'Load demand',
      body: isRtl
        ? 'اسحب أوامر البيع من الشيت اللي التطبيق بيقرأه، أو استورد خطة الإنتاج من Excel، أو أدخل احتياج يدوي.'
        : 'Pull sales orders from the sheet the app already reads, import a production plan from Excel, or enter manual demand.',
    },
  ];

  const previousRun = useMemo(
    () => runs.find((run) => !lastRun || run.runAt !== lastRun.runAt) ?? null,
    [runs, lastRun],
  );

  const runMrp = async (params: RunParams) => {
    setRunning(true);
    try {
      const result = await planOnServer(
        {
          asOfDate: params.asOfDate,
          horizonDays: params.horizonDays,
          bucket: params.bucket,
          lotSizing: params.lotSizing,
          scope: { type: params.scopeType, code: params.scopeCode },
          items: materials as any,
          boms: boms as any,
          demandLines: demand as any,
          inventory: inventory as any,
          reservations: reservations as any,
          receipts: receipts as any,
          suppliers: suppliers as any,
          supplierItems: supplierItems as any,
          calendar: calendar as any,
          settings: { ...settings, lotSizing: params.lotSizing } as any,
        },
        isRtl,
      );
      setLastRun(result);
      const runNo = (runs[0]?.runNo ?? 0) + 1;
      await saveRun(
        {
          runNo,
          runAt: result.runAt,
          asOfDate: result.asOfDate,
          horizonDays: result.horizonDays,
          bucket: result.bucket,
          lotSizing: result.lotSizing,
          scope: result.scope,
          summary: result.summary,
        },
        user,
      );
    } finally {
      setRunning(false);
    }
  };

  /** The simple daily path: one sales order becomes one warehouse issue request plus a demand line. */
  const createIssueRequest = async (record: IssueRequestRecord) => {
    await saveIssueRequest(record, user);
    // One demand line per product on the order, all pointing at the same sales order number.
    const orderLines = orderLinesOf(record);
    for (const line of orderLines) {
      const demandLine: DemandLine = {
        id: `so_${record.id}_${line.lineNo}`,
        type: 'SalesOrder',
        segment: 'MTS',
        itemCode: line.productCode,
        itemName: line.productName,
        qty: line.qty,
        unit: line.unit,
        requiredDate: record.plan?.productionDate || record.requiredDate,
        priority: 'Normal',
        line: record.plan?.line,
        reference: record.salesOrderNo,
        customer: record.customer,
        status: 'open',
        source: record.source === 'sheet' ? 'sales_sheet' : 'app_sales_order',
        createdAt: record.createdAt,
        createdBy: record.createdBy,
      };
      await saveDemandLine(demandLine, user);
    }
  };

  const issueFromStock = async (args: {
    request: IssueRequestRecord;
    lineNo: number;
    qty: number;
  }): Promise<IssueResult> =>
    issueMaterial({ ...args, inventory, user });

  const tabs: { id: TabId; label: string; icon: any; count?: number }[] = [
    { id: 'dashboard', label: isRtl ? 'لوحة التحكم' : 'Dashboard', icon: LayoutDashboard },
    { id: 'sales', label: isRtl ? 'أمر بيع وصرف' : 'Sales order & issue', icon: ClipboardList },
    { id: 'issue', label: isRtl ? 'الصرف من المخزن' : 'Warehouse issue', icon: PackageCheck, count: issueRequests.filter((request) => request.status === 'open' || request.status === 'partial').length },
    { id: 'overview', label: isRtl ? 'نظرة عامة' : 'Overview', icon: CheckCircle2 },
    { id: 'materials', label: isRtl ? 'المواد' : 'Materials', icon: Package, count: stats.materials },
    { id: 'bom', label: isRtl ? 'قوائم المكونات' : 'BOM', icon: GitBranch, count: stats.boms },
    { id: 'demand', label: isRtl ? 'إدارة الطلب' : 'Demand', icon: CalendarClock, count: stats.demand },
    { id: 'suppliers', label: isRtl ? 'الموردين' : 'Suppliers', icon: Truck, count: stats.suppliers },
    { id: 'calendar', label: isRtl ? 'التقويم والإعدادات' : 'Calendar', icon: Boxes },
    { id: 'inputs', label: isRtl ? 'المخزون والحجوزات' : 'Stock & reservations', icon: Warehouse, count: inventory.length },
    { id: 'run', label: isRtl ? 'تشغيل MRP' : 'Run MRP', icon: PlayCircle },
    { id: 'requirements', label: isRtl ? 'احتياجات المواد' : 'Requirements', icon: ListChecks, count: lastRun?.summary.itemsWithShortage },
    { id: 'procurement', label: isRtl ? 'تخطيط المشتريات' : 'Procurement', icon: ShoppingCart, count: lastRun?.summary.purchaseOrders },
    { id: 'production', label: isRtl ? 'تخطيط الإنتاج' : 'Production', icon: Factory, count: lastRun?.summary.productionOrders },
    { id: 'transfers', label: isRtl ? 'التحويلات المخزنية' : 'Transfers', icon: ArrowRightLeft, count: lastRun?.summary.transferProposals },
    { id: 'subcontracting', label: isRtl ? 'التشغيل لدى الغير' : 'Subcontracting', icon: PackageOpen, count: lastRun?.summary.subcontractOrders },
    { id: 'simulation', label: isRtl ? 'المحاكاة' : 'Simulation', icon: FlaskConical },
    { id: 'reports', label: isRtl ? 'التقارير' : 'Reports', icon: FileSpreadsheet },
    { id: 'roles', label: isRtl ? 'الأدوار والصلاحيات' : 'Roles', icon: ShieldCheck },
    { id: 'exceptions', label: isRtl ? 'الاستثناءات' : 'Exceptions', icon: ShieldAlert, count: lastRun?.summary.exceptionCount },
  ];

  return (
    <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <Boxes className="text-emerald-600" size={20} />
            {isRtl ? 'تخطيط احتياجات المواد — MRP' : 'Material Requirements Planning — MRP'}
          </h1>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {isRtl
              ? 'المسار اليومي: أمر بيع ← طلب صرف ← صرف من المخزن. ومعاه التخطيط الكامل: البيانات الأساسية ومحرك التخطيط والمشتريات والإنتاج والتحويلات ولوحة المؤشرات والمحاكاة والتقارير وصلاحيات الأقسام.'
              : 'The daily path: sales order, issue request, warehouse issue. Plus the full planning set: master data, engine, procurement, production, transfers, dashboard, simulation, reports and departmental roles.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={canEdit ? 'emerald' : 'zinc'}>{canEdit ? (isRtl ? 'صلاحية تعديل' : 'Edit access') : isRtl ? 'عرض فقط' : 'Read only'}</Badge>
          <Badge tone="blue">{isRtl ? 'المراحل الأربع + المسار اليومي' : 'Four stages plus the daily path'}</Badge>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800/60 rounded-2xl">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer',
              tab === item.id ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 shadow-sm' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200',
            )}
          >
            <item.icon size={13} />
            {item.label}
            {typeof item.count === 'number' && item.count > 0 && <span className="text-[9px] px-1 rounded bg-zinc-200 dark:bg-zinc-700">{item.count}</span>}
          </button>
        ))}
      </div>

      {error && <Banner tone="error">{error}</Banner>}

      {tab === 'sales' && (
        <SalesOrderIssueView
          lang={lang}
          user={user}
          materials={materials}
          boms={boms}
          inventory={inventory}
          requests={issueRequests}
          canEdit={canEdit}
          productionLines={productionLinesOf(settings)}
          onCreate={createIssueRequest}
          onOpenRequest={(requestId) => {
            setIssueFocus(requestId);
            setTab('issue');
          }}
        />
      )}

      {tab === 'issue' && (
        <WarehouseIssueView
          lang={lang}
          user={user}
          requests={issueRequests}
          records={issueRecords}
          inventory={inventory}
          canIssue={canEdit}
          focusId={issueFocus}
          onIssue={issueFromStock}
        />
      )}

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label={isRtl ? 'مواد' : 'Materials'} value={String(stats.materials)} hint={`${stats.complete} ${isRtl ? 'مكتملة' : 'complete'}`} />
            <StatCard label={isRtl ? 'قوائم مكونات' : 'BOMs'} value={String(stats.boms)} hint={`${stats.activeBoms} ${isRtl ? 'معتمدة' : 'active'}`} tone="blue" />
            <StatCard label={isRtl ? 'سطور طلب' : 'Demand lines'} value={String(stats.demand)} tone="amber" />
            <StatCard label={isRtl ? 'موردين' : 'Suppliers'} value={String(stats.suppliers)} tone="emerald" />
          </div>

          <Card className="p-4">
            <SectionTitle title={isRtl ? 'ابدأ من هنا' : 'Start here'} subtitle={isRtl ? 'أربع خطوات بالترتيب. كل خطوة بتفتح اللي بعدها.' : 'Four steps in order. Each one unlocks the next.'} />
            <div className="space-y-2">
              {checklist.map((step, index) => (
                <div key={index} className="flex items-start gap-2 p-2.5 rounded-xl border border-zinc-100 dark:border-zinc-800">
                  {step.done ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" /> : <Circle size={16} className="text-zinc-300 shrink-0 mt-0.5" />}
                  <div>
                    <p className={cn('text-[11px] font-extrabold', step.done ? 'text-zinc-400 line-through' : 'text-zinc-800 dark:text-zinc-100')}>{step.title}</p>
                    <p className="text-[11px] text-zinc-500 leading-relaxed mt-0.5">{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <SectionTitle title={isRtl ? 'خطة المراحل' : 'Stage plan'} subtitle={isRtl ? 'اللي اتعمل واللي جاي، عشان تعرف إيه المتوقع في كل مرحلة.' : 'What is done and what comes next.'} />
            <div className="space-y-2 text-[11px]">
              <div className="flex items-start gap-2">
                <Badge tone="emerald">{isRtl ? 'المرحلة 1' : 'Stage 1'}</Badge>
                <span className="text-zinc-600 dark:text-zinc-300">
                  {isRtl
                    ? 'ماستر المواد، قوائم المكونات متعددة المستويات بالنسخ والتواريخ، إدارة الطلب من أوامر البيع وخطة الإنتاج و Excel، الموردين ومدد التوريد، تقويم التخطيط، ومحرك تفجير على السيرفر.'
                    : 'Material master, multi-level BOMs with versions and dates, demand from sales orders, production plan and Excel, suppliers with lead times, planning calendar, and a server-side explosion engine.'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Badge tone="emerald">{isRtl ? 'المرحلة 2' : 'Stage 2'}</Badge>
                <span className="text-zinc-600 dark:text-zinc-300">
                  {isRtl ? 'صافي الاحتياجات مع المخزون والحجوزات، التخطيط الزمني بالفترات، أوامر الشراء والإنتاج المقترحة، والاستثناءات.' : 'Net requirements with stock and reservations, time-phased planning, suggested purchase and production orders, and exceptions.'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Badge tone="emerald">{isRtl ? 'المرحلة 3' : 'Stage 3'}</Badge>
                <span className="text-zinc-600 dark:text-zinc-300">{isRtl ? 'تخطيط المشتريات والإنتاج والتشغيل لدى الغير والتحويلات بين المخازن.' : 'Procurement, production and subcontracting planning, and inter-warehouse transfers.'}</span>
              </div>
              <div className="flex items-start gap-2">
                <Badge tone="emerald">{isRtl ? 'المرحلة 4' : 'Stage 4'}</Badge>
                <span className="text-zinc-600 dark:text-zinc-300">{isRtl ? 'لوحة المؤشرات، المحاكاة، التقارير، قطع الغيار، وصلاحيات الأقسام.' : 'Simulation, dashboard, reports, spare parts and departmental roles.'}</span>
              </div>
              <div className="flex items-start gap-2">
                <Badge tone="blue">{isRtl ? 'المسار اليومي' : 'Daily path'}</Badge>
                <span className="text-zinc-600 dark:text-zinc-300">
                  {isRtl
                    ? 'أمر بيع بكود المنتج والكمية ← طلب صرف بالمواد المطلوبة ← صرف من المخزن مادة مادة. مسار قصير لوحده، مش محتاج تشغيل MRP.'
                    : 'A sales order with the product code and quantity becomes a material issue request, and the warehouse issues material by material. A short path on its own, no MRP run needed.'}
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-3">
            <div className="flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <Info size={14} className="text-blue-500 shrink-0 mt-0.5" />
              <div>
                {isRtl
                  ? 'الوحدة دي بتقرأ من بياناتك الحقيقية بس — مفيش أي بيانات تجريبية، ومفيش أي تغيير في شاشات المخزون أو المشتريات أو التشغيل. الحسابات اللي بتفرق (تفجير المكونات وأيام العمل) بتتم على السيرفر في /api/mrp-plan، والمتصفح بيعرض النتيجة بس. الصرف من المخزن بيتحقق من الرصيد جوه معاملة واحدة على قاعدة البيانات، فالرصيد مش بينزل تحت الصفر حتى لو اتنين صرفوا في نفس اللحظة.'
                  : 'This module reads only your real data — no sample data, and nothing in the stock, purchasing or processing screens is changed. The calculations that matter (BOM explosion and working days) run on the server at /api/mrp-plan; the browser only displays the result.'}
              </div>
            </div>
          </Card>

          {stats.materials === 0 && (
            <Banner tone="warning">
              <span className="flex items-center gap-1.5">
                <AlertTriangle size={12} />
                {isRtl ? 'ماستر المواد لسه فاضي. ابدأ من تاب «المواد» واضغط «توليد سجلات للأصناف الحالية».' : 'The material master is still empty. Open the Materials tab and press “Seed from existing items”.'}
              </span>
            </Banner>
          )}
        </div>
      )}

      {tab === 'materials' && (
        <MaterialMasterView
          lang={lang}
          materials={materials}
          suppliers={suppliers}
          canEdit={canEdit}
          onSave={async (material) => {
            await saveMaterial(material, user);
          }}
          onRemoveAttributes={async (code) => {
            await removeMaterialAttributes(code);
          }}
          onSeed={async () => seedMissingMaterials(materials, user)}
        />
      )}

      {tab === 'bom' && (
        <BomView
          lang={lang}
          materials={materials}
          boms={boms}
          canEdit={canEdit}
          onSave={async (bom) => {
            await saveBom(bom, user);
          }}
          onDelete={async (id) => {
            await deleteBom(id);
          }}
        />
      )}

      {tab === 'demand' && (
        <DemandView
          lang={lang}
          materials={materials}
          demand={demand}
          canEdit={canEdit}
          onSave={async (line) => {
            await saveDemandLine(line, user);
          }}
          onSaveMany={async (lines) => {
            await saveDemandLines(lines, user);
          }}
          onDelete={async (id) => {
            await deleteDemandLine(id);
          }}
        />
      )}

      {tab === 'suppliers' && (
        <SuppliersView
          lang={lang}
          suppliers={suppliers}
          supplierItems={supplierItems}
          materials={materials}
          canEdit={canEdit}
          onSaveSupplier={async (supplier) => {
            await saveSupplier(supplier, user);
          }}
          onDeleteSupplier={async (id) => {
            await deleteSupplier(id);
          }}
          onSaveSupplierItem={async (row) => {
            await saveSupplierItem(row);
          }}
          onDeleteSupplierItem={async (id) => {
            await deleteSupplierItem(id);
          }}
        />
      )}

      {tab === 'inputs' && (
        <InventoryView
          lang={lang}
          materials={materials}
          inventory={inventory}
          reservations={reservations}
          receipts={receipts}
          canEdit={canEdit}
          onSaveInventory={async (row) => {
            await saveInventoryRow(row, user);
          }}
          onDeleteInventory={async (id) => {
            await deleteInventoryRow(id);
          }}
          onImportInventory={async (rows) => {
            await saveInventoryRows(rows, user);
          }}
          onSaveReservation={async (row) => {
            await saveReservation(row, user);
          }}
          onDeleteReservation={async (id) => {
            await deleteReservation(id);
          }}
          onSaveReceipt={async (row) => {
            await saveReceipt(row, user);
          }}
          onDeleteReceipt={async (id) => {
            await deleteReceipt(id);
          }}
        />
      )}

      {tab === 'run' && (
        <RunMrpView
          lang={lang}
          materials={materials}
          runs={runs}
          lastRun={lastRun}
          previousRun={previousRun}
          canEdit={canEdit}
          running={running}
          onRun={runMrp}
        />
      )}

      {tab === 'dashboard' && (
        <DashboardView
          lang={lang}
          plan={lastRun}
          materials={materials}
          inventory={inventory}
          suppliers={suppliers}
          demand={demand}
          purchaseOrders={existingOrders}
          requisitions={requisitions}
          workOrders={workOrders}
          transfers={transfers}
          subcontractOrders={subcontractOrders}
        />
      )}

      {tab === 'simulation' && (
        <SimulationView
          lang={lang}
          plan={lastRun}
          user={user}
          simulations={simulations}
          data={{ materials, boms, demand, inventory, reservations, receipts, suppliers, supplierItems, calendar, settings }}
        />
      )}

      {tab === 'reports' && (
        <ReportsView
          lang={lang}
          plan={lastRun}
          materials={materials}
          purchaseOrders={existingOrders}
          receipts={receipts}
          requisitions={requisitions}
          subcontractOrders={subcontractOrders}
        />
      )}

      {tab === 'roles' && (
        <ApprovalRulesView
          lang={lang}
          user={user}
          rules={approvalRules}
          canEdit={roles.includes('Admin')}
          onSave={async (value) => {
            const saved = await saveApprovalRules(value, user);
            setApprovalRules(saved);
          }}
        />
      )}

      {tab === 'requirements' && <RequirementsView lang={lang} plan={lastRun} />}
      {tab === 'procurement' && (
        <ProcurementView lang={lang} plan={lastRun} user={user} records={requisitions} rules={approvalRules} />
      )}
      {tab === 'production' && (
        <ProductionView lang={lang} plan={lastRun} user={user} records={workOrders} rules={approvalRules} />
      )}
      {tab === 'transfers' && (
        <TransfersView lang={lang} plan={lastRun} user={user} records={transfers} rules={approvalRules} />
      )}
      {tab === 'subcontracting' && (
        <SubcontractingView lang={lang} plan={lastRun} user={user} records={subcontractOrders} rules={approvalRules} />
      )}
      {tab === 'exceptions' && <ExceptionsView lang={lang} plan={lastRun} />}

      {tab === 'calendar' && (
        <CalendarSettingsView
          lang={lang}
          calendar={calendar}
          settings={settings}
          canEdit={canEdit}
          onSaveCalendar={async (value) => {
            await saveCalendar(value, user);
            setCalendar(value);
          }}
          onSaveSettings={async (value) => {
            await saveSettings(value, user);
            setSettings(value);
          }}
        />
      )}
    </div>
  );
}
