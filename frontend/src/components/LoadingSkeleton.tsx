import React from "react";

export const PageSkeleton: React.FC<{ cards?: number }> = ({ cards = 4 }) => {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading content">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="wc-card p-5 space-y-3">
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-8 w-16 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
      <div className="wc-card p-6 space-y-4">
        <div className="h-5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-52 w-full rounded-xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    </div>
  );
};
