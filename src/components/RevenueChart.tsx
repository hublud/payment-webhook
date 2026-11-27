"use client";

import { useState } from "react";
import type { DashboardSummary } from "@/lib/types";
import { formatCurrency } from "./Formatters";

interface RevenueChartProps {
  summary: DashboardSummary;
  hasDateFilter?: boolean;
}

export function RevenueChart({ summary, hasDateFilter }: RevenueChartProps) {
  const [chartMode, setChartMode] = useState<"monthly" | "daily">(
    summary.monthlySeries.length > 1 && !hasDateFilter ? "monthly" : "daily"
  );

  const activeBars =
    chartMode === "monthly"
      ? summary.monthlySeries.map((m) => ({
          key: m.month,
          label: m.label,
          shortLabel: m.label.split(" ")[0] ?? m.month,
          revenue: m.revenue,
          count: m.count,
        }))
      : summary.dailySeries.map((d) => ({
          key: d.date,
          label: d.label,
          shortLabel: d.label.split(" ")[1] ?? d.date.slice(8),
          revenue: d.revenue,
          count: d.count,
        }));

  const maxRevenue = Math.max(...activeBars.map((b) => b.revenue), 1);
  const maxPayerRevenue = Math.max(
    ...summary.topPayers.map((p) => p.revenue),
    1
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Revenue Bar Chart (Monthly / Daily toggle) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {chartMode === "monthly"
                ? "Monthly Collected Revenue"
                : hasDateFilter
                  ? "Daily Revenue (Selected Period)"
                  : "Daily Revenue (Last 14 Days)"}
            </h2>
            <p className="text-xs text-slate-500">
              Confirmed successful settlements · 9% share shown per period on hover
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="no-print inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode("monthly")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  chartMode === "monthly"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setChartMode("daily")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  chartMode === "daily"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Daily
              </button>
            </div>

            <div className="text-right">
              <span className="text-[11px] font-medium text-slate-500">Today</span>
              <p className="text-xs font-semibold tabular-nums text-emerald-700 sm:text-sm">
                {formatCurrency(summary.todayRevenue)}
              </p>
            </div>
          </div>
        </div>

        {activeBars.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-xs text-slate-400">
            No successful payments in this period.
          </div>
        ) : (
          <div className="flex h-44 items-end gap-1.5 pt-6">
            {activeBars.map((bar) => {
              const pct =
                bar.revenue > 0
                  ? Math.max((bar.revenue / maxRevenue) * 100, 6)
                  : 3;
              return (
                <div
                  key={bar.key}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end min-w-0"
                >
                  <div className="pointer-events-none absolute -top-3 z-10 hidden whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white shadow-md group-hover:block">
                    <div>
                      {bar.label}: {formatCurrency(bar.revenue)} ({bar.count})
                    </div>
                    <div className="text-emerald-300">
                      9%: {formatCurrency(bar.revenue * 0.09)}
                    </div>
                  </div>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full rounded-t-md transition-all ${
                        bar.revenue > 0
                          ? "bg-emerald-500 group-hover:bg-emerald-600"
                          : "bg-slate-100 group-hover:bg-slate-200"
                      }`}
                    />
                  </div>
                  <span className="mt-2 max-w-full truncate text-[10px] text-slate-400">
                    {bar.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Taxpayers & Payment Channels */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Top Payers (Filtered Period)
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Highest contributors across successful payments
          </p>

          {summary.topPayers.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No successful payments recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.topPayers.map((item, idx) => {
                const pct = Math.max(
                  (item.revenue / maxPayerRevenue) * 100,
                  4
                );
                return (
                  <div key={`${item.name}-${idx}`}>
                    <div className="mb-1 flex items-center justify-between text-xs gap-2">
                      <span className="truncate font-medium text-slate-700">
                        {item.name}
                      </span>
                      <span className="shrink-0 tabular-nums font-semibold text-slate-900">
                        {formatCurrency(item.revenue)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-800"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {summary.byChannel.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-medium text-slate-500">
              Payment Channels
            </p>
            <div className="flex flex-wrap gap-1.5">
              {summary.byChannel.map((ch) => (
                <span
                  key={ch.name}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700"
                >
                  <span>{ch.name}</span>
                  <span className="text-slate-400">({ch.count})</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
