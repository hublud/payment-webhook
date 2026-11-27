"use client";

import { useState } from "react";
import { Send, X } from "lucide-react";

interface SimulateModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

const DEFAULT_CUSTOM_JSON = JSON.stringify(
  {
    event: "payment.success",
    provider: "paykaduna",
    data: {
      reference: `PKD-CUSTOM-${Math.floor(1000 + Math.random() * 9000)}`,
      status: "success",
      amount: 150000,
      currency: "NGN",
      payerName: "Sadiq Suleiman",
      payerEmail: "sadiq@example.ng",
      payerPhone: "08030001122",
      tin: "KAD-881204",
      taxType: "Kaduna Tax on Rent",
      channel: "bank_transfer",
      paidAt: new Date().toISOString(),
    },
  },
  null,
  2
);

export function SimulateModal({ open, onClose, onSuccess }: SimulateModalProps) {
  const [preset, setPreset] = useState<string>("success");
  const [customPayload, setCustomPayload] = useState<string>(DEFAULT_CUSTOM_JSON);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset,
          customPayload: preset === "custom" ? customPayload : undefined,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to simulate webhook");
      }
      await onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send test webhook");
    } finally {
      setLoading(false);
    }
  }

  const presets = [
    {
      id: "success",
      title: "Successful Rent Tax Payment",
      desc: "Standard PayKaduna success notification (₦85,000)",
    },
    {
      id: "remita",
      title: "Remita / Gateway RRR Notification",
      desc: "Flat payload using rrr, status '00', and amountPaid (₦320,000)",
    },
    {
      id: "pending",
      title: "Pending Bank Transfer",
      desc: "Awaiting settlement confirmation (₦125,000)",
    },
    {
      id: "failed",
      title: "Failed Card Payment",
      desc: "Declined transaction payload (₦45,000)",
    },
    {
      id: "custom",
      title: "Custom JSON Payload",
      desc: "Paste any PayKaduna or gateway JSON body to verify parsing",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Send Test PayKaduna Webhook
            </h3>
            <p className="text-xs text-slate-500">
              Tests the parser, SQLite storage, and dashboard in real time
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-2">
            {presets.map((p) => (
              <label
                key={p.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                  preset === p.id
                    ? "border-emerald-600 bg-emerald-50/50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="preset"
                  value={p.id}
                  checked={preset === p.id}
                  onChange={() => setPreset(p.id)}
                  className="mt-1 accent-emerald-600"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900">{p.title}</p>
                  <p className="text-xs text-slate-500">{p.desc}</p>
                </div>
              </label>
            ))}
          </div>

          {preset === "custom" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Custom Webhook JSON Body
              </label>
              <textarea
                rows={9}
                value={customPayload}
                onChange={(e) => setCustomPayload(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-emerald-300 focus:border-emerald-500 focus:outline-none"
                spellCheck={false}
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {loading ? "Sending..." : "Send Test Webhook"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
