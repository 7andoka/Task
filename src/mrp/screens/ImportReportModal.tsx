import React from 'react';
import { Language } from '../../types';
import { Badge, Button, Modal, Table, Td, Th } from '../ui';
import { ImportReportLike } from '../importUtils';

interface Props {
  lang: Language;
  report: ImportReportLike | null;
  onClose: () => void;
}

/** Result of a stock import: what was stored, what was rejected and why, and what to check. */
export default function ImportReportModal({ lang, report, onClose }: Props) {
  const isRtl = lang === 'ar';
  const open = Boolean(report) && (report!.rejected.length > 0 || report!.warnings.length > 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isRtl ? 'تقرير استيراد الأرصدة' : 'Stock import report'}
      subtitle={
        isRtl
          ? 'كل صف اترفض مذكور برقمه في الشيت وسببه. مفيش صف بيتشال من غير ما تعرف.'
          : 'Every rejected row is listed with its sheet row number and the reason. No row disappears silently.'
      }
      wide
      footer={
        <Button size="sm" onClick={onClose}>
          {isRtl ? 'تمام' : 'Done'}
        </Button>
      }
    >
      {report && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] font-bold">
            <div className="rounded-xl border border-zinc-100 dark:border-zinc-800 p-2">
              <p className="text-zinc-500 text-[10px]">{isRtl ? 'صفوف في الملف' : 'Rows in file'}</p>
              <p>{report.totalRows}</p>
            </div>
            <div className="rounded-xl border border-zinc-100 dark:border-zinc-800 p-2">
              <p className="text-zinc-500 text-[10px]">{isRtl ? 'اتسجل' : 'Imported'}</p>
              <p className="text-emerald-700">{report.acceptedCount}</p>
            </div>
            <div className="rounded-xl border border-zinc-100 dark:border-zinc-800 p-2">
              <p className="text-zinc-500 text-[10px]">{isRtl ? 'اترفض' : 'Rejected'}</p>
              <p className={report.rejected.length ? 'text-red-600' : ''}>{report.rejected.length}</p>
            </div>
            <div className="rounded-xl border border-zinc-100 dark:border-zinc-800 p-2">
              <p className="text-zinc-500 text-[10px]">{isRtl ? 'تنبيهات' : 'Warnings'}</p>
              <p className="text-amber-600">{report.warnings.length}</p>
            </div>
          </div>

          {report.rejected.length > 0 && (
            <div>
              <p className="text-[11px] font-extrabold text-red-600 mb-1">{isRtl ? 'صفوف اترفضت' : 'Rejected rows'}</p>
              <Table>
                <thead>
                  <tr>
                    <Th>{isRtl ? 'صف الشيت' : 'Sheet row'}</Th>
                    <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                    <Th>{isRtl ? 'السبب' : 'Reason'}</Th>
                  </tr>
                </thead>
                <tbody>
                  {report.rejected.map((row, index) => (
                    <tr key={`rej-${index}`}>
                      <Td className="font-bold">{row.sheetRow}</Td>
                      <Td>{row.code || '-'}</Td>
                      <Td>{row.reason}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}

          {report.warnings.length > 0 && (
            <div>
              <p className="text-[11px] font-extrabold text-amber-600 mb-1">{isRtl ? 'تنبيهات (اتسجلت بس راجعها)' : 'Warnings (stored, but check them)'}</p>
              <Table>
                <thead>
                  <tr>
                    <Th>{isRtl ? 'صف الشيت' : 'Sheet row'}</Th>
                    <Th>{isRtl ? 'الكود' : 'Code'}</Th>
                    <Th>{isRtl ? 'الملاحظة' : 'Note'}</Th>
                  </tr>
                </thead>
                <tbody>
                  {report.warnings.slice(0, 100).map((row, index) => (
                    <tr key={`warn-${index}`}>
                      <Td className="font-bold">{row.sheetRow}</Td>
                      <Td>{row.code}</Td>
                      <Td>{row.message}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {report.warnings.length > 100 && (
                <p className="text-[10px] text-zinc-500 mt-1">
                  {isRtl ? `وفيه ${report.warnings.length - 100} تنبيه كمان مش معروضين.` : `${report.warnings.length - 100} more warnings are not shown.`}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
