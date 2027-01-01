import {createHash,timingSafeEqual} from "node:crypto";
import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
export const runtime="nodejs";
const db=()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
async function authenticate(request:Request){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"");
 if(token.length<40||token.length>256)return null;
 const digest=createHash("sha256").update(token).digest("hex"),supabase=db();
 const {data,error}=await supabase.from("host_agent_credentials").select("host_id,token_hash").is("revoked_at",null).eq("token_hash",digest).maybeSingle();
 if(error||!data)return null;
 const a=Buffer.from(digest),b=Buffer.from(data.token_hash);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 return {supabase,hostId:data.host_id as string};
}
export async function GET(request:Request){
 const auth=await authenticate(request);
 if(!auth)return NextResponse.json({error:"unauthorized"},{status:401});
 const id=new URL(request.url).searchParams.get("session_id")||"";
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"invalid_session_id"},{status:400});
 const {data:session,error}=await auth.supabase.from("game_sessions").select("id,status,host_id").eq("id",id).eq("host_id",auth.hostId).maybeSingle();
 if(error||!session||!["provisioning","active"].includes(session.status))return NextResponse.json({error:"session_not_available"},{status:404});
 const rawToken=process.env.TURNIX_API_TOKEN||"";
 const tokenParts=[...new Set(rawToken.split(/\\s+/).filter(Boolean))];
 if(tokenParts.length!==1)return NextResponse.json({error:"turn_service_not_configured"},{status:503});
 const token=tokenParts[0];
 try{
  const response=await fetch("https://turnix.io/api/v1/credentials/ice",{
   method:"POST",
   headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
   body:JSON.stringify({ttl:14400,room:"skyhub-"+id.replace(/-/g,""),initiator_client:"player",receiver_client:"host"}),
   cache:"no-store",signal:AbortSignal.timeout(10000)
  });
  if(!response.ok){
   const detail=(await response.text()).slice(0,240);
   console.error("Turnix host credential request failed",response.status,detail);
   return NextResponse.json({error:"turn_credentials_unavailable",turnix_status:response.status},{status:502});
  }
  const payload=await response.json() as {iceServers?:Array<{urls?:string|string[];username?:string;credential?:string}>;expiresAt?:string};
  if(!Array.isArray(payload.iceServers)||payload.iceServers.length<2)throw new Error("Invalid ICE response");
  const ice_servers=payload.iceServers.map(server=>{
   const urls=Array.isArray(server.urls)?server.urls:server.urls?[server.urls]:[];
   const supported=urls.filter(url=>url.startsWith("stun:")||(url.startsWith("turn:")&&url.includes("transport=udp")));
   return {...server,urls:supported};
  }).filter(server=>Array.isArray(server.urls)&&server.urls.length>0);
  if(!ice_servers.some(server=>server.username&&server.credential&&server.urls?.some(url=>url.startsWith("turn:"))))throw new Error("Turnix returned no UDP TURN endpoint");
  return NextResponse.json({ice_servers,turn_available:true,expires_at:payload.expiresAt||null},{headers:{"Cache-Control":"no-store"}});
 }catch(error){
  console.error("Turnix host ICE integration error; credential request failed (details redacted).");
  return NextResponse.json({error:"turn_credentials_unavailable"},{status:502});
 }
}
