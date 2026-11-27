import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  DashboardSummary,
  PaymentRecord,
  PaymentSortOption,
  PaymentStatus,
  WebhookLogRecord,
} from "./types";
import type { ParsedPayment } from "./parser";
import { computeDashboardSummary, type SummaryRow } from "./summary";
import { getSupabaseAdmin, isSupabaseConfigured } from "./supabase";

export type StorageBackend = "supabase" | "sqlite";

export function getStorageBackend(): StorageBackend {
  return isSupabaseConfigured() ? "supabase" : "sqlite";
}

const globalForDb = globalThis as unknown as {
  __paykadunaDb?: DatabaseSync;
};

function getDbPath(): string {
  return process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.join(process.cwd(), "data", "payments.db");
}

async function getSqliteDb(): Promise<DatabaseSync> {
  if (globalForDb.__paykadunaDb) {
    return globalForDb.__paykadunaDb;
  }

  const { DatabaseSync: SqliteDatabaseSync } = await import("node:sqlite");
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new SqliteDatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'NGN',
      payer_name TEXT,
      payer_email TEXT,
      payer_phone TEXT,
      payer_id TEXT,
      tax_type TEXT,
      channel TEXT,
      provider TEXT,
      paid_at TEXT NOT NULL,
      received_at TEXT NOT NULL,
      signature_valid INTEGER,
      source_ip TEXT,
      headers_json TEXT,
      raw_payload TEXT NOT NULL,
      is_test INTEGER NOT NULL DEFAULT 0,
      delivery_count INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_payments_received_at ON payments(received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id TEXT PRIMARY KEY,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      signature_valid INTEGER,
      source_ip TEXT,
      headers_json TEXT,
      raw_body TEXT NOT NULL,
      error_message TEXT,
      payment_id TEXT,
      deduplicated INTEGER NOT NULL DEFAULT 0,
      received_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_webhook_logs_received_at ON webhook_logs(received_at DESC);
  `);

  globalForDb.__paykadunaDb = db;
  return db;
}

function boolToInt(val: boolean | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return val ? 1 : 0;
  return val ? 1 : 0;
}

function mapSupabasePayment(row: Record<string, unknown>): PaymentRecord {
  return {
    id: String(row.id),
    reference: String(row.reference),
    event_type: String(row.event_type ?? "payment.webhook"),
    status: (row.status as PaymentStatus) ?? "unknown",
    amount: Number(row.amount) || 0,
    currency: String(row.currency ?? "NGN"),
    payer_name: (row.payer_name as string | null) ?? null,
    payer_email: (row.payer_email as string | null) ?? null,
    payer_phone: (row.payer_phone as string | null) ?? null,
    payer_id: (row.payer_id as string | null) ?? null,
    tax_type: (row.tax_type as string | null) ?? null,
    channel: (row.channel as string | null) ?? null,
    provider: (row.provider as string | null) ?? null,
    paid_at: String(row.paid_at),
    received_at: String(row.received_at),
    signature_valid: boolToInt(row.signature_valid as boolean | null | undefined),
    source_ip: (row.source_ip as string | null) ?? null,
    headers_json: (row.headers_json as string | null) ?? null,
    raw_payload: String(row.raw_payload ?? "{}"),
    is_test: row.is_test ? 1 : 0,
    delivery_count: Number(row.delivery_count) || 1,
  };
}

function mapSupabaseLog(row: Record<string, unknown>): WebhookLogRecord {
  return {
    id: String(row.id),
    method: String(row.method),
    path: String(row.path),
    status_code: Number(row.status_code) || 200,
    signature_valid: boolToInt(row.signature_valid as boolean | null | undefined),
    source_ip: (row.source_ip as string | null) ?? null,
    headers_json: (row.headers_json as string | null) ?? null,
    raw_body: String(row.raw_body ?? ""),
    error_message: (row.error_message as string | null) ?? null,
    payment_id: (row.payment_id as string | null) ?? null,
    deduplicated: row.deduplicated ? 1 : 0,
    received_at: String(row.received_at),
  };
}

export async function upsertPayment(params: {
  parsed: ParsedPayment;
  rawPayload: string;
  signatureValid: boolean | null;
  sourceIp: string | null;
  headersJson: string;
  receivedAt: string;
}): Promise<{ id: string; deduplicated: boolean }> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { data: existing, error: lookupErr } = await sb
      .from("payments")
      .select(
        "id, status, amount, currency, payer_name, payer_email, payer_phone, payer_id, tax_type, channel, provider, signature_valid, source_ip, delivery_count"
      )
      .eq("reference", params.parsed.reference)
      .maybeSingle();

    if (lookupErr) throw new Error(lookupErr.message);

    if (existing) {
      const shouldReplaceStatus =
        existing.status !== "success" || params.parsed.status === "reversed";
      const nextStatus = shouldReplaceStatus
        ? params.parsed.status
        : existing.status;

      const { error: updateErr } = await sb
        .from("payments")
        .update({
          event_type: params.parsed.event_type,
          status: nextStatus,
          amount: params.parsed.amount > 0 ? params.parsed.amount : existing.amount,
          currency: params.parsed.currency || existing.currency,
          payer_name: params.parsed.payer_name ?? existing.payer_name,
          payer_email: params.parsed.payer_email ?? existing.payer_email,
          payer_phone: params.parsed.payer_phone ?? existing.payer_phone,
          payer_id: params.parsed.payer_id ?? existing.payer_id,
          tax_type: params.parsed.tax_type ?? existing.tax_type,
          channel: params.parsed.channel ?? existing.channel,
          provider: params.parsed.provider ?? existing.provider,
          paid_at: params.parsed.paid_at,
          signature_valid: params.signatureValid ?? existing.signature_valid,
          source_ip: params.sourceIp ?? existing.source_ip,
          headers_json: params.headersJson,
          raw_payload: params.rawPayload,
          delivery_count: (Number(existing.delivery_count) || 1) + 1,
        })
        .eq("id", existing.id);

      if (updateErr) throw new Error(updateErr.message);
      return { id: String(existing.id), deduplicated: true };
    }

    const id = crypto.randomUUID();
    const { error: insertErr } = await sb.from("payments").insert({
      id,
      reference: params.parsed.reference,
      event_type: params.parsed.event_type,
      status: params.parsed.status,
      amount: params.parsed.amount,
      currency: params.parsed.currency,
      payer_name: params.parsed.payer_name,
      payer_email: params.parsed.payer_email,
      payer_phone: params.parsed.payer_phone,
      payer_id: params.parsed.payer_id,
      tax_type: params.parsed.tax_type,
      channel: params.parsed.channel,
      provider: params.parsed.provider,
      paid_at: params.parsed.paid_at,
      received_at: params.receivedAt,
      signature_valid: params.signatureValid,
      source_ip: params.sourceIp,
      headers_json: params.headersJson,
      raw_payload: params.rawPayload,
      is_test: params.parsed.is_test,
      delivery_count: 1,
    });

    if (insertErr) throw new Error(insertErr.message);
    return { id, deduplicated: false };
  }

  // Local SQLite fallback
  const db = await getSqliteDb();
  const existing = db
    .prepare("SELECT id, status, delivery_count FROM payments WHERE reference = ?")
    .get(params.parsed.reference) as
    | { id: string; status: PaymentStatus; delivery_count: number }
    | undefined;

  const sigInt =
    params.signatureValid === null ? null : params.signatureValid ? 1 : 0;

  if (existing) {
    const shouldReplaceStatus =
      existing.status !== "success" || params.parsed.status === "reversed";
    const nextStatus = shouldReplaceStatus ? params.parsed.status : existing.status;

    db.prepare(
      `UPDATE payments SET
        event_type = ?,
        status = ?,
        amount = CASE WHEN ? > 0 THEN ? ELSE amount END,
        currency = COALESCE(?, currency),
        payer_name = COALESCE(?, payer_name),
        payer_email = COALESCE(?, payer_email),
        payer_phone = COALESCE(?, payer_phone),
        payer_id = COALESCE(?, payer_id),
        tax_type = COALESCE(?, tax_type),
        channel = COALESCE(?, channel),
        provider = COALESCE(?, provider),
        paid_at = ?,
        signature_valid = COALESCE(?, signature_valid),
        source_ip = COALESCE(?, source_ip),
        headers_json = ?,
        raw_payload = ?,
        delivery_count = delivery_count + 1
      WHERE id = ?`
    ).run(
      params.parsed.event_type,
      nextStatus,
      params.parsed.amount,
      params.parsed.amount,
      params.parsed.currency,
      params.parsed.payer_name,
      params.parsed.payer_email,
      params.parsed.payer_phone,
      params.parsed.payer_id,
      params.parsed.tax_type,
      params.parsed.channel,
      params.parsed.provider,
      params.parsed.paid_at,
      sigInt,
      params.sourceIp,
      params.headersJson,
      params.rawPayload,
      existing.id
    );

    return { id: existing.id, deduplicated: true };
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO payments (
      id, reference, event_type, status, amount, currency,
      payer_name, payer_email, payer_phone, payer_id,
      tax_type, channel, provider, paid_at, received_at,
      signature_valid, source_ip, headers_json, raw_payload,
      is_test, delivery_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    id,
    params.parsed.reference,
    params.parsed.event_type,
    params.parsed.status,
    params.parsed.amount,
    params.parsed.currency,
    params.parsed.payer_name,
    params.parsed.payer_email,
    params.parsed.payer_phone,
    params.parsed.payer_id,
    params.parsed.tax_type,
    params.parsed.channel,
    params.parsed.provider,
    params.parsed.paid_at,
    params.receivedAt,
    sigInt,
    params.sourceIp,
    params.headersJson,
    params.rawPayload,
    params.parsed.is_test ? 1 : 0
  );

  return { id, deduplicated: false };
}

export async function insertWebhookLog(params: {
  method: string;
  path: string;
  statusCode: number;
  signatureValid: boolean | null;
  sourceIp: string | null;
  headersJson: string;
  rawBody: string;
  errorMessage?: string | null;
  paymentId?: string | null;
  deduplicated?: boolean;
  receivedAt: string;
}): Promise<string> {
  const id = crypto.randomUUID();

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { error } = await sb.from("webhook_logs").insert({
      id,
      method: params.method,
      path: params.path,
      status_code: params.statusCode,
      signature_valid: params.signatureValid,
      source_ip: params.sourceIp,
      headers_json: params.headersJson,
      raw_body: params.rawBody,
      error_message: params.errorMessage ?? null,
      payment_id: params.paymentId ?? null,
      deduplicated: Boolean(params.deduplicated),
      received_at: params.receivedAt,
    });
    if (error) throw new Error(error.message);
    return id;
  }

  const db = await getSqliteDb();
  const sigInt =
    params.signatureValid === null ? null : params.signatureValid ? 1 : 0;

  db.prepare(
    `INSERT INTO webhook_logs (
      id, method, path, status_code, signature_valid, source_ip,
      headers_json, raw_body, error_message, payment_id, deduplicated, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.method,
    params.path,
    params.statusCode,
    sigInt,
    params.sourceIp,
    params.headersJson,
    params.rawBody,
    params.errorMessage ?? null,
    params.paymentId ?? null,
    params.deduplicated ? 1 : 0,
    params.receivedAt
  );

  return id;
}

export interface PaymentQueryFilters {
  search?: string;
  status?: string;
  includeTest?: boolean;
  from?: string;
  to?: string;
  sortBy?: PaymentSortOption;
  limit?: number;
  offset?: number;
}

function normalizeDateRange(filters: PaymentQueryFilters): {
  fromIso?: string;
  toIso?: string;
} {
  const fromIso = filters.from
    ? /^\d{4}-\d{2}-\d{2}$/.test(filters.from)
      ? `${filters.from}T00:00:00.000Z`
      : filters.from
    : undefined;
  const toIso = filters.to
    ? /^\d{4}-\d{2}-\d{2}$/.test(filters.to)
      ? `${filters.to}T23:59:59.999Z`
      : filters.to
    : undefined;
  return { fromIso, toIso };
}

function buildWhereClause(filters: PaymentQueryFilters): {
  whereSql: string;
  args: Array<string | number>;
} {
  const clauses: string[] = [];
  const args: Array<string | number> = [];
  const { fromIso, toIso } = normalizeDateRange(filters);

  if (!filters.includeTest) {
    clauses.push("is_test = 0");
  }

  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    args.push(filters.status);
  }

  if (fromIso) {
    clauses.push("paid_at >= ?");
    args.push(fromIso);
  }

  if (toIso) {
    clauses.push("paid_at <= ?");
    args.push(toIso);
  }

  if (filters.search && filters.search.trim() !== "") {
    const q = `%${filters.search.trim()}%`;
    clauses.push(
      `(reference LIKE ? OR payer_name LIKE ? OR payer_email LIKE ? OR payer_phone LIKE ? OR payer_id LIKE ? OR tax_type LIKE ?)`
    );
    args.push(q, q, q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  return { whereSql, args };
}

export async function queryPayments(filters: PaymentQueryFilters): Promise<{
  payments: PaymentRecord[];
  total: number;
  summary: DashboardSummary;
}> {
  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 500);
  const offset = Math.max(filters.offset ?? 0, 0);
  const sortBy = filters.sortBy ?? "date_desc";
  const { fromIso, toIso } = normalizeDateRange(filters);

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const safeSearch = filters.search?.trim().replace(/[,%()]/g, " ") ?? "";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const applyCommonFilters = (q: any, includeStatus: boolean) => {
      let next = q;
      if (!filters.includeTest) {
        next = next.eq("is_test", false);
      }
      if (includeStatus && filters.status && filters.status !== "all") {
        next = next.eq("status", filters.status);
      }
      if (fromIso) {
        next = next.gte("paid_at", fromIso);
      }
      if (toIso) {
        next = next.lte("paid_at", toIso);
      }
      if (safeSearch !== "") {
        const pattern = `%${safeSearch}%`;
        next = next.or(
          `reference.ilike.${pattern},payer_name.ilike.${pattern},payer_email.ilike.${pattern},payer_phone.ilike.${pattern},payer_id.ilike.${pattern},tax_type.ilike.${pattern}`
        );
      }
      return next;
    };

    let orderedQuery = applyCommonFilters(
      sb.from("payments").select("*", { count: "exact" }),
      true
    );
    if (sortBy === "date_asc") {
      orderedQuery = orderedQuery
        .order("paid_at", { ascending: true })
        .order("received_at", { ascending: true });
    } else if (sortBy === "amount_desc") {
      orderedQuery = orderedQuery
        .order("amount", { ascending: false })
        .order("paid_at", { ascending: false });
    } else if (sortBy === "amount_asc") {
      orderedQuery = orderedQuery
        .order("amount", { ascending: true })
        .order("paid_at", { ascending: false });
    } else {
      orderedQuery = orderedQuery
        .order("paid_at", { ascending: false })
        .order("received_at", { ascending: false });
    }

    const listQuery = orderedQuery.range(offset, offset + limit - 1);

    const summaryQuery = applyCommonFilters(
      sb
        .from("payments")
        .select("status, amount, tax_type, channel, payer_name, payer_id, paid_at"),
      false
    ).limit(10000);

    const [listRes, summaryRes] = await Promise.all([listQuery, summaryQuery]);

    if (listRes.error) throw new Error(listRes.error.message);
    if (summaryRes.error) throw new Error(summaryRes.error.message);

    const payments = ((listRes.data ?? []) as Record<string, unknown>[]).map(
      mapSupabasePayment
    );
    const summaryRows = (summaryRes.data ?? []) as SummaryRow[];

    return {
      payments,
      total: listRes.count ?? payments.length,
      summary: computeDashboardSummary(summaryRows, {
        from: filters.from,
        to: filters.to,
      }),
    };
  }

  // Local SQLite
  const db = await getSqliteDb();
  const { whereSql, args } = buildWhereClause(filters);

  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM payments ${whereSql}`)
    .get(...args) as { total: number };

  const orderSql =
    sortBy === "date_asc"
      ? "datetime(paid_at) ASC, datetime(received_at) ASC"
      : sortBy === "amount_desc"
        ? "amount DESC, datetime(paid_at) DESC"
        : sortBy === "amount_asc"
          ? "amount ASC, datetime(paid_at) DESC"
          : "datetime(paid_at) DESC, datetime(received_at) DESC";

  const rawPayments = db
    .prepare(
      `SELECT * FROM payments ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as unknown as PaymentRecord[];

  const payments = rawPayments.map((row) => ({ ...row }));

  const summaryFilters: PaymentQueryFilters = {
    includeTest: filters.includeTest,
    from: filters.from,
    to: filters.to,
    search: filters.search,
  };
  const { whereSql: summaryWhere, args: summaryArgs } =
    buildWhereClause(summaryFilters);

  const summaryRows = db
    .prepare(
      `SELECT status, amount, tax_type, channel, payer_name, payer_id, paid_at FROM payments ${summaryWhere}`
    )
    .all(...summaryArgs) as unknown as SummaryRow[];

  return {
    payments,
    total: countRow.total,
    summary: computeDashboardSummary(summaryRows, {
      from: filters.from,
      to: filters.to,
    }),
  };
}

