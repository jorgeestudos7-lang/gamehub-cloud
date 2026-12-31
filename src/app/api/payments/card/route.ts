import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl, getMercadoPagoPayment, syncMercadoPagoPayment } from "@/lib/payments/mercadopago.service";
export const runtime = "nodejs";
const ALLOWED_PACKAGES = new Set([2000, 5000, 10000, 20000]);
type CardBody = { amountCents?: unknown; idempotencyKey?: unknown; token?: unknown; payment_method_id?: unknown; issuer_id?: unknown; installments?: unknown; payer?: { identification?: { type?: unknown; number?: unknown } } };
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Faça login para comprar créditos." }, { status: 401 });
  if (!process.env.MP_ACCESS_TOKEN) return NextResponse.json({ error: "Falta configurar MP_ACCESS_TOKEN no ambiente Production da Vercel." }, { status: 503 });
  let body: CardBody;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados do cartão inválidos." }, { status: 400 }); }
  const amountCents = Number(body.amountCents);
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
  const token = typeof body.token === "string" ? body.token : "";
  const paymentMethodId = typeof body.payment_method_id === "string" ? body.payment_method_id : "";
  const installments = Number(body.installments);
  const cpf = String(body.payer?.identification?.number || "").replace(/\D/g, "");
  if (!Number.isInteger(amountCents) || !ALLOWED_PACKAGES.has(amountCents)) return NextResponse.json({ error: "Pacote de créditos inválido." }, { status: 400 });
  if (!/^[a-zA-Z0-9:_-]{16,100}$/.test(idempotencyKey) || token.length < 10 || token.length > 4096) return NextResponse.json({ error: "Token seguro do cartão inválido. Atualize os dados e tente novamente." }, { status: 400 });
  if (!paymentMethodId || paymentMethodId.length > 40 || !Number.isInteger(installments) || installments < 1 || installments > 24) return NextResponse.json({ error: "Método ou parcelas inválidos." }, { status: 400 });
  if (cpf.length !== 11 || !user.email) return NextResponse.json({ error: "Informe um CPF válido e confirme o e-mail da conta." }, { status: 400 });
  const { data: orderId, error: orderError } = await supabase.rpc("create_mercadopago_credit_order", { p_amount_cents: amountCents, p_idempotency_key: `card:${idempotencyKey}` });
  if (orderError || !orderId) {
    console.error("Mercado Pago card order creation failed:", orderError?.message);
    return NextResponse.json({ error: "Não foi possível iniciar o pedido." }, { status: 500 });
  }
  try {
    const payment = await getMercadoPagoPayment().create({
      body: {
        transaction_amount: amountCents / 100, description: "Créditos Sky Hub Games Cloud",
        token, payment_method_id: paymentMethodId,
        issuer_id: body.issuer_id ? Number(body.issuer_id) : undefined,
        installments, external_reference: orderId,
        notification_url: `${getAppBaseUrl()}/api/webhooks/mercadopago`,
        payer: { email: user.email, identification: { type: "CPF", number: cpf } },
      } as never,
      requestOptions: { idempotencyKey: orderId },
    });
    if (!payment.id || !payment.status) return NextResponse.json({ error: "O Mercado Pago não retornou o resultado da cobrança." }, { status: 502 });
    const { error: attachError } = await supabase.rpc("attach_mercadopago_payment", {
      p_order_id: orderId, p_provider_payment_id: String(payment.id),
      p_payment_method: "credit_card", p_status_detail: payment.status_detail || null,
    });
    if (attachError) throw attachError;
    await syncMercadoPagoPayment(payment);
    return NextResponse.json({
      order: { id: orderId, amount_cents: amountCents, credits_cents: amountCents,
        status: payment.status === "approved" ? "paid" : ["rejected", "cancelled"].includes(payment.status) ? "failed" : "pending",
        provider_payment_id: String(payment.id), payment_method: "credit_card", status_detail: payment.status_detail || null },
      payment: { status: payment.status, statusDetail: payment.status_detail },
    });
  } catch (error) {
    console.error("Mercado Pago card error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Não foi possível processar o cartão. Confira os dados ou tente novamente." }, { status: 502 });
  }
}