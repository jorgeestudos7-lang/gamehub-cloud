import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const ABACATEPAY_WEBHOOK_PUBLIC_KEY = "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  const expectedSecret = process.env.ABACATEPAY_WEBHOOK_SECRET;
  const receivedSecret = request.headers.get("X-Webhook-Secret") || new URL(request.url).searchParams.get("webhookSecret") || "";
  if (!expectedSecret || !safeEqual(receivedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("X-Webhook-Signature") || "";
  const expectedSignature = createHmac("sha256", ABACATEPAY_WEBHOOK_PUBLIC_KEY).update(rawBody).digest("base64");
  if (!signature || !safeEqual(signature, expectedSignature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: {
    id?: string;
    event?: string;
    data?: { transparent?: { id?: string; amount?: number; status?: string } };
  };
  try { event = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  if (!event.id || !event.event) return NextResponse.json({ error: "Invalid event envelope" }, { status: 400 });
  if (event.event !== "transparent.completed") return NextResponse.json({ ok: true, ignored: true });

  const payment = event.data?.transparent;
  if (!payment?.id || !Number.isInteger(payment.amount)) {
    return NextResponse.json({ error: "Incomplete payment event" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return NextResponse.json({ error: "Payment database is not configured" }, { status: 500 });

  const supabase = createSupabaseClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await supabase.rpc("process_abacatepay_webhook", {
    p_webhook_secret: expectedSecret,
    p_event_id: event.id,
    p_event_type: event.event,
    p_provider_payment_id: payment.id,
    p_amount_cents: payment.amount,
  });
  if (error) {
    console.error("AbacatePay webhook processing failed:", error.message);
    return NextResponse.json({ error: "Payment event could not be processed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
