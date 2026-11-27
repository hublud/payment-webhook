"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FlaskConical,
  Percent,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  TrendingUp,
  Webhook,
  X,
  XCircle,
} from "lucide-react";
import type {
  DashboardSummary,
  PaymentRecord,
  PaymentSortOption,
  WebhookLogRecord,
} from "@/lib/types";
import {
  formatCurrency,
  formatDateTime,
  formatPrettyJson,
  STATUS_STYLES,
} from "./Formatters";
import { RevenueChart } from "./RevenueChart";
import { PayloadInspector } from "./PayloadInspector";
import { SimulateModal } from "./SimulateModal";
import { IntegrationGuide } from "./IntegrationGuide";
import { ImportModal } from "./ImportModal";

interface DashboardClientProps {
  initialPayments: PaymentRecord[];
  initialTotal: number;
  initialSummary: DashboardSummary;
  initialLogs: WebhookLogRecord[];
  secretConfigured: boolean;
  storageBackend: "supabase" | "sqlite";
}

type ActiveTab = "transactions" | "logs" | "integration";
type QuickRangePreset = "all" | "today" | "this_month" | "last_30" | "last_7" | "custom";

function getLocalDateStr(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthBounds(monthValue: string): { from: string; to: string } {
  const [yearStr, monthStr] = monthValue.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return { from: "", to: "" };
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${monthValue}-01`,
    to: `${monthValue}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function DashboardClient({
  initialPayments,
  initialTotal,
  initialSummary,
  initialLogs,
  secretConfigured,
  storageBackend,
}: DashboardClientProps) {
  const [payments, setPayments] = useState<PaymentRecord[]>(initialPayments);
  const [total, setTotal] = useState<number>(initialTotal);
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [logs, setLogs] = useState<WebhookLogRecord[]>(initialLogs);

  const [activeTab, setActiveTab] = useState<ActiveTab>("transactions");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [activePreset, setActivePreset] = useState<QuickRangePreset>("all");
  const [sortBy, setSortBy] = useState<PaymentSortOption>("date_desc");
  const [includeTest, setIncludeTest] = useState<boolean>(true);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toISOString()
  );

  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(
    null
  );
  const [simulateOpen, setSimulateOpen] = useState<boolean>(false);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      params.set("sortBy", sortBy);
      params.set("includeTest", includeTest ? "true" : "false");
      params.set("limit", "200");

      const [payRes, logRes] = await Promise.all([
        fetch(`/api/payments?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/logs?limit=50", { cache: "no-store" }),
      ]);

      if (payRes.ok) {
        const payData = (await payRes.json()) as {
          payments: PaymentRecord[];
          total: number;
          summary: DashboardSummary;
        };
        setPayments(payData.payments);
        setTotal(payData.total);
        setSummary(payData.summary);
      }
      if (logRes.ok) {
        const logData = (await logRes.json()) as { logs: WebhookLogRecord[] };
        setLogs(logData.logs);
      }
      setLastSyncedAt(new Date().toISOString());
    } finally {
      setIsRefreshing(false);
    }
  }, [search, statusFilter, fromDate, toDate, sortBy, includeTest]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchDashboardData();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      void fetchDashboardData();
    }, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchDashboardData]);

  function handleMonthChange(monthVal: string, fromPreset = false) {
    setSelectedMonth(monthVal);
    if (!monthVal) {
      setFromDate("");
      setToDate("");
      setActivePreset("all");
      return;
    }
    const { from, to } = getMonthBounds(monthVal);
    setFromDate(from);
    setToDate(to);
    if (!fromPreset) {
      setActivePreset("custom");
    }
  }

  function applyQuickRange(preset: Exclude<QuickRangePreset, "custom">) {
    const now = new Date();
    const todayStr = getLocalDateStr(now);
    setActivePreset(preset);
    if (preset === "all") {
      setSelectedMonth("");
      setFromDate("");
      setToDate("");
      return;
    }
    if (preset === "today") {
      setSelectedMonth("");
      setFromDate(todayStr);
      setToDate(todayStr);
      return;
    }
    if (preset === "this_month") {
      const m = todayStr.slice(0, 7);
      handleMonthChange(m, true);
      return;
    }
    setSelectedMonth("");
    const start = new Date(now);
    start.setDate(start.getDate() - (preset === "last_30" ? 29 : 6));
    setFromDate(getLocalDateStr(start));
    setToDate(todayStr);
  }

  async function handleDeletePayment(id: string) {
    const res = await fetch(`/api/payments/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await fetchDashboardData();
    }
  }

  async function handleClearTestPayments() {
    const res = await fetch("/api/payments?testOnly=true", {
      method: "DELETE",
    });
    if (res.ok) {
      await fetchDashboardData();
    }
  }

  async function handleClearLogs() {
    const res = await fetch("/api/logs", { method: "DELETE" });
    if (res.ok) {
      await fetchDashboardData();
    }
  }

  function handleExportCsv() {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    params.set("sortBy", sortBy);
    params.set("includeTest", includeTest ? "true" : "false");
    window.location.href = `/api/payments/export?${params.toString()}`;
  }

  const hasTestRecords = payments.some((p) => p.is_test === 1);
  const hasDateFilter = Boolean(fromDate || toDate);
  const ninePercentAmount = summary.totalRevenue * 0.09;

  const statusTabs = [
    { id: "all", label: "All", count: summary.totalTransactions },
    { id: "success", label: "Success", count: summary.successCount },
    { id: "pending", label: "Pending", count: summary.pendingCount },
    { id: "failed", label: "Failed", count: summary.failedCount },
    { id: "reversed", label: "Reversed", count: summary.reversedCount },
  ];

  const activePeriodLabel =
    activePreset === "today"
      ? `Today (${fromDate})`
      : selectedMonth
        ? new Date(`${selectedMonth}-01T00:00:00Z`).toLocaleDateString("en-NG", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })
        : fromDate || toDate
          ? `${fromDate || "Start"} → ${toDate || "Today"}`
          : "All Time";

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                <Webhook className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                    PayKaduna Payment Dashboard
                  </h1>
                  <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-600/20 sm:inline-flex">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    /api/webhooks/paykaduna
                  </span>
                </div>
                <p className="truncate text-xs text-slate-500">
                  KadTaxOnRent ·{" "}
                  <span
                    className={
                      storageBackend === "supabase"
                        ? "font-medium text-emerald-700"
                        : "font-medium text-slate-600"
                    }
                  >
                    {storageBackend === "supabase"
                      ? "Supabase Cloud DB (24/7)"
                      : "Local SQLite DB"}
                  </span>{" "}
                  · Synced {new Date(lastSyncedAt).toLocaleTimeString()}
                </p>
              </div>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                autoRefresh
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
              title="Toggle 5s auto-polling"
            >
              <Activity className="h-3.5 w-3.5" />
              {autoRefresh ? "Live (5s)" : "Paused"}
            </button>

            <button
              onClick={() => void fetchDashboardData()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              <span>Import</span>
            </button>

            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>

            <button
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Print or Save PDF Report"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>

            <button
              onClick={() => setSimulateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shadow-xs"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Test</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {/* Global Reporting Period Bar (Month & Date Range Filters) */}
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Calendar className="h-4 w-4 text-emerald-600" />
                <span>Report Period:</span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  {activePeriodLabel}
                </span>
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "All Time" },
                    { id: "today", label: "Today" },
                    { id: "this_month", label: "This Month" },
                    { id: "last_30", label: "Last 30 Days" },
                    { id: "last_7", label: "Last 7 Days" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyQuickRange(item.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      activePreset === item.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="no-print grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-slate-500 shrink-0">
                  Month:
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-auto"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-slate-500 shrink-0">
                  From:
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setSelectedMonth("");
                    setActivePreset("custom");
                    setFromDate(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-auto"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-slate-500 shrink-0">
                  To:
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setSelectedMonth("");
                    setActivePreset("custom");
                    setToDate(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-auto"
                />
              </div>

              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => applyQuickRange("all")}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {/* KPI Cards (5 cards: Total Revenue followed immediately by 9% Card) */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 sm:gap-4">
          {/* 1. Total Collected Revenue */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Total Collected Revenue
              </span>
              <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-2xl">
              {formatCurrency(summary.totalRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Today: {formatCurrency(summary.todayRevenue)} ({summary.todayCount}{" "}
              events)
            </p>
          </div>

          {/* 2. 9% of Total Collected Revenue (placed immediately after Total Collected Revenue) */}
          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">
                9% of Total Revenue
              </span>
              <span className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700">
                <Percent className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-bold tracking-tight tabular-nums text-emerald-700 sm:text-2xl">
              {formatCurrency(ninePercentAmount)}
            </p>
            <p className="mt-1 text-xs text-emerald-700/80">
              9% share for {activePeriodLabel}
            </p>
          </div>

          {/* 3. Transactions */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Transactions
              </span>
              <span className="rounded-lg bg-slate-100 p-1.5 text-slate-600">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-2xl">
              {summary.totalTransactions.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.successCount} paid · {summary.pendingCount} pending ·{" "}
              {summary.failedCount} failed
            </p>
          </div>

          {/* 4. Success Rate */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Success Rate
              </span>
              <span className="rounded-lg bg-blue-50 p-1.5 text-blue-600">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-2xl">
              {summary.successRate}%
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Across {summary.successCount + summary.failedCount} finalized
              payments
            </p>
          </div>

          {/* 5. Average Payment */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2 lg:col-span-1 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Average Payment
              </span>
              <span className="rounded-lg bg-amber-50 p-1.5 text-amber-600">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-2xl">
              {formatCurrency(summary.averageAmount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Mean confirmed payment value
            </p>
          </div>
        </section>

        {/* Charts */}
        <RevenueChart summary={summary} hasDateFilter={hasDateFilter} />

        {/* Navigation Tabs */}
        <div className="no-print overflow-x-auto border-b border-slate-200">
          <nav className="-mb-px flex gap-6 whitespace-nowrap" aria-label="Dashboard sections">
            {(
              [
                {
                  id: "transactions",
                  label: `Transactions (${total})`,
                },
                {
                  id: "logs",
                  label: `Webhook Logs (${logs.length})`,
                },
                {
                  id: "integration",
                  label: "Endpoint & Integration",
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 pb-3 text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? "border-emerald-600 text-emerald-700"
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Tab 1: Transactions */}
        {activeTab === "transactions" && (
          <section className="space-y-4">
            {/* Filters & Sort toolbar */}
            <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {statusTabs.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setStatusFilter(st.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === st.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st.label}{" "}
                    <span className="ml-0.5 opacity-75">({st.count})</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ref, payer, TPUI..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as PaymentSortOption)
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-auto"
                    aria-label="Sort transactions"
                  >
                    <option value="date_desc">Date: Newest First</option>
                    <option value="date_asc">Date: Oldest First</option>
                    <option value="amount_desc">Amount: Highest First</option>
                    <option value="amount_asc">Amount: Lowest First</option>
                  </select>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeTest}
                    onChange={(e) => setIncludeTest(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  Include test
                </label>

                {hasTestRecords && (
                  <button
                    onClick={() => void handleClearTestPayments()}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear Test
                  </button>
                )}
              </div>
            </div>

            {/* Empty State */}
            {payments.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-xs">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Webhook className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  No payments match this filter
                </h3>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  {hasDateFilter
                    ? "Try clearing your month/date range filter, or import older payments."
                    : "Point PayKaduna to /api/webhooks/paykaduna, import an Excel/CSV file, or send a test webhook."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {hasDateFilter && (
                    <button
                      onClick={() => applyQuickRange("all")}
                      className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Show All Dates
                    </button>
                  )}
                  <button
                    onClick={() => setSimulateOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Send Test Payment
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Mobile Card List (< 768px) */}
                <div className="space-y-2.5 md:hidden">
                  {payments.map((p) => {
                    const st = STATUS_STYLES[p.status] ?? STATUS_STYLES.unknown;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPayment(p)}
                        className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs active:bg-slate-50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {p.payer_name || "Unknown Payer"}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {p.reference}
                              {p.payer_id ? ` · ${p.payer_id}` : ""}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold tabular-nums text-slate-900">
                              {formatCurrency(p.amount, p.currency)}
                            </p>
                            <span
                              className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${st.badgeClass}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`}
                              />
                              {st.label}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                          <span>{p.channel || p.provider || "—"}</span>
                          <span>{formatDateTime(p.paid_at)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop Table (>= 768px) */}
                <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs md:block">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left">
                      <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Reference</th>
                          <th className="px-4 py-3">Payer</th>
                          <th className="px-4 py-3">Channel</th>
                          <th className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setSortBy(
                                  sortBy === "amount_desc"
                                    ? "amount_asc"
                                    : "amount_desc"
                                )
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Amount
                              <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                setSortBy(
                                  sortBy === "date_desc"
                                    ? "date_asc"
                                    : "date_desc"
                                )
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Date
                              <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {payments.map((p) => {
                          const st =
                            STATUS_STYLES[p.status] ?? STATUS_STYLES.unknown;
                          return (
                            <tr
                              key={p.id}
                              onClick={() => setSelectedPayment(p)}
                              className="cursor-pointer transition-colors hover:bg-slate-50"
                            >
                              <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <span>{p.reference}</span>
                                  {p.is_test === 1 && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-amber-800">
                                      TEST
                                    </span>
                                  )}
                                  {p.delivery_count > 1 && (
                                    <span
                                      className="rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-600"
                                      title="Webhook retry/delivery count"
                                    >
                                      ×{p.delivery_count}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-medium text-slate-900">
                                  {p.payer_name || "Unknown Payer"}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {[p.payer_id, p.payer_email || p.payer_phone]
                                    .filter(Boolean)
                                    .join(" · ") || "—"}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                                {p.channel || p.provider || "—"}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                                {formatCurrency(p.amount, p.currency)}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${st.badgeClass}`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`}
                                  />
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                                {formatDateTime(p.paid_at)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* Tab 2: Webhook Delivery Logs */}
        {activeTab === "logs" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Incoming Webhook Request Log
                </h2>
                <p className="text-xs text-slate-500">
                  Every HTTP request received at{" "}
                  <code>/api/webhooks/paykaduna</code> or imported.
                </p>
              </div>
              {logs.length > 0 && (
                <button
                  onClick={() => void handleClearLogs()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Logs
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              {logs.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  No webhook requests logged yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {logs.map((log) => {
                    const isExpanded = expandedLogId === log.id;
                    const ok = log.status_code >= 200 && log.status_code < 300;
                    return (
                      <div key={log.id} className="text-xs">
                        <button
                          onClick={() =>
                            setExpandedLogId(isExpanded ? null : log.id)
                          }
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                ok
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {ok ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {log.status_code}
                            </span>
                            <span className="truncate font-mono font-medium text-slate-800">
                              {log.method} {log.path}
                            </span>
                            {log.deduplicated === 1 && (
                              <span className="hidden rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 sm:inline">
                                Retry
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-3 text-slate-500">
                            <span className="hidden sm:inline">
                              {log.source_ip || "unknown IP"}
                            </span>
                            <span>{formatDateTime(log.received_at)}</span>
                          </div>
                        </button>
                        {isExpanded && (
                          <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 space-y-3">
                            <div>
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Raw Body
                              </p>
                              <pre className="max-h-60 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                                {formatPrettyJson(log.raw_body)}
                              </pre>
                            </div>
                            {log.headers_json && (
                              <div>
                                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                  Headers
                                </p>
                                <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-700">
                                  {formatPrettyJson(log.headers_json)}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Tab 3: Integration */}
        {activeTab === "integration" && (
          <IntegrationGuide
            secretConfigured={secretConfigured}
            storageBackend={storageBackend}
          />
        )}
      </main>

      <PayloadInspector
        payment={selectedPayment}
        onClose={() => setSelectedPayment(null)}
        onDelete={handleDeletePayment}
      />

      <SimulateModal
        open={simulateOpen}
        onClose={() => setSimulateOpen(false)}
        onSuccess={fetchDashboardData}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSuccess={fetchDashboardData}
      />
    </div>
  );
}
