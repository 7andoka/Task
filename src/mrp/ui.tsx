import React from 'react';
import { X, Search, ChevronLeft, ChevronRight, AlertTriangle, Info } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={cn('bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm', className)}>
    {children}
  </div>
);

export const SectionTitle: React.FC<{ title: string; subtitle?: string; action?: React.ReactNode }> = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
    <div>
      <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">{title}</h3>
      {subtitle && <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const Badge: React.FC<{ children: React.ReactNode; tone?: 'emerald' | 'amber' | 'red' | 'zinc' | 'blue'; className?: string }> = ({
  children,
  tone = 'zinc',
  className,
}) => {
  const tones: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    red: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30',
    blue: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30',
    zinc: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  };
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  );
};

export const Banner: React.FC<{ tone?: 'info' | 'warning' | 'error'; children: React.ReactNode }> = ({ tone = 'info', children }) => {
  const styles = {
    info: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-500/10 dark:border-blue-500/30 dark:text-blue-200',
    warning: 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200',
    error: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-200',
  }[tone];
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div className={cn('flex items-start gap-2 p-3 rounded-xl border text-[11px] font-semibold leading-relaxed', styles)}>
      <Icon size={14} className="shrink-0 mt-0.5" />
      <div className="space-y-1">{children}</div>
    </div>
  );
};

export const Button: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  title?: string;
}> = ({ children, onClick, variant = 'primary', size = 'md', disabled, type = 'button', className, title }) => {
  const variants = {
    primary: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20',
    outline: 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800',
    ghost: 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800',
    danger: 'bg-red-600 hover:bg-red-700 text-white',
  }[variant];
  const sizes = { sm: 'px-2.5 py-1.5 text-[11px]', md: 'px-3.5 py-2 text-xs' }[size];
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        variants,
        sizes,
        className,
      )}
    >
      {children}
    </button>
  );
};

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string; required?: boolean }> = ({
  label,
  hint,
  children,
  className,
  required,
}) => (
  <label className={cn('block space-y-1', className)}>
    <span className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
      {label}
      {required && <span className="text-red-500">*</span>}
    </span>
    {children}
    {hint && <span className="block text-[10px] text-zinc-400 leading-snug">{hint}</span>}
  </label>
);

const inputClass =
  'w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-60';

export const TextInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
  className?: string;
  list?: string;
}> = ({ value, onChange, placeholder, type = 'text', disabled, className, list }) => (
  <input
    type={type}
    value={value ?? ''}
    disabled={disabled}
    list={list}
    onChange={(event) => onChange(event.target.value)}
    placeholder={placeholder}
    className={cn(inputClass, className)}
  />
);

export const NumberInput: React.FC<{
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  disabled?: boolean;
  placeholder?: string;
}> = ({ value, onChange, step = 1, min, disabled, placeholder }) => (
  <input
    type="number"
    value={Number.isFinite(value) ? value : 0}
    step={step}
    min={min}
    disabled={disabled}
    placeholder={placeholder}
    onChange={(event) => onChange(parseFloat(event.target.value) || 0)}
    className={inputClass}
  />
);

export const Select: React.FC<{
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}> = ({ value, onChange, options, placeholder, disabled, className }) => (
  <select
    value={value ?? ''}
    disabled={disabled}
    onChange={(event) => onChange(event.target.value)}
    className={cn(inputClass, 'cursor-pointer', className)}
  >
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

export const Toggle: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }> = ({
  checked,
  onChange,
  label,
  disabled,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={cn(
      'flex items-center gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50',
      checked
        ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-300'
        : 'bg-zinc-50 border-zinc-200 text-zinc-500 dark:bg-zinc-800/60 dark:border-zinc-700 dark:text-zinc-400',
    )}
  >
    <span className={cn('h-3.5 w-3.5 rounded-full border', checked ? 'bg-emerald-600 border-emerald-600' : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-600')} />
    {label}
  </button>
);

export const SearchInput: React.FC<{ value: string; onChange: (value: string) => void; placeholder: string }> = ({
  value,
  onChange,
  placeholder,
}) => (
  <div className="relative">
    <Search size={14} className="absolute top-2.5 start-3 text-zinc-400" />
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={cn(inputClass, 'ps-8')}
    />
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}> = ({ open, onClose, title, subtitle, children, footer, wide }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} />
      <div
        className={cn(
          'relative w-full bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl my-4',
          wide ? 'max-w-6xl' : 'max-w-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-3 p-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">{title}</h3>
            {subtitle && <p className="text-[11px] text-zinc-500 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 max-h-[70vh] overflow-y-auto">{children}</div>
        {footer && <div className="p-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{ title: string; hint?: string; action?: React.ReactNode; icon?: React.ReactNode }> = ({
  title,
  hint,
  action,
  icon,
}) => (
  <div className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-center">
    <div className="h-10 w-10 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">{icon}</div>
    <p className="text-xs font-extrabold text-zinc-700 dark:text-zinc-200">{title}</p>
    {hint && <p className="text-[11px] text-zinc-500 max-w-md leading-relaxed">{hint}</p>}
    {action}
  </div>
);

export const Pagination: React.FC<{ page: number; pageCount: number; total: number; onChange: (page: number) => void; isRtl: boolean }> = ({
  page,
  pageCount,
  total,
  onChange,
  isRtl,
}) => (
  <div className="flex items-center justify-between gap-2 p-3 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-500">
    <span className="font-semibold">
      {isRtl ? `${total} سجل` : `${total} records`}
    </span>
    <div className="flex items-center gap-1">
      <button
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
      >
        {isRtl ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
      </button>
      <span className="px-2 font-bold text-zinc-700 dark:text-zinc-200">
        {page} / {Math.max(1, pageCount)}
      </span>
      <button
        onClick={() => onChange(Math.min(pageCount, page + 1))}
        disabled={page >= pageCount}
        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
      >
        {isRtl ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
      </button>
    </div>
  </div>
);

export const StatCard: React.FC<{ label: string; value: string; hint?: string; tone?: 'emerald' | 'amber' | 'red' | 'blue' }> = ({
  label,
  value,
  hint,
  tone = 'emerald',
}) => {
  const tones = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    red: 'text-red-600 dark:text-red-400',
    blue: 'text-blue-600 dark:text-blue-400',
  }[tone];
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5">
      <p className="text-[10px] font-extrabold text-zinc-500 uppercase tracking-wide">{label}</p>
      <p className={cn('text-xl font-black mt-1', tones)}>{value}</p>
      {hint && <p className="text-[10px] text-zinc-400 mt-0.5">{hint}</p>}
    </div>
  );
};

export const Table: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={cn('overflow-x-auto', className)}>
    <table className="w-full text-[11px]">{children}</table>
  </div>
);

export const Th: React.FC<{ children?: React.ReactNode; className?: string }> = ({ children, className }) => (
  <th
    className={cn(
      'text-start font-extrabold text-zinc-500 dark:text-zinc-400 px-3 py-2 border-b border-zinc-100 dark:border-zinc-800 whitespace-nowrap bg-zinc-50/60 dark:bg-zinc-800/30',
      className,
    )}
  >
    {children}
  </th>
);

export const Td: React.FC<{ children?: React.ReactNode; className?: string; colSpan?: number; style?: React.CSSProperties }> = ({ children, className, colSpan, style }) => (
  <td
    colSpan={colSpan}
    style={style}
    className={cn('px-3 py-2 border-b border-zinc-50 dark:border-zinc-800/60 text-zinc-700 dark:text-zinc-300 align-top', className)}
  >
    {children}
  </td>
);
