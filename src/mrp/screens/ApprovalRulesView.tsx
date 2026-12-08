import React, { useMemo, useState } from 'react';
import { Check, Info, Lock, Save, ShieldCheck } from 'lucide-react';
import { Language, UserProfile } from '../../types';
import { toast } from 'sonner';
import { Badge, Button, Card, Field, SectionTitle, TextInput } from '../ui';
import { ApprovalArea, ApprovalRules } from '../types';
import { approvalAreaLabel, canApprove, defaultApprovalRules } from '../permissions';

interface Props {
  lang: Language;
  user: UserProfile;
  rules: ApprovalRules;
  canEdit: boolean;
  onSave: (rules: ApprovalRules) => Promise<void>;
}

const AREAS: ApprovalArea[] = ['procurement', 'production', 'transfer', 'subcontract'];

const ROLES = [
  'Admin',
  'Warehouse Manager',
  'Department Head',
  'Supervisor',
  'Warehouse Specialist',
  'Warehouse Keeper',
  'Assistant Warehouse Keeper',
  'Worker',
  'Security',
  'Quality',
  'Warehouse',
  'Customer Operations',
];

export default function ApprovalRulesView({ lang, user, rules, canEdit, onSave }: Props) {
  const isRtl = lang === 'ar';
  const [draft, setDraft] = useState<ApprovalRules>(rules);
  const [saving, setSaving] = useState(false);

  const checks = useMemo(
    () =>
      AREAS.map((area) => ({
        area,
        check: canApprove(user, area, rules),
      })),
    [user, rules],
  );

  const toggleRole = (area: ApprovalArea, role: string) => {
    const current = draft.areas[area] ?? defaultApprovalRules().areas[area];
    const roles = current.roles.includes(role) ? current.roles.filter((entry) => entry !== role) : [...current.roles, role];
    setDraft({ ...draft, areas: { ...draft.areas, [area]: { ...current, roles } } });
  };

  const setDepartments = (area: ApprovalArea, value: string) => {
    const current = draft.areas[area] ?? defaultApprovalRules().areas[area];
    const departments = value
      .split(/[,،]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
    setDraft({ ...draft, areas: { ...draft.areas, [area]: { ...current, departments } } });
  };

  const save = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      toast.success(isRtl ? 'جدول الاعتماد اتحفظ' : 'Approval table saved');
    } catch (error) {
      console.error(error);
      toast.error(isRtl ? 'تعذر الحفظ' : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionTitle
          title={isRtl ? 'الأدوار والصلاحيات' : 'Roles and permissions'}
          subtitle={
            isRtl
              ? 'التطبيق بيدي صلاحية الدخول للوحدة على مستوى الصفحة، والجدول ده بيحدد مين يعتمد في كل مسار: الأدوار (roles) أو الأقسام (department) المسجلة على المستخدم.'
              : 'The app gates access to the module at page level; this table decides who approves in each area, by the user’s roles or recorded department.'
          }
        />
        <div className="mt-3 flex items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <Info size={13} className="text-blue-500 shrink-0 mt-0.5" />
          <span>
            {isRtl
              ? 'الأدمن بيعتمد دايمًا في كل المسارات. أي حد مش موجود في الجدول بيشوف الشاشات بس مش بيقدر يعتمد، والسبب بيظهرله على الزرار.'
              : 'Admin always approves in every area. Anyone outside the table can see the screens but cannot approve, and the reason is shown next to the button.'}
          </span>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle title={isRtl ? 'صلاحياتك انت' : 'Your own rights'} />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          {checks.map(({ area, check }) => (
            <Badge key={area} tone={check.allowed ? 'emerald' : 'zinc'}>
              {approvalAreaLabel(area, isRtl)}: {check.allowed ? (isRtl ? 'بتعتمد' : 'can approve') : isRtl ? 'مش من صلاحيتك' : 'not allowed'}
            </Badge>
          ))}
        </div>
      </Card>

      {AREAS.map((area) => {
        const current = draft.areas?.[area] ?? defaultApprovalRules().areas[area];
        return (
          <Card key={area} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">{approvalAreaLabel(area, isRtl)}</p>
              {!canEdit && (
                <span className="text-[10px] text-amber-600 inline-flex items-center gap-1">
                  <Lock size={11} /> {isRtl ? 'التعديل للأدمن فقط' : 'Admin only to change'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {ROLES.map((role) => {
                const active = current.roles.includes(role);
                return (
                  <button
                    key={role}
                    disabled={!canEdit}
                    onClick={() => toggleRole(area, role)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer disabled:opacity-50 ${
                      active ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                    }`}
                  >
                    {active && <Check size={10} className="inline me-1" />}
                    {role}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 max-w-md">
              <Field
                label={isRtl ? 'الأقسام (بفاصلة)' : 'Departments (comma separated)'}
                hint={isRtl ? 'بتتقارن مع خانة القسم في ملف المستخدم' : 'matched against the department field on the user profile'}
              >
                <TextInput value={current.departments.join('، ')} onChange={(value) => setDepartments(area, value)} disabled={!canEdit} />
              </Field>
            </div>
          </Card>
        );
      })}

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-zinc-500 inline-flex items-center gap-1">
            <ShieldCheck size={12} /> {isRtl ? 'الجدول بيتحفظ في mrp_settings/approval_rules' : 'Stored in mrp_settings/approval_rules'}
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setDraft(defaultApprovalRules())} disabled={!canEdit}>
              {isRtl ? 'استرجاع الافتراضي' : 'Reset to default'}
            </Button>
            <Button size="sm" onClick={save} disabled={!canEdit || saving}>
              <Save size={13} /> {isRtl ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
