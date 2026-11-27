"use client";

import { useState } from "react";
import { Check, Copy, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import type { PaymentRecord } from "@/lib/types";
import {
  formatCurrency,
  formatDateTime,
  formatPrettyJson,
  STATUS_STYLES,
} from "./Formatters";

interface PayloadInspectorProps {
  payment: PaymentRecord | null;
  onClose: () => void;
  onDelete: (id: string) => Promise<void>;
}

export function PayloadInspector({
  payment,
  onClose,
  onDelete,
}: PayloadInspectorProps) {
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!payment) return null;

  const statusInfo = STATUS_STYLES[payment.status] ?? STATUS_STYLES.unknown;
  const formattedJson = formatPrettyJson(payment.raw_payload);
  const formattedHeaders = payment.headers_json
    ? formatPrettyJson(payment.headers_json)
    : "{}";

  async function handleCopy() {
    await navigator.clipboard.writeText(formattedJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleDelete() {
    if (!payment) return;
    setDeleting(true);
    try {
      await onDelete(payment.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  const fields: Array<[string, string | null | undefined]> = [
    ["Reference", payment.reference],
    ["Event Type", payment.event_type],
    ["Payer Name", payment.payer_name],
    ["Payer Email", payment.payer_email],
    ["Payer Phone", payment.payer_phone],
    ["TIN / Payer ID", payment.payer_id],
    ["Tax / Rent Type", payment.tax_type],
    ["Channel", payment.channel],
    ["Provider", payment.provider],
    ["Paid At", formatDateTime(payment.paid_at)],
    ["Received At", formatDateTime(payment.received_at)],
    ["Source IP", payment.source_ip],
    ["Deliveries", String(payment.delivery_count)],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusInfo.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} />
                {statusInfo.label}
              </span>
              {payment.is_test === 1 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  Test Event
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-lg font-bold tabular-nums text-slate-900">
              {formatCurrency(payment.amount, payment.currency)}
            </h3>
            <p className="font-mono text-xs text-slate-500">{payment.reference}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close inspector"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Signature status */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            {payment.signature_valid === 1 ? (
              <>
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="text-slate-700">
                  Webhook signature verified against <code>WEBHOOK_SECRET</code>.
                </span>
              </>
            ) : payment.signature_valid === 0 ? (
              <>
                <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
                <span className="text-rose-700">Signature check failed.</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="text-slate-600">
                  Accepted without signature check (<code>WEBHOOK_SECRET</code> not set or simulated).
                </span>
              </>
            )}
          </div>

          {/* Normalized fields */}
          <div>
            <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Parsed Payment Details
            </h4>
            <dl className="grid grid-cols-1 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0">
              {fields.map(([label, val]) => (
                <div
                  key={label}
                  className="border-b border-slate-100 px-3.5 py-2.5 last:border-b-0"
                >
                  <dt className="text-[11px] font-medium text-slate-400">{label}</dt>
                  <dd className="mt-0.5 break-all text-xs font-medium text-slate-800">
                    {val || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Raw JSON payload */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Raw Webhook JSON
              </h4>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-xs leading-relaxed text-emerald-300">
              {formattedJson}
            </pre>
          </div>

          {/* Headers */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Request Headers
            </h4>
            <pre className="max-h-44 overflow-auto rounded-lg bg-slate-100 p-3 font-mono text-[11px] text-slate-700">
              {formattedHeaders}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {deleting ? "Deleting..." : "Delete Record"}
          </button>
          <button
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
