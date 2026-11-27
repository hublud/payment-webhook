import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { insertWebhookLog, upsertPayment } from "@/lib/db";
import { normalizePaymentPayload, parseIncomingPayloads } from "@/lib/parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildPresetPayload(preset: string): Record<string, unknown> {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  const now = new Date().toISOString();

  switch (preset) {
    case "pending":
      return {
        event: "payment.pending",
        provider: "paykaduna",
        data: {
          reference: `PKD-RENT-${rand}`,
          status: "pending",
          amount: 125000,
          currency: "NGN",
          payerName: "Amina Ibrahim",
          payerEmail: "amina.ibrahim@example.ng",
          payerPhone: "08031234567",
          tin: `KAD-${Math.floor(100000 + Math.random() * 900000)}`,
          taxType: "Withholding Tax on Rent (Residential)",
          channel: "bank_transfer",
          createdAt: now,
        },
        isTest: true,
      };
    case "failed":
      return {
        event: "payment.failed",
        provider: "paykaduna",
        data: {
          reference: `PKD-RENT-${rand}`,
          status: "failed",
          amount: 45000,
          currency: "NGN",
          payerName: "Chukwuemeka Okafor",
          payerEmail: "c.okafor@example.ng",
          payerPhone: "08098765432",
          tin: `KAD-${Math.floor(100000 + Math.random() * 900000)}`,
          taxType: "Commercial Rent Levy",
          channel: "card",
          createdAt: now,
        },
        isTest: true,
      };
    case "remita":
      return {
        rrr: `3104-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`,
        status: "00",
        amountPaid: 320000,
        currencyCode: "NGN",
        payerName: "Zaria Properties Ltd",
        payerEmail: "accounts@zariaproperties.ng",
        payerPhone: "08055512345",
        payerId: "KAD-CORP-9042",
        revenueHead: "Commercial Property Tax on Rent",
        paymentChannel: "Remita Branch / Transfer",
        provider: "remita-paykaduna",
        transactionDate: now,
        isTest: true,
      };
    case "success":
    default:
      return {
        event: "payment.success",
        provider: "paykaduna",
        data: {
          reference: `PKD-RENT-${rand}`,
          status: "success",
          amount: 85000,
          currency: "NGN",
          payerName: "Musa Abdullahi",
          payerEmail: "musa.abdullahi@example.ng",
          payerPhone: "08023456789",
          tin: `KAD-${Math.floor(100000 + Math.random() * 900000)}`,
          taxType: "Tax on Rent Assessment",
          channel: "web_transfer",
          paidAt: now,
        },
        isTest: true,
      };
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      preset?: string;
      customPayload?: string;
    };

    const receivedAt = new Date().toISOString();
    const rawBody =
      body.preset === "custom" && body.customPayload
        ? body.customPayload
        : JSON.stringify(buildPresetPayload(body.preset ?? "success"), null, 2);

    const payloadObjects = parseIncomingPayloads(rawBody);
    const results = [];

    for (const obj of payloadObjects) {
      const parsed = normalizePaymentPayload(obj, receivedAt, true);
      const rawItem =
        payloadObjects.length === 1 ? rawBody : JSON.stringify(obj, null, 2);

      const { id, deduplicated } = await upsertPayment({
        parsed,
        rawPayload: rawItem,
        signatureValid: null,
        sourceIp: "127.0.0.1 (simulator)",
        headersJson: JSON.stringify({
          "content-type": "application/json",
          "x-test-webhook": "true",
        }),
        receivedAt,
      });

      await insertWebhookLog({
        method: "POST",
        path: "/api/webhooks/paykaduna",
        statusCode: 200,
        signatureValid: null,
        sourceIp: "127.0.0.1 (simulator)",
        headersJson: JSON.stringify({
          "content-type": "application/json",
          "x-test-webhook": "true",
        }),
        rawBody: rawItem,
        paymentId: id,
        deduplicated,
        receivedAt,
      });

      results.push({ id, reference: parsed.reference, status: parsed.status });
    }

    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Simulation failed",
      },
      { status: 400 }
    );
  }
}
