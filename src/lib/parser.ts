import crypto from "node:crypto";
import type { PaymentStatus } from "./types";

export interface ParsedPayment {
  reference: string;
  has_explicit_reference: boolean;
  event_type: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  payer_name: string | null;
  payer_email: string | null;
  payer_phone: string | null;
  payer_id: string | null;
  tax_type: string | null;
  channel: string | null;
  provider: string | null;
  paid_at: string;
  is_test: boolean;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Flatten nested candidate objects in priority order so common webhook
 * envelopes (data, payment, transaction, payload, customer, payer, metadata)
 * are searched uniformly without duplicating lookup code.
 */
function collectScopes(root: JsonRecord): JsonRecord[] {
  const scopes: JsonRecord[] = [root];
  const nestedKeys = [
    "data",
    "payment",
    "transaction",
    "payload",
    "notification",
    "invoice",
    "bill",
    "order",
    "customer",
    "payer",
    "taxpayer",
    "metadata",
    "meta",
  ];

  const queue: JsonRecord[] = [root];
  const seen = new Set<JsonRecord>([root]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const key of nestedKeys) {
      const candidate = current[key];
      if (isRecord(candidate) && !seen.has(candidate)) {
        seen.add(candidate);
        scopes.push(candidate);
        queue.push(candidate);
      }
    }
  }

  return scopes;
}

function findValue(scopes: JsonRecord[], aliases: string[]): unknown {
  const normalizedMap = new Map<string, string>();
  for (const alias of aliases) {
    normalizedMap.set(alias.toLowerCase().replace(/[^a-z0-9]/g, ""), alias);
  }

  for (const scope of scopes) {
    for (const alias of aliases) {
      if (alias in scope && scope[alias] !== undefined && scope[alias] !== null && scope[alias] !== "") {
        return scope[alias];
      }
    }
    for (const [key, val] of Object.entries(scope)) {
      if (val === undefined || val === null || val === "") continue;
      const normKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normalizedMap.has(normKey)) {
        return val;
      }
    }
  }
  return undefined;
}

function asCleanString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function parseAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, raw);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[^0-9.-]/g, "");
    const parsed = Number.parseFloat(cleaned);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

export function normalizeStatus(rawStatus: unknown, eventType?: string | null): PaymentStatus {
  const candidates = [asCleanString(rawStatus), eventType ?? null].filter(Boolean) as string[];

  for (const item of candidates) {
    const val = item.toLowerCase().trim();
    if (
      val === "success" ||
      val === "successful" ||
      val === "paid" ||
      val === "completed" ||
      val === "complete" ||
      val === "approved" ||
      val === "settled" ||
      val === "confirmed" ||
      val === "00" ||
      val === "01" ||
      val.includes("payment.success") ||
      val.includes("charge.success") ||
      val.includes("transaction.success") ||
      val.includes("payment_completed")
    ) {
      return "success";
    }
    if (
      val === "pending" ||
      val === "processing" ||
      val === "initiated" ||
      val === "in_progress" ||
      val === "awaiting_payment" ||
      val === "021" ||
      val.includes("pending")
    ) {
      return "pending";
    }
    if (
      val === "reversed" ||
      val === "refunded" ||
      val === "refund" ||
      val === "chargeback" ||
      val.includes("reversed") ||
      val.includes("refund")
    ) {
      return "reversed";
    }
    if (
      val === "failed" ||
      val === "fail" ||
      val === "declined" ||
      val === "error" ||
      val === "cancelled" ||
      val === "canceled" ||
      val === "expired" ||
      val === "rejected" ||
      val.includes("failed") ||
      val.includes("declined")
    ) {
      return "failed";
    }
  }

  return "unknown";
}

