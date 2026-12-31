import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Supabase projects may expose either the newer publishable key or the legacy anon key.
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json(
      { error: "public_auth_config_missing", detail: "Configure NEXT_PUBLIC_SUPABASE_URL and a publishable/anon public key in Vercel." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(
    { supabase_url: url, supabase_anon_key: key },
    { headers: { "Cache-Control": "no-store" } },
  );
}
