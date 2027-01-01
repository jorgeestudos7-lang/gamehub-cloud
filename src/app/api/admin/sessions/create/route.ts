import {NextResponse} from "next/server";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {createClient} from "@/lib/supabase/server";
export const runtime="nodejs";
export async function POST(request:Request){
 const auth=await createClient();const {data:{user},error}=await auth.auth.getUser();
 if(error||!user)return NextResponse.json({error:"authentication_required"},{status:401});
 if(user.app_metadata?.role!=="admin")return NextResponse.json({error:"admin_required"},{status:403});
 let body:{user_id?:unknown;game_id?:unknown;host_id?:unknown};try{body=await request.json()}catch{return NextResponse.json({error:"invalid_json"},{status:400})}
 const userId=String(body.user_id||""),gameId=String(body.game_id||""),hostId=String(body.host_id||"");
 if(!/^[0-9a-f-]{36}$/i.test(userId)||!/^[0-9a-f-]{36}$/i.test(gameId)||!/^[0-9a-f-]{36}$/i.test(hostId))return NextResponse.json({error:"invalid_selection"},{status:400});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return NextResponse.json({error:"backend_not_configured"},{status:503});
 const db=createAdminClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const [{data:player},{data:game},{data:host}]=await Promise.all([
  db.from("profiles").select("id,is_admin").eq("id",userId).maybeSingle(),
  db.from("games").select("id,slug,title,enabled,published").eq("id",gameId).maybeSingle(),
  db.from("hosts").select("id,name,status,last_heartbeat_at").eq("id",hostId).maybeSingle()
 ]);
 if(!player||player.is_admin)return NextResponse.json({error:"player_not_found"},{status:404});
 if(!game||!game.enabled||!game.published)return NextResponse.json({error:"game_not_enabled"},{status:409});
 if(!host||host.status!=="ready"||!host.last_heartbeat_at||Date.now()-Date.parse(host.last_heartbeat_at)>45000)return NextResponse.json({error:"host_not_ready"},{status:409});
 const {data:hostGame,error:hostGameError}=await db.from("host_games").select("id").eq("host_id",hostId).eq("game_id",gameId).eq("enabled",true).maybeSingle();
 if(hostGameError)return NextResponse.json({error:"host_game_lookup_failed"},{status:500});
 if(!hostGame)return NextResponse.json({error:"game_not_configured_on_host"},{status:409});
 const {data:session,error:createError}=await db.from("game_sessions").insert({user_id:userId,game_id:gameId,host_id:hostId,status:"provisioning"}).select("id,user_id,game_id,host_id,status").single();
 if(createError||!session)return NextResponse.json({error:"session_create_failed",detail:createError?.code==="23505"?"host_already_in_use":undefined},{status:409});
 const {error:queueError}=await db.from("host_agent_commands").insert({host_id:hostId,command:"start_stream",payload:{session_id:session.id,game_id:game.slug}});
 if(queueError){
  await db.from("game_sessions").update({status:"failed",ended_at:new Date().toISOString(),failure_reason:"Não foi possível enfileirar inicialização no host."}).eq("id",session.id);
  return NextResponse.json({error:"host_command_queue_failed"},{status:500});
 }
 return NextResponse.json({ok:true,session:{...session,game_title:game.title},play_url:"/play/"+session.id,notice:"Sessão de teste criada pelo administrador; esta versão ainda não executa cobrança automática por tempo."},{status:201});
}
