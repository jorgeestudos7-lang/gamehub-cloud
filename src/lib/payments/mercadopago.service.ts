import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { MercadoPagoConfig, Payment, Preference } from "mercadopago";

function getMercadoPagoClient() {
  const accessToken = (process.env.MP_ACCESS_TOKEN || "").trim();
  if (!accessToken) throw new Error("MP_ACCESS_TOKEN_NOT_CONFIGURED");
  if (/\s/.test(accessToken)) throw new Error("MP_ACCESS_TOKEN_INVALID_FORMAT");
  return new MercadoPagoConfig({ accessToken, options: { timeout: 15000 } });
}
export function getMercadoPagoPayment() { return new Payment(getMercadoPagoClient()); }
export function getMercadoPagoPreference() { return new Preference(getMercadoPagoClient()); }
export function getMercadoPagoPublicKey() { return process.env.MP_PUBLIC_KEY || ""; }
export function getAppBaseUrl() {
  const value = process.env.APP_BASE_URL || process.env.VERCEL_URL;
  if (!value) throw new Error("APP_BASE_URL_NOT_CONFIGURED");
  const normalized = value.endsWith("/") ? value.slice(0, -1) : value;
  return normalized.startsWith("http") ? normalized : `https://${normalized}`;
}
export function getSupabaseServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY_NOT_CONFIGURED");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
export function amountToCents(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("INVALID_PAYMENT_AMOUNT");
  return Math.round(amount * 100);
}
export async function syncMercadoPagoPayment(payment: {
  id?: number | string; live_mode?: boolean; status?: string | null; status_detail?: string | null;
  transaction_amount?: number | null; external_reference?: string | null; payment_method_id?: string | null;
}) {
  if (!payment.id || !payment.external_reference || !payment.status) throw new Error("INCOMPLETE_MERCADOPAGO_PAYMENT");
  if (payment.live_mode !== true) throw new Error("MERCADOPAGO_TEST_PAYMENT_REJECTED");
  const cents = amountToCents(payment.transaction_amount);
  const service = getSupabaseServiceClient();
  const eventId = `mp:${payment.id}:${payment.status}:${payment.status_detail || "none"}`;
  const { error } = await service.rpc("process_mercadopago_payment", {
    p_event_id: eventId, p_provider_payment_id: String(payment.id),
    p_external_id: payment.external_reference, p_amount_cents: cents,
    p_status: payment.status, p_status_detail: payment.status_detail || "",
    p_payment_method: payment.payment_method_id === "pix" ? "pix" : payment.payment_method_id ? "credit_card" : "",
  });
  if (error) throw new Error("MERCADOPAGO_DATABASE_SYNC_FAILED");
}
