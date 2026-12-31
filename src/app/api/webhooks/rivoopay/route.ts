import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  const secret = process.env.RIVOOPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "RivooPay webhook is not configured" }, { status: 503 });

  const rawBody = await request.text();
  const received = request.headers.get("X-Webhook-Signature") || "";
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  if (!received || !safeEqual(received, expected)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let event: {
    event?: string;
    timestamp?: string | number;
    data?: {
      chargeId?: string;
      paymentStatus?: string;
      total?: number;
      amount?: number;
      externalId?: string;
      devMode?: boolean;
    };
  };
  try { event = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const eventType = event.event || request.headers.get("X-Webhook-Event") || "";
  const payment = event.data;
  if (!eventType || !payment) return NextResponse.json({ error: "Invalid event envelope" }, { status: 400 });
  if (eventType !== "charge.paid") return NextResponse.json({ ok: true, ignored: true });
  if (payment.devMode === true) return NextResponse.json({ ok: true, ignored: true, reason: "test_mode" });

  const amountCents = Number(payment.total ?? payment.amount);
  if (!payment.chargeId || !payment.externalId || !Number.isInteger(amountCents) || amountCents < 100 || payment.paymentStatus !== "PAID") {
    return NextResponse.json({ error: "Incomplete paid event" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return NextResponse.json({ error: "Payment database is not configured" }, { status: 500 });

  const supabase = createSupabaseClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const eventId = `charge.paid:${payment.chargeId}:${String(event.timestamp || "no-timestamp")}`;
  const { error } = await supabase.rpc("process_rivoopay_webhook", {
    p_webhook_secret: secret,
    p_event_id: eventId,
    p_event_type: eventType,
    p_provider_payment_id: payment.chargeId,
    p_amount_cents: amountCents,
    p_external_id: payment.externalId,
    p_is_test: false,
  });

  if (error) {
    console.error("RivooPay webhook processing failed:", error.message);
    return NextResponse.json({ error: "Payment event could not be processed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
