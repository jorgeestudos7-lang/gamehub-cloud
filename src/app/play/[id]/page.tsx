"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useParams, useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
type User={id:string};
export default function PlaySessionPage(){
 const params=useParams<{id:string}>(),router=useRouter();
 const videoRef=useRef<HTMLVideoElement>(null),pcRef=useRef<RTCPeerConnection|null>(null),channelRef=useRef<RTCDataChannel|null>(null);
 const [user,setUser]=useState<User|null>(null),[status,setStatus]=useState("Verificando acesso..."),[busy,setBusy]=useState(false),[muted,setMuted]=useState(false);
 const send=useCallback((payload:Record<string,unknown>)=>{const channel=channelRef.current;if(channel?.readyState==="open")channel.send(JSON.stringify(payload));},[]);
 const stop=useCallback(async()=>{
  setBusy(true);
  try{await fetch("/api/sessions/"+params.id+"/signal",{method:"DELETE"});}catch{}
  pcRef.current?.close();pcRef.current=null;channelRef.current=null;
  if(videoRef.current)videoRef.current.srcObject=null;
  setStatus("Sessão encerrada.");setBusy(false);
 },[params.id]);
 useEffect(()=>{
  const supabase=createClient();let alive=true;
  void supabase.auth.getUser().then(({data})=>{if(alive){if(!data.user){router.replace("/conta");return;}setUser({id:data.user.id});}});
  return()=>{alive=false;pcRef.current?.close();};
 },[router]);
 useEffect(()=>{
  if(!user||pcRef.current)return;
  let alive=true;
  const start=async()=>{
   setStatus("Preparando conexão segura com o computador host...");
   const iceResponse=await fetch("/api/sessions/"+params.id+"/ice",{cache:"no-store"});
   if(!iceResponse.ok)throw new Error("Não foi possível carregar a configuração de rede da sessão.");
   const iceConfig=await iceResponse.json();
   const iceServers=iceConfig.ice_servers?.length?iceConfig.ice_servers:[{urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}];
   const pc=new RTCPeerConnection({iceServers});
   pcRef.current=pc;
   const remoteStream=new MediaStream();
   pc.ontrack=(event)=>{remoteStream.addTrack(event.track);if(videoRef.current){videoRef.current.srcObject=remoteStream;void videoRef.current.play().catch(()=>setStatus("Clique no vídeo para iniciar áudio e imagem."));}};
   pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")setStatus("Conectado • streaming ao vivo");else if(pc.connectionState==="failed")setStatus("Não foi possível estabelecer conexão direta. Verifique a rede do host e a configuração de TURN.");else if(pc.connectionState==="disconnected")setStatus("Conexão interrompida. Tentando recuperar...");};
   pc.ondatachannel=(event)=>{channelRef.current=event.channel;};
   pc.addTransceiver("video",{direction:"recvonly"});pc.addTransceiver("audio",{direction:"recvonly"});
   const input=pc.createDataChannel("skyhub-input");
   channelRef.current=input;
   let offerPosted=false;
   let signalQueue=Promise.resolve();
   const withIceCredentials=(sdp:string)=>{
    const encoded=btoa(unescape(encodeURIComponent(JSON.stringify(iceServers)))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
    return sdp.replace(/\\s*$/,"")+"\\r\\na=x-skyhub-ice:"+encoded+"\\r\\n";
   };
   const publishOffer=()=>{
    const rawSdp=pc.localDescription?.sdp;
    if(!rawSdp)return;
    const sdp=withIceCredentials(rawSdp);
    signalQueue=signalQueue.then(async()=>{
     const response=await fetch("/api/sessions/"+params.id+"/signal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"offer",sdp})});
     if(!response.ok){const body=await response.json().catch(()=>({}));throw new Error(body.error||"Falha ao enviar candidato ICE.");}
    }).catch(error=>{if(alive)setStatus(error instanceof Error?error.message:"Falha ao atualizar candidatos ICE.");});
   };
   pc.onicecandidate=()=>{if(offerPosted)publishOffer();};
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);
   const posted=await fetch("/api/sessions/"+params.id+"/signal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"offer",sdp:withIceCredentials(pc.localDescription?.sdp||"")})});
   if(!posted.ok){const body=await posted.json();throw new Error(body.error||"Não foi possível enviar a oferta WebRTC.");}
   offerPosted=true;
   publishOffer();
   setStatus("Oferta enviada. Negociando candidatos ICE em tempo real...");
   const started=Date.now();
   while(alive&&Date.now()-started<180000){
    const response=await fetch("/api/sessions/"+params.id+"/signal",{cache:"no-store"});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"A sessão não está mais disponível.");}
    const data=await response.json();if(data.answer?.sdp){await pc.setRemoteDescription({type:"answer",sdp:data.answer.sdp});setStatus("Resposta recebida. Estabelecendo mídia...");return;}
    await new Promise(resolve=>window.setTimeout(resolve,1000));
   }
   if(alive)throw new Error("O host não respondeu dentro do tempo esperado.");
  };
  void start().catch(error=>setStatus(error instanceof Error?error.message:"Falha ao iniciar streaming."));
  return()=>{alive=false;pcRef.current?.close();pcRef.current=null;channelRef.current=null;};
 },[user,params.id]);
 useEffect(()=>{
  const keyMap=(event:KeyboardEvent)=>event.code.startsWith("Key")?event.code.slice(3):event.code.startsWith("Digit")?event.code.slice(5):({Space:"SPACE",Escape:"ESC",Enter:"ENTER",ArrowUp:"UP",ArrowDown:"DOWN",ArrowLeft:"LEFT",ArrowRight:"RIGHT",ShiftLeft:"SHIFT",ShiftRight:"SHIFT",ControlLeft:"CTRL",ControlRight:"CTRL",AltLeft:"ALT",AltRight:"ALT"} as Record<string,string>)[event.code]||"";
  const down=(e:KeyboardEvent)=>{const key=keyMap(e);if(key){e.preventDefault();send({type:"keydown",key});}};
  const up=(e:KeyboardEvent)=>{const key=keyMap(e);if(key){e.preventDefault();send({type:"keyup",key});}};
  window.addEventListener("keydown",down);window.addEventListener("keyup",up);
  return()=>{window.removeEventListener("keydown",down);window.removeEventListener("keyup",up);};
 },[send]);
 const pointer=(event:React.PointerEvent<HTMLVideoElement>)=>{const r=event.currentTarget.getBoundingClientRect();send({type:"pointer",x:(event.clientX-r.left)/r.width,y:(event.clientY-r.top)/r.height});};
 const click=(event:React.PointerEvent<HTMLVideoElement>)=>{const button=event.button===2?"right":event.button===1?"middle":"left";send({type:"click",button});};
 return <main className="player-shell">
  <header className="player-topbar"><a className="brand" href="/conta"><span className="brand-symbol"><span/></span><span className="brand-name">SKY HUB <b>GAMES CLOUD</b></span></a><button type="button" onClick={()=>router.push("/conta")}>Voltar à conta</button></header>
  <section className="player-content" style={{maxWidth:1400,margin:"0 auto"}}>
   <div className="player-section-heading"><div><span className="admin-eyebrow">SKY HUB • CLOUD PLAY</span><h1>Jogar por streaming</h1><p>{status}</p></div><button type="button" disabled={busy} onClick={()=>void stop()}>{busy?"Encerrando...":"Encerrar sessão"}</button></div>
   <div style={{background:"#05070d",borderRadius:18,overflow:"hidden",aspectRatio:"16/9",display:"grid",placeItems:"center",position:"relative"}}>
    <video ref={videoRef} autoPlay playsInline muted={muted} onPointerMove={pointer} onPointerDown={click} onClick={()=>{void videoRef.current?.play().catch(()=>undefined);}} onContextMenu={e=>e.preventDefault()} style={{width:"100%",height:"100%",objectFit:"contain",touchAction:"none"}}/>
    <span style={{position:"absolute",bottom:12,left:14,color:"white",background:"#0009",padding:"6px 10px",borderRadius:8,fontSize:12,pointerEvents:"none"}}>Teclado e mouse • Clique no vídeo para interagir</span>
   </div>
   <div className="player-payment-note"><strong>Conexão WebRTC com TURN</strong><span>Vídeo, áudio e controles são transmitidos pelo WebRTC. O Sky Hub solicita credenciais TURN temporárias para atravessar NAT e redes restritivas; o token de administração permanece somente no servidor.</span></div>
   <button type="button" className="admin-secondary" onClick={()=>{setMuted(v=>!v);if(videoRef.current)videoRef.current.muted=!muted;}}>{muted?"Ativar áudio":"Silenciar áudio"}</button>
  </section>
 </main>;
}
