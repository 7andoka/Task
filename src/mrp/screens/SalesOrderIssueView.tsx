import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Calculator, ClipboardList, FileSpreadsheet, PackagePlus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Field,
  NumberInput,
  SectionTitle,
  Select,
  StatCard,
  Table,
  Td,
  TextInput,
  Th,
} from '../ui';
import {
  BomHeader,
  InventoryRecord,
  IssueOrderLine,
  IssueRequestLine,
  IssueRequestRecord,
  MaterialRecord,
  ProductionPlan,
  ShiftCode,
} from '../types';
import { PRODUCTION_SHIFTS } from '../constants';
import { issueText, requirementsOnServer } from '../engineClient';
import { SalesOrderCandidate, fetchSalesOrderCandidates } from '../dataService';
import {
  formatQty,
  linesFromRequirements,
  nextRequestNo,
  orderLinesOf,
  planLabel,
  requestProgress,
  requestStatusOf,
  statusLabel,
  statusTone,
  stockFor,
} from '../issueFlow';

interface Props {
  lang: Language;
  user: UserProfile;
  materials: MaterialRecord[];
  boms: BomHeader[];
  inventory: InventoryRecord[];
  requests: IssueRequestRecord[];
  canEdit: boolean;
  onCreate: (record: IssueRequestRecord) => Promise<void>;
  onOpenRequest: (requestId: string) => void;
  /** The lines planning picks from, as edited in the settings. */
  productionLines: string[];
  /** Optional prefill so an order can be opened with its lines already filled in. */
  initialOrder?: {
    lines: { productCode: string; qty: number }[];
    customer?: string;
    requiredDate?: string;
    plan?: ProductionPlan;
  };
}

interface DraftLine {
  key: string;
  productCode: string;
  qty: number;
}

