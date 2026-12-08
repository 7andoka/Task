/**
 * Approval rights for stage 3.
 *
 * The app grants permissions per page (user.permissions holds page ids), so the MRP module
 * keeps its own approval table: which roles or departments may approve each area. Admin always
 * may. Everything else needs a match on the user's role or department. The table lives in
 * mrp_settings/approval_rules so an admin can change it without a code change.
 */
import { UserProfile } from '../types';
import { ApprovalArea, ApprovalRules } from './types';

export const defaultApprovalRules = (): ApprovalRules => ({
  id: 'approval_rules',
  areas: {
    procurement: {
      roles: ['Admin', 'Manager', 'Warehouse Manager'],
      departments: ['Procurement', 'Purchasing', 'المشتريات', 'المشتريات والتوريد'],
    },
    production: {
      roles: ['Admin', 'Manager', 'Warehouse Manager'],
      departments: ['Production', 'الإنتاج', 'إدارة الإنتاج'],
    },
    transfer: {
      roles: ['Admin', 'Manager', 'Warehouse Manager'],
      departments: ['Warehouse', 'المخازن', 'إدارة المخازن'],
    },
    subcontract: {
      roles: ['Admin', 'Manager'],
      departments: ['Production', 'Procurement', 'الإنتاج', 'المشتريات'],
    },
  },
});

export const approvalAreaLabel = (area: ApprovalArea, isRtl: boolean): string => {
  switch (area) {
    case 'procurement':
      return isRtl ? 'اعتماد طلبات الشراء' : 'Purchase requisitions';
    case 'production':
      return isRtl ? 'اعتماد أوامر الإنتاج' : 'Production orders';
    case 'transfer':
      return isRtl ? 'اعتماد التحويلات المخزنية' : 'Stock transfers';
    case 'subcontract':
      return isRtl ? 'اعتماد التشغيل لدى الغير' : 'Subcontracting';
    default:
      return area;
  }
};

const normalize = (value: string) => String(value || '').trim().toLowerCase();

export interface ApprovalCheck {
  allowed: boolean;
  reasonAr: string;
  reasonEn: string;
}

/** Whether this user may approve work in the given area. */
export const canApprove = (
  user: UserProfile | null | undefined,
  area: ApprovalArea,
  rules: ApprovalRules,
): ApprovalCheck => {
  if (!user) {
    return {
      allowed: false,
      reasonAr: 'مفيش مستخدم مسجل، فمينفعش تعتمد.',
      reasonEn: 'No signed-in user, so approval is not possible.',
    };
  }

  const roles = [user.role, ...(user.roles || [])].filter(Boolean).map((role) => normalize(String(role)));
  if (roles.includes('admin')) {
    return { allowed: true, reasonAr: '', reasonEn: '' };
  }

  const rule = rules.areas?.[area] ?? defaultApprovalRules().areas[area];
  const roleMatch = (rule.roles || []).some((role) => roles.includes(normalize(role)));
  const department = normalize(user.department || '');
  const departmentMatch = Boolean(department) && (rule.departments || []).some((dep) => normalize(dep) === department);

  if (roleMatch || departmentMatch) return { allowed: true, reasonAr: '', reasonEn: '' };

  const allowedRoles = (rule.roles || []).join(' / ');
  const allowedDepartments = (rule.departments || []).slice(0, 2).join(' / ');
  return {
    allowed: false,
    reasonAr: `الاعتماد في المسار ده محتاج صلاحية ${allowedRoles}${allowedDepartments ? ` أو قسم ${allowedDepartments}` : ''}. كلّم الأدمن لو المفروض تكون من ضمنهم.`,
    reasonEn: `Approving this needs one of these roles: ${allowedRoles}${allowedDepartments ? `, or a department such as ${allowedDepartments}` : ''}. Ask an admin if you should be included.`,
  };
};
