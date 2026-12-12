import React, { useState } from 'react';
import { CalendarDays, Plus, Trash2, Calculator, Save } from 'lucide-react';
import { Language } from '../../types';
import { toast } from 'sonner';
import { DEFAULT_PRODUCTION_LINES, WEEK_DAYS } from '../constants';
import { MrpSettings, PlanningCalendar } from '../types';
import { addWorkingDaysOnServer } from '../engineClient';
import { Badge, Banner, Button, Card, Field, NumberInput, Select, SectionTitle, Table, Td, TextInput, Th } from '../ui';

interface Props {
  lang: Language;
  calendar: PlanningCalendar;
  settings: MrpSettings;
  canEdit: boolean;
  onSaveCalendar: (calendar: PlanningCalendar) => Promise<void>;
  onSaveSettings: (settings: MrpSettings) => Promise<void>;
}

export default function CalendarSettingsView({ lang, calendar, settings, canEdit, onSaveCalendar, onSaveSettings }: Props) {
  const isRtl = lang === 'ar';
  const [draft, setDraft] = useState<PlanningCalendar>(calendar);
  const [draftSettings, setDraftSettings] = useState<MrpSettings>(settings);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [calcDate, setCalcDate] = useState(new Date().toISOString().slice(0, 10));
  const [calcDays, setCalcDays] = useState(10);
  const [calcResult, setCalcResult] = useState<string>('');

  /** The editable production lines planning picks from, seeded with three when he never edited them. */
  const planningLines =
    draftSettings.productionLines && draftSettings.productionLines.length > 0
      ? draftSettings.productionLines
      : DEFAULT_PRODUCTION_LINES;

  const setPlanningLines = (lines: string[]) => setDraftSettings({ ...draftSettings, productionLines: lines });

  const addPlanningLine = () => {
    if (!canEdit) return;
    setPlanningLines([...planningLines, `${isRtl ? 'خط' : 'Line'} ${planningLines.length + 1}`]);
  };

  const renamePlanningLine = (index: number, value: string) => {
    if (!canEdit) return;
    setPlanningLines(planningLines.map((line, position) => (position === index ? value : line)));
  };

  const removePlanningLine = (index: number) => {
    if (!canEdit || planningLines.length <= 1) return;
    setPlanningLines(planningLines.filter((_, position) => position !== index));
  };

  const toggleDay = (value: number) => {
    if (!canEdit) return;
    const workingDays = draft.workingDays.includes(value) ? draft.workingDays.filter((day) => day !== value) : [...draft.workingDays, value];
    setDraft({ ...draft, workingDays });
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      await onSaveCalendar(draft);
      await onSaveSettings({
        ...draftSettings,
        productionLines: planningLines.map((line) => line.trim()).filter(Boolean),
      });
      toast.success(isRtl ? 'تم حفظ التقويم والإعدادات' : 'Calendar and settings saved');
    } catch (error: any) {
      toast.error(error?.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const runCalc = async () => {
    try {
      const result = await addWorkingDaysOnServer({ calendar: draft, date: calcDate, days: calcDays }, isRtl);
      if (result.error) {
        toast.error(isRtl ? 'تاريخ غير صالح' : 'Invalid date');
        return;
      }
      setCalcResult(result.result);
    } catch (error: any) {
      toast.error(error?.message || 'Error');
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'تقويم التخطيط' : 'Planning calendar'}
          subtitle={isRtl ? 'أيام العمل والعطل. المحرك بيستخدمه في حساب تاريخ إصدار طلب الشراء وتاريخ بدء الإنتاج.' : 'Working days and holidays. The engine uses it to back-calculate purchase and production start dates.'}
          action={
            <Button size="sm" onClick={saveAll} disabled={!canEdit || saving}>
              <Save size={13} /> {saving ? (isRtl ? 'جاري الحفظ…' : 'Saving…') : isRtl ? 'حفظ' : 'Save'}
            </Button>
          }
        />

        <div className="flex flex-wrap gap-2 mb-4">
          {WEEK_DAYS.map((day) => (
            <button
              key={day.value}
              onClick={() => toggleDay(day.value)}
              disabled={!canEdit}
              className={`px-3 py-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                draft.workingDays.includes(day.value)
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-300'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-500 dark:bg-zinc-800/60 dark:border-zinc-700'
              }`}
            >
              {isRtl ? day.ar : day.en}
            </button>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 mb-2">{isRtl ? 'العطل الرسمية' : 'Holidays'}</p>
            <div className="flex items-end gap-2 mb-2">
              <div className="w-36">
                <Field label={isRtl ? 'التاريخ' : 'Date'}>
                  <TextInput type="date" value={holidayDate} onChange={setHolidayDate} disabled={!canEdit} />
                </Field>
              </div>
              <div className="flex-1">
                <Field label={isRtl ? 'الاسم' : 'Name'}>
                  <TextInput value={holidayName} onChange={setHolidayName} disabled={!canEdit} />
                </Field>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  if (!holidayDate) return;
                  setDraft({ ...draft, holidays: [...draft.holidays, { date: holidayDate, name: holidayName }] });
                  setHolidayDate('');
                  setHolidayName('');
                }}
                disabled={!canEdit}
              >
                <Plus size={13} />
              </Button>
            </div>
            {draft.holidays.length === 0 ? (
              <p className="text-[11px] text-zinc-500">{isRtl ? 'مفيش عطل مسجلة.' : 'No holidays recorded.'}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {draft.holidays.map((holiday, index) => (
                  <Badge key={`${holiday.date}-${index}`} tone="amber">
                    {holiday.date} {holiday.name ? `— ${holiday.name}` : ''}
                    {canEdit && (
                      <button onClick={() => setDraft({ ...draft, holidays: draft.holidays.filter((_, position) => position !== index) })} className="cursor-pointer">
                        <Trash2 size={9} />
                      </button>
                    )}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 mb-2">{isRtl ? 'فترات التوقف' : 'Shutdown periods'}</p>
            <Table>
              <thead>
                <tr>
                  <Th>{isRtl ? 'من' : 'From'}</Th>
                  <Th>{isRtl ? 'إلى' : 'To'}</Th>
                  <Th>{isRtl ? 'الاسم' : 'Name'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {draft.shutdowns.length === 0 ? (
                  <tr>
                    <Td colSpan={4} className="text-center text-zinc-400 py-3">{isRtl ? 'مفيش فترات توقف' : 'No shutdowns'}</Td>
                  </tr>
                ) : (
                  draft.shutdowns.map((shutdown, index) => (
                    <tr key={index}>
                      <Td>{shutdown.from}</Td>
                      <Td>{shutdown.to}</Td>
                      <Td>{shutdown.name || '—'}</Td>
                      <Td>
                        {canEdit && (
                          <button onClick={() => setDraft({ ...draft, shutdowns: draft.shutdowns.filter((_, position) => position !== index) })} className="text-zinc-400 hover:text-red-600 cursor-pointer">
                            <Trash2 size={12} />
                          </button>
                        )}
                      </Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={!canEdit}
              onClick={() => setDraft({ ...draft, shutdowns: [...draft.shutdowns, { from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10), name: '' }] })}
            >
              <Plus size={12} /> {isRtl ? 'إضافة فترة' : 'Add period'}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle title={isRtl ? 'إعدادات التخطيط' : 'Planning settings'} subtitle={isRtl ? 'أفق التخطيط وتقسيم الفترات وسياسة الدفعات. المحرك هيستخدمها في المرحلة الثانية.' : 'Horizon, buckets and lot sizing. The engine uses these in stage 2.'} />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label={isRtl ? 'أفق التخطيط (أيام)' : 'Horizon (days)'}>
            <Select
              value={String(draftSettings.horizonDays)}
              onChange={(value) => setDraftSettings({ ...draftSettings, horizonDays: Number(value) })}
              options={[7, 14, 30, 60, 90, 180].map((days) => ({ value: String(days), label: `${days}` }))}
              disabled={!canEdit}
            />
          </Field>
          <Field label={isRtl ? 'تقسيم الفترات' : 'Buckets'}>
            <Select
              value={draftSettings.bucket}
              onChange={(value) => setDraftSettings({ ...draftSettings, bucket: value as MrpSettings['bucket'] })}
              options={[
                { value: 'day', label: isRtl ? 'يومي' : 'Daily' },
                { value: 'week', label: isRtl ? 'أسبوعي' : 'Weekly' },
                { value: 'month', label: isRtl ? 'شهري' : 'Monthly' },
              ]}
              disabled={!canEdit}
            />
          </Field>
          <Field label={isRtl ? 'سياسة الدفعات' : 'Lot sizing'}>
            <Select
              value={draftSettings.lotSizing}
              onChange={(value) => setDraftSettings({ ...draftSettings, lotSizing: value as MrpSettings['lotSizing'] })}
              options={[
                { value: 'lot-for-lot', label: isRtl ? 'بحسب الاحتياج' : 'Lot for lot' },
                { value: 'moq', label: isRtl ? 'أقل كمية شراء' : 'MOQ' },
                { value: 'multiple', label: isRtl ? 'مضاعف الدفعة' : 'Multiple' },
                { value: 'period', label: isRtl ? 'تغطية فترة' : 'Period coverage' },
              ]}
              disabled={!canEdit}
            />
          </Field>
          <Field label={isRtl ? 'مخزون أمان افتراضي (أيام)' : 'Default safety stock (days)'}>
            <NumberInput value={draftSettings.defaultSafetyStockDays} onChange={(value) => setDraftSettings({ ...draftSettings, defaultSafetyStockDays: value })} disabled={!canEdit} />
          </Field>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'خطوط الإنتاج' : 'Production lines'}
          subtitle={
            isRtl
              ? 'القائمة اللي بتظهر في خطوة التخطيط على أمر البيع. تعديلها هنا مش بيغيّر أمر اتعمل قبل كده.'
              : 'The list the planning step on a sales order offers. Editing it here changes nothing on orders already planned.'
          }
        />
        <div className="space-y-2 mt-3">
          {planningLines.map((line, index) => (
            <div key={`planning_line_${index}`} className="flex items-center gap-2">
              <div className="w-56">
                <TextInput value={line} onChange={(value) => renamePlanningLine(index, value)} disabled={!canEdit} placeholder={isRtl ? 'اسم الخط' : 'Line name'} />
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => removePlanningLine(index)}
                disabled={!canEdit || planningLines.length <= 1}
                title={isRtl ? 'احذف الخط' : 'Remove the line'}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={addPlanningLine} disabled={!canEdit}>
            <Plus size={13} /> {isRtl ? 'أضف خط' : 'Add line'}
          </Button>
          <p className="text-[10px] text-zinc-500">
            {isRtl
              ? 'الورديات ثابتة: صباحي / مسائي / ليلي. التعديل هنا بيحفظ مع زرار حفظ التقويم والإعدادات.'
              : 'Shifts are fixed: morning, evening, night. Changes save with the calendar and settings save button.'}
          </p>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'اختبار حساب أيام العمل' : 'Working-day calculator'}
          subtitle={isRtl ? 'نفس الحساب اللي المحرك بيستخدمه، بيتم على السيرفر.' : 'The same arithmetic the engine uses, computed on the server.'}
        />
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-40">
            <Field label={isRtl ? 'من تاريخ' : 'From date'}>
              <TextInput type="date" value={calcDate} onChange={setCalcDate} />
            </Field>
          </div>
          <div className="w-28">
            <Field label={isRtl ? 'عدد أيام العمل' : 'Working days'}>
              <NumberInput value={calcDays} onChange={setCalcDays} />
            </Field>
          </div>
          <Button size="sm" onClick={runCalc}>
            <Calculator size={13} /> {isRtl ? 'احسب' : 'Calculate'}
          </Button>
          {calcResult && (
            <div className="flex items-center gap-2">
              <Badge tone="emerald">{calcResult}</Badge>
              <span className="text-[10px] text-zinc-500">
                {isRtl ? 'النتيجة بعد عدد أيام العمل (يوم البداية مش محسوب)' : 'result after N working days (start day not counted)'}
              </span>
            </div>
          )}
        </div>
        {draft.workingDays.length === 0 && (
          <div className="mt-3">
            <Banner tone="error">{isRtl ? 'لازم تختار يوم عمل واحد على الأقل.' : 'At least one working day is required.'}</Banner>
          </div>
        )}
      </Card>

      <Card className="p-3">
        <div className="flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <CalendarDays size={14} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            {isRtl
              ? 'التقويم ده بيخص وحدة MRP بس، ومش بيغير أي حاجة في الميزان أو التوريد. العطل اللي بتضيفها هنا بتأثر على تواريخ إصدار الطلبات وبدء الإنتاج اللي المحرك بيحسبها.'
              : 'This calendar belongs to the MRP module only and changes nothing in the scale or supply screens. Holidays added here affect the order-release and production-start dates the engine calculates.'}
          </div>
        </div>
      </Card>
    </div>
  );
}
