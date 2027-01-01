import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publicKey || !secretKey) return null;
  return { url, publicKey, secretKey };
}

async function authorize(request: Request) {
  const settings = config();
  if (!settings) return { response: NextResponse.json({ error: "backend_not_configured" }, { status: 503 }) };
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!token || token.length < 40 || token.length > 8192) {
    return { response: NextResponse.json({ error: "authentication_required" }, { status: 401 }) };
  }
  const authClient = createClient(settings.url, settings.publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error || !user) return { response: NextResponse.json({ error: "authentication_required" }, { status: 401 }) };
  if (user.app_metadata?.role !== "admin") {
    return { response: NextResponse.json({ error: "admin_required" }, { status: 403 }) };
  }
  const db = createClient(settings.url, settings.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { db };
}

export async function GET(request: Request) {
  const auth = await authorize(request);
  if ("response" in auth) return auth.response;
  const hostId = new URL(request.url).searchParams.get("host_id") || "";
  if (!UUID.test(hostId)) return NextResponse.json({ error: "invalid_host_id" }, { status: 400 });

  const [{ data: games, error: gamesError }, { data: links, error: linksError }] = await Promise.all([
    auth.db.from("games")
      .select("id,slug,title,description,genre,platform,image_url,published,enabled,sort_order")
      .order("sort_order", { ascending: true }).order("title", { ascending: true }),
    auth.db.from("host_games")
      .select("game_id,enabled,executable_name,last_verified_at")
      .eq("host_id", hostId),
  ]);
  if (gamesError || linksError) {
    console.error("Host catalog read failed:", gamesError?.message || linksError?.message);
    return NextResponse.json({ error: "catalog_read_failed" }, { status: 500 });
  }
  const byGame = new Map((links || []).map((link) => [link.game_id, link]));
  return NextResponse.json({
    games: (games || []).map((game) => {
      const link = byGame.get(game.id);
      return {
        ...game,
        host_enabled: Boolean(link?.enabled),
        executable_name: link?.executable_name || null,
        last_verified_at: link?.last_verified_at || null,
      };
    }),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await authorize(request);
  if ("response" in auth) return auth.response;
  let body: { host_id?: unknown; game_id?: unknown; enabled?: unknown; executable_name?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }

  const hostId = typeof body.host_id === "string" ? body.host_id : "";
  const gameId = typeof body.game_id === "string" ? body.game_id : "";
  const enabled = body.enabled;
  const executableName = typeof body.executable_name === "string" ? body.executable_name.trim() : "";
  if (!UUID.test(hostId) || !UUID.test(gameId) || typeof enabled !== "boolean") {
    return NextResponse.json({ error: "invalid_catalog_link" }, { status: 400 });
  }
  if (enabled && (!executableName || executableName.length > 200 || /[\\/]/.test(executableName))) {
    return NextResponse.json({ error: "invalid_executable_name" }, { status: 400 });
  }

  const [{ data: host, error: hostError }, { data: game, error: gameError }] = await Promise.all([
    auth.db.from("hosts").select("id").eq("id", hostId).maybeSingle(),
    auth.db.from("games").select("id,published").eq("id", gameId).maybeSingle(),
  ]);
  if (hostError || gameError) return NextResponse.json({ error: "catalog_validation_failed" }, { status: 500 });
  if (!host) return NextResponse.json({ error: "host_not_found" }, { status: 404 });
  if (!game) return NextResponse.json({ error: "game_not_found" }, { status: 404 });
  if (enabled && !game.published) return NextResponse.json({ error: "game_not_published" }, { status: 409 });

  const now = new Date().toISOString();
  const { error: linkError } = await auth.db.from("host_games").upsert({
    host_id: hostId,
    game_id: gameId,
    enabled,
    executable_name: enabled ? executableName : null,
    last_verified_at: enabled ? now : null,
    updated_at: now,
  }, { onConflict: "host_id,game_id" });
  if (linkError) {
    console.error("Host game link write failed:", linkError.message);
    return NextResponse.json({ error: "catalog_link_save_failed" }, { status: 500 });
  }

  const { count, error: countError } = await auth.db.from("host_games")
    .select("id", { count: "exact", head: true })
    .eq("game_id", gameId).eq("enabled", true);
  if (countError) return NextResponse.json({ error: "catalog_availability_update_failed" }, { status: 500 });
  const { error: gameUpdateError } = await auth.db.from("games")
    .update({ enabled: (count || 0) > 0, updated_at: now }).eq("id", gameId);
  if (gameUpdateError) return NextResponse.json({ error: "catalog_availability_update_failed" }, { status: 500 });

  return NextResponse.json({ ok: true, enabled, game_enabled: (count || 0) > 0 });
}
