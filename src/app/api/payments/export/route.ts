import { NextRequest, NextResponse } from "next/server";
import { queryPayments } from "@/lib/db";
import type { PaymentSortOption } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const { payments } = await queryPayments({
    search: sp.get("search") ?? undefined,
    status: sp.get("status") ?? "all",
    includeTest: sp.get("includeTest") !== "false",
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    sortBy: (sp.get("sortBy") as PaymentSortOption | null) ?? "date_desc",
    limit: 5000,
    offset: 0,
  });

  const headers = [
    "Reference",
    "Event Type",
    "Status",
    "Amount",
    "Currency",
    "Payer Name",
    "Payer Email",
    "Payer Phone",
    "Payer ID",
    "Tax / Revenue Type",
    "Channel",
    "Provider",
    "Paid At",
    "Received At",
    "Is Test",
  ];

  const rows = payments.map((p) =>
    [
      p.reference,
      p.event_type,
      p.status,
      p.amount,
      p.currency,
      p.payer_name,
      p.payer_email,
      p.payer_phone,
      p.payer_id,
      p.tax_type,
      p.channel,
      p.provider,
      p.paid_at,
      p.received_at,
      p.is_test ? "Yes" : "No",
    ]
      .map(csvCell)
      .join(",")
  );

  const csvContent = [headers.join(","), ...rows].join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="paykaduna-payments-${stamp}.csv"`,
    },
  });
}
