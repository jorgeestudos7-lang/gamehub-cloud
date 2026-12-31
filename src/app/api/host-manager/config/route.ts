import {NextResponse} from "next/server";
export const runtime="nodejs";
export async function GET(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return NextResponse.json({error:"public_auth_config_missing"},{status:503});
 return NextResponse.json({supabase_url:url,supabase_anon_key:key},{headers:{"Cache-Control":"public, max-age=300"}});
}