export async function queryWebhookLogs(limit = 50): Promise<WebhookLogRecord[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 200);

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("webhook_logs")
      .select("*")
      .order("received_at", { ascending: false })
      .limit(safeLimit);

    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(mapSupabaseLog);
  }

  const db = await getSqliteDb();
  const rawLogs = db
    .prepare(
      `SELECT * FROM webhook_logs ORDER BY datetime(received_at) DESC LIMIT ?`
    )
    .all(safeLimit) as unknown as WebhookLogRecord[];
  return rawLogs.map((row) => ({ ...row }));
}

export async function deletePaymentById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("payments")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw new Error(error.message);
    return (data?.length ?? 0) > 0;
  }

  const db = await getSqliteDb();
  const res = db.prepare("DELETE FROM payments WHERE id = ?").run(id);
  return res.changes > 0;
}

export async function clearTestPayments(): Promise<number> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("payments")
      .delete()
      .eq("is_test", true)
      .select("id");
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  }

  const db = await getSqliteDb();
  const res = db.prepare("DELETE FROM payments WHERE is_test = 1").run();
  return Number(res.changes);
}

export async function clearWebhookLogs(): Promise<number> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("webhook_logs")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000")
      .select("id");
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  }

  const db = await getSqliteDb();
  const res = db.prepare("DELETE FROM webhook_logs").run();
  return Number(res.changes);
}

