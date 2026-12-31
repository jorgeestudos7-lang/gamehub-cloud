import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ error: "admin_required" }, { status: 403 });

  let body: { name?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 3 || name.length > 80 || !/^[\p{L}\p{N} ._-]+$/u.test(name)) {
    return NextResponse.json({ error: "invalid_host_name" }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "host_backend_not_configured" }, { status: 503 });
  const db = createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: existingRows, error: lookupError } = await db.from("hosts")
    .select("id,name,status").eq("name", name).order("created_at", { ascending: false }).limit(1);
  if (lookupError) return NextResponse.json({ error: "host_lookup_failed" }, { status: 500 });
  let host = existingRows?.[0] ?? null;
  if (!host) {
    const { data, error: hostError } = await db.from("hosts")
      .insert({ name, status: "offline" }).select("id,name,status").single();
    if (hostError || !data) {
      console.error("Host enrollment create failed:", hostError?.message);
      return NextResponse.json({ error: "host_create_failed" }, { status: 500 });
    }
    host = data;
  }
  const { error: credentialError } = await db.from("host_agent_credentials")
    .upsert({ host_id: host.id, token_hash: tokenHash, revoked_at: null }, { onConflict: "host_id" });
  if (credentialError) {
    console.error("Host credential create failed:", credentialError.message);
    return NextResponse.json({ error: "host_credential_create_failed" }, { status: 500 });
  }

  return NextResponse.json({
    host: { id: host.id, name: host.name, status: host.status },
    token,
    warning: "Copie o token agora. Ele não será exibido novamente."
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
