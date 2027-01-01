import {NextResponse} from "next/server";
import {createClient as createAdminClient} from "@supabase/supabase-js";
import {createClient} from "@/lib/supabase/server";

export const runtime="nodejs";
const admin=()=>createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
const fallback=[{urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}];

export async function GET(request:Request,context:{params:Promise<{id:string}>}) {
 const {id}=await context.params;
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const auth=await createClient();
 const {data:{user},error:authError}=await auth.auth.getUser();
 if(authError||!user)return NextResponse.json({error:"authentication_required"},{status:401});
 const db=admin();
 const {data:session,error}=await db.from("game_sessions").select("id,user_id,status").eq("id",id).eq("user_id",user.id).maybeSingle();
 if(error||!session)return NextResponse.json({error:"session_not_found"},{status:404});
 if(!["provisioning","active"].includes(session.status))return NextResponse.json({error:"session_not_active"},{status:409});

 const token=process.env.TURNIX_API_TOKEN;
 if(!token)return NextResponse.json({ice_servers:fallback,turn_available:false,turn_reason:"TURNIX_API_TOKEN não configurado"},{headers:{"Cache-Control":"no-store"}});
 const forwarded=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
 const clientIp=forwarded||request.headers.get("x-real-ip")||"";
 const headers:Record<string,string>={Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
 if(clientIp)headers["X-TURN-CLIENT-IP"]=clientIp;
 try {
  const response=await fetch("https://turnix.io/api/v1/credentials/ice",{
   method:"POST",headers,body:JSON.stringify({ttl:14400,room:`skyhub-${id.replace(/-/g,"")}`,initiator_client:"player",receiver_client:"host"}),
   cache:"no-store",signal:AbortSignal.timeout(12000)
  });
  if(!response.ok) {
   const detail=(await response.text()).slice(0,300);
   console.error("Turnix credential request failed",response.status,detail);
   return NextResponse.json({error:"turn_credentials_unavailable",detail:`Turnix respondeu HTTP ${response.status}`},{status:502});
  }
  const payload=await response.json() as {iceServers?:unknown;expiresAt?:string};
  if(!Array.isArray(payload.iceServers)||payload.iceServers.length<2)throw new Error("Resposta ICE inválida do Turnix");
  const serialized=JSON.stringify(payload.iceServers);
  const {error:writeError}=await db.from("game_session_signals").upsert({
   session_id:id,sender:"ice",signal_type:"ice",sdp:serialized,created_at:new Date().toISOString()
  },{onConflict:"session_id,sender"});
  if(writeError)throw new Error("Não foi possível armazenar configuração ICE da sessão");
  return NextResponse.json({ice_servers:payload.iceServers,turn_available:true,expires_at:payload.expiresAt||null},{headers:{"Cache-Control":"no-store"}});
 } catch(error) {
  console.error("Turnix integration error",error instanceof Error?error.message:"unknown");
  return NextResponse.json({error:"turn_credentials_unavailable"},{status:502});
 }
}
