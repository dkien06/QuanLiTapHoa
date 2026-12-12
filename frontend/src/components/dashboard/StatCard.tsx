import React from 'react';

export type StatCardTone = 'blue' | 'indigo' | 'emerald' | 'amber' | 'violet' | 'rose';

interface Props {
  label: string;
  icon: React.ReactNode;
  tone?: StatCardTone;
  value?: React.ReactNode;
  valueClassName?: string;
  loading?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
}

const toneClass: Record<StatCardTone, string> = {
  blue: 'bg-blue-50 text-blue-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  violet: 'bg-violet-50 text-violet-600',
  rose: 'bg-rose-50 text-rose-600',
};

export const StatCard: React.FC<Props> = ({
  label, icon, tone = 'blue', value, valueClassName = 'text-slate-900', loading = false, onClick, children,
}) => {
  const content = loading ? <>
    <div className="flex items-center justify-between"><div className="h-4 w-28 animate-pulse rounded bg-slate-200" /><div className="h-8 w-8 animate-pulse rounded-xl bg-slate-100" /></div>
    <div className="mt-3 h-7 w-36 animate-pulse rounded bg-slate-200" />
    <div className="mt-2 h-3.5 w-28 animate-pulse rounded bg-slate-100" />
  </> : <>
    <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-slate-500">{label}</span><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${toneClass[tone]}`}>{icon}</span></div>
    {children ?? <p className={`mt-3 text-2xl font-bold ${valueClassName}`}>{value}</p>}
  </>;
  const className = `rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition ${onClick && !loading ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md' : ''}`;
  return onClick && !loading
    ? <button type="button" onClick={onClick} className={`${className} w-full text-left`}>{content}</button>
    : <div className={className}>{content}</div>;
};
