import { NextRequest, NextResponse } from "next/server";
import { getStorageBackend, insertWebhookLog, upsertPayment } from "@/lib/db";
import {
  normalizePaymentPayload,
  parseIncomingPayloads,
  sanitizeHeaders,
  verifyWebhookSignature,
} from "@/lib/parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || null;
  }
  return request.headers.get("x-real-ip") || null;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/webhooks/paykaduna",
    status: "listening",
    storage: getStorageBackend(),
    signatureVerification: Boolean(process.env.WEBHOOK_SECRET?.trim()),
    timestamp: new Date().toISOString(),
  });
}

export async function POST(request: NextRequest) {
  const receivedAt = new Date().toISOString();
  const sourceIp = extractClientIp(request);
  const headersJson = JSON.stringify(sanitizeHeaders(request.headers));
  const rawBody = await request.text();

  const signatureValid = verifyWebhookSignature(
    rawBody,
    request.headers,
    process.env.WEBHOOK_SECRET
  );

  if (signatureValid === false) {
    await insertWebhookLog({
      method: "POST",
      path: "/api/webhooks/paykaduna",
      statusCode: 401,
      signatureValid: false,
      sourceIp,
      headersJson,
      rawBody,
      errorMessage: "Invalid webhook signature or secret",
      receivedAt,
    });

    return NextResponse.json(
      { ok: false, error: "Invalid webhook signature" },
      { status: 401 }
    );
  }

  let payloadObjects: Record<string, unknown>[];
  try {
    payloadObjects = parseIncomingPayloads(rawBody);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to parse webhook payload";

    await insertWebhookLog({
      method: "POST",
      path: "/api/webhooks/paykaduna",
      statusCode: 400,
      signatureValid,
      sourceIp,
      headersJson,
      rawBody,
      errorMessage: message,
      receivedAt,
    });

    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  const forceTest = request.headers.get("x-test-webhook") === "true";
  const results: Array<{
    id: string;
    reference: string;
    status: string;
    amount: number;
    deduplicated: boolean;
  }> = [];

  for (const obj of payloadObjects) {
    const parsed = normalizePaymentPayload(obj, receivedAt, forceTest);
    const rawItem =
      payloadObjects.length === 1 ? rawBody : JSON.stringify(obj, null, 2);

    const { id, deduplicated } = await upsertPayment({
      parsed,
      rawPayload: rawItem,
      signatureValid,
      sourceIp,
      headersJson,
      receivedAt,
    });

    await insertWebhookLog({
      method: "POST",
      path: "/api/webhooks/paykaduna",
      statusCode: 200,
      signatureValid,
      sourceIp,
      headersJson,
      rawBody: rawItem,
      paymentId: id,
      deduplicated,
      receivedAt,
    });

    results.push({
      id,
      reference: parsed.reference,
      status: parsed.status,
      amount: parsed.amount,
      deduplicated,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      received: results.length,
      payments: results,
    },
    { status: 200 }
  );
}
