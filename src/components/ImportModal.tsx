"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import type { PaymentStatus } from "@/lib/types";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

type MappingFieldKey =
  | "reference"
  | "amount"
  | "status"
  | "payer_name"
  | "payer_email"
  | "payer_phone"
  | "payer_id"
  | "tax_type"
  | "channel"
  | "paid_at";

const MAPPING_FIELDS: Array<{
  key: MappingFieldKey;
  label: string;
  aliases: string[];
}> = [
  {
    key: "reference",
    label: "Reference / RRR",
    aliases: [
      "reference",
      "ref",
      "rrr",
      "transactionreference",
      "txref",
      "invoiceno",
      "invoicenumber",
      "receiptno",
      "billref",
      "paymentreference",
    ],
  },
  {
    key: "amount",
    label: "Amount",
    aliases: ["amount", "amountpaid", "total", "totalamount", "sum", "value"],
  },
  {
    key: "status",
    label: "Status",
    aliases: ["status", "paystatus", "paymentstatus", "transactionstatus", "state"],
  },
  {
    key: "payer_name",
    label: "Payer Name",
    aliases: [
      "payername",
      "payer",
      "customername",
      "taxpayer",
      "taxpayername",
      "tenantname",
      "fullname",
      "name",
    ],
  },
  {
    key: "payer_email",
    label: "Payer Email",
    aliases: ["email", "payeremail", "customeremail"],
  },
  {
    key: "payer_phone",
    label: "Phone",
    aliases: ["phone", "phonenumber", "payerphone", "mobile", "gsm"],
  },
  {
    key: "payer_id",
    label: "TPUI / TIN / Payer ID",
    aliases: ["tpui", "tin", "payerid", "taxid", "kadunaid", "propertyid", "customerid"],
  },
  {
    key: "tax_type",
    label: "Tax / Rent Type",
    aliases: [
      "taxtype",
      "revenuehead",
      "revenueitem",
      "itemname",
      "description",
      "narration",
      "purpose",
      "category",
    ],
  },
  {
    key: "channel",
    label: "Payment Channel",
    aliases: ["channel", "paymentchannel", "paymentmethod", "method", "bank", "bankname"],
  },
  {
    key: "paid_at",
    label: "Payment Date",
    aliases: ["datepaid", "paidat", "paymentdate", "transactiondate", "date", "createdat", "timestamp"],
  },
];

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function autoDetectMapping(
  headers: string[]
): Partial<Record<MappingFieldKey, string>> {
  const result: Partial<Record<MappingFieldKey, string>> = {};
  for (const field of MAPPING_FIELDS) {
    for (const h of headers) {
      const norm = normalizeHeader(h);
      if (field.aliases.includes(norm)) {
        result[field.key] = h;
        break;
      }
    }
  }
  return result;
}

export function ImportModal({ open, onClose, onSuccess }: ImportModalProps) {
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [mapping, setMapping] = useState<Partial<Record<MappingFieldKey, string>>>({});
  const [defaultStatus, setDefaultStatus] = useState<PaymentStatus>("success");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (!workbook || !selectedSheet || !workbook.Sheets[selectedSheet]) return [];
    const parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[selectedSheet],
      { defval: "" }
    );
    return parsed.filter((r) =>
      Object.values(r).some(
        (v) => v !== null && v !== undefined && String(v).trim() !== ""
      )
    );
  }, [workbook, selectedSheet]);

  const headers = useMemo(() => {
    if (rows.length === 0) return [];
    return Object.keys(rows[0]);
  }, [rows]);

  if (!open) return null;

  async function handleFileChange(file: File | null) {
    if (!file) return;
    setError(null);
    setResultMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        throw new Error("This file has no readable worksheets.");
      }
      const initialRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        wb.Sheets[firstSheet],
        { defval: "" }
      );
      const initialHeaders = initialRows.length > 0 ? Object.keys(initialRows[0]) : [];

      setWorkbook(wb);
      setFileName(file.name);
      setSheetNames(wb.SheetNames);
      setSelectedSheet(firstSheet);
      setMapping(autoDetectMapping(initialHeaders));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read file");
    }
  }

  function handleSheetChange(nextSheet: string) {
    setSelectedSheet(nextSheet);
    if (workbook && workbook.Sheets[nextSheet]) {
      const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[nextSheet],
        { defval: "" }
      );
      const sheetHeaders = sheetRows.length > 0 ? Object.keys(sheetRows[0]) : [];
      setMapping(autoDetectMapping(sheetHeaders));
    }
  }

  async function handleImport() {
    if (rows.length === 0) {
      setError("No data rows found in the selected sheet.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/payments/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows,
          mapping,
          defaultStatus,
          fileName,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        imported?: number;
        updated?: number;
        total?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Import failed");
      }
      setResultMsg(
        `Imported ${data.imported ?? 0} new record(s) and updated ${data.updated ?? 0} existing record(s).`
      );
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  function resetAndClose() {
    setWorkbook(null);
    setFileName("");
    setSheetNames([]);
    setSelectedSheet("");
    setMapping({});
    setError(null);
    setResultMsg(null);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Import Older Payments (Excel / CSV)
              </h3>
              <p className="text-xs text-slate-500">
                Upload .xlsx, .xls, or .csv files to save historical records into SQLite
              </p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* File Dropzone */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-6 text-center transition-colors hover:border-emerald-500 hover:bg-emerald-50/30">
            <Upload className="h-7 w-7 text-slate-400" />
            <span className="mt-2 text-sm font-medium text-slate-800">
              {fileName ? fileName : "Click to select an Excel (.xlsx / .xls) or CSV file"}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              {rows.length > 0
                ? `${rows.length.toLocaleString()} row(s) detected in "${selectedSheet}"`
                : "Columns are auto-matched and deduplicated by reference"}
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
          </label>

          {workbook && (
            <>
              {/* Sheet selector + default status */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Worksheet
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => handleSheetChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Default Status (if sheet has no Status column)
                  </label>
                  <select
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as PaymentStatus)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="success">Success (Paid)</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                    <option value="reversed">Reversed</option>
                  </select>
                </div>
              </div>

              {/* Column mapping */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Column Mapping
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {MAPPING_FIELDS.map((field) => (
                    <div
                      key={field.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <span className="text-xs font-medium text-slate-700">
                        {field.label}
                      </span>
                      <select
                        value={mapping[field.key] ?? ""}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value || undefined,
                          }))
                        }
                        className="w-40 rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="">— Auto / Skip —</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preview first 4 rows */}
              {rows.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Preview (First {Math.min(rows.length, 4)} Rows)
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-[11px]">
                      <thead className="bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          {headers.slice(0, 7).map((h) => (
                            <th key={h} className="px-3 py-2 whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {rows.slice(0, 4).map((r, idx) => (
                          <tr key={idx}>
                            {headers.slice(0, 7).map((h) => {
                              const val = r[h];
                              const display =
                                val instanceof Date
                                  ? val.toISOString().slice(0, 10)
                                  : String(val ?? "");
                              return (
                                <td
                                  key={h}
                                  className="px-3 py-1.5 text-slate-700 whitespace-nowrap max-w-[160px] truncate"
                                >
                                  {display}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {resultMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{resultMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {resultMsg ? "Done" : "Cancel"}
          </button>
          <button
            type="button"
            disabled={loading || rows.length === 0}
            onClick={() => void handleImport()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {loading
              ? "Importing..."
              : `Import ${rows.length > 0 ? rows.length.toLocaleString() : ""} Records`}
          </button>
        </div>
      </div>
    </div>
  );
}
