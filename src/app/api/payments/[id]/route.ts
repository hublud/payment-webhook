import { NextRequest, NextResponse } from "next/server";
import { deletePaymentById } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const deleted = await deletePaymentById(id);
  if (!deleted) {
    return NextResponse.json(
      { ok: false, error: "Payment not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}
