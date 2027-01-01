import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
export const runtime="nodejs";
const admin=()=>createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
function iceServers(){
 const urls=(process.env.SKYHUB_TURN_URLS||"").split(",").map(v=>v.trim()).filter(Boolean);
 const servers: Array<{urls:string|string[];username?:string;credential?:string}>=[
  {urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}
 ];
 if(urls.length&&process.env.SKYHUB_TURN_USERNAME&&process.env.SKYHUB_TURN_CREDENTIAL)
  servers.push({urls,username:process.env.SKYHUB_TURN_USERNAME,credential:process.env.SKYHUB_TURN_CREDENTIAL});
 return servers;
}
async function ownedSession(id:string,allowFailed=false){
 const auth=await createClient(); const {data:{user},error}=await auth.auth.getUser();
 if(error||!user)return {error:NextResponse.json({error:"authentication_required"},{status:401})};
 const db=admin(); const {data:session,error:readError}=await db.from("game_sessions").select("id,user_id,host_id,status").eq("id",id).eq("user_id",user.id).maybeSingle();
 if(readError||!session)return {error:NextResponse.json({error:"session_not_found"},{status:404})};
 if(!["provisioning","active",...(allowFailed?["failed"]:[])].includes(session.status))return {error:NextResponse.json({error:"session_not_active"},{status:409})};
 return {db,session};
}
export async function GET(_request:Request,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const result=await ownedSession(id);if("error" in result)return result.error;
 const {data,error}=await result.db.from("game_session_signals").select("signal_type,sdp,created_at").eq("session_id",id).eq("sender","host").maybeSingle();
 if(error)return NextResponse.json({error:"signal_read_failed"},{status:500});
 return NextResponse.json({answer:data||null,ice_servers:iceServers()},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(request:Request,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const result=await ownedSession(id);if("error" in result)return result.error;
 let body:{type?:unknown;sdp?:unknown};try{body=await request.json()}catch{return NextResponse.json({error:"invalid_json"},{status:400})}
 if(body.type!=="offer"||typeof body.sdp!=="string"||body.sdp.length<1||body.sdp.length>250000)return NextResponse.json({error:"invalid_offer"},{status:400});
 const {error}=await result.db.from("game_session_signals").upsert({session_id:id,sender:"player",signal_type:"offer",sdp:body.sdp,created_at:new Date().toISOString()},{onConflict:"session_id,sender"});
 if(error)return NextResponse.json({error:"signal_write_failed"},{status:500});
 return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
}

export async function DELETE(_request:Request,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const result=await ownedSession(id,true);if("error" in result)return result.error;
 const session=result.session;
 if(!session.host_id)return NextResponse.json({error:"host_not_assigned"},{status:409});
 const {error:updateError}=await result.db.from("game_sessions").update({status:"stopping"}).eq("id",id).eq("user_id",session.user_id).in("status",["provisioning","active","failed"]);
 if(updateError)return NextResponse.json({error:"session_stop_failed"},{status:500});
 const {error:commandError}=await result.db.from("host_agent_commands").insert({host_id:session.host_id,command:"stop_session",payload:{session_id:id,reason:"Encerrada pelo jogador"}});
 if(commandError){await result.db.from("game_sessions").update({status:session.status}).eq("id",id).eq("user_id",session.user_id).eq("status","stopping");return NextResponse.json({error:"stop_command_failed"},{status:500});}
 return NextResponse.json({ok:true});
}
