import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST() {
  const authClient = await createClient();
  const { data: { user }, error } = await authClient.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Faça login como administrador." }, { status: 401 });
  if (user.app_metadata?.role !== "admin") return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });

  const secret = process.env.RIVOOPAY_WEBHOOK_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !url || !serviceKey) {
    return NextResponse.json({ error: "Configure RIVOOPAY_WEBHOOK_SECRET e SUPABASE_SERVICE_ROLE_KEY nas variáveis privadas da Vercel Production." }, { status: 503 });
  }

  const adminClient = createSupabaseClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: configError } = await adminClient.rpc("configure_rivoopay_webhook", { p_webhook_secret: secret });
  if (configError) {
    console.error("Could not configure RivooPay webhook secret:", configError.message);
    return NextResponse.json({ error: "Não foi possível provisionar a validação do webhook no banco." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, message: "Segredo do webhook provisionado com segurança." });
}
