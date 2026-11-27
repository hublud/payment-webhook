import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { importPaymentsBatch } from "@/lib/db";
import { normalizePaymentPayload, normalizeStatus } from "@/lib/parser";
import type { PaymentStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ImportMapping {
  reference?: string;
  amount?: string;
  status?: string;
  payer_name?: string;
  payer_email?: string;
  payer_phone?: string;
  payer_id?: string;
  tax_type?: string;
  channel?: string;
  paid_at?: string;
  currency?: string;
}

function excelSerialOrDateToIso(value: unknown, fallbackIso: string): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Excel serial date (days since 1899-12-30)
    if (value > 20000 && value < 100000) {
      const ms = Math.round((value - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
  }
  if (typeof value === "string" && value.trim() !== "") {
    const trimmed = value.trim();
    const numeric = Number(trimmed);
    if (/^\d+(\.\d+)?$/.test(trimmed) && numeric > 20000 && numeric < 100000) {
      const ms = Math.round((numeric - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallbackIso;
}

function buildNormalizedItem(
  row: Record<string, unknown>,
  mapping: ImportMapping | undefined,
  defaultStatus: PaymentStatus,
  receivedAt: string
) {
  // Build a mapped record if explicit mapping is provided, falling back to auto-detection
  const mapped: Record<string, unknown> = { ...row };
  if (mapping) {
    if (mapping.reference && row[mapping.reference] !== undefined) {
      mapped.reference = row[mapping.reference];
    }
    if (mapping.amount && row[mapping.amount] !== undefined) {
      mapped.amount = row[mapping.amount];
    }
    if (mapping.status && row[mapping.status] !== undefined) {
      mapped.status = row[mapping.status];
    }
    if (mapping.payer_name && row[mapping.payer_name] !== undefined) {
      mapped.payerName = row[mapping.payer_name];
    }
    if (mapping.payer_email && row[mapping.payer_email] !== undefined) {
      mapped.payerEmail = row[mapping.payer_email];
    }
    if (mapping.payer_phone && row[mapping.payer_phone] !== undefined) {
      mapped.payerPhone = row[mapping.payer_phone];
    }
    if (mapping.payer_id && row[mapping.payer_id] !== undefined) {
      mapped.payerId = row[mapping.payer_id];
    }
    if (mapping.tax_type && row[mapping.tax_type] !== undefined) {
      mapped.taxType = row[mapping.tax_type];
    }
    if (mapping.channel && row[mapping.channel] !== undefined) {
      mapped.channel = row[mapping.channel];
    }
    if (mapping.currency && row[mapping.currency] !== undefined) {
      mapped.currency = row[mapping.currency];
    }
    if (mapping.paid_at && row[mapping.paid_at] !== undefined) {
      mapped.paidAt = excelSerialOrDateToIso(row[mapping.paid_at], receivedAt);
    }
  }

  const parsed = normalizePaymentPayload(mapped, receivedAt, false);

  // If no reference column was found, generate a deterministic hash from row data so re-uploads deduplicate cleanly
  const hasExplicitRef = Boolean(
    mapping?.reference
      ? row[mapping.reference]
      : parsed.has_explicit_reference
  );
  if (!hasExplicitRef) {
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify(row))
      .digest("hex")
      .slice(0, 10)
      .toUpperCase();
    parsed.reference = `IMP-${hash}`;
  }

  if (parsed.status === "unknown") {
    parsed.status = normalizeStatus(defaultStatus) !== "unknown" ? defaultStatus : "success";
  }

  if (!mapping?.paid_at && parsed.paid_at === receivedAt) {
    // Also check if any date-like field held an Excel serial number
    for (const [k, v] of Object.entries(row)) {
      if (/date|paid|time/i.test(k) && v !== undefined && v !== null && v !== "") {
        parsed.paid_at = excelSerialOrDateToIso(v, receivedAt);
        break;
      }
    }
  }

  parsed.event_type = "excel.import";
  if (!parsed.provider || parsed.provider === "paykaduna") {
    parsed.provider = "excel-import";
  }

  return {
    parsed,
    rawPayload: JSON.stringify(row, null, 2),
  };
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    const receivedAt = new Date().toISOString();

    let rows: Record<string, unknown>[] = [];
    let mapping: ImportMapping | undefined;
    let defaultStatus: PaymentStatus = "success";
    let fileName = "spreadsheet.xlsx";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { ok: false, error: "No spreadsheet file provided" },
          { status: 400 }
        );
      }
      fileName = file.name || fileName;
      const sheetNameParam = formData.get("sheetName");
      const statusParam = formData.get("defaultStatus");
      if (typeof statusParam === "string") {
        defaultStatus = normalizeStatus(statusParam);
      }
      const mappingParam = formData.get("mapping");
      if (typeof mappingParam === "string" && mappingParam.trim() !== "") {
        mapping = JSON.parse(mappingParam) as ImportMapping;
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const workbook = XLSX.read(buf, { type: "buffer", cellDates: true });
      const targetSheet =
        typeof sheetNameParam === "string" && workbook.SheetNames.includes(sheetNameParam)
          ? sheetNameParam
          : workbook.SheetNames[0];
      if (!targetSheet) {
        return NextResponse.json(
          { ok: false, error: "Workbook contains no sheets" },
          { status: 400 }
        );
      }
      rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[targetSheet],
        { defval: "" }
      );
    } else {
      const body = (await request.json()) as {
        rows?: Record<string, unknown>[];
        mapping?: ImportMapping;
        defaultStatus?: PaymentStatus;
        fileName?: string;
      };
      rows = Array.isArray(body.rows) ? body.rows : [];
      mapping = body.mapping;
      if (body.defaultStatus) {
        defaultStatus = normalizeStatus(body.defaultStatus);
      }
      if (body.fileName) {
        fileName = body.fileName;
      }
    }

    // Filter completely empty rows
    const nonEmptyRows = rows.filter((r) =>
      Object.values(r).some(
        (v) => v !== null && v !== undefined && String(v).trim() !== ""
      )
    );

    if (nonEmptyRows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No non-empty rows found in file" },
        { status: 400 }
      );
    }

    const items = nonEmptyRows.map((row) => ({
      ...buildNormalizedItem(row, mapping, defaultStatus, receivedAt),
      fileName,
    }));

    const { imported, updated } = await importPaymentsBatch(items);

    return NextResponse.json({
      ok: true,
      total: items.length,
      imported,
      updated,
      fileName,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to import spreadsheet",
      },
      { status: 400 }
    );
  }
}
