import type { PaymentStatus } from "@/lib/types";

export function formatCurrency(amount: number, currency = "NGN"): string {
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${currency || "NGN"} ${(amount || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatPrettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export const STATUS_STYLES: Record<
  PaymentStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  success: {
    label: "Success",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20",
    dotClass: "bg-emerald-500",
  },
  pending: {
    label: "Pending",
    badgeClass: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20",
    dotClass: "bg-amber-500",
  },
  failed: {
    label: "Failed",
    badgeClass: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20",
    dotClass: "bg-rose-500",
  },
  reversed: {
    label: "Reversed",
    badgeClass: "bg-purple-50 text-purple-700 ring-1 ring-purple-600/20",
    dotClass: "bg-purple-500",
  },
  unknown: {
    label: "Unknown",
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-slate-500/20",
    dotClass: "bg-slate-400",
  },
};
