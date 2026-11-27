import { NextRequest, NextResponse } from "next/server";
import { clearTestPayments, getStorageBackend, queryPayments } from "@/lib/db";

import type { PaymentSortOption } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const search = sp.get("search") ?? undefined;
  const status = sp.get("status") ?? "all";
  const includeTest = sp.get("includeTest") !== "false";
  const from = sp.get("from") ?? undefined;
  const to = sp.get("to") ?? undefined;
  const sortBy = (sp.get("sortBy") as PaymentSortOption | null) ?? "date_desc";
  const limit = sp.get("limit") ? Number(sp.get("limit")) : 200;
  const offset = sp.get("offset") ? Number(sp.get("offset")) : 0;

  const data = await queryPayments({
    search,
    status,
    includeTest,
    from,
    to,
    sortBy,
    limit,
    offset,
  });

  return NextResponse.json({
    ...data,
    secretConfigured: Boolean(process.env.WEBHOOK_SECRET?.trim()),
    storageBackend: getStorageBackend(),
  });
}

export async function DELETE(request: NextRequest) {
  const testOnly = request.nextUrl.searchParams.get("testOnly") === "true";
  if (!testOnly) {
    return NextResponse.json(
      { ok: false, error: "Specify ?testOnly=true to clear test payments" },
      { status: 400 }
    );
  }
  const deleted = await clearTestPayments();
  return NextResponse.json({ ok: true, deleted });
}
