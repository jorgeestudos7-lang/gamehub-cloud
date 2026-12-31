import { NextResponse } from "next/server";
import { WebhookSignatureValidator, InvalidWebhookSignatureError } from "mercadopago";
import { getMercadoPagoPayment, syncMercadoPagoPayment } from "@/lib/payments/mercadopago.service";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook Mercado Pago não configurado." }, { status: 503 });
  const url = new URL(request.url);
  const dataId = url.searchParams.get("data.id") || url.searchParams.get("id") || "";
  try {
    WebhookSignatureValidator.validate({
      xSignature: request.headers.get("x-signature") || "",
      xRequestId: request.headers.get("x-request-id") || "", dataId, secret,
    });
  } catch (reason) {
    if (reason instanceof InvalidWebhookSignatureError) return NextResponse.json({ error: "Assinatura do webhook inválida." }, { status: 401 });
    return NextResponse.json({ error: "Não foi possível validar o webhook." }, { status: 401 });
  }
  let payload: { type?: string; action?: string; data?: { id?: string | number } };
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "JSON inválido." }, { status: 400 }); }
  const type = payload.type || url.searchParams.get("topic") || "";
  const paymentId = String(payload.data?.id || dataId);
  if (type !== "payment" || !paymentId || paymentId === "undefined") return NextResponse.json({ received: true, ignored: true });
  try {
    const payment = await getMercadoPagoPayment().get({ id: paymentId });
    if (payment.live_mode !== true || !payment.external_reference ||
        Math.round(Number(payment.transaction_amount || 0) * 100) < 1) return NextResponse.json({ error: "Pagamento de produção inválido." }, { status: 400 });
    await syncMercadoPagoPayment(payment);
    return NextResponse.json({ received: true });
  } catch (reason) {
    console.error("Mercado Pago webhook processing failed:", reason instanceof Error ? reason.message : "unknown");
    return NextResponse.json({ error: "Falha ao reconciliar o pagamento." }, { status: 500 });
  }
}