import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const ALLOWED_PACKAGES = new Set([2000, 5000, 10000, 20000]);
const API_URL = "https://api.rivoopay.com";

type RivooResponse = {
  status?: string;
  message?: string;
  errors?: unknown;
  data?: {
    id?: string;
    status?: string;
    paymentStatus?: string;
    brCode?: string;
    brCodeBase64?: string;
    expiresAt?: string;
    externalId?: string;
  };
  id?: string;
  status?: string;
  paymentStatus?: string;
  brCode?: string;
  brCodeBase64?: string;
  expiresAt?: string;
};

export async function POST(request: Request) {
  const apiKey = process.env.RIVOOPAY_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "A integração RivooPay está preparada, mas falta configurar RIVOOPAY_API_KEY nas variáveis privadas da Vercel Production." }, { status: 503 });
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
    console.error("Could not create RivooPay credit order:", orderError?.message);
    return NextResponse.json({ error: "Não foi possível iniciar a compra. Tente novamente." }, { status: 500 });
  }

  try {
    const response = await fetch(`${API_URL}/charge/pix`, {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": orderId,
      },
      body: JSON.stringify({
        amount: amountCents,
        externalId: orderId,
        expiresIn: 1800,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const result = await response.json().catch(() => null) as RivooResponse | null;
    const payment = result?.data ?? result;
    const paymentId = payment?.id;
    const pixCode = payment?.brCode;
    const qrBase64 = payment?.brCodeBase64 || null;
    const expiresAt = payment?.expiresAt || null;

    if (!response.ok || !paymentId || !pixCode) {
      console.error("RivooPay create payment failed:", response.status, result?.message || "Invalid response");
      return NextResponse.json({ error: response.status === 401 || response.status === 403
        ? "A RivooPay recusou a chave ou a conta ainda não está habilitada. Confira a configuração do provedor."
        : "A RivooPay não conseguiu gerar o Pix. Nenhum crédito foi liberado." }, { status: 502 });
    }

    const { error: attachError } = await supabase.rpc("attach_credit_order_payment", {
      p_order_id: orderId,
      p_provider_payment_id: paymentId,
      p_pix_br_code: pixCode,
      p_pix_qr_base64: qrBase64,
      p_expires_at: expiresAt,
    });
    if (attachError) {
      console.error("Could not attach RivooPay payment:", attachError.message);
      return NextResponse.json({ error: "O Pix foi criado, mas não conseguimos vincular o pedido. Não pague novamente; entre em contato com o suporte." }, { status: 500 });
    }

    return NextResponse.json({
      order: {
        id: orderId,
        amount_cents: amountCents,
        credits_cents: amountCents,
        provider_payment_id: paymentId,
        status: payment?.paymentStatus || payment?.status || "PROCESSING",
        pix_br_code: pixCode,
        pix_qr_base64: qrBase64,
        expires_at: expiresAt,
      },
    });
  } catch (error) {
    console.error("RivooPay request error:", error);
    return NextResponse.json({ error: "Não foi possível conectar à RivooPay. Tente novamente." }, { status: 502 });
  }
}
