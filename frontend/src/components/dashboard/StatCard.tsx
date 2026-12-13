import React from 'react';

export type StatCardTone = 'blue' | 'indigo' | 'emerald' | 'amber' | 'violet' | 'rose';

interface Props {
  label: string;
  icon?: React.ReactNode;
  tone?: StatCardTone;
  value?: React.ReactNode;
  valueClassName?: string;
  loading?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
}

const accentBorderClass: Record<StatCardTone, string> = {
  blue: 'border-l-4 border-l-blue-500',
  indigo: 'border-l-4 border-l-indigo-500',
  emerald: 'border-l-4 border-l-emerald-500',
  amber: 'border-l-4 border-l-amber-500',
  violet: 'border-l-4 border-l-violet-500',
  rose: 'border-l-4 border-l-rose-500',
};

export const StatCard: React.FC<Props> = ({
  label, tone = 'blue', value, valueClassName = 'text-slate-900', loading = false, onClick, children,
}) => {
  const content = loading ? <>
    <div className="h-4 w-28 animate-pulse rounded bg-slate-200" />
    <div className="mt-3 h-7 w-36 animate-pulse rounded bg-slate-200" />
    <div className="mt-2 h-3.5 w-28 animate-pulse rounded bg-slate-100" />
  </> : <>
    <span className="block text-xs font-medium text-slate-500">{label}</span>
    {children ?? <p className={`mt-2 text-2xl font-bold tabular-nums ${valueClassName}`}>{value}</p>}
  </>;
  const accent = accentBorderClass[tone] || '';
  const className = `rounded-xl border border-slate-200 bg-white p-5 transition ${accent} ${onClick && !loading ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm' : ''}`;
  return onClick && !loading
    ? <button type="button" onClick={onClick} className={`${className} w-full text-left`}>{content}</button>
    : <div className={className}>{content}</div>;
};
