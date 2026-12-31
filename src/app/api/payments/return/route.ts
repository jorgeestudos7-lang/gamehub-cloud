import { NextResponse } from "next/server";
import { getAppBaseUrl, getMercadoPagoPayment, syncMercadoPagoPayment } from "@/lib/payments/mercadopago.service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const baseUrl = getAppBaseUrl();
  const paymentId = incoming.searchParams.get("payment_id") || incoming.searchParams.get("collection_id") || "";
  if (!paymentId || !/^\d{1,30}$/.test(paymentId)) {
    return NextResponse.redirect(new URL("/conta?checkout=processing", baseUrl));
  }

  try {
    const payment = await getMercadoPagoPayment().get({ id: paymentId });
    const orderId = String(payment.external_reference || "");
    if (!orderId || payment.live_mode !== true || !payment.status) {
      return NextResponse.redirect(new URL("/conta?checkout=processing", baseUrl));
    }
    await syncMercadoPagoPayment(payment);
    const outcome = payment.status === "approved" ? "success"
      : ["rejected", "cancelled", "refunded", "charged_back"].includes(payment.status) ? "failure" : "pending";
    const destination = new URL("/conta", baseUrl);
    destination.searchParams.set("checkout", outcome);
    destination.searchParams.set("order_id", orderId);
    return NextResponse.redirect(destination);
  } catch (error) {
    console.error("Mercado Pago return validation failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.redirect(new URL("/conta?checkout=processing", baseUrl));
  }
}
