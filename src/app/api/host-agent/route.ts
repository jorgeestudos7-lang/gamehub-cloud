import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
const db = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Host agent backend is not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
};
async function authenticate(request: Request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length < 40 || token.length > 256) return null;
  const digest = createHash("sha256").update(token).digest("hex");
  const supabase = db();
  const { data, error } = await supabase.from("host_agent_credentials")
    .select("host_id,token_hash").is("revoked_at", null).eq("token_hash", digest).maybeSingle();
  if (error || !data) return null;
  const a = Buffer.from(digest), b = Buffer.from(data.token_hash);
  if (a.length !== b.length || !timingSafeEqual(a,b)) return null;
  return { supabase, hostId: data.host_id as string };
}
export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: { action?: string; status?: string; result?: string };
  try { body = await request.json(); } catch { return NextResponse.json({error:"invalid_json"},{status:400}); }
  if (body.action === "heartbeat") {
    const now = new Date().toISOString();
    const { data: activeSessions, error: sessionsError } = await auth.supabase.from("game_sessions")
      .select("id").eq("host_id", auth.hostId).in("status", ["provisioning", "active", "stopping"]).limit(1);
    if (sessionsError) return NextResponse.json({ error: "heartbeat_session_check_failed" }, { status: 500 });
    const status = activeSessions?.length ? "busy" : "ready";
    const { error } = await auth.supabase.from("hosts").update({ status, last_heartbeat_at: now }).eq("id", auth.hostId);
    if (error) return NextResponse.json({ error: "heartbeat_failed" }, { status: 500 });
    const { error: credentialError } = await auth.supabase.from("host_agent_credentials").update({ last_seen_at: now }).eq("host_id", auth.hostId);
    if (credentialError) return NextResponse.json({ error: "heartbeat_credential_update_failed" }, { status: 500 });
    return NextResponse.json({ ok: true, status, server_time: now }, { headers: { "Cache-Control": "no-store" } });
  }
  if (body.action === "ack" && typeof body.status === "string") {
    const id = request.headers.get("x-command-id") || "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || !["completed", "failed"].includes(body.status)) {
      return NextResponse.json({ error: "invalid_ack" }, { status: 400 });
    }
    const { data: command, error: commandReadError } = await auth.supabase.from("host_agent_commands")
      .select("id,command,payload").eq("id", id).eq("host_id", auth.hostId).eq("status", "delivered").maybeSingle();
    if (commandReadError || !command) return NextResponse.json({ error: "command_not_found" }, { status: 404 });
    const result = String(body.result || "").slice(0, 500);
    if (command.command === "stop_session" || command.command === "start_stream") {
      const sessionId = (command.payload as { session_id?: string })?.session_id;
      if (sessionId) {
        const now = new Date().toISOString();
        const nextStatus = command.command === "stop_session"
          ? (body.status === "completed" ? "completed" : "failed")
          : (body.status === "completed" ? "active" : "failed");
        const { error: sessionError } = await auth.supabase.from("game_sessions").update({
          status: nextStatus,
          started_at: command.command === "start_stream" && body.status === "completed" ? now : undefined,
          ended_at: nextStatus === "failed" || nextStatus === "completed" ? now : null,
          failure_reason: body.status === "failed" ? ("Falha no agente: " + result).slice(0, 240) : null,
        }).eq("id", sessionId).eq("host_id", auth.hostId)
          .in("status", command.command === "stop_session" ? ["stopping"] : ["provisioning"]);
        if (sessionError) return NextResponse.json({ error: "session_ack_failed" }, { status: 500 });
      }
    }
    const { error } = await auth.supabase.from("host_agent_commands").update({
      status: body.status, completed_at: new Date().toISOString(), result,
    }).eq("id", id).eq("host_id", auth.hostId).eq("status", "delivered");
    if (error) return NextResponse.json({ error: "ack_failed" }, { status: 500 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({error:"unsupported_action"},{status:400});
}
export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return NextResponse.json({error:"unauthorized"},{status:401});
  const retryBefore = new Date(Date.now() - 45000).toISOString();
  const { data, error } = await auth.supabase.from("host_agent_commands").select("id,command,payload")
    .eq("host_id", auth.hostId)
    .or("status.eq.pending,and(status.eq.delivered,delivered_at.lt." + retryBefore + ")")
    .order("created_at", { ascending: true }).limit(10);
  if (error) return NextResponse.json({ error: "poll_failed" }, { status: 500 });
  const ids = (data || []).map(x => x.id);
  if (ids.length) {
    const { error: deliveryError } = await auth.supabase.from("host_agent_commands")
      .update({ status: "delivered", delivered_at: new Date().toISOString() })
      .in("id", ids).eq("host_id", auth.hostId);
    if (deliveryError) return NextResponse.json({ error: "command_delivery_failed" }, { status: 500 });
  }
  return NextResponse.json({ commands: data || [], poll_after_seconds: 5 }, { headers: { "Cache-Control": "no-store" } });
}