export async function importPaymentsBatch(
  items: Array<{
    parsed: ParsedPayment;
    rawPayload: string;
    fileName: string;
  }>
): Promise<{ imported: number; updated: number }> {
  const receivedAt = new Date().toISOString();
  const headersJson = JSON.stringify({ source: "excel-csv-import" });

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin();

    const dedupedMap = new Map<
      string,
      { parsed: ParsedPayment; rawPayload: string; fileName: string }
    >();
    for (const item of items) {
      dedupedMap.set(item.parsed.reference, item);
    }
    const uniqueItems = Array.from(dedupedMap.values());
    const refs = uniqueItems.map((i) => i.parsed.reference);

    const existingByRef = new Map<
      string,
      { id: string; status: string; delivery_count: number }
    >();

    for (let i = 0; i < refs.length; i += 200) {
      const chunk = refs.slice(i, i + 200);
      const { data, error } = await sb
        .from("payments")
        .select("id, reference, status, delivery_count")
        .in("reference", chunk);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        existingByRef.set(String(row.reference), {
          id: String(row.id),
          status: String(row.status),
          delivery_count: Number(row.delivery_count) || 1,
        });
      }
    }

    const toInsert: Record<string, unknown>[] = [];
    const toUpdate: Array<{ id: string; patch: Record<string, unknown> }> = [];

    for (const item of uniqueItems) {
      const existing = existingByRef.get(item.parsed.reference);
      if (existing) {
        const shouldReplaceStatus =
          existing.status !== "success" || item.parsed.status === "reversed";
        toUpdate.push({
          id: existing.id,
          patch: {
            event_type: item.parsed.event_type,
            status: shouldReplaceStatus ? item.parsed.status : existing.status,
            amount: item.parsed.amount,
            currency: item.parsed.currency,
            payer_name: item.parsed.payer_name,
            payer_email: item.parsed.payer_email,
            payer_phone: item.parsed.payer_phone,
            payer_id: item.parsed.payer_id,
            tax_type: item.parsed.tax_type,
            channel: item.parsed.channel,
            provider: item.parsed.provider,
            paid_at: item.parsed.paid_at,
            headers_json: headersJson,
            raw_payload: item.rawPayload,
            delivery_count: existing.delivery_count + 1,
          },
        });
      } else {
        toInsert.push({
          id: crypto.randomUUID(),
          reference: item.parsed.reference,
          event_type: item.parsed.event_type,
          status: item.parsed.status,
          amount: item.parsed.amount,
          currency: item.parsed.currency,
          payer_name: item.parsed.payer_name,
          payer_email: item.parsed.payer_email,
          payer_phone: item.parsed.payer_phone,
          payer_id: item.parsed.payer_id,
          tax_type: item.parsed.tax_type,
          channel: item.parsed.channel,
          provider: item.parsed.provider,
          paid_at: item.parsed.paid_at,
          received_at: receivedAt,
          signature_valid: null,
          source_ip: `import:${item.fileName}`,
          headers_json: headersJson,
          raw_payload: item.rawPayload,
          is_test: false,
          delivery_count: 1,
        });
      }
    }

    for (let i = 0; i < toInsert.length; i += 200) {
      const { error } = await sb.from("payments").insert(toInsert.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }

    for (const upd of toUpdate) {
      const { error } = await sb.from("payments").update(upd.patch).eq("id", upd.id);
      if (error) throw new Error(error.message);
    }

    await insertWebhookLog({
      method: "IMPORT",
      path: "/api/payments/import",
      statusCode: 200,
      signatureValid: null,
      sourceIp: `import:${items[0]?.fileName ?? "spreadsheet"}`,
      headersJson,
      rawBody: JSON.stringify({
        fileName: items[0]?.fileName ?? "spreadsheet",
        totalRows: items.length,
        imported: toInsert.length,
        updated: toUpdate.length,
      }),
      receivedAt,
    });

    return { imported: toInsert.length, updated: toUpdate.length };
  }

  // Local SQLite
  const db = await getSqliteDb();
  let imported = 0;
  let updated = 0;

  db.exec("BEGIN");
  try {
    for (const item of items) {
      const existing = db
        .prepare("SELECT id, status FROM payments WHERE reference = ?")
        .get(item.parsed.reference) as
        | { id: string; status: PaymentStatus }
        | undefined;

      if (existing) {
        const shouldReplaceStatus =
          existing.status !== "success" || item.parsed.status === "reversed";
        const nextStatus = shouldReplaceStatus
          ? item.parsed.status
          : existing.status;

        db.prepare(
          `UPDATE payments SET
            event_type = ?, status = ?,
            amount = CASE WHEN ? > 0 THEN ? ELSE amount END,
            currency = COALESCE(?, currency),
            payer_name = COALESCE(?, payer_name),
            payer_email = COALESCE(?, payer_email),
            payer_phone = COALESCE(?, payer_phone),
            payer_id = COALESCE(?, payer_id),
            tax_type = COALESCE(?, tax_type),
            channel = COALESCE(?, channel),
            provider = COALESCE(?, provider),
            paid_at = ?,
            headers_json = ?,
            raw_payload = ?,
            delivery_count = delivery_count + 1
          WHERE id = ?`
        ).run(
          item.parsed.event_type,
          nextStatus,
          item.parsed.amount,
          item.parsed.amount,
          item.parsed.currency,
          item.parsed.payer_name,
          item.parsed.payer_email,
          item.parsed.payer_phone,
          item.parsed.payer_id,
          item.parsed.tax_type,
          item.parsed.channel,
          item.parsed.provider,
          item.parsed.paid_at,
          headersJson,
          item.rawPayload,
          existing.id
        );
        updated++;
      } else {
        db.prepare(
          `INSERT INTO payments (
            id, reference, event_type, status, amount, currency,
            payer_name, payer_email, payer_phone, payer_id,
            tax_type, channel, provider, paid_at, received_at,
            signature_valid, source_ip, headers_json, raw_payload,
            is_test, delivery_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, 1)`
        ).run(
          crypto.randomUUID(),
          item.parsed.reference,
          item.parsed.event_type,
          item.parsed.status,
          item.parsed.amount,
          item.parsed.currency,
          item.parsed.payer_name,
          item.parsed.payer_email,
          item.parsed.payer_phone,
          item.parsed.payer_id,
          item.parsed.tax_type,
          item.parsed.channel,
          item.parsed.provider,
          item.parsed.paid_at,
          receivedAt,
          `import:${item.fileName}`,
          headersJson,
          item.rawPayload
        );
        imported++;
      }
    }

    db.prepare(
      `INSERT INTO webhook_logs (
        id, method, path, status_code, signature_valid, source_ip,
        headers_json, raw_body, error_message, payment_id, deduplicated, received_at
      ) VALUES (?, 'IMPORT', '/api/payments/import', 200, NULL, ?, ?, ?, NULL, NULL, 0, ?)`
    ).run(
      crypto.randomUUID(),
      `import:${items[0]?.fileName ?? "spreadsheet"}`,
      headersJson,
      JSON.stringify({
        fileName: items[0]?.fileName ?? "spreadsheet",
        totalRows: items.length,
        imported,
        updated,
      }),
      receivedAt
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { imported, updated };
}
