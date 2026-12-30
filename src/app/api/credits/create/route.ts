import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_PACKAGES = new Set([2000, 5000, 10000, 20000]);

export async function POST(request: Request) {
  const apiKey = process.env.ABACATEPAY_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "A integração AbacatePay ainda precisa da chave de API no ambiente Production da Vercel." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Faça login para comprar créditos." }, { status: 401 });

  let body: { amountCents?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 }); }
  const amountCents = Number(body.amountCents);
  if (!Number.isInteger(amountCents) || !ALLOWED_PACKAGES.has(amountCents)) {
    return NextResponse.json({ error: "Selecione um pacote de créditos válido." }, { status: 400 });
  }

  const { data: orderId, error: orderError } = await supabase.rpc("create_credit_order", { p_amount_cents: amountCents });
  if (orderError || !orderId) {
    console.error("Could not create credit order:", orderError?.message);
    return NextResponse.json({ error: "Não foi possível iniciar a compra. Tente novamente." }, { status: 500 });
  }

  try {
    const response = await fetch("https://api.abacatepay.com/v2/transparents/create", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "PIX",
        data: {
          amount: amountCents,
          description: "Créditos Sky Hub Games Cloud",
          externalId: orderId,
          expiresIn: 1800,
          metadata: { orderId, userId: user.id },
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const result = await response.json().catch(() => null) as {
      success?: boolean;
      error?: string | null;
      data?: { id?: string; status?: string; brCode?: string; brCodeBase64?: string; expiresAt?: string };
    } | null;

    const payment = result?.data;
    if (!response.ok || result?.success === false || !payment?.id || !payment.brCode) {
      console.error("AbacatePay create payment failed:", response.status, result?.error || "Invalid response");
      return NextResponse.json({ error: "A AbacatePay não conseguiu gerar o Pix. Nenhum crédito foi cobrado." }, { status: 502 });
    }

    const { error: attachError } = await supabase.rpc("attach_credit_order_payment", {
      p_order_id: orderId,
      p_provider_payment_id: payment.id,
      p_pix_br_code: payment.brCode,
      p_pix_qr_base64: payment.brCodeBase64 || null,
      p_expires_at: payment.expiresAt || null,
    });
    if (attachError) {
      console.error("Could not attach AbacatePay payment:", attachError.message);
      return NextResponse.json({ error: "O Pix foi criado, mas não conseguimos vincular o pedido. Entre em contato com o suporte antes de pagar." }, { status: 500 });
    }

    return NextResponse.json({
      order: {
        id: orderId,
        amount_cents: amountCents,
        credits_cents: amountCents,
        provider_payment_id: payment.id,
        status: payment.status || "PENDING",
        pix_br_code: payment.brCode,
        pix_qr_base64: payment.brCodeBase64 || null,
        expires_at: payment.expiresAt || null,
      },
    });
  } catch (error) {
    console.error("AbacatePay request error:", error);
    return NextResponse.json({ error: "Não foi possível conectar à AbacatePay. Tente novamente." }, { status: 502 });
  }
}
