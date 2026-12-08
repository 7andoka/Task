import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Info } from 'lucide-react';
import { Language, PurchaseOrder } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, EmptyState, SectionTitle, Table, Td, Th } from '../ui';
import {
  ConfirmedReceipt,
  MaterialRecord,
  PlanResult,
  RequisitionRecord,
  SubcontractOrderRecord,
} from '../types';
import { exportRowsToExcel } from '../dataService';

interface Props {
  lang: Language;
  plan: PlanResult | null;
  materials: MaterialRecord[];
  purchaseOrders: PurchaseOrder[];
  receipts: ConfirmedReceipt[];
  requisitions: RequisitionRecord[];
  subcontractOrders: SubcontractOrderRecord[];
}

interface ReportDefinition {
  id: string;
  ar: string;
  en: string;
  available: boolean;
  noteAr?: string;
  noteEn?: string;
  file: string;
  build: () => Record<string, any>[];
}

export default function ReportsView({ lang, plan, materials, purchaseOrders, receipts, requisitions, subcontractOrders }: Props) {
  const isRtl = lang === 'ar';
  const [lastExport, setLastExport] = useState<string>('');

  const categoryOf = useMemo(() => {
    const map = new Map<string, string>();
    materials.forEach((material) => map.set(material.code, material.category || ''));
    return map;
  }, [materials]);

  const reports: ReportDefinition[] = useMemo(() => {
    const items = plan?.items || [];
    const itemRows = () =>
      items.map((row) => ({
        'Item Code': row.itemCode,
        Description: row.itemName,
        Category: row.category,
        Unit: row.unit,
        'Procurement Type': row.procurementType,
        'On Hand': row.onHand,
        Reserved: row.reserved,
        Available: row.available,
        'Safety Stock': row.safetyStock,
        'Gross Requirement': row.totalGross,
        'Net Requirement': row.totalNet,
        Shortage: row.shortageQty,
        'Lead Time (days)': row.leadTimeDays,
        'Planned Orders': row.orders.length,
      }));

    return [
      {
        id: 'requirements',
        ar: 'تقرير احتياجات المواد',
        en: 'Material requirements report',
        available: true,
        file: 'mrp_material_requirements.xlsx',
        build: itemRows,
      },
      {
        id: 'net',
        ar: 'تقرير صافي الاحتياجات',
        en: 'Net requirements report',
        available: true,
        file: 'mrp_net_requirements.xlsx',
        build: () =>
          items
            .filter((row) => Number(row.totalNet) > 0)
            .map((row) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              Unit: row.unit,
              'Gross Requirement': row.totalGross,
              'Net Requirement': row.totalNet,
              'Available Now': row.available,
              'Safety Stock': row.safetyStock,
              'First Need Date': row.orders[0]?.needDate || '',
              'Release Date': row.orders[0]?.releaseDate || '',
            })),
      },
      {
        id: 'raw-shortage',
        ar: 'تقرير نقص الخامات',
        en: 'Raw materials shortage report',
        available: true,
        file: 'mrp_raw_shortage.xlsx',
        build: () =>
          items
            .filter((row) => (categoryOf.get(row.itemCode) === 'Raw' || row.category === 'Raw') && Number(row.shortageQty) > 0)
            .map((row) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              'Shortage Qty': row.shortageQty,
              Unit: row.unit,
              Available: row.available,
              'Need Date': row.orders[0]?.needDate || '',
              Supplier: row.orders[0]?.supplierName || '',
            })),
      },
      {
        id: 'packaging-shortage',
        ar: 'تقرير نقص مواد التعبئة',
        en: 'Packaging shortage report',
        available: true,
        file: 'mrp_packaging_shortage.xlsx',
        build: () =>
          items
            .filter((row) => (categoryOf.get(row.itemCode) === 'Packaging' || row.category === 'Packaging') && Number(row.shortageQty) > 0)
            .map((row) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              'Shortage Qty': row.shortageQty,
              Unit: row.unit,
              Available: row.available,
              'Need Date': row.orders[0]?.needDate || '',
              Supplier: row.orders[0]?.supplierName || '',
            })),
      },
      {
        id: 'production-planning',
        ar: 'تقرير خطة الإنتاج',
        en: 'Production planning report',
        available: true,
        file: 'mrp_production_plan.xlsx',
        build: () =>
          (plan?.productionReadiness || []).map((row) => ({
            'Product Code': row.itemCode,
            Description: row.itemName,
            Quantity: row.qty,
            Unit: row.unit,
            'Start Date': row.startDate,
            'Completion Date': row.completionDate,
            'Lead Time (days)': row.leadTimeDays,
            Readiness: row.status,
            'Missing Components': row.missingCount,
            'Missing Detail': row.missing.map((line) => `${line.code}: ${line.short}`).join(' | '),
            Capacity: row.capacityConfigured ? 'configured' : 'not configured',
          })),
      },
      {
        id: 'requisitions',
        ar: 'تقرير طلبات الشراء',
        en: 'Purchase requisition report',
        available: true,
        file: 'mrp_purchase_requisitions.xlsx',
        build: () =>
          (plan?.requisitions || []).flatMap((group) =>
            group.lines.map((line) => {
              const record = requisitions.find(
                (row) => row.itemCode === line.itemCode && row.needDate === line.needDate && row.supplierId === line.supplierId,
              );
              return {
                Supplier: group.supplierName || '',
                'Item Code': line.itemCode,
                Description: line.itemName,
                'Net Requirement': line.netQty,
                Suggested: line.qty,
                'From Transfer': line.transferQty ?? 0,
                'Purchase Qty': record?.approvedQty ?? line.qtyAfterTransfer ?? line.qty,
                Unit: line.unit,
                'Lead Time (days)': line.leadTimeDays,
                'Need Date': line.needDate,
                'Order Date': line.releaseDate,
                Priority: line.priority,
                Status: record?.status || 'suggested',
                'Adjustment Reason': record?.adjustReason || '',
                'Draft Order': record?.purchaseOrderNumber || '',
              };
            }),
          ),
      },
      {
        id: 'open-po',
        ar: 'تقرير أوامر الشراء المفتوحة',
        en: 'Open purchase orders report',
        available: true,
        file: 'mrp_open_purchase_orders.xlsx',
        build: () =>
          purchaseOrders
            .filter((order) => order.status === 'Pending Approval' || order.status === 'Approved')
            .map((order) => ({
              'Order Number': order.orderNumber || order.id,
              Supplier: order.supplierName,
              Item: order.itemType,
              Quantity: order.quantity,
              Unit: order.unit,
              Price: order.price,
              Total: order.totalAmount,
              Status: order.status,
              'Created At': order.createdAt,
              'Created By': order.createdByName || order.createdBy,
            })),
      },
      {
        id: 'supplier-schedule',
        ar: 'تقرير مواعيد توريد الموردين',
        en: 'Supplier delivery schedule',
        available: true,
        file: 'mrp_supplier_schedule.xlsx',
        build: () =>
          receipts.map((row) => ({
            'Item Code': row.itemCode,
            Description: row.itemName || '',
            Quantity: row.qty,
            'Expected Date': row.expectedDate,
            Type: row.type,
            Reference: row.reference || '',
            Confirmed: row.confirmed ? 'yes' : 'no',
          })),
      },
      {
        id: 'inventory-projection',
        ar: 'تقرير توقع المخزون',
        en: 'Inventory projection report',
        available: true,
        file: 'mrp_inventory_projection.xlsx',
        build: () =>
          items.flatMap((row) =>
            row.buckets.map((bucket) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              Period: bucket.label,
              From: bucket.from,
              To: bucket.to,
              Opening: bucket.opening,
              'Gross Requirement': bucket.gross,
              Receipts: bucket.receipts,
              Projected: bucket.projected,
              'Net Requirement': bucket.net,
              Planned: bucket.planned,
            })),
          ),
      },
      {
        id: 'excess',
        ar: 'تقرير المخزون الزائد',
        en: 'Excess inventory report',
        available: true,
        file: 'mrp_excess_inventory.xlsx',
        build: () =>
          items
            .filter((row) => {
              const material = materials.find((entry) => entry.code === row.itemCode);
              const max = Number(material?.maxStock) || 0;
              return max > 0 && row.projected > max;
            })
            .map((row) => {
              const material = materials.find((entry) => entry.code === row.itemCode);
              const max = Number(material?.maxStock) || 0;
              return {
                'Item Code': row.itemCode,
                Description: row.itemName,
                'Projected Stock': row.projected,
                'Max Stock': max,
                Excess: Number((row.projected - max).toFixed(3)),
                Unit: row.unit,
              };
            }),
      },
      {
        id: 'slow-moving',
        ar: 'تقرير المخزون الراكد',
        en: 'Slow moving inventory report',
        available: false,
        noteAr: 'محتاج تاريخ حركة أصناف (صرف/استلام) وده مش موجود في التطبيق دلوقتي.',
        noteEn: 'Needs item movement history (issues and receipts), which the app does not record yet.',
        file: '',
        build: () => [],
      },
      {
        id: 'safety-stock',
        ar: 'تقرير مخزون الأمان',
        en: 'Safety stock report',
        available: true,
        file: 'mrp_safety_stock.xlsx',
        build: () =>
          items
            .filter((row) => Number(row.safetyStock) > 0)
            .map((row) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              'Safety Stock': row.safetyStock,
              'Available Now': row.available,
              Gap: Number((row.safetyStock - row.available).toFixed(3)),
              Unit: row.unit,
            })),
      },
      {
        id: 'exceptions',
        ar: 'تقرير استثناءات MRP',
        en: 'MRP exception report',
        available: true,
        file: 'mrp_exceptions.xlsx',
        build: () =>
          (plan?.exceptions || []).map((row) => ({
            Code: row.code,
            Severity: row.severity,
            'Item Code': row.itemCode,
            Description: row.itemName || '',
            Department: row.department,
            'Required Qty': row.requiredQty,
            'Available Qty': row.availableQty,
            'Shortage Qty': row.shortageQty,
            'Required Date': row.requiredDate,
            Detail: row.detail || '',
          })),
      },
      {
        id: 'subcontract',
        ar: 'تقرير مواد التشغيل لدى الغير',
        en: 'Subcontracting materials report',
        available: true,
        file: 'mrp_subcontract_materials.xlsx',
        build: () => {
          const fromRecords = subcontractOrders.flatMap((order) =>
            (order.materials || []).map((line) => ({
              Order: order.itemCode,
              Processor: order.processorName,
              'Material Code': line.code,
              Material: line.name,
              Required: line.requiredQty,
              Sent: line.sentQty,
              Consumed: line.consumedQty,
              'Balance Outside': Number((line.sentQty - line.consumedQty).toFixed(3)),
              Unit: line.unit,
              Status: order.status,
            })),
          );
          if (fromRecords.length > 0) return fromRecords;
          return (plan?.subcontractProposals || []).flatMap((row) =>
            row.materials.map((line) => ({
              Order: row.itemCode,
              Processor: row.processorName,
              'Material Code': line.code,
              Material: line.name,
              Required: line.requiredQty,
              Sent: 0,
              Consumed: 0,
              'Balance Outside': 0,
              Unit: line.unit,
              Status: 'suggested',
            })),
          );
        },
      },
      {
        id: 'spare-parts',
        ar: 'تقرير تخطيط قطع الغيار',
        en: 'Spare parts planning report',
        available: true,
        file: 'mrp_spare_parts.xlsx',
        build: () =>
          items
            .filter((row) => row.category === 'SparePart' || categoryOf.get(row.itemCode) === 'SparePart')
            .map((row) => ({
              'Item Code': row.itemCode,
              Description: row.itemName,
              Available: row.available,
              'Gross Requirement': row.totalGross,
              'Net Requirement': row.totalNet,
              'Lead Time (days)': row.leadTimeDays,
              'Suggested Qty': row.orders.reduce((sum, order) => sum + order.qty, 0),
            })),
      },
    ];
  }, [plan, materials, purchaseOrders, receipts, requisitions, subcontractOrders, categoryOf]);

  const run = (report: ReportDefinition) => {
    if (!report.available) return;
    try {
      const rows = report.build();
      if (rows.length === 0) {
        toast.info(isRtl ? 'التقرير فاضي في التشغيل ده' : 'This report has no rows in this run');
        return;
      }
      exportRowsToExcel(rows, report.file);
      setLastExport(`${isRtl ? report.ar : report.en} — ${rows.length} ${isRtl ? 'سطر' : 'rows'}`);
      toast.success(isRtl ? 'الملف اتنزل' : 'File downloaded');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر التصدير' : 'Could not export');
    }
  };

  if (!plan) {
    return (
      <Card>
        <EmptyState
          icon={<FileSpreadsheet size={18} />}
          title={isRtl ? 'مفيش تشغيل MRP بعد' : 'No MRP run yet'}
          hint={isRtl ? 'التقارير بتتبني من نتائج التشغيل. شغّل MRP الأول.' : 'Reports are built from the run results. Run MRP first.'}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'التقارير والتصدير' : 'Reports and export'}
          subtitle={
            isRtl
              ? 'كل تقرير بيتصدّر Excel من نفس أرقام التشغيل اللي شايفها في الشاشات، من غير أي حساب جديد.'
              : 'Each report exports to Excel from the same run numbers you see on screen, with no new calculation.'
          }
        />
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <Info size={13} className="text-blue-500 shrink-0 mt-0.5" />
          <span>
            {isRtl
              ? 'التقارير اللي محتاجة بيانات مش موجودة بتظهر «غير متاح» بسببه، مش بملف فاضي.'
              : 'Reports that need data the app does not hold show “not available” with the reason, instead of an empty file.'}
          </span>
        </div>
        {lastExport && <p className="mt-2 text-[10px] text-emerald-600">{isRtl ? `آخر تصدير: ${lastExport}` : `Last export: ${lastExport}`}</p>}
      </Card>

      <Card>
        <Table>
          <thead>
            <tr>
              <Th>{isRtl ? 'التقرير' : 'Report'}</Th>
              <Th>{isRtl ? 'الحالة' : 'Status'}</Th>
              <Th>{isRtl ? 'عدد السطور' : 'Rows'}</Th>
              <Th>{isRtl ? 'تصدير' : 'Export'}</Th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => {
              const rowCount = report.available ? report.build().length : 0;
              return (
                <tr key={report.id}>
                  <Td>
                    <span className="font-bold">{isRtl ? report.ar : report.en}</span>
                    {!report.available && (
                      <span className="block text-[10px] text-amber-600 mt-0.5">{isRtl ? report.noteAr : report.noteEn}</span>
                    )}
                  </Td>
                  <Td>
                    {report.available ? (
                      <Badge tone={rowCount > 0 ? 'emerald' : 'zinc'}>{rowCount > 0 ? (isRtl ? 'جاهز' : 'Ready') : isRtl ? 'مفيش بيانات' : 'No rows'}</Badge>
                    ) : (
                      <Badge tone="amber">{isRtl ? 'غير متاح' : 'Not available'}</Badge>
                    )}
                  </Td>
                  <Td>{report.available ? rowCount : '-'}</Td>
                  <Td>
                    <Button size="sm" variant="outline" disabled={!report.available || rowCount === 0} onClick={() => run(report)}>
                      <Download size={12} /> Excel
                    </Button>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