interface Preview {
  signature: string;
  lines: IssueRequestLine[];
  skipped: string[];
  orderLines: IssueOrderLine[];
  /** Anything the server flagged while exploding the order, so a line cannot drop out silently. */
  issues: { itemCode: string; code: string; severity: string }[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** The sheet writes dates as text, so keep a readable one when it parses and fall back to today. */
const isoFromText = (value: string): string => {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parts = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (parts) {
    const [, day, month, year] = parts;
    const fullYear = year.length === 2 ? `20${year}` : year;
    return `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  return todayIso();
};

let lineCounter = 0;
const newDraftLine = (productCode = '', qty = 0): DraftLine => {
  lineCounter += 1;
  return { key: `line_${lineCounter}`, productCode, qty };
};

export default function SalesOrderIssueView({
  lang,
  user,
  materials,
  boms,
  inventory,
  requests,
  canEdit,
  onCreate,
  onOpenRequest,
  productionLines,
  initialOrder,
}: Props) {
  const isRtl = lang === 'ar';
  const [draftLines, setDraftLines] = useState<DraftLine[]>(() =>
    initialOrder && initialOrder.lines.length > 0
      ? initialOrder.lines.map((line) => newDraftLine(line.productCode, line.qty))
      : [newDraftLine()],
  );
  const [customer, setCustomer] = useState(initialOrder?.customer || '');
  const [requiredDate, setRequiredDate] = useState(initialOrder?.requiredDate || todayIso());
  const [salesOrderNo, setSalesOrderNo] = useState('');
  const [productionDate, setProductionDate] = useState(initialOrder?.plan?.productionDate || '');
  const [productionLine, setProductionLine] = useState(initialOrder?.plan?.line || '');
  const [shift, setShift] = useState<ShiftCode | ''>(initialOrder?.plan?.shift || '');
  const [notes, setNotes] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetRows, setSheetRows] = useState<SalesOrderCandidate[] | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetBusy, setSheetBusy] = useState('');

  /** Finished products that have an active BOM: the only codes that can be exploded. */
  const products = useMemo(() => {
    const seen = new Set<string>();
    const list: { code: string; name: string; unit: string }[] = [];
    boms
      .filter((bom) => bom.status === 'active')
      .forEach((bom) => {
        const code = String(bom.productCode || '').trim();
        if (!code || seen.has(code)) return;
        seen.add(code);
        const material = materials.find((entry) => entry.code === code);
        list.push({
          code,
          name: material?.name || bom.productName || '',
          unit: bom.baseOutputUnit || material?.baseUnit || '',
        });
      });
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [boms, materials]);

  const unitOf = (code: string) => products.find((product) => product.code === code)?.unit || '';

  /** Lines the order will actually send: a product chosen and a quantity above zero. */
  const validLines = useMemo(
    () => draftLines.filter((line) => line.productCode && line.qty > 0),
    [draftLines],
  );
  const signature = useMemo(
    () => JSON.stringify(validLines.map((line) => [line.productCode, line.qty])),
    [validLines],
  );
  const totalQty = validLines.reduce((sum, line) => sum + line.qty, 0);
  const duplicateCodes = useMemo(() => {
    const counts = new Map<string, number>();
    validLines.forEach((line) => counts.set(line.productCode, (counts.get(line.productCode) || 0) + 1));
    return Array.from(counts.entries()).filter(([, count]) => count > 1).map(([code]) => code);
  }, [validLines]);

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setDraftLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    setPreview(null);
  };

  const addLine = () => {
    setDraftLines((current) => [...current, newDraftLine()]);
    setPreview(null);
  };

  const removeLine = (key: string) => {
    setDraftLines((current) => (current.length === 1 ? current : current.filter((line) => line.key !== key)));
    setPreview(null);
  };

  const calculate = async (lines: DraftLine[]): Promise<Preview | null> => {
    const usable = lines.filter((line) => line.productCode && line.qty > 0);
    if (usable.length === 0) {
      toast.error(isRtl ? 'ضيف سطر واحد على الأقل بكود منتج وكمية' : 'Add at least one line with a product code and a quantity');
      return null;
    }
    setCalculating(true);
    try {
      const demandLines = usable.map((line, index) => ({
        id: `so_line_${index + 1}`,
        type: 'SalesOrder',
        segment: 'MTS',
        itemCode: line.productCode,
        itemName: products.find((product) => product.code === line.productCode)?.name || '',
        qty: line.qty,
        unit: unitOf(line.productCode),
        requiredDate: requiredDate || todayIso(),
        reference: salesOrderNo.trim(),
        status: 'open',
      }));
      const result = await requirementsOnServer({ items: materials, boms, demandLines }, isRtl);
      const { lines: materialLines, skipped, orderLines } = linesFromRequirements(result, unitOf);
      const errors = (result.exceptions || []).filter((issue) => issue.severity === 'error');
      if (materialLines.length === 0) {
        toast.error(
          errors.length
            ? errors.map((issue) => `${issue.itemCode}: ${issueText(issue.code, isRtl)}`).join(' | ')
            : isRtl
              ? 'مفيش مواد اتطلعت. اتأكد إن الأصناف اللي اخترتها لها قوائم مكونات معتمدة فيها سطور.'
              : 'No materials came back. Check that the chosen products have active BOMs with lines.',
        );
        return null;
      }
      const payload: Preview = {
        signature: JSON.stringify(usable.map((line) => [line.productCode, line.qty])),
        lines: materialLines,
        skipped,
        orderLines,
        issues: (result.exceptions || []).map((issue) => ({
          itemCode: issue.itemCode,
          code: issue.code,
          severity: issue.severity,
        })),
      };
      if (payload.issues.length > 0) {
        toast.warning(
          isRtl
            ? `فيه ${payload.issues.length} ملاحظة من المحرك على الأمر (زي صنف من غير قائمة مكونات). شوفها تحت جدول المواد قبل ما تنشئ الطلب.`
            : `The engine flagged ${payload.issues.length} issue(s) on this order (for example a product without a BOM). Check them under the material table before creating the request.`,
        );
      }
      setPreview(payload);
      return payload;
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر حساب المواد' : 'Could not calculate the materials'));
      return null;
    } finally {
      setCalculating(false);
    }
  };

  const createRequest = async (source: 'app' | 'sheet', from?: SalesOrderCandidate) => {
    if (!canEdit) {
      toast.error(isRtl ? 'معندكش صلاحية إنشاء طلب' : 'You do not have permission to create a request');
      return;
    }

    const lines: DraftLine[] = from
      ? [{ key: 'sheet', productCode: from.itemCode, qty: from.qtyKg }]
      : validLines;
    if (lines.length === 0) {
      toast.error(isRtl ? 'ضيف سطر واحد على الأقل بكود منتج وكمية' : 'Add at least one line with a product code and a quantity');
      return;
    }

    const plan: ProductionPlan | null =
      productionDate && productionLine && shift
        ? { productionDate, line: productionLine, shift: shift as ShiftCode }
        : null;
    if (!plan) {
      const missing = [
        !productionDate ? (isRtl ? 'يوم الإنتاج' : 'production day') : '',
        !productionLine ? (isRtl ? 'خط الإنتاج' : 'production line') : '',
        !shift ? (isRtl ? 'الوردية' : 'shift') : '',
      ]
        .filter(Boolean)
        .join(isRtl ? '، ' : ', ');
      toast.error(
        isRtl
          ? `التخطيط ناقص: ${missing}. حدد اليوم والخط والوردية قبل إنشاء طلب الصرف عشان المخزن يعرف يشغّل إمتى وعلى أنهي خط.`
          : `Planning is incomplete: ${missing}. Set the day, line and shift before creating the request so the warehouse knows which run it feeds.`,
      );
      return;
    }

    const reusable = preview && preview.signature === JSON.stringify(lines.map((line) => [line.productCode, line.qty])) ? preview : null;
    const result = reusable || (await calculate(lines));
    if (!result) return;

    setCreating(true);
    if (from) setSheetBusy(from.id);
    try {
      const requestNo = nextRequestNo(requests);
      const orderLines = result.orderLines.map((line, index) => ({
        ...line,
        lineNo: index + 1,
        unit: line.unit || unitOf(line.productCode),
        productName: line.productName || products.find((product) => product.code === line.productCode)?.name || line.productCode,
      }));
      const first = orderLines[0];
      const record: IssueRequestRecord = {
        id: `ir_${Date.now().toString(36)}`,
        requestNo,
        salesOrderNo: (from ? from.salesOrder : salesOrderNo).trim() || requestNo.replace('IR-', 'SO-'),
        customer: (from ? from.customer : customer).trim(),
        productCode: first?.productCode || '',
        productName: orderLines.length > 1 ? `${first?.productName || first?.productCode} + ${orderLines.length - 1}` : first?.productName,
        qty: orderLines.reduce((sum, line) => sum + line.qty, 0),
        unit: orderLines.length === 1 ? first?.unit || '' : '',
        requiredDate: (from ? isoFromText(from.date) : requiredDate) || todayIso(),
        source,
        bomId: first?.bomId,
        status: requestStatusOf(result.lines),
        orderLines,
        plan,
        lines: result.lines,
        createdAt: new Date().toISOString(),
        createdBy: user?.displayName || user?.username || '',
        notes: from ? '' : notes.trim(),
      };
      await onCreate(record);
      toast.success(
        isRtl
          ? `تم إنشاء طلب الصرف ${requestNo}: ${orderLines.length} صنف و${result.lines.length} مادة مجمّعة. رِح لشاشة المخزن عشان تصرف.`
          : `Issue request ${requestNo} created: ${orderLines.length} products and ${result.lines.length} combined materials. Open the warehouse screen to issue.`,
      );
      setDraftLines([newDraftLine()]);
      setCustomer('');
      setSalesOrderNo('');
      setProductionDate('');
      setProductionLine('');
      setShift('');
      setNotes('');
      setPreview(null);
      if (from) setSheetRows((rows) => (rows ? rows.filter((row) => row.id !== from.id) : rows));
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر حفظ طلب الصرف' : 'Could not save the issue request'));
    } finally {
      setCreating(false);
      setSheetBusy('');
    }
  };

  const loadSheet = async () => {
    setSheetOpen(true);
    if (sheetRows) return;
    setSheetLoading(true);
    try {
      const rows = await fetchSalesOrderCandidates();
      const takenOrders = new Set(requests.map((request) => String(request.salesOrderNo || '').trim()).filter(Boolean));
      setSheetRows(rows.filter((row) => row.isOpen && !takenOrders.has(String(row.salesOrder || '').trim())));
      if (rows.length === 0) {
        toast.error(isRtl ? 'الشيت رجع فاضي' : 'The sheet returned no rows');
      }
    } catch (error: any) {
      console.error(error);
      toast.error(
        isRtl
          ? 'تعذر قراءة شيت أوامر البيع. اتأكد إن الرابط منشور للعامة من إعدادات شاشة أوامر البيع.'
          : 'Could not read the sales sheet. Make sure the link is published from the Sales Orders settings.',
      );
    } finally {
      setSheetLoading(false);
    }
  };

  const previewShort = preview ? preview.lines.filter((line) => stockFor(inventory, line.materialCode) < line.requiredQty) : [];
  const plannedFor: ProductionPlan | null =
    productionDate && productionLine && shift ? { productionDate, line: productionLine, shift: shift as ShiftCode } : null;
  const recent = requests.slice(0, 8);

  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !initialOrder || initialOrder.lines.length === 0) return;
    autoRan.current = true;
    calculate(draftLines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrder]);

  return (
    <div className="space-y-4">
      <Banner tone="info">
        {isRtl
          ? 'المسار اليومي: أمر بيع (أكتر من صنف لو حبيت) ← التخطيط (يوم وخط ووردية) ← مواد مجمّعة في طلب صرف واحد ← صرف من المخزن. مش محتاج تشغيل MRP.'
          : 'The daily path: a sales order (as many products as needed), then planning (day, line, shift), one combined material list, then the warehouse issue. No MRP run needed.'}
      </Banner>

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'أمر بيع جديد' : 'New sales order'}
          subtitle={
            isRtl
              ? 'ضيف سطر لكل صنف وحدد كميته. المواد بتتجمّع كلها في طلب صرف واحد للمخزن.'
              : 'Add one line per product with its quantity. All materials are combined into a single warehouse issue request.'
          }
        />

        <Table className="[&>table]:min-w-[720px] mt-3">
          <thead>
            <tr>
              <Th>#</Th>
              <Th>{isRtl ? 'كود المنتج' : 'Product code'}</Th>
              <Th>{isRtl ? 'الكمية' : 'Quantity'}</Th>
              <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {draftLines.map((line, index) => (
              <tr key={line.key}>
                <Td>{index + 1}</Td>
                <Td>
                  <Select
                    value={line.productCode}
                    onChange={(value) => updateLine(line.key, { productCode: value })}
                    placeholder={isRtl ? 'اختار المنتج' : 'Select the product'}
                    options={products.map((product) => ({
                      value: product.code,
                      label: `${product.code}${product.name ? ` — ${product.name}` : ''}`,
                    }))}
                  />
                </Td>
                <Td>
                  <div className="w-32">
                    <NumberInput value={line.qty} onChange={(value) => updateLine(line.key, { qty: value })} min={0} step={1} />
                  </div>
                </Td>
                <Td className="text-[11px] text-zinc-500">{unitOf(line.productCode) || '—'}</Td>
                <Td>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeLine(line.key)}
                    disabled={draftLines.length === 1}
                    title={isRtl ? 'احذف السطر' : 'Remove line'}
                  >
                    <Trash2 size={13} />
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>

        <div className="flex flex-wrap items-center gap-2 mt-2">
          <Button size="sm" variant="outline" onClick={addLine}>
            <Plus size={13} /> {isRtl ? 'أضف سطر' : 'Add line'}
          </Button>
          <span className="text-[10px] text-zinc-500">
            {isRtl
              ? `${validLines.length} أصناف · إجمالي ${formatQty(totalQty)}`
              : `${validLines.length} products · ${formatQty(totalQty)} total`}
          </span>
          {duplicateCodes.length > 0 && (
            <Badge tone="amber">
              {isRtl ? `نفس الصنف متكرر: ${duplicateCodes.join('، ')}` : `Repeated product: ${duplicateCodes.join(', ')}`}
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
          <Field label={isRtl ? 'العميل' : 'Customer'}>
            <TextInput value={customer} onChange={setCustomer} placeholder={isRtl ? 'اسم العميل' : 'Customer name'} />
          </Field>

          <Field label={isRtl ? 'تاريخ التسليم المطلوب' : 'Required date'}>
            <TextInput value={requiredDate} onChange={setRequiredDate} type="date" />
          </Field>

          <Field label={isRtl ? 'رقم أمر البيع' : 'Sales order number'} hint={isRtl ? 'اختياري، بيتولد تلقائي لو سيبته فاضي' : 'Optional, generated when left empty'}>
            <TextInput value={salesOrderNo} onChange={setSalesOrderNo} placeholder="SO-..." />
          </Field>

          <Field label={isRtl ? 'ملاحظة' : 'Note'}>
            <TextInput value={notes} onChange={setNotes} placeholder={isRtl ? 'أي تفاصيل للمخزن (اختياري)' : 'Anything the warehouse should know (optional)'} />
          </Field>
        </div>

        <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-700 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
              {isRtl ? 'التخطيط: يشغّل إمتى وعلى أنهي خط ووردية' : 'Planning: which day, line and shift it runs'}
            </span>
            {plannedFor ? (
              <Badge tone="emerald">{planLabel(plannedFor, isRtl)}</Badge>
            ) : (
              <Badge tone="amber">{isRtl ? 'مستني التخطيط' : 'Waiting on planning'}</Badge>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
            <Field label={isRtl ? 'يوم الإنتاج' : 'Production day'}>
              <TextInput value={productionDate} onChange={setProductionDate} type="date" />
            </Field>
            <Field label={isRtl ? 'خط الإنتاج' : 'Production line'}>
              <Select
                value={productionLine}
                onChange={setProductionLine}
                placeholder={isRtl ? 'اختار الخط' : 'Select the line'}
                options={productionLines.map((line) => ({ value: line, label: line }))}
              />
            </Field>
            <Field label={isRtl ? 'الوردية' : 'Shift'}>
              <Select
                value={shift}
                onChange={(value) => setShift(value as ShiftCode)}
                placeholder={isRtl ? 'اختار الوردية' : 'Select the shift'}
                options={PRODUCTION_SHIFTS.map((entry) => ({ value: entry.value, label: isRtl ? entry.ar : entry.en }))}
              />
            </Field>
          </div>
          <p className="text-[10px] text-zinc-500 mt-1.5">
            {isRtl
              ? 'التلاتة بيتحفظوا مع طلب الصرف، فالمخزن بيشوف الطلب بيتغذي على أنهي تشغيل. لو الخط مش في القائمة، ضيفه من شاشة التقويم والإعدادات.'
              : 'All three are saved on the issue request so the warehouse sees which run it feeds. If the line is missing, add it in Calendar & settings.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Button onClick={() => calculate(draftLines)} disabled={calculating || creating || validLines.length === 0} variant="outline">
            <Calculator size={14} /> {calculating ? (isRtl ? 'جاري الحساب...' : 'Calculating...') : isRtl ? 'احسب المواد المطلوبة' : 'Calculate materials'}
          </Button>
          <Button onClick={() => createRequest('app')} disabled={creating || calculating || !canEdit || validLines.length === 0}>
            <PackagePlus size={14} /> {creating ? (isRtl ? 'جاري الإنشاء...' : 'Creating...') : isRtl ? 'أنشئ طلب صرف للمخزن' : 'Create the warehouse issue request'}
          </Button>
          <Button onClick={loadSheet} variant="ghost">
            <FileSpreadsheet size={14} /> {isRtl ? 'أو استورد من شيت المبيعات' : 'Or import from the sales sheet'}
          </Button>
        </div>
        {!canEdit && (
          <p className="text-[10px] text-amber-600 mt-2">
            {isRtl ? 'معندكش صلاحية إنشاء طلبات. تقدر تحسب المواد وتشوفها بس.' : 'You cannot create requests. You can calculate and view the materials only.'}
          </p>
        )}
      </Card>

      {preview && (
        <Card className="p-4">
          <SectionTitle
            title={isRtl ? 'المواد المطلوبة مجمّعة من كل الأصناف' : 'Materials combined across every product line'}
            subtitle={
              isRtl
                ? 'محسوبة على السيرفر من قوائم المكونات المعتمدة، وكل مادة مجموع كل الأصناف اللي بتستهلكها.'
                : 'Calculated on the server from the active BOMs; each material is the sum of every product line that uses it.'
            }
          />

          <div className="flex flex-wrap gap-1.5 my-3">
            {preview.orderLines.map((line) => (
              <span key={line.lineNo} className="text-[10px] px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-200">
                <span className="font-mono">{line.productCode}</span> · {formatQty(line.qty)} {line.unit}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
            <StatCard label={isRtl ? 'أصناف في الأمر' : 'Products'} value={String(preview.orderLines.length)} />
            <StatCard label={isRtl ? 'مواد مطلوبة' : 'Materials'} value={String(preview.lines.length)} />
            <StatCard label={isRtl ? 'مواد ناقصة' : 'Short materials'} value={String(previewShort.length)} tone={previewShort.length ? 'red' : 'emerald'} />
            <StatCard label={isRtl ? 'مواد متاحة بالمخزن' : 'Fully in stock'} value={String(preview.lines.length - previewShort.length)} tone="blue" />
          </div>

          <Table className="[&>table]:min-w-[880px]">
            <thead>
              <tr>
                <Th>#</Th>
                <Th>{isRtl ? 'كود المادة' : 'Material code'}</Th>
                <Th>{isRtl ? 'الوصف' : 'Description'}</Th>
                <Th>{isRtl ? 'الوحدة' : 'Unit'}</Th>
                <Th>{isRtl ? 'المطلوب' : 'Required'}</Th>
                <Th>{isRtl ? 'المتاح بالمخزن' : 'In stock'}</Th>
                <Th>{isRtl ? 'الموقف' : 'Stock'}</Th>
              </tr>
            </thead>
            <tbody>
              {preview.lines.map((line) => {
                const stock = stockFor(inventory, line.materialCode);
                const short = stock < line.requiredQty;
                return (
                  <tr key={line.lineNo}>
                    <Td>{line.lineNo}</Td>
                    <Td className="font-mono text-[11px]">{line.materialCode}</Td>
                    <Td>
                      {line.materialName}
                      {line.contributions && line.contributions.length > 1 && (
                        <div className="text-[9px] text-zinc-500 mt-0.5">
                          {isRtl ? 'من: ' : 'From: '}
                          {line.contributions.map((part) => `${part.productCode} (${formatQty(part.qty)})`).join(' + ')}
                        </div>
                      )}
                    </Td>
                    <Td>{line.unit}</Td>
                    <Td className="font-bold">{formatQty(line.requiredQty)}</Td>
                    <Td>{formatQty(stock)}</Td>
                    <Td>
                      <Badge tone={short ? 'red' : 'emerald'}>
                        {short ? (isRtl ? 'ناقص' : 'Short') : isRtl ? 'متاح' : 'Available'}
                      </Badge>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {preview.issues.length > 0 && (
            <div className="mt-3">
              <Banner tone="warning">
                <span className="block font-bold mb-1">
                  {isRtl ? 'ملاحظات المحرك على الأمر' : 'What the engine flagged'}
                </span>
                {preview.issues.map((issue, index) => (
                  <span key={`${issue.itemCode}_${issue.code}_${index}`} className="block text-[10px]">
                    <span className="font-mono">{issue.itemCode || '—'}</span>: {issueText(issue.code, isRtl)}
                  </span>
                ))}
              </Banner>
            </div>
          )}
          {preview.skipped.length > 0 && (
            <p className="text-[10px] text-zinc-500 mt-2">
              {isRtl
                ? `مواد بتتصنع داخلياً أو عند الغير وموادها الخام ظاهرة فوق، فمش بتتصرف من المخزن: ${preview.skipped.join('، ')}`
                : `Made in-house or at a subcontractor, so their own raw materials appear above and they are not issued: ${preview.skipped.join(', ')}`}
            </p>
          )}
        </Card>
      )}

      {sheetOpen && (
        <Card className="p-4">
          <SectionTitle
            title={isRtl ? 'أوامر البيع من الشيت' : 'Sales orders from the sheet'}
            subtitle={isRtl ? 'لو لسه فيه أوامر بتتكتب في الشيت، تنشئ منها طلب صرف بضغطة (سطر واحد لكل أمر). المسار الأساسي هو الفورم فوق.' : 'If some orders are still written in the sheet, turn one into an issue request in one click (one product per order). The form above is the main path.'}
            action={
              <Button size="sm" variant="ghost" onClick={() => { setSheetRows(null); loadSheet(); }} disabled={sheetLoading}>
                <RefreshCw size={13} /> {isRtl ? 'تحديث' : 'Refresh'}
              </Button>
            }
          />
          {sheetLoading && <p className="text-[11px] text-zinc-500 mt-2">{isRtl ? 'جاري قراءة الشيت...' : 'Reading the sheet...'}</p>}
          {!sheetLoading && sheetRows && sheetRows.length === 0 && (
            <p className="text-[11px] text-zinc-500 mt-2">{isRtl ? 'مفيش أوامر مفتوحة في الشيت مش متعملها طلب صرف.' : 'No open sheet orders without an issue request.'}</p>
          )}
          {!sheetLoading && sheetRows && sheetRows.length > 0 && (
            <Table className="[&>table]:min-w-[820px] mt-3">
              <thead>
                <tr>
                  <Th>{isRtl ? 'أمر البيع' : 'Sales order'}</Th>
                  <Th>{isRtl ? 'العميل' : 'Customer'}</Th>
                  <Th>{isRtl ? 'الصنف' : 'Item'}</Th>
                  <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                  <Th>{isRtl ? 'التاريخ' : 'Date'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {sheetRows.slice(0, 25).map((row) => (
                  <tr key={row.id}>
                    <Td className="font-mono text-[11px]">{row.salesOrder || '—'}</Td>
                    <Td>{row.customer || '—'}</Td>
                    <Td>
                      <span className="font-mono text-[11px]">{row.itemCode}</span>
                      {row.itemName ? ` — ${row.itemName}` : ''}
                    </Td>
                    <Td>{formatQty(row.qtyKg)} {row.unit}</Td>
                    <Td>{row.date || '—'}</Td>
                    <Td>
                      <Button size="sm" variant="outline" onClick={() => createRequest('sheet', row)} disabled={!canEdit || creating || sheetBusy === row.id}>
                        <PackagePlus size={12} /> {isRtl ? 'طلب صرف' : 'Issue request'}
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'أحدث طلبات الصرف' : 'Latest issue requests'}
          subtitle={isRtl ? 'آخر 8 طلبات. اضغط «شاشة المخزن» عشان تصرف منها.' : 'The last 8 requests. Use “Warehouse” to issue against one.'}
        />
        {recent.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={18} />}
            title={isRtl ? 'مفيش طلبات صرف بعد' : 'No issue requests yet'}
            hint={isRtl ? 'اعمل أول أمر بيع من الفورم فوق، وطلب الصرف بيتعمل معاه.' : 'Create the first sales order above and its issue request is created with it.'}
          />
        ) : (
          <Table className="[&>table]:min-w-[1080px]">
            <thead>
              <tr>
                <Th>{isRtl ? 'رقم الطلب' : 'Request'}</Th>
                <Th>{isRtl ? 'أمر البيع' : 'Sales order'}</Th>
                <Th>{isRtl ? 'الأصناف' : 'Products'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'العميل' : 'Customer'}</Th>
                <Th>{isRtl ? 'التسليم' : 'Due'}</Th>
                <Th>{isRtl ? 'التخطيط' : 'Planned'}</Th>
                <Th>{isRtl ? 'التقدم' : 'Progress'}</Th>
                <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {recent.map((request) => {
                const progress = requestProgress(request.lines || []);
                const lines = orderLinesOf(request);
                return (
                  <tr key={request.id}>
                    <Td className="font-mono text-[11px]">{request.requestNo}</Td>
                    <Td className="font-mono text-[11px]">{request.salesOrderNo || '—'}</Td>
                    <Td>
                      {lines.length === 1 ? (
                        <>
                          <span className="font-mono text-[11px]">{lines[0].productCode}</span>
                          {lines[0].productName ? ` — ${lines[0].productName}` : ''}
                        </>
                      ) : (
                        <span className="text-[11px]">
                          <span className="font-mono">{lines[0].productCode}</span>
                          {` + ${lines.length - 1} ${isRtl ? 'صنف' : 'more'}`}
                        </span>
                      )}
                    </Td>
                    <Td>{formatQty(request.qty)} {request.unit}</Td>
                    <Td>{request.customer || '—'}</Td>
                    <Td>{request.requiredDate || '—'}</Td>
                    <Td className="text-[11px]">
                      {request.plan ? (
                        <span>{planLabel(request.plan, isRtl)}</span>
                      ) : (
                        <span className="text-zinc-400">{isRtl ? 'غير مخطّط' : 'Not planned'}</span>
                      )}
                    </Td>
                    <Td>
                      <span className="text-[11px] font-bold">{progress.done}/{progress.total}</span>
                      <div className="h-1.5 w-24 bg-zinc-200 dark:bg-zinc-700 rounded-full mt-1">
                        <div className="h-1.5 bg-emerald-600 rounded-full" style={{ width: `${progress.percent}%` }} />
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={statusTone(request.status)}>{statusLabel(request.status, isRtl)}</Badge>
                    </Td>
                    <Td>
                      <Button size="sm" variant="outline" onClick={() => onOpenRequest(request.id)}>
                        <ArrowLeft size={12} /> {isRtl ? 'شاشة المخزن' : 'Warehouse'}
                      </Button>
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
