import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl, getMercadoPagoPreference } from "@/lib/payments/mercadopago.service";

export const runtime = "nodejs";
const ALLOWED_PACKAGES = new Set([2000, 5000, 10000, 20000]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Faça login para comprar créditos." }, { status: 401 });
  if (!user.email) return NextResponse.json({ error: "Sua conta precisa ter um e-mail confirmado para pagar." }, { status: 400 });
  if (!(process.env.MP_ACCESS_TOKEN || "").trim()) return NextResponse.json({ error: "O pagamento está temporariamente indisponível. Tente novamente mais tarde." }, { status: 503 });

  let body: { amountCents?: unknown; idempotencyKey?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 }); }
  const amountCents = Number(body.amountCents);
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
  if (!Number.isInteger(amountCents) || !ALLOWED_PACKAGES.has(amountCents)) return NextResponse.json({ error: "Selecione um pacote válido." }, { status: 400 });
  if (!/^[a-zA-Z0-9:_-]{16,100}$/.test(idempotencyKey)) return NextResponse.json({ error: "Identificador da tentativa inválido." }, { status: 400 });

  const { data: orderId, error: orderError } = await supabase.rpc("create_mercadopago_credit_order", {
    p_amount_cents: amountCents, p_idempotency_key: `checkout:${idempotencyKey}`,
  });
  if (orderError || !orderId) {
    console.error("Mercado Pago checkout order creation failed");
    return NextResponse.json({ error: "Não foi possível iniciar o pedido. Tente novamente." }, { status: 500 });
  }

  try {
    const baseUrl = getAppBaseUrl();
    const preference = await getMercadoPagoPreference().create({
      body: {
        items: [{
          id: "sky-hub-credit-pack", title: "Créditos Sky Hub Games Cloud",
          description: `${amountCents / 100} reais em créditos para sua carteira Sky Hub`,
          quantity: 1, currency_id: "BRL", unit_price: amountCents / 100,
        }],
        payer: { email: user.email },
        external_reference: orderId,
        notification_url: `${baseUrl}/api/webhooks/mercadopago`,
        back_urls: {
          success: `${baseUrl}/api/payments/return?outcome=success`,
          pending: `${baseUrl}/api/payments/return?outcome=pending`,
          failure: `${baseUrl}/api/payments/return?outcome=failure`,
        },
        auto_return: "approved",
      },
      requestOptions: { idempotencyKey: orderId },
    });
    const checkoutUrl = preference.init_point;
    if (!checkoutUrl || !/^https:\/\/(www\.)?mercadopago\./i.test(checkoutUrl)) {
      console.error("Mercado Pago did not return a valid production checkout URL");
      return NextResponse.json({ error: "O Mercado Pago não disponibilizou o checkout. Tente novamente." }, { status: 502 });
    }
    return NextResponse.json({ orderId, checkoutUrl });
  } catch (error) {
    console.error("Mercado Pago Checkout Pro preference creation failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Não foi possível abrir o checkout seguro do Mercado Pago. Tente novamente com a mesma tentativa." }, { status: 502 });
  }
}
