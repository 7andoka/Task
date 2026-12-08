import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Calculator, ClipboardList, FileSpreadsheet, PackagePlus, RefreshCw } from 'lucide-react';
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
  IssueRequestLine,
  IssueRequestRecord,
  MaterialRecord,
} from '../types';
import { explodeOnServer, issueText } from '../engineClient';
import { SalesOrderCandidate, fetchSalesOrderCandidates } from '../dataService';
import {
  formatQty,
  linesFromExplosion,
  nextRequestNo,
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
  /** Optional prefill so a sales order can be opened with the product and quantity already filled in. */
  initialOrder?: { productCode: string; qty: number; customer?: string; requiredDate?: string };
}

interface Preview {
  code: string;
  qty: number;
  lines: IssueRequestLine[];
  skipped: string[];
  bomId: string;
  productName: string;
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
  initialOrder,
}: Props) {
  const isRtl = lang === 'ar';
  const [productCode, setProductCode] = useState(initialOrder?.productCode || '');
  const [qty, setQty] = useState(initialOrder?.qty || 0);
  const [customer, setCustomer] = useState(initialOrder?.customer || '');
  const [requiredDate, setRequiredDate] = useState(initialOrder?.requiredDate || todayIso());
  const [salesOrderNo, setSalesOrderNo] = useState('');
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
          unit: material?.baseUnit || bom.baseOutputUnit || '',
        });
      });
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [boms, materials]);

  const selectedProduct = products.find((product) => product.code === productCode);

  const explode = async (code: string, amount: number): Promise<Preview | null> => {
    if (!code || amount <= 0) {
      toast.error(isRtl ? 'اختار المنتج واكتب كمية أكبر من صفر' : 'Pick the product and enter a quantity above zero');
      return null;
    }
    setCalculating(true);
    try {
      const result = await explodeOnServer({ items: materials, boms, productCode: code, qty: amount }, isRtl);
      const { lines, skipped } = linesFromExplosion(result, inventory);
      const errors = (result.exceptions || []).filter((issue) => issue.severity === 'error');
      if (lines.length === 0) {
        toast.error(
          errors.length
            ? errors.map((issue) => `${issue.itemCode}: ${issueText(issue.code, isRtl)}`).join(' | ')
            : isRtl
              ? 'قائمة المكونات رجعت فاضية، اتأكد إن المنتج له قائمة مكونات معتمدة فيها سطور.'
              : 'The BOM returned no materials. Check that the product has an active BOM with lines.',
        );
        return null;
      }
      const product = products.find((entry) => entry.code === code);
      const payload: Preview = {
        code,
        qty: amount,
        lines,
        skipped,
        bomId: result.bomId,
        productName: product?.name || code,
      };
      setPreview(payload);
      return payload;
    } catch (error: any) {
      toast.error(error?.message || (isRtl ? 'تعذر حساب المكونات' : 'Could not calculate the materials'));
      return null;
    } finally {
      setCalculating(false);
    }
  };

  const createRequest = async (source: 'app' | 'sheet', from?: SalesOrderCandidate) => {
    const code = from ? from.itemCode : productCode;
    const amount = from ? from.qtyKg : qty;
    if (!canEdit) {
      toast.error(isRtl ? 'معندكش صلاحية إنشاء طلب' : 'You do not have permission to create a request');
      return;
    }

    const reusable = preview && preview.code === code && preview.qty === amount ? preview : null;
    const lines = reusable ? reusable : await explode(code, amount);
    if (!lines) return;

    setCreating(true);
    if (from) setSheetBusy(from.id);
    try {
      const requestNo = nextRequestNo(requests);
      const record: IssueRequestRecord = {
        id: `ir_${Date.now().toString(36)}`,
        requestNo,
        salesOrderNo: (from ? from.salesOrder : salesOrderNo).trim() || requestNo.replace('IR-', 'SO-'),
        customer: (from ? from.customer : customer).trim(),
        productCode: code,
        productName: lines.productName,
        qty: amount,
        unit: from ? from.unit || '' : selectedProduct?.unit || '',
        requiredDate: (from ? isoFromText(from.date) : requiredDate) || todayIso(),
        source,
        bomId: lines.bomId,
        status: requestStatusOf(lines.lines),
        lines: lines.lines,
        createdAt: new Date().toISOString(),
        createdBy: user?.displayName || user?.username || '',
        notes: from ? '' : notes.trim(),
      };
      await onCreate(record);
      toast.success(
        isRtl
          ? `تم إنشاء طلب الصرف ${requestNo} فيه ${lines.lines.length} مادة. رِح لشاشة المخزن عشان تصرف.`
          : `Issue request ${requestNo} created with ${lines.lines.length} materials. Open the warehouse screen to issue.`,
      );
      setProductCode('');
      setQty(0);
      setCustomer('');
      setSalesOrderNo('');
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
      setSheetRows(
        rows.filter((row) => row.isOpen && !takenOrders.has(String(row.salesOrder || '').trim())),
      );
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
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !initialOrder) return;
    autoRan.current = true;
    explode(initialOrder.productCode, initialOrder.qty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrder]);

  const recent = requests.slice(0, 8);

  return (
    <div className="space-y-4">
      <Banner tone="info">
        {isRtl
          ? 'المسار اليومي: أمر بيع ← قائمة المواد المطلوبة ← صرف من المخزن. الخطوات تلاتة ومش محتاجة تشغيل MRP.'
          : 'The daily path: sales order, then the material list, then the warehouse issue. Three steps, no MRP run needed.'}
      </Banner>

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'أمر بيع جديد' : 'New sales order'}
          subtitle={
            isRtl
              ? 'اكتب كود المنتج (بتختاره من ماستر المواد، مش كتابة حرة) والكمية، والتطبيق يطلّع المواد المطلوبة من قائمة المكونات.'
              : 'Pick the product code from the material master (no free typing) and the quantity; the app builds the material list from the BOM.'
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
          <Field label={isRtl ? 'كود المنتج' : 'Product code'} required hint={isRtl ? `${products.length} منتج له قائمة مكونات معتمدة` : `${products.length} products with an active BOM`}>
            <Select
              value={productCode}
              onChange={(value) => {
                setProductCode(value);
                setPreview(null);
              }}
              placeholder={isRtl ? 'اختار المنتج' : 'Select the product'}
              options={products.map((product) => ({
                value: product.code,
                label: `${product.code}${product.name ? ` — ${product.name}` : ''}`,
              }))}
            />
          </Field>

          <Field label={isRtl ? 'الكمية' : 'Quantity'} required hint={selectedProduct?.unit ? `${isRtl ? 'الوحدة' : 'Unit'}: ${selectedProduct.unit}` : undefined}>
            <NumberInput
              value={qty}
              onChange={(value) => {
                setQty(value);
                setPreview(null);
              }}
              min={0}
              step={1}
            />
          </Field>

          <Field label={isRtl ? 'العميل' : 'Customer'}>
            <TextInput value={customer} onChange={setCustomer} placeholder={isRtl ? 'اسم العميل' : 'Customer name'} />
          </Field>

          <Field label={isRtl ? 'تاريخ التسليم المطلوب' : 'Required date'}>
            <TextInput value={requiredDate} onChange={setRequiredDate} type="date" />
          </Field>

          <Field label={isRtl ? 'رقم أمر البيع' : 'Sales order number'} hint={isRtl ? 'اختياري، بيتولد تلقائي لو سيبته فاضي' : 'Optional, generated when left empty'}>
            <TextInput value={salesOrderNo} onChange={setSalesOrderNo} placeholder="SO-..." />
          </Field>

          <Field label={isRtl ? 'ملاحظة' : 'Note'} className="md:col-span-2 xl:col-span-3">
            <TextInput value={notes} onChange={setNotes} placeholder={isRtl ? 'أي تفاصيل للمخزن (اختياري)' : 'Anything the warehouse should know (optional)'} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Button onClick={() => explode(productCode, qty)} disabled={calculating || creating || !productCode || qty <= 0} variant="outline">
            <Calculator size={14} /> {calculating ? (isRtl ? 'جاري الحساب...' : 'Calculating...') : isRtl ? 'احسب المواد المطلوبة' : 'Calculate materials'}
          </Button>
          <Button onClick={() => createRequest('app')} disabled={creating || calculating || !canEdit || !productCode || qty <= 0}>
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
            title={isRtl ? `المواد المطلوبة لأمر ${preview.productName} (${formatQty(preview.qty)})` : `Materials for ${preview.productName} (${formatQty(preview.qty)})`}
            subtitle={
              isRtl
                ? 'محسوبة على السيرفر من قائمة المكونات المعتمدة. العمود الأخير بيوضح المتاح في المخزن دلوقتي.'
                : 'Calculated on the server from the active BOM. The last column shows what the warehouse has right now.'
            }
          />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-3">
            <StatCard label={isRtl ? 'عدد المواد' : 'Materials'} value={String(preview.lines.length)} />
            <StatCard label={isRtl ? 'مواد ناقصة' : 'Short materials'} value={String(previewShort.length)} tone={previewShort.length ? 'red' : 'emerald'} />
            <StatCard label={isRtl ? 'مواد متاحة بالمخزن' : 'Fully in stock'} value={String(preview.lines.length - previewShort.length)} tone="blue" />

          </div>
          <Table className="[&>table]:min-w-[820px]">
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
                    <Td>{line.materialName}</Td>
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
            subtitle={isRtl ? 'لو لسه فيه أوامر بتتكتب في الشيت، تنشئ منها طلب صرف بضغطة. المسار الأساسي هو الفورم فوق.' : 'If some orders are still written in the sheet, turn one into an issue request in one click. The form above is the main path.'}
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
          <Table className="[&>table]:min-w-[900px]">
            <thead>
              <tr>
                <Th>{isRtl ? 'رقم الطلب' : 'Request'}</Th>
                <Th>{isRtl ? 'أمر البيع' : 'Sales order'}</Th>
                <Th>{isRtl ? 'المنتج' : 'Product'}</Th>
                <Th>{isRtl ? 'الكمية' : 'Qty'}</Th>
                <Th>{isRtl ? 'العميل' : 'Customer'}</Th>
                <Th>{isRtl ? 'التسليم' : 'Due'}</Th>
                <Th>{isRtl ? 'التقدم' : 'Progress'}</Th>
                <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {recent.map((request) => {
                const progress = requestProgress(request.lines || []);
                return (
                  <tr key={request.id}>
                    <Td className="font-mono text-[11px]">{request.requestNo}</Td>
                    <Td className="font-mono text-[11px]">{request.salesOrderNo || '—'}</Td>
                    <Td>
                      <span className="font-mono text-[11px]">{request.productCode}</span>
                      {request.productName ? ` — ${request.productName}` : ''}
                    </Td>
                    <Td>{formatQty(request.qty)} {request.unit}</Td>
                    <Td>{request.customer || '—'}</Td>
                    <Td>{request.requiredDate || '—'}</Td>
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
