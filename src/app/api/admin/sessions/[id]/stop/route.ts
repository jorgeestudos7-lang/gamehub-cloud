import { NextResponse } from "next/server";
import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const bearer = (request.headers.get("authorization") || "").match(/^Bearer\\s+(.+)$/i)?.[1];
  let auth: SupabaseClient;
  let user;
  if (bearer) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!supabaseUrl || !publishableKey) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });
    auth = createAdminClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + bearer } },
    });
    const { data, error } = await auth.auth.getUser(bearer);
    user = data.user;
    if (error || !user) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  } else {
    auth = await createClient();
    const { data, error } = await auth.auth.getUser();
    user = data.user;
    if (error || !user) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  }
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ error: "admin_required" }, { status: 403 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "invalid_session_id" }, { status: 400 });

  let body: { reason?: unknown } = {};
  try { body = await request.json(); } catch { /* optional body */ }
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 240) : "Encerrada pelo administrador no Launcher";
  if (reason.length < 3) return NextResponse.json({ error: "reason_required" }, { status: 400 });

  const { data: stopped, error } = await auth.rpc("admin_stop_game_session", { p_session_id: id, p_reason: reason });
  if (error) return NextResponse.json({ error: "session_stop_rejected", detail: error.message }, { status: 409 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "host_backend_not_configured" }, { status: 503 });
  const db = createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: session, error: readError } = await db.from("game_sessions")
    .select("id,host_id,status").eq("id", id).maybeSingle();
  if (readError) return NextResponse.json({ error: "session_read_failed" }, { status: 500 });

  let commandQueued = false;
  if (session?.host_id && session.status === "stopping") {
    const { error: commandError } = await db.from("host_agent_commands").insert({
      host_id: session.host_id,
      command: "stop_session",
      payload: { session_id: id, reason },
    });
    if (commandError) {
      console.error("Could not queue host stop command:", commandError.message);
      return NextResponse.json({ error: "stop_command_queue_failed", session_status: "stopping" }, { status: 500 });
    }
    commandQueued = true;
  }
  return NextResponse.json({ ok: true, session_status: session?.status ?? "unknown", command_queued: commandQueued, result: stopped });
}
