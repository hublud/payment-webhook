import type { DashboardSummary, PaymentStatus } from "./types";

export interface SummaryRow {
  status: PaymentStatus;
  amount: number;
  tax_type: string | null;
  channel: string | null;
  payer_name?: string | null;
  payer_id?: string | null;
  paid_at: string;
}

export function computeDashboardSummary(
  rows: SummaryRow[],
  range?: { from?: string; to?: string }
): DashboardSummary {
  let totalRevenue = 0;
  let successCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  let reversedCount = 0;
  let unknownCount = 0;
  let todayRevenue = 0;
  let todayCount = 0;

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const dailyMap = new Map<string, { revenue: number; count: number }>();
  const monthlyMap = new Map<string, { revenue: number; count: number }>();
  const payerMap = new Map<
    string,
    { name: string; payerId: string | null; revenue: number; count: number }
  >();
  const taxMap = new Map<string, { revenue: number; count: number }>();
  const channelMap = new Map<string, { revenue: number; count: number }>();

  // If filtering by an explicit range up to 31 days, seed each day in that range;
  // otherwise seed the last 14 days when unfiltered.
  const hasExplicitRange = Boolean(range?.from || range?.to);
  if (hasExplicitRange && range?.from && range?.to) {
    const start = new Date(`${range.from.slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${range.to.slice(0, 10)}T00:00:00Z`);
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (diffDays >= 0 && diffDays <= 31) {
      for (let i = 0; i <= diffDays; i++) {
        const d = new Date(start);
        d.setUTCDate(start.getUTCDate() + i);
        dailyMap.set(d.toISOString().slice(0, 10), { revenue: 0, count: 0 });
      }
    }
  } else if (!hasExplicitRange) {
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), { revenue: 0, count: 0 });
    }
  }

  for (const row of rows) {
    const amt = Number(row.amount) || 0;
    const dayKey = (row.paid_at || "").slice(0, 10);
    const monthKey = (row.paid_at || "").slice(0, 7);

    if (row.status === "success") {
      successCount++;
      totalRevenue += amt;
      if (dayKey === todayPrefix) {
        todayRevenue += amt;
      }

      if (dayKey) {
        if (hasExplicitRange || dailyMap.has(dayKey)) {
          const entry = dailyMap.get(dayKey) ?? { revenue: 0, count: 0 };
          entry.revenue += amt;
          entry.count += 1;
          dailyMap.set(dayKey, entry);
        }
      }

      if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
        const mEntry = monthlyMap.get(monthKey) ?? { revenue: 0, count: 0 };
        mEntry.revenue += amt;
        mEntry.count += 1;
        monthlyMap.set(monthKey, mEntry);
      }

      const payerDisplay = row.payer_name?.trim() || row.payer_id?.trim() || "Unknown Payer";
      const payerKey = `${payerDisplay.toLowerCase()}::${row.payer_id ?? ""}`;
      const pEntry = payerMap.get(payerKey) ?? {
        name: payerDisplay,
        payerId: row.payer_id ?? null,
        revenue: 0,
        count: 0,
      };
      pEntry.revenue += amt;
      pEntry.count += 1;
      payerMap.set(payerKey, pEntry);

      const taxKey = row.tax_type?.trim() || "Unspecified Tax / Rent";
      const taxEntry = taxMap.get(taxKey) ?? { revenue: 0, count: 0 };
      taxEntry.revenue += amt;
      taxEntry.count += 1;
      taxMap.set(taxKey, taxEntry);

      const channelKey = row.channel?.trim() || "Unspecified";
      const chanEntry = channelMap.get(channelKey) ?? { revenue: 0, count: 0 };
      chanEntry.revenue += amt;
      chanEntry.count += 1;
      channelMap.set(channelKey, chanEntry);
    } else if (row.status === "pending") {
      pendingCount++;
    } else if (row.status === "failed") {
      failedCount++;
    } else if (row.status === "reversed") {
      reversedCount++;
    } else {
      unknownCount++;
    }

    if (dayKey === todayPrefix) {
      todayCount++;
    }
  }

  const totalTransactions = rows.length;
  const completedAttempts = successCount + failedCount;
  const successRate =
    completedAttempts > 0
      ? Math.round((successCount / completedAttempts) * 1000) / 10
      : totalTransactions > 0
        ? Math.round((successCount / totalTransactions) * 1000) / 10
        : 0;
  const averageAmount = successCount > 0 ? totalRevenue / successCount : 0;

  const dailySeries = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-31)
    .map(([date, val]) => ({
      date,
      label: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-NG", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      revenue: val.revenue,
      count: val.count,
    }));

  const monthlySeries = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, val]) => ({
      month,
      label: new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-NG", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      revenue: val.revenue,
      count: val.count,
    }));

  const topPayers = Array.from(payerMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const byTaxType = Array.from(taxMap.entries())
    .map(([name, val]) => ({ name, ...val }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const byChannel = Array.from(channelMap.entries())
    .map(([name, val]) => ({ name, ...val }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  return {
    totalRevenue,
    totalTransactions,
    successCount,
    pendingCount,
    failedCount,
    reversedCount,
    unknownCount,
    successRate,
    averageAmount,
    todayRevenue,
    todayCount,
    dailySeries,
    monthlySeries,
    topPayers,
    byTaxType,
    byChannel,
  };
}
