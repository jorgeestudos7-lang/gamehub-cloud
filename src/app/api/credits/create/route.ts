import { NextResponse } from "next/server";
export const runtime = "nodejs";
export async function POST() {
  return NextResponse.json({ error: "A criação de pedidos antiga foi desativada. Utilize /api/payments/pix ou /api/payments/card." }, { status: 410 });
}
