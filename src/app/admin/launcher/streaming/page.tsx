"use client";
import {useEffect,useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
type Player={id:string;email:string|null;display_name:string|null;is_admin:boolean};
type Game={id:string;title:string;slug:string;enabled:boolean;published:boolean};
type Host={id:string;name:string;status:string;last_heartbeat_at:string|null};
export default function StreamingAdminPage(){
 const supabase=useMemo(()=>createClient(),[]),router=useRouter();
 const [ready,setReady]=useState(false),[players,setPlayers]=useState<Player[]>([]),[games,setGames]=useState<Game[]>([]),[hosts,setHosts]=useState<Host[]>([]);
 const [userId,setUserId]=useState(""),[gameId,setGameId]=useState(""),[hostId,setHostId]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[playUrl,setPlayUrl]=useState("");
 useEffect(()=>{void(async()=>{const {data}=await supabase.auth.getUser();if(data.user?.app_metadata?.role!=="admin"){router.replace("/admin/launcher");return;}
 const [p,g,h]=await Promise.all([supabase.from("profiles").select("id,email,display_name,is_admin").order("created_at",{ascending:false}),supabase.from("games").select("id,title,slug,enabled,published").eq("enabled",true).eq("published",true).order("sort_order"),supabase.from("hosts").select("id,name,status,last_heartbeat_at").order("created_at",{ascending:false})]);
 setPlayers((p.data||[]) as Player[]);setGames((g.data||[]) as Game[]);setHosts((h.data||[]) as Host[]);setReady(true);
 })();},[supabase,router]);
 const availableHosts=hosts.filter(h=>h.status==="ready"&&h.last_heartbeat_at&&Date.now()-Date.parse(h.last_heartbeat_at)<45000);
 async function createSession(e:React.FormEvent){e.preventDefault();setBusy(true);setMessage("");setPlayUrl("");
 try{const response=await fetch("/api/admin/sessions/create",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:userId,game_id:gameId,host_id:hostId})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Não foi possível iniciar a sessão.");setPlayUrl(window.location.origin+result.play_url);setMessage(result.notice+" O host recebeu o comando e o jogador pode abrir o player.");}
 catch(err){setMessage(err instanceof Error?err.message:"Falha ao criar sessão.");}finally{setBusy(false);}
 }
 if(!ready)return <main className="admin-shell"><p>Carregando painel de streaming...</p></main>;
 return <main className="admin-shell">
  <header className="admin-header"><div><a className="admin-back" href="/admin/launcher">← Central de operações</a><span className="admin-eyebrow">SKY HUB • WEBRTC</span><h1>Teste de streaming</h1><p>Crie uma sessão de teste, envie o jogo ao host e abra o player no navegador.</p></div></header>
  <nav className="admin-tabs"><a href="/admin/launcher">Operações</a><a className="active" href="/admin/launcher/streaming">Streaming WebRTC</a><a href="/admin/launcher">Hosts e conexão</a></nav>
  <section className="admin-single-panel"><span className="admin-eyebrow">PROVISIONAMENTO MANUAL</span><h2>Nova sessão de teste</h2>
   <p>Selecione o jogador, o jogo e um host conectado. A versão inicial é destinada a testes técnicos e não desconta créditos nem calcula cobrança por duração.</p>
   <form className="admin-form" onSubmit={createSession}>
    <label>Jogador<select required value={userId} onChange={e=>setUserId(e.target.value)}><option value="">Selecione um jogador</option>{players.filter(p=>!p.is_admin).map(p=><option key={p.id} value={p.id}>{p.display_name||p.email||p.id}</option>)}</select></label>
    <label>Jogo publicado e habilitado<select required value={gameId} onChange={e=>setGameId(e.target.value)}><option value="">Selecione um jogo</option>{games.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></label>
    <label>Computador host<select required value={hostId} onChange={e=>setHostId(e.target.value)}><option value="">Selecione um host online</option>{availableHosts.map(h=><option key={h.id} value={h.id}>{h.name} • conectado</option>)}</select></label>
    <button type="submit" disabled={busy||!userId||!gameId||!hostId}>{busy?"Criando sessão...":"Criar sessão e iniciar host"}</button>
   </form>
   {message&&<p className="admin-message">{message}</p>}
   {playUrl&&<div className="admin-message"><strong>Player do jogador</strong><p><a href={playUrl} target="_blank" rel="noreferrer">{playUrl}</a></p><button type="button" className="admin-secondary" onClick={()=>void navigator.clipboard.writeText(playUrl)}>Copiar link do player</button></div>}
  </section>
  <section className="admin-single-panel"><h2>Estado dos hosts</h2>{hosts.map(h=><article key={h.id} className="admin-user-list"><div><strong>{h.name}</strong><span>{h.last_heartbeat_at?new Date(h.last_heartbeat_at).toLocaleString("pt-BR"):"Sem heartbeat"}</span></div><b>{availableHosts.some(x=>x.id===h.id)?"ONLINE":"OFFLINE"}</b></article>)}{!hosts.length&&<p>Nenhum host cadastrado. Registre um na aba Hosts e conexão.</p>}</section>
 </main>;
}
