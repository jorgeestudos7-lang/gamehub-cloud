import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl, getMercadoPagoPayment, syncMercadoPagoPayment } from "@/lib/payments/mercadopago.service";
export const runtime = "nodejs";
const ALLOWED_PACKAGES = new Set([2000, 5000, 10000, 20000]);
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Faça login para comprar créditos." }, { status: 401 });
  if (!process.env.MP_ACCESS_TOKEN) return NextResponse.json({ error: "Falta configurar MP_ACCESS_TOKEN no ambiente Production da Vercel." }, { status: 503 });
  let body: { amountCents?: unknown; idempotencyKey?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 }); }
  const amountCents = Number(body.amountCents);
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
  if (!Number.isInteger(amountCents) || !ALLOWED_PACKAGES.has(amountCents)) return NextResponse.json({ error: "Selecione um pacote válido." }, { status: 400 });
  if (!/^[a-zA-Z0-9:_-]{16,100}$/.test(idempotencyKey)) return NextResponse.json({ error: "Identificador da tentativa inválido." }, { status: 400 });
  if (!user.email) return NextResponse.json({ error: "Sua conta precisa ter um e-mail confirmado para pagar." }, { status: 400 });
  const { data: orderId, error: orderError } = await supabase.rpc("create_mercadopago_credit_order", { p_amount_cents: amountCents, p_idempotency_key: `pix:${idempotencyKey}` });
  if (orderError || !orderId) {
    console.error("Mercado Pago order creation failed:", orderError?.message);
    return NextResponse.json({ error: "Não foi possível iniciar o pedido." }, { status: 500 });
  }
  try {
    const { data: existing } = await supabase.from("credit_orders").select("id,amount_cents,credits_cents,status,provider_payment_id,pix_br_code,pix_qr_base64,expires_at,paid_at,created_at").eq("id", orderId).maybeSingle();
    if (existing?.provider_payment_id && existing.pix_br_code) return NextResponse.json({ order: existing });
    const payment = await getMercadoPagoPayment().create({
      body: {
        transaction_amount: amountCents / 100, description: "Créditos Sky Hub Games Cloud",
        payment_method_id: "pix", external_reference: orderId,
        notification_url: `${getAppBaseUrl()}/api/webhooks/mercadopago`,
        payer: { email: user.email }, date_of_expiration: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      } as never,
      requestOptions: { idempotencyKey: orderId },
    });
    if (payment.live_mode !== true) throw new Error("MERCADOPAGO_TEST_PAYMENT_REJECTED");
    if (!payment.id || !payment.point_of_interaction?.transaction_data?.qr_code) {
      console.error("Mercado Pago returned incomplete Pix data:", payment.id, payment.status);
      return NextResponse.json({ error: "O Mercado Pago não retornou os dados do Pix. Tente novamente com a mesma tentativa." }, { status: 502 });
    }
    const pix = payment.point_of_interaction.transaction_data;
    const { error: attachError } = await supabase.rpc("attach_mercadopago_payment", {
      p_order_id: orderId, p_provider_payment_id: String(payment.id), p_payment_method: "pix",
      p_pix_br_code: pix.qr_code || null,
      p_pix_qr_base64: pix.qr_code_base64 ? `data:image/png;base64,${pix.qr_code_base64}` : null,
      p_expires_at: payment.date_of_expiration || null, p_status_detail: payment.status_detail || null,
    });
    if (attachError) throw attachError;
    await syncMercadoPagoPayment(payment);
    const { data: order } = await supabase.from("credit_orders").select("id,amount_cents,credits_cents,status,provider_payment_id,pix_br_code,pix_qr_base64,expires_at,paid_at,created_at").eq("id", orderId).maybeSingle();
    return NextResponse.json({ order: order || {
      id: orderId, amount_cents: amountCents, credits_cents: amountCents,
      status: payment.status === "approved" ? "paid" : "pending", provider_payment_id: String(payment.id),
      pix_br_code: pix.qr_code, pix_qr_base64: pix.qr_code_base64 ? `data:image/png;base64,${pix.qr_code_base64}` : null,
      expires_at: payment.date_of_expiration || null,
    } });
  } catch (error) {
    console.error("Mercado Pago Pix error:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Não foi possível concluir a cobrança Pix. Se o pedido já foi criado, tente novamente com a mesma tentativa." }, { status: 502 });
  }
}