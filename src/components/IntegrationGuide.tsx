"use client";

import { useState } from "react";
import { Check, Copy, Globe, KeyRound, Terminal } from "lucide-react";

interface IntegrationGuideProps {
  secretConfigured: boolean;
  storageBackend: "supabase" | "sqlite";
}

export function IntegrationGuide({
  secretConfigured,
  storageBackend,
}: IntegrationGuideProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const localEndpoint = `${origin}/api/webhooks/paykaduna`;
  const productionEndpoint = "https://kadtaxonrent.com.ng/api/webhooks/paykaduna";

  const curlSnippet = `curl -X POST ${localEndpoint} \\
  -H "Content-Type: application/json" \\
  -d '{
    "event": "payment.success",
    "reference": "PKD-2026-0001",
    "status": "success",
    "amount": 75000,
    "currency": "NGN",
    "payerName": "Ibrahim Musa",
    "payerEmail": "ibrahim@example.ng",
    "payerPhone": "08031234567",
    "tin": "KAD-104922",
    "taxType": "Tax on Rent",
    "channel": "bank_transfer"
  }'`;

  const forwarderSnippet = `// If https://kadtaxonrent.com.ng/api/webhooks/paykaduna runs on another backend,
// forward incoming PayKaduna webhooks to this dashboard URL:
await fetch("${localEndpoint}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    // Optional: include your WEBHOOK_SECRET if configured
    "x-paykaduna-signature": req.headers["x-paykaduna-signature"] || ""
  },
  body: JSON.stringify(req.body)
});`;

  async function copy(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-emerald-600" />
            Webhook Receiver Endpoints
          </div>
          <p className="mt-1 text-xs text-slate-500">
            This app exposes the exact route expected for PayKaduna payment callbacks.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Active Local Endpoint
              </span>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800">
                <span className="truncate">{localEndpoint}</span>
                <button
                  onClick={() => copy("local", localEndpoint)}
                  className="shrink-0 text-slate-500 hover:text-slate-900"
                >
                  {copiedKey === "local" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Production Target URL
              </span>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800">
                <span className="truncate">{productionEndpoint}</span>
                <button
                  onClick={() => copy("prod", productionEndpoint)}
                  className="shrink-0 text-slate-500 hover:text-slate-900"
                >
                  {copiedKey === "prod" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <KeyRound className="h-4 w-4 text-emerald-600" />
            Signature Verification & Accepted Fields
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Status:{" "}
            {secretConfigured ? (
              <span className="font-semibold text-emerald-700">
                Enforced (WEBHOOK_SECRET is configured)
              </span>
            ) : (
              <span className="font-medium text-amber-700">
                Open mode (set <code>WEBHOOK_SECRET</code> in <code>.env.local</code> to verify HMAC/Bearer signatures)
              </span>
            )}
          </p>
          <div className="mt-3 space-y-2 text-xs text-slate-600">
            <p>
              <strong className="text-slate-800">Database Mode:</strong>{" "}
              {storageBackend === "supabase" ? (
                <span className="font-semibold text-emerald-700">
                  Supabase PostgreSQL (Cloud 24/7)
                </span>
              ) : (
                <span>
                  Local SQLite. To view live across devices 24/7, set{" "}
                  <code>SUPABASE_URL</code> &amp;{" "}
                  <code>SUPABASE_SERVICE_ROLE_KEY</code> and run{" "}
                  <code>supabase/schema.sql</code>.
                </span>
              )}
            </p>
            <p>
              <strong className="text-slate-800">Supported signature headers:</strong>{" "}
              <code>x-paykaduna-signature</code>, <code>x-webhook-signature</code>,{" "}
              <code>x-signature</code>, <code>x-paystack-signature</code>,{" "}
              <code>Authorization: Bearer ...</code>
            </p>
            <p>
              <strong className="text-slate-800">Auto-parsed aliases:</strong>{" "}
              Handles flat JSON, nested <code>data</code>/<code>payment</code>/<code>transaction</code> objects, and arrays. Extracts{" "}
              <code>reference</code>/<code>rrr</code>/<code>txRef</code>,{" "}
              <code>amount</code>/<code>amountPaid</code>, <code>status</code> (including{" "}
              <code>00</code>/<code>paid</code>/<code>success</code>), payer info, and tax type.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Terminal className="h-4 w-4 text-slate-600" />
            Test via cURL
          </div>
          <button
            onClick={() => copy("curl", curlSnippet)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copiedKey === "curl" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy command
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-xs text-emerald-300">
          {curlSnippet}
        </pre>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Optional: Forward Events from kadtaxonrent.com.ng
            </h3>
            <p className="text-xs text-slate-500">
              If your live server already handles <code>/api/webhooks/paykaduna</code>, relay a copy here:
            </p>
          </div>
          <button
            onClick={() => copy("forwarder", forwarderSnippet)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copiedKey === "forwarder" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy snippet
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-xs text-slate-200">
          {forwarderSnippet}
        </pre>
      </div>
    </div>
  );
}
