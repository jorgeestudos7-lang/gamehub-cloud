import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getMercadoPagoPayment, syncMercadoPagoPayment } from "@/lib/payments/mercadopago.service";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ orderId: string }> }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { orderId } = await context.params;
  const { data: order, error } = await supabase.from("credit_orders")
    .select("id,amount_cents,credits_cents,status,provider,provider_payment_id,payment_method,pix_br_code,pix_qr_base64,expires_at,paid_at,status_detail,created_at")
    .eq("id", orderId).eq("user_id", user.id).maybeSingle();
  if (error || !order) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  if (order.provider === "mercadopago" && order.provider_payment_id && order.status === "pending") {
    try {
      const payment = await getMercadoPagoPayment().get({ id: order.provider_payment_id });
      if (payment.external_reference !== order.id ||
          Math.round(Number(payment.transaction_amount || 0) * 100) !== order.amount_cents ||
          payment.live_mode !== true) return NextResponse.json({ error: "Não foi possível validar o estado do pagamento." }, { status: 502 });
      await syncMercadoPagoPayment(payment);
      const { data: refreshed } = await supabase.from("credit_orders")
        .select("id,amount_cents,credits_cents,status,provider,provider_payment_id,payment_method,pix_br_code,pix_qr_base64,expires_at,paid_at,status_detail,created_at")
        .eq("id", order.id).eq("user_id", user.id).maybeSingle();
      return NextResponse.json({ order: refreshed || order });
    } catch (reason) { console.error("Mercado Pago status refresh failed:", reason instanceof Error ? reason.message : "unknown"); }
  }
  return NextResponse.json({ order });
}