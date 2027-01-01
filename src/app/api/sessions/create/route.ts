import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const admin = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Backend não configurado");
  return createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
};

export async function POST(request: Request) {
  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Entre na sua conta para iniciar o jogo." }, { status: 401 });

  let body: { game_id?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 }); }
  const gameId = String(body.game_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Jogo inválido." }, { status: 400 });

  const db = admin();
  const { data: game, error: gameError } = await db.from("games")
    .select("id,slug,title,enabled,published").eq("id", gameId).maybeSingle();
  if (gameError) return NextResponse.json({ error: "Não foi possível consultar o jogo." }, { status: 500 });
  if (!game || !game.enabled || !game.published) return NextResponse.json({ error: "Este jogo não está habilitado para streaming." }, { status: 409 });

  const { data: existing, error: existingError } = await db.from("game_sessions")
    .select("id,status").eq("user_id", user.id).in("status", ["queued", "provisioning", "active", "stopping"]).limit(1);
  if (existingError) return NextResponse.json({ error: "Não foi possível verificar suas sessões." }, { status: 500 });
  if (existing?.length) return NextResponse.json({ error: "Você já possui uma sessão em andamento. Abra o player ou encerre a sessão anterior.", play_url: "/play/" + existing[0].id }, { status: 409 });

  const { data: candidates, error: hostsError } = await db.from("host_games")
    .select("host_id,hosts!inner(id,name,status,last_heartbeat_at)")
    .eq("game_id", gameId).eq("enabled", true);
  if (hostsError) return NextResponse.json({ error: "Não foi possível localizar um host compatível." }, { status: 500 });

  const now = Date.now();
  const hosts = (candidates || []).map(row => {
    const host = row.hosts as unknown as { id: string; name: string; status: string; last_heartbeat_at: string | null };
    return host;
  }).filter(host => host.status === "ready" && host.last_heartbeat_at && now - Date.parse(host.last_heartbeat_at) <= 45000);
  if (!hosts.length) return NextResponse.json({ error: "Nenhum computador host está online e habilitado para este jogo. Verifique se o Sky Hub Stream Host está aberto." }, { status: 409 });

  for (const host of hosts) {
    const { data: session, error: sessionError } = await db.from("game_sessions")
      .insert({ user_id: user.id, game_id: gameId, host_id: host.id, status: "provisioning" })
      .select("id,status").single();
    if (sessionError) {
      if (sessionError.code === "23505") continue;
      return NextResponse.json({ error: "Não foi possível reservar o computador host. Tente novamente." }, { status: 409 });
    }
    const { error: commandError } = await db.from("host_agent_commands").insert({
      host_id: host.id, command: "start_stream", payload: { session_id: session.id, game_id: game.slug },
    });
    if (commandError) {
      await db.from("game_sessions").update({
        status: "failed", ended_at: new Date().toISOString(),
        failure_reason: "Não foi possível enviar o comando de inicialização ao host.",
      }).eq("id", session.id);
      return NextResponse.json({ error: "O host foi reservado, mas não foi possível enviar o comando para iniciar o jogo." }, { status: 500 });
    }
    return NextResponse.json({
      ok: true, session_id: session.id, play_url: "/play/" + session.id,
      game_title: game.title, host_name: host.name,
      notice: "Sessão de teste criada. Abrindo o player enquanto o host inicia o jogo.",
    }, { status: 201 });
  }

  return NextResponse.json({ error: "Todos os hosts compatíveis estão ocupados. Tente novamente em instantes." }, { status: 409 });
}
