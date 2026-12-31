import { NextResponse } from "next/server";
import { getMercadoPagoPublicKey } from "@/lib/payments/mercadopago.service";
export const runtime = "nodejs";
export async function GET() {
  const publicKey = getMercadoPagoPublicKey();
  if (!publicKey) return NextResponse.json({ error: "Mercado Pago ainda não foi configurado." }, { status: 503 });
  return NextResponse.json({ publicKey });
}