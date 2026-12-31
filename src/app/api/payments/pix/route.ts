import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getAppBaseUrl,
  getMercadoPagoPayment,
  getSupabaseServiceClient,
} from "@/lib/payments/mercadopago.service";

export const runtime = "nodejs";

function isValidCpf(value: string) {
  const cpf = value.replace(/\D/g, "");
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digits = cpf.split("").map(Number);
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += digits[i] * (length + 1 - i);
    const remainder = sum % 11;
    const expectedDigit = remainder < 2 ? 0 : 11 - remainder;
    return expectedDigit === digits[length];
  };
  return check(9) && check(10);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Faça login para comprar créditos." }, { status: 401 });
  if (!user.email) return NextResponse.json({ error: "Sua conta precisa ter um e-mail confirmado para pagar." }, { status: 400 });
  if (!(process.env.MP_ACCESS_TOKEN || "").trim()) return NextResponse.json({ error: "O Pix está temporariamente indisponível." }, { status: 503 });

  let body: { amountCents?: unknown; cpf?: unknown; idempotencyKey?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 }); }
  const amountCents = Number(body.amountCents);
  const cpf = typeof body.cpf === "string" ? body.cpf.replace(/\D/g, "") : "";
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
  if (!Number.isInteger(amountCents) || amountCents < 2000 || amountCents > 100000000) {
    return NextResponse.json({ error: "Selecione um pacote de créditos válido." }, { status: 400 });
  }
  if (!isValidCpf(cpf)) return NextResponse.json({ error: "Informe um CPF válido para gerar o Pix." }, { status: 400 });
  if (!/^[a-zA-Z0-9:_-]{16,100}$/.test(idempotencyKey)) {
    return NextResponse.json({ error: "Identificador da tentativa inválido." }, { status: 400 });
  }

  const { data: orderId, error: orderError } = await supabase.rpc("create_mercadopago_credit_order", {
    p_amount_cents: amountCents,
    p_idempotency_key: `pix:${idempotencyKey}`,
  });
  if (orderError || !orderId) {
    console.error("Mercado Pago Pix order creation failed");
    return NextResponse.json({ error: "Este pacote não está disponível ou não foi possível iniciar o pedido." }, { status: 400 });
  }

  const service = getSupabaseServiceClient();
  const { data: existing } = await service.from("credit_orders")
    .select("id,amount_cents,credits_cents,status,provider,provider_payment_id,payment_method,pix_br_code,pix_qr_base64,expires_at,paid_at,status_detail,created_at")
    .eq("id", orderId).eq("user_id", user.id).maybeSingle();
  if (existing?.provider_payment_id && existing.pix_br_code) {
    return NextResponse.json({ order: existing });
  }

  const expiration = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  try {
    const payment = await getMercadoPagoPayment().create({
      body: {
        transaction_amount: amountCents / 100,
        description: "Créditos Sky Hub Games Cloud",
        payment_method_id: "pix",
        external_reference: orderId,
        notification_url: `${getAppBaseUrl()}/api/webhooks/mercadopago`,
        date_of_expiration: expiration,
        payer: {
          email: user.email,
          identification: { type: "CPF", number: cpf },
        },
      },
      requestOptions: { idempotencyKey: orderId },
    });
    const transactionData = payment.point_of_interaction?.transaction_data;
    const pixCode = transactionData?.qr_code || "";
    const qrBase64 = transactionData?.qr_code_base64 || "";
    if (!payment.id || payment.live_mode !== true || !pixCode || !qrBase64) {
      console.error("Mercado Pago Pix response incomplete or not production");
      return NextResponse.json({ error: "O Mercado Pago não retornou um QR Code Pix válido. Tente novamente com a mesma tentativa." }, { status: 502 });
    }

    const { error: updateError } = await service.from("credit_orders").update({
      provider_payment_id: String(payment.id),
      payment_method: "pix",
      pix_br_code: pixCode,
      pix_qr_base64: qrBase64,
      expires_at: payment.date_of_expiration || expiration,
      status_detail: payment.status_detail || "pending_waiting_transfer",
      updated_at: new Date().toISOString(),
    }).eq("id", orderId).eq("user_id", user.id).eq("provider", "mercadopago").eq("status", "pending");
    if (updateError) {
      console.error("Mercado Pago Pix order attachment failed");
      return NextResponse.json({ error: "O Pix foi criado, mas não foi possível atualizar o pedido. Tente atualizar a página." }, { status: 502 });
    }
    const { data: order } = await service.from("credit_orders")
      .select("id,amount_cents,credits_cents,status,provider,provider_payment_id,payment_method,pix_br_code,pix_qr_base64,expires_at,paid_at,status_detail,created_at")
      .eq("id", orderId).eq("user_id", user.id).maybeSingle();
    if (!order) return NextResponse.json({ error: "Não foi possível recuperar o pedido Pix." }, { status: 502 });
    return NextResponse.json({ order });
  } catch (error) {
    console.error("Mercado Pago Pix creation failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Não foi possível gerar a cobrança Pix. Tente novamente com a mesma tentativa." }, { status: 502 });
  }
}
