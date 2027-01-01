import {createHash,timingSafeEqual} from "node:crypto";
import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
export const runtime="nodejs";
function db(){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})}
async function auth(request:Request){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
 if(token.length<40||token.length>256)return null;
 const digest=createHash("sha256").update(token).digest("hex");const supabase=db();
 const {data,error}=await supabase.from("host_agent_credentials").select("host_id,token_hash").is("revoked_at",null).eq("token_hash",digest).maybeSingle();
 if(error||!data)return null;const a=Buffer.from(digest),b=Buffer.from(data.token_hash);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;return {supabase,hostId:data.host_id as string};
}
export async function GET(request:Request){
 const a=await auth(request);if(!a)return NextResponse.json({error:"unauthorized"},{status:401});
 const url=new URL(request.url),id=url.searchParams.get("session_id")||"";
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const {data:session,error}=await a.supabase.from("game_sessions").select("id,status,host_id").eq("id",id).eq("host_id",a.hostId).maybeSingle();
 if(error||!session||!["provisioning","active"].includes(session.status))return NextResponse.json({error:"session_not_available"},{status:404});
 const {data,error:signalError}=await a.supabase.from("game_session_signals").select("signal_type,sdp").eq("session_id",id).eq("sender","player").maybeSingle();
 if(signalError)return NextResponse.json({error:"signal_read_failed"},{status:500});
 const turnUrls=(process.env.SKYHUB_TURN_URLS||"").split(",").map(v=>v.trim()).filter(Boolean);
 const iceServers=[{urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}];
 if(turnUrls.length&&process.env.SKYHUB_TURN_USERNAME&&process.env.SKYHUB_TURN_CREDENTIAL)
  iceServers.push({urls:turnUrls,username:process.env.SKYHUB_TURN_USERNAME,credential:process.env.SKYHUB_TURN_CREDENTIAL} as never);
 return NextResponse.json({offer:data||null,ice_servers:iceServers},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(request:Request){
 const a=await auth(request);if(!a)return NextResponse.json({error:"unauthorized"},{status:401});
 const url=new URL(request.url),id=url.searchParams.get("session_id")||"";
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const {data:session,error}=await a.supabase.from("game_sessions").select("id,status,host_id").eq("id",id).eq("host_id",a.hostId).maybeSingle();
 if(error||!session||!["provisioning","active"].includes(session.status))return NextResponse.json({error:"session_not_available"},{status:404});
 let body:{type?:unknown;sdp?:unknown;error?:unknown};try{body=await request.json()}catch{return NextResponse.json({error:"invalid_json"},{status:400})}
 if(body.type==="failed"){
  const reason=typeof body.error==="string"?body.error.slice(0,240):"Falha no streaming do host.";
  const {error:failError}=await a.supabase.from("game_sessions").update({status:"failed",ended_at:new Date().toISOString(),failure_reason:reason}).eq("id",id).eq("host_id",a.hostId).in("status",["provisioning","active"]);
  if(failError)return NextResponse.json({error:"session_fail_update_failed"},{status:500});
  return NextResponse.json({ok:true});
 }
 if(body.type!=="answer"||typeof body.sdp!=="string"||body.sdp.length<1||body.sdp.length>250000)return NextResponse.json({error:"invalid_answer"},{status:400});
 const {error:writeError}=await a.supabase.from("game_session_signals").upsert({session_id:id,sender:"host",signal_type:"answer",sdp:body.sdp,created_at:new Date().toISOString()},{onConflict:"session_id,sender"});
 if(writeError)return NextResponse.json({error:"signal_write_failed"},{status:500});
 return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
}
export async function DELETE(request:Request){
 const a=await auth(request);if(!a)return NextResponse.json({error:"unauthorized"},{status:401});
 const id=new URL(request.url).searchParams.get("session_id")||"";
 const {error}=await a.supabase.from("game_sessions").update({status:"completed",ended_at:new Date().toISOString()}).eq("id",id).eq("host_id",a.hostId).in("status",["active","provisioning"]);
 if(error)return NextResponse.json({error:"session_close_failed"},{status:500});
 return NextResponse.json({ok:true});
}