function parseIsoTimestamp(raw: unknown, fallbackIso: string): string {
  const str = asCleanString(raw);
  if (!str) return fallbackIso;

  // Handle Unix timestamps in seconds or milliseconds
  if (/^\d{10,13}$/.test(str)) {
    const num = Number(str);
    const ms = str.length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return fallbackIso;
}

export function parseIncomingPayloads(rawBody: string): JsonRecord[] {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    throw new Error("Empty request body");
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const items = parsed.filter(isRecord);
      if (items.length === 0) {
        throw new Error("JSON array contained no object records");
      }
      return items;
    }
    if (isRecord(parsed)) {
      return [parsed];
    }
    throw new Error("JSON payload must be an object or array of objects");
  }

  // Fallback for application/x-www-form-urlencoded payloads
  if (trimmed.includes("=")) {
    const params = new URLSearchParams(trimmed);
    const obj: JsonRecord = {};
    for (const [k, v] of params.entries()) {
      obj[k] = v;
    }
    if (Object.keys(obj).length > 0) {
      return [obj];
    }
  }

  throw new Error("Unsupported payload format; expected JSON");
}

export function normalizePaymentPayload(
  payload: JsonRecord,
  receivedAtIso: string,
  forceTest = false
): ParsedPayment {
  const scopes = collectScopes(payload);

  const eventType =
    asCleanString(
      findValue(scopes, [
        "event",
        "eventType",
        "event_type",
        "notificationType",
        "type",
        "action",
      ])
    ) ?? "payment.webhook";

  const extractedReference = asCleanString(
    findValue(scopes, [
      "reference",
      "transactionReference",
      "transaction_reference",
      "transactionRef",
      "txRef",
      "tx_ref",
      "rrr",
      "RRR",
      "paymentReference",
      "payment_reference",
      "invoice_no",
      "invoiceNo",
      "invoiceNumber",
      "invoice_number",
      "billReference",
      "bill_reference",
      "assessmentRef",
      "orderReference",
      "orderId",
      "order_id",
      "id",
    ])
  );
  const reference =
    extractedReference ?? `PKD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const rawStatus = findValue(scopes, [
    "status",
    "payStatus",
    "pay_status",
    "paymentStatus",
    "payment_status",
    "transactionStatus",
    "transaction_status",
    "state",
    "responseCode",
    "statusCode",
    "message",
  ]);
  const status = normalizeStatus(rawStatus, eventType);

  let amount = parseAmount(
    findValue(scopes, [
      "amount",
      "amountPaid",
      "amount_paid",
      "totalAmount",
      "total_amount",
      "transactionAmount",
      "transaction_amount",
      "paidAmount",
      "paid_amount",
      "value",
      "total",
    ])
  );

  // If payload explicitly declares minor units / kobo (e.g., Paystack style)
  const providerCandidate = asCleanString(
    findValue(scopes, ["provider", "gateway", "paymentGateway", "switch", "source", "platform"])
  );
  const providerRaw =
    providerCandidate && providerCandidate.toLowerCase() !== "none"
      ? providerCandidate
      : null;
  const amountUnit = asCleanString(findValue(scopes, ["unit", "amountUnit", "amount_unit"]));
  if (
    amount > 0 &&
    (amountUnit?.toLowerCase() === "kobo" ||
      (providerRaw?.toLowerCase() === "paystack" && payload.amount_in_kobo !== false))
  ) {
    amount = amount / 100;
  }

  const currency = (
    asCleanString(findValue(scopes, ["currency", "currencyCode", "currency_code"])) ?? "NGN"
  ).toUpperCase();

  let payerName = asCleanString(
    findValue(scopes, [
      "payerName",
      "payer_name",
      "customerName",
      "customer_name",
      "taxpayerName",
      "taxpayer_name",
      "tenantName",
      "tenant_name",
      "fullName",
      "full_name",
      "name",
    ])
  );

  if (!payerName) {
    const first = asCleanString(findValue(scopes, ["firstName", "first_name"]));
    const last = asCleanString(findValue(scopes, ["lastName", "last_name"]));
    if (first || last) {
      payerName = [first, last].filter(Boolean).join(" ");
    }
  }

  const payerEmail = asCleanString(
    findValue(scopes, ["payerEmail", "payer_email", "customerEmail", "customer_email", "email"])
  );

  const payerPhone = asCleanString(
    findValue(scopes, [
      "payerPhone",
      "payer_phone",
      "phoneNumber",
      "phone_number",
      "phone",
      "mobile",
      "msisdn",
    ])
  );

  const payerId = asCleanString(
    findValue(scopes, [
      "tpui",
      "TPUI",
      "payerId",
      "payer_id",
      "tin",
      "TIN",
      "taxId",
      "tax_id",
      "kadunaId",
      "kaduna_id",
      "customerId",
      "customer_id",
      "propertyId",
      "property_id",
      "userId",
    ])
  );

  const taxType = asCleanString(
    findValue(scopes, [
      "taxType",
      "tax_type",
      "revenueHead",
      "revenue_head",
      "revenueItem",
      "revenue_item",
      "itemName",
      "item_name",
      "serviceType",
      "service_type",
      "category",
      "description",
      "narration",
      "purpose",
      "mda",
    ])
  );

  const channel = asCleanString(
    findValue(scopes, [
      "channel",
      "paymentChannel",
      "payment_channel",
      "paymentMethod",
      "payment_method",
      "method",
      "bankName",
      "bank_name",
    ])
  );

  const paidAt = parseIsoTimestamp(
    findValue(scopes, [
      "date_paid",
      "datePaid",
      "paidAt",
      "paid_at",
      "paymentDate",
      "payment_date",
      "transactionDate",
      "transaction_date",
      "date",
      "createdAt",
      "created_at",
      "createdDate",
      "created_date",
      "timestamp",
    ]),
    receivedAtIso
  );

  const isTestFlag = findValue(scopes, ["isTest", "is_test", "test", "sandbox"]);
  const isTest =
    forceTest ||
    isTestFlag === true ||
    isTestFlag === "true" ||
    isTestFlag === 1 ||
    payload.livemode === false;

  return {
    reference,
    has_explicit_reference: extractedReference !== null,
    event_type: eventType,
    status,
    amount,
    currency,
    payer_name: payerName,
    payer_email: payerEmail,
    payer_phone: payerPhone,
    payer_id: payerId,
    tax_type: taxType,
    channel,
    provider: providerRaw ?? "paykaduna",
    paid_at: paidAt,
    is_test: isTest,
  };
}

/**
 * Verify optional WEBHOOK_SECRET against common signature / secret headers.
 * Returns:
 * - null if WEBHOOK_SECRET is not configured
 * - true if any supported signature or secret header matches
 * - false if WEBHOOK_SECRET is set and verification failed
 */
export function verifyWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string | undefined
): boolean | null {
  if (!secret || secret.trim() === "") {
    return null;
  }

  const trimmedSecret = secret.trim();
  const signatureHeaders = [
    "x-paykaduna-signature",
    "x-webhook-signature",
    "x-signature",
    "x-paystack-signature",
    "x-hub-signature-256",
    "verif-hash",
  ];

  const hmacSha256 = crypto.createHmac("sha256", trimmedSecret).update(rawBody).digest("hex");
  const hmacSha512 = crypto.createHmac("sha512", trimmedSecret).update(rawBody).digest("hex");

  for (const name of signatureHeaders) {
    const headerVal = headers.get(name);
    if (!headerVal) continue;
    const clean = headerVal.trim().replace(/^sha256=/i, "").replace(/^sha512=/i, "");
    if (
      safeEqual(clean, hmacSha256) ||
      safeEqual(clean, hmacSha512) ||
      safeEqual(clean, trimmedSecret)
    ) {
      return true;
    }
  }

  const auth = headers.get("authorization");
  if (auth) {
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    if (safeEqual(token, trimmedSecret)) {
      return true;
    }
  }

  const apiKey = headers.get("x-webhook-secret") ?? headers.get("x-api-key");
  if (apiKey && safeEqual(apiKey.trim(), trimmedSecret)) {
    return true;
  }

  return false;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeHeaders(headers: Headers): Record<string, string> {
  const redacted = new Set(["authorization", "cookie", "x-api-key", "x-webhook-secret"]);
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    result[key] = redacted.has(lower) ? "[REDACTED]" : value;
  });
  return result;
}
