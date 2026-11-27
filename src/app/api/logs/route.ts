import { NextRequest, NextResponse } from "next/server";
import { clearWebhookLogs, queryWebhookLogs } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limitParam = request.nextUrl.searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : 50;
  const logs = await queryWebhookLogs(limit);
  return NextResponse.json({ logs });
}

export async function DELETE() {
  const deleted = await clearWebhookLogs();
  return NextResponse.json({ ok: true, deleted });
}
