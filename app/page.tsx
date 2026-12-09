"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, AtSign, ChevronDown, ChevronLeft, ChevronRight, Inbox, Mail, MailOpen, Menu, MoreHorizontal, PenSquare, RefreshCw, Search, Send, Settings, Star, Trash2, X, Reply, Forward, LogOut, Paperclip } from "lucide-react";

type Message = { id:string; sender:string; email:string; subject:string; preview:string; body:string; time:string; unread:boolean; star:boolean; folder:string };
const folders = [
  { id:"inbox", label:"Boîte de réception", icon:Inbox },
  { id:"starred", label:"Messages suivis", icon:Star },
  { id:"sent", label:"Messages envoyés", icon:Send },
  { id:"drafts", label:"Brouillons", icon:PenSquare },
  { id:"archive", label:"Archives", icon:Archive },
  { id:"trash", label:"Corbeille", icon:Trash2 }
];

export default function Home() {
  const [account,setAccount] = useState<{provider:string;email:string}|null>(null);
  const [folder,setFolder] = useState("inbox");
  const [messages,setMessages] = useState<Message[]>([]);
  const [selected,setSelected] = useState<Message|null>(null);
  const [search,setSearch] = useState("");
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [compose,setCompose] = useState(false);
  const [to,setTo] = useState("");
  const [subject,setSubject] = useState("");
  const [body,setBody] = useState("");
  const [sending,setSending] = useState(false);
  const [mobileNav,setMobileNav] = useState(false);

  const loadAccount = useCallback(async () => {
    try {
      const r = await fetch("/api/account");
      const d = await r.json();
      setAccount(d.account || null);
    } catch { setError("Impossible de contacter Oramail."); }
  }, []);

  const loadMessages = useCallback(async () => {
    if (!account) return;
    setLoading(true); setError("");
    try {
      const r = await fetch("/api/messages?folder="+encodeURIComponent(folder));
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Chargement impossible.");
      setMessages(d.messages || []);
      setSelected(current => current ? (d.messages || []).find((m:Message)=>m.id===current.id) || null : null);
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de chargement."); }
    finally { setLoading(false); }
  }, [account,folder]);

  useEffect(() => { loadAccount(); }, [loadAccount]);
  useEffect(() => { loadMessages(); }, [loadMessages]);

  const filtered = useMemo(() => messages.filter(m => [m.sender,m.email,m.subject,m.preview].join(" ").toLowerCase().includes(search.toLowerCase())),[messages,search]);

  async function action(name:string, value?:boolean) {
    if (!selected) return;
    const r = await fetch("/api/action",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:selected.id,action:name,value,folder})});
    if (!r.ok) { const d=await r.json(); setError(d.error || "Action impossible."); return; }
    await loadMessages();
  }
  async function sendMessage(e:React.FormEvent) {
    e.preventDefault(); setSending(true); setError("");
    try {
      const r=await fetch("/api/send",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({to,subject,body})});
      const d=await r.json(); if(!r.ok) throw new Error(d.error || "Envoi impossible.");
      setCompose(false);setTo("");setSubject("");setBody("");setFolder("sent");await loadMessages();
    } catch(e) { setError(e instanceof Error?e.message:"Envoi impossible."); }
    finally { setSending(false); }
  }
  function reply() { if(!selected)return; setTo(selected.email);setSubject("Re : "+selected.subject);setBody("\n\n--- Message d'origine ---\n"+selected.body);setCompose(true); }
  function forward() { if(!selected)return;setSubject("Tr : "+selected.subject);setBody("\n\n--- Message transféré ---\nDe : "+selected.sender+" <"+selected.email+">\n\n"+selected.body);setCompose(true); }
  async function logout() { await fetch("/api/logout",{method:"POST"});setAccount(null);setMessages([]);setSelected(null); }
  const currentFolder = folders.find(f=>f.id===folder)?.label || "Boîte de réception";

  if (!account) return <main className="loginPage">
    <div className="loginCard">
      <div className="brandMark"><AtSign size={28}/></div>
      <div className="eyebrow">MESSAGERIE PERSONNELLE</div>
      <h1>Oramail</h1>
      <p className="loginLead">Tous vos messages, dans un espace simple et agréable.</p>
      <a className="provider google" href="/api/auth/google"><span className="googleG">G</span> Continuer avec Google</a>
      <a className="provider microsoft" href="/api/auth/microsoft"><span className="microsoftIcon">▦</span> Continuer avec Microsoft</a>
      <p className="secureNote">Connexion sécurisée via les pages officielles Google et Microsoft.</p>
      <p className="smallNote">La configuration OAuth doit être ajoutée dans les variables d’environnement Vercel.</p>
    </div>
    <div className="loginFooter">ORAMAIL <span>•</span> VOTRE MESSAGERIE</div>
  </main>;

  return <main className="appShell">
    <header className="topbar">
      <button className="iconButton mobileOnly" onClick={()=>setMobileNav(!mobileNav)} aria-label="Menu"><Menu/></button>
      <a className="brand" href="#"><span className="brandMark small"><AtSign size={19}/></span>Oramail</a>
      <div className="searchBox"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher dans les messages…"/>{search&&<button onClick={()=>setSearch("")}><X size={15}/></button>}</div>
      <div className="topActions"><button className="iconButton" onClick={loadMessages} title="Actualiser"><RefreshCw size={18}/></button><div className="accountPill"><span className="avatar">{account.email[0]?.toUpperCase()}</span><span>{account.email}</span><button onClick={logout} title="Déconnexion"><LogOut size={16}/></button></div></div>
    </header>
    <div className="workspace">
      <aside className={"sidebar "+(mobileNav?"open":"")}>
        <button className="composeButton" onClick={()=>setCompose(true)}><PenSquare size={18}/> Nouveau message</button>
        <div className="navLabel">MESSAGERIE</div>
        {folders.map(f=>{const Icon=f.icon;return <button key={f.id} className={"navItem "+(folder===f.id?"active":"")} onClick={()=>{setFolder(f.id);setSelected(null);setMobileNav(false);}}><Icon size={18}/><span>{f.label}</span>{f.id==="inbox"&&messages.filter(m=>m.unread).length>0&&<b>{messages.filter(m=>m.unread).length}</b>}</button>})}
        <div className="sidebarBottom"><div className="connectedDot"/>Compte connecté<div className="providerTag">{account.provider}</div></div>
      </aside>
      <section className="contentArea">
        <div className="contentHeading"><div><div className="eyebrow">VOTRE ESPACE</div><h1>{currentFolder}</h1><p>{filtered.length} message{filtered.length>1?"s":""}</p></div><button className="iconButton" onClick={loadMessages} title="Actualiser"><RefreshCw size={18}/></button></div>
        {error&&<div className="errorBanner">{error}<button onClick={()=>setError("")}><X size={16}/></button></div>}
        <div className={"mailLayout "+(selected?"hasSelection":"")}>
          <div className="messageList">
            {loading&&<div className="loading">Chargement des messages…</div>}
            {!loading&&filtered.length===0&&<div className="empty"><Mail size={34}/><strong>Aucun message ici</strong><span>Les messages de ce dossier apparaîtront ici.</span></div>}
            {filtered.map(m=><button key={m.id} className={"messageRow "+(selected?.id===m.id?"chosen ":"")+(m.unread?"unread":"")} onClick={()=>setSelected(m)}>
              <span className={"readDot "+(m.unread?"on":"")}/><span className="messageMain"><span className="messageTop"><strong>{m.sender}</strong><time>{m.time?new Date(m.time).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"}):""}</time></span><span className="messageSubject">{m.subject}</span><span className="messagePreview">{m.preview}</span></span><span className="rowStar">{m.star?<Star size={16} fill="currentColor"/>:<span/>}</span>
            </button>)}
          </div>
          <article className="reader">
            {!selected?<div className="readerEmpty"><MailOpen size={42}/><strong>Sélectionnez un message</strong><span>Son contenu s’affichera dans cet espace.</span></div>:<>
              <div className="readerToolbar"><button onClick={()=>action("archive")} title="Archiver"><Archive size={17}/></button><button onClick={()=>action("delete")} title="Supprimer"><Trash2 size={17}/></button><button onClick={()=>action("read",!selected.unread)} title={selected.unread?"Marquer comme lu":"Marquer comme non lu"}>{selected.unread?<MailOpen size={17}/>:<Mail size={17}/>}</button><button onClick={()=>action("star",!selected.star)} title="Suivre"><Star size={17} fill={selected.star?"currentColor":"none"}/></button><span className="toolbarSpacer"/><button onClick={()=>setSelected(null)} title="Fermer"><X size={17}/></button></div>
              <div className="readerContent"><h2>{selected.subject}</h2><div className="senderLine"><span className="avatar large">{selected.sender[0]?.toUpperCase()}</span><div><strong>{selected.sender}</strong><span>{selected.email}</span></div><time>{selected.time?new Date(selected.time).toLocaleString("fr-FR"):""}</time></div><div className="mailBody">{selected.body||selected.preview}</div><div className="readerActions"><button className="secondaryButton" onClick={reply}><Reply size={16}/> Répondre</button><button className="secondaryButton" onClick={forward}><Forward size={16}/> Transférer</button></div></div>
            </>}
          </article>
        </div>
      </section>
    </div>
    {compose&&<div className="modalBackdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setCompose(false);}}><form className="composeModal" onSubmit={sendMessage}><div className="modalHead"><strong>Nouveau message</strong><button type="button" onClick={()=>setCompose(false)}><X size={18}/></button></div><label>À<input required type="email" value={to} onChange={e=>setTo(e.target.value)} placeholder="destinataire@exemple.com"/></label><label>Objet<input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Objet du message"/></label><textarea required value={body} onChange={e=>setBody(e.target.value)} placeholder="Écrivez votre message…"/><div className="modalFoot"><span><Paperclip size={15}/> Pièces jointes : bientôt disponibles</span><button className="sendButton" disabled={sending}><Send size={16}/>{sending?"Envoi…":"Envoyer"}</button></div></form></div>}
  </main>;
}
