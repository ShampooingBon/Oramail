(() => {
const { findCode, cleanHtml, linkText, rootDomain } = window.OM;
const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const FOLD = [['inbox', 'Boîte de réception'], ['official', 'Officiel'], ['starred', 'Messages suivis'], ['drafts', 'Brouillons'], ['sent', 'Messages envoyés'], ['archive', 'Archives'], ['spam', 'Spam'], ['trash', 'Corbeille']];
const PATHS = { inbox: 'M3 13l3-8h12l3 8v6H3z M3 13h5l1 3h6l1-3h5', official: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5',
  starred: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', drafts: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4', sent: 'M3 11L21 3l-8 18-2-7z M11 14l10-11',
  archive: 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4', spam: 'M12 3l9.5 16.5h-19z M12 10v4.5 M12 17.2v.3', trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13' };
const ico = k => `<svg class="ico" viewBox="0 0 24 24"><defs><linearGradient id="g${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4e0ff"/><stop offset=".5" stop-color="#7f9bff"/><stop offset="1" stop-color="#3a4fe8"/></linearGradient></defs><path d="${PATHS[k]}" fill="url(#g${k})" fill-opacity=".38" stroke="url(#g${k})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="${PATHS[k]}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width=".7" stroke-linecap="round" transform="translate(-.45,-.6)"/></svg>`;
const api = async (p, o = {}) => { const r = await fetch('/api/' + p, { credentials: 'same-origin', method: o.body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Oramail': '1' }, body: o.body && JSON.stringify(o.body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; };
const S = { accounts: [], providers: { google: true }, acc: null, folder: 'inbox', items: [], next: null, cur: null, q: '', n: 0 };
const fmt = t => t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
const toast = t => { const d = el('div', 'toast', t); document.body.append(d); setTimeout(() => d.remove(), 2200); };
const app = $('#app');
const FREE = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|orange|free|sfr|laposte|wanadoo|proton|protonmail|aol)\./;

function avatar(m) {
  const d = el('div', 'av'), name = (m.sender || m.addr || '?').trim(), dom = (m.addr.split('@')[1] || '').toLowerCase();
  const self = S.acc && m.addr.toLowerCase() === S.acc.email.toLowerCase(); let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  d.textContent = name.charAt(0).toUpperCase(); d.style.background = `linear-gradient(160deg,hsl(${h} 80% 72%),hsl(${h} 70% 48%))`;
  const src = m.official ? '/logo.png' : self ? (S.acc.picture || null) : (dom && !FREE.test(dom) ? 'https://www.google.com/s2/favicons?sz=64&domain=' + rootDomain(m.addr) : null);
  if (src) { const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onload = () => { d.textContent = ''; d.style.background = '#fff'; d.append(i); }; i.src = src; }
  return d;
}
function login(err) {
  app.innerHTML = `<div class="login"><img src="/logo.png" alt="Oramail"><h1>Bienvenue sur Oramail</h1><p>Connecte ton adresse e-mail. Une fenêtre sécurisée de ton fournisseur s'ouvre pour t'authentifier réellement.</p>
  <a class="btn" href="/api/auth/google/start">Continuer avec Google / Gmail</a>${S.providers.microsoft ? '<a class="btn" href="/api/auth/microsoft/start">Continuer avec Microsoft / Outlook</a>' : ''}<button class="btn" id="other-login" type="button">Autre fournisseur (Free, Orange, SFR, La Poste…)</button><div class="err" id="e"></div></div>`;
  $('#other-login').onclick = connectOther;
  if (err) $('#e').textContent = err;
}
function connectOther() {
  const w = el('div', 'modal'), b = el('form', 'box'), title = el('h3', '', 'Connecter une autre adresse e-mail');
  b.style.maxWidth = '460px'; b.style.width = 'min(460px, calc(100vw - 32px))';
  const field = (label, name, type, placeholder) => {
    const wrap = el('label', 'other-field'), caption = el('span', '', label), input = el('input');
    input.name = name; input.type = type || 'text'; input.placeholder = placeholder || ''; input.required = true;
    input.autocomplete = name === 'password' ? 'current-password' : name === 'email' ? 'email' : 'off';
    input.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:6px 0 12px;padding:12px;border:1px solid #ccd3e4;border-radius:10px;background:#fff;color:#202938;font:inherit';
    wrap.append(caption, input); return { wrap, input };
  };
  const providerWrap = el('label', 'other-field'), providerLabel = el('span', '', 'Fournisseur'), provider = el('select');
  provider.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:6px 0 12px;padding:12px;border:1px solid #ccd3e4;border-radius:10px;background:#fff;color:#202938;font:inherit';
  [['free','Free'],['orange','Orange'],['sfr','SFR'],['laposte','La Poste'],['other','Autre fournisseur']].forEach(([v,t])=>{const o=el('option','',t);o.value=v;provider.append(o);});
  providerWrap.append(providerLabel,provider);
  const email=field('Adresse e-mail','email','email','nom@exemple.fr'), password=field('Mot de passe ou mot de passe d’application','password','password','Mot de passe');
  const manual = el('div','other-manual'); manual.hidden = true;
  const imapHost=field('Serveur IMAP','imapHost','text','imap.exemple.fr'), imapPort=field('Port IMAP (993 ou 143)','imapPort','number','993');
  const smtpHost=field('Serveur SMTP','smtpHost','text','smtp.exemple.fr'), smtpPort=field('Port SMTP (465 ou 587)','smtpPort','number','465');
  imapPort.input.value='993'; smtpPort.input.value='465';
  manual.append(imapHost.wrap,imapPort.wrap,smtpHost.wrap,smtpPort.wrap);
  const note=el('p','meta','Les serveurs Free, Orange, SFR et La Poste sont configurés automatiquement. Pour un autre fournisseur, demande ses paramètres IMAP/SMTP. Certains fournisseurs exigent un mot de passe d’application ou l’activation d’IMAP.');
  const error=el('div','err'), actions=el('div','tb'), cancel=el('button','act','Annuler'), submit=el('button','pri','Vérifier et connecter');
  cancel.type='button'; submit.type='submit'; cancel.onclick=()=>w.remove();
  provider.onchange=()=>{manual.hidden=provider.value!=='other';};
  b.onsubmit=async e=>{
    e.preventDefault(); submit.disabled=true; error.textContent='Vérification de la connexion…';
    const data={provider:provider.value,email:email.input.value,password:password.input.value};
    if(provider.value==='other') Object.assign(data,{imapHost:imapHost.input.value,imapPort:imapPort.input.value,smtpHost:smtpHost.input.value,smtpPort:smtpPort.input.value});
    try { await api('connect/other',{body:data}); w.remove(); toast('Adresse connectée !'); await boot(); }
    catch(err){error.textContent=err.message;submit.disabled=false;}
  };
  actions.append(cancel,submit); b.append(title,providerWrap,email.wrap,password.wrap,manual,note,error,actions); w.append(b); document.body.append(w); email.input.focus();
}
function shell() {
  app.innerHTML = `<div class="shell"><aside class="side"><div class="brand"><img src="/logo.png" alt="Oramail"><div><b>Oramail</b><small>VOTRE MESSAGERIE</small></div></div>
  <button class="pri" id="cmp">＋ Nouveau message</button><div id="nav"></div><div class="sp"></div><button class="accb" id="acb"></button></aside>
  <section class="main"><div class="top"><div class="t"><h2 id="ttl"></h2><small id="st"></small></div><input id="q" placeholder="🔍 Rechercher dans les messages chargés"><button class="act" id="rf" title="Actualiser">↻</button></div>
  <div class="cols"><div class="list" id="ls"></div><div class="read" id="rd"><div class="empty">Sélectionne un message</div></div></div></section></div>`;
  FOLD.forEach(([k, n]) => { const b = el('button', 'nav'); b.dataset.k = k; b.innerHTML = ico(k) + '<span></span>'; $('span', b).textContent = n; b.onclick = () => { S.folder = k; S.cur = null; $('.cols').classList.remove('reading'); load(); }; $('#nav').append(b); });
  $('#cmp').onclick = () => compose(); $('#rf').onclick = () => load(); $('#acb').onclick = accMenu; $('#q').oninput = e => { S.q = e.target.value.toLowerCase(); list(); };
  $('#acb').textContent = '● ' + S.acc.email; head();
}
const head = () => { $('#ttl').textContent = FOLD.find(f => f[0] === S.folder)[1]; document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.k === S.folder)); };
const status = (t, bad) => { const s = $('#st'); if (s) { s.textContent = t; s.style.color = bad ? '#c0392b' : ''; } };
async function load(more) {
  const n = ++S.n; head(); status('Synchronisation…');
  try { const j = await api(`messages?acc=${S.acc.id}&folder=${S.folder}` + (more && S.next ? '&page=' + encodeURIComponent(S.next) : ''));
    if (n !== S.n) return; S.items = more ? S.items.concat(j.items) : j.items; S.next = j.next; list(); status(S.acc.email + ' · à jour à ' + new Date().toLocaleTimeString('fr-FR'));
  } catch (e) { if (n === S.n) status('Erreur : ' + e.message, true); }
}
function list() {
  const box = $('#ls'); box.replaceChildren(); const v = S.items.filter(m => !S.q || (m.sender + m.addr + m.subject + m.body).toLowerCase().includes(S.q));
  if (!v.length) box.append(el('div', 'empty', S.folder === 'spam' ? 'Aucun spam' : 'Aucun message'));
  v.forEach(m => { const d = el('div', 'it' + (m.unread ? ' u' : '') + (S.cur && S.cur.id === m.id ? ' on' : '')), c = el('div', 'c');
    c.append(el('div', 's', (m.unread ? '● ' : '') + m.sender + (m.star ? ' ★' : '')), el('div', '', m.subject), el('div', 'p', m.preview), el('div', 'd', fmt(m.ts) + (m.official ? ' · ✔ Officiel' : '') + (m.attachments.length ? ' 📎' : '')));
    d.append(avatar(m), c); d.onclick = () => show(m); box.append(d); });
  if (S.next) { const b = el('button', 'act more', 'Charger plus'); b.onclick = () => load(true); box.append(b); }
}
function copyCode(code, btn) {
  const ok = () => { btn.textContent = 'Code copié !'; toast('Code copié !'); setTimeout(() => btn.textContent = 'Copier le code', 2000); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code).then(ok, () => toast('Copie impossible'));
  else { const t = el('textarea'); t.value = code; document.body.append(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast('Copie impossible'); } t.remove(); }
}
function show(m) {
  S.cur = m; const r = $('#rd'); r.replaceChildren(); r.classList.toggle('official', !!m.official); $('.cols').classList.add('reading');
  const tb = el('div', 'tb'), B = (t, f) => { const b = el('button', 'act', t); b.onclick = f; tb.append(b); };
  const back = el('button', 'act back', '← Retour'); back.onclick = () => $('.cols').classList.remove('reading'); tb.append(back);
  B(m.star ? '★ Suivi' : '☆ Suivre', () => act('star', !m.star)); B(m.unread ? 'Marquer comme lu' : 'Marquer non lu', () => act('read', m.unread));
  if (!m.official) {
    if (S.folder === 'spam') { B('✔ Non-spam', () => act('notspam')); B('Supprimer définitivement', () => confirm('Supprimer définitivement ce message ? Cette action est irréversible.') && act('purge')); }
    else { B('Archiver', () => act('archive')); B('Signaler comme spam', () => act('spam')); B('Supprimer', () => act('delete')); }
    B('↶ Répondre', () => compose({ to: m.addr, subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject, body: '\n\n--- Message d\'origine ---\n' + m.body }));
    B('Transférer', () => compose({ subject: 'Tr: ' + m.subject, body: '\n\n--- Message transféré ---\n' + m.body }));
  }
  r.append(tb);
  if (m.official) { const o = el('div', 'offhead'), i = new Image(); i.src = '/logo.png'; i.alt = ''; o.append(i, el('div', '', '✔ Message officiel Oramail')); r.append(o); }
  r.append(el('h3', '', m.subject)); const me = el('div', 'meta'); me.append(avatar(m)); me.append(el('span', '', `${m.sender} <${m.addr}> · ${fmt(m.ts)}`)); r.append(me);
  const code = m.official ? null : findCode(m.body || m.preview);
  if (code) { const c = el('div', 'code'), b = el('button', 'pri', 'Copier le code'); c.append(el('span', '', 'Code détecté'), el('b', '', code), b); b.onclick = () => copyCode(code, b); r.append(c); }
  const at = el('div', 'att'); m.attachments.forEach(a => { const l = el('a', '', '📎 ' + a.name); l.href = `/api/attachment?acc=${S.acc.id}&id=${encodeURIComponent(m.id)}&aid=${encodeURIComponent(a.id)}&name=${encodeURIComponent(a.name)}`; at.append(l); }); r.append(at);
  if (m.html) {
    let sourceHtml = m.html;
    (m.attachments || []).filter(a => a.inline && a.contentId && a.type && /^image\/(png|jpeg|gif|webp|avif)$/i.test(a.type)).forEach(a => {
      const url = '/api/attachment?acc=' + encodeURIComponent(S.acc.id) + '&id=' + encodeURIComponent(m.id) + '&aid=' + encodeURIComponent(a.id) + '&name=' + encodeURIComponent(a.name) + '&type=' + encodeURIComponent(a.type) + '&inline=1';
      sourceHtml = sourceHtml.split('cid:' + a.contentId).join(location.origin + url);
    });
    const { css, html } = cleanHtml(sourceHtml), f = el('iframe', 'mailframe');
    f.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'); // aucun script ne peut s'exécuter
    f.srcdoc = `<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{margin:0;font:14px/1.55 "Segoe UI",system-ui,sans-serif;color:#202938;word-break:break-word}img{max-width:100%;height:auto}</style><style>${css}</style>${html}`;
    f.onload = () => { try { f.style.height = f.contentDocument.documentElement.scrollHeight + 8 + 'px'; } catch (e) {} }; r.append(f);
  } else { const b = el('div', 'body'); b.append(linkText(m.body)); r.append(b); }
  list(); if (m.unread) act('read', true, true);
}
async function act(a, v, quiet) {
  const m = S.cur; if (!m) return;
  try { await api('action', { body: { acc: S.acc.id, id: m.id, action: a, value: v } });
    if (a === 'read') m.unread = !v; else if (a === 'star') m.star = v; else { S.items = S.items.filter(x => x !== m); S.cur = null; $('#rd').replaceChildren(el('div', 'empty', 'Sélectionne un message')); $('.cols').classList.remove('reading'); }
    if (!quiet && S.cur) show(m); else list();
  } catch (e) { status('Erreur : ' + e.message, true); toast(e.message); }
}
function compose(p = {}) {
  const w = el('div', 'modal'), b = el('div', 'box compose-box'), sj = el('input'), tx = el('textarea'),
    plus = el('button', 'attach-plus', '+'), fileInput = el('input', 'compose-file-input'),
    filesBox = el('div', 'compose-files'), tb = el('div', 'tb'), er = el('div', 'err');
  const recipients = { to: [], cc: [], bcc: [] }, rows = {}, contacts = [];
  const labels = { to: 'À', cc: 'Cc', bcc: 'Cci' };
  const cleanMail = s => String(s || '').trim().replace(/[;,]$/, '');
  const validMail = s => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
  const c = el('button', 'act', 'Fermer'), send = el('button', 'pri', 'Envoyer');
  const toggles = el('div', 'compose-toggles');
  const addToggle = (key, label) => { const x=el('button','compose-toggle',label); x.type='button'; x.onclick=()=>{rows[key].wrap.hidden=!rows[key].wrap.hidden;x.classList.toggle('on',!rows[key].wrap.hidden);if(!rows[key].wrap.hidden)rows[key].input.focus();};toggles.append(x); };
  addToggle('cc','Cc'); addToggle('bcc','Cci');
  function renderChips(key) {
    const row=rows[key]; row.chips.replaceChildren();
    recipients[key].forEach((email,index)=>{const chip=el('span','recipient-chip',email),x=el('button','chip-remove','×');x.type='button';x.title='Retirer';x.onclick=()=>{recipients[key].splice(index,1);renderChips(key);};chip.append(x);row.chips.append(chip);});
  }
  function addAddress(key,email) {
    email=cleanMail(email);
    if(!validMail(email)){er.textContent='Adresse e-mail invalide : '+email;return false;}
    if(Object.values(recipients).some(list=>list.some(x=>x.toLowerCase()===email.toLowerCase()))){er.textContent='Cette adresse est déjà ajoutée.';return false;}
    recipients[key].push(email);er.textContent='';renderChips(key);return true;
  }
  function makeRow(key, initial, hidden) {
    const wrap=el('div','recipient-row');wrap.hidden=!!hidden;
    const label=el('span','recipient-label',labels[key]),chips=el('div','recipient-chips'),input=el('input','recipient-input'),suggest=el('div','contact-suggestions');
    input.placeholder=key==='to'?'Adresse e-mail ou nom du contact':'Ajouter une adresse e-mail';
    input.autocomplete='off';input.spellcheck=false;
    const field=el('div','recipient-field');field.append(chips,input);wrap.append(label,field,suggest);
    rows[key]={wrap,chips,input,suggest};
    const close=()=>{suggest.replaceChildren();suggest.hidden=true;};
    function suggestions() {
      const q=input.value.trim().toLowerCase();suggest.replaceChildren();
      const matches=contacts.filter(x=>!q||x.name.toLowerCase().startsWith(q)||x.email.toLowerCase().startsWith(q)).slice(0,12);
      const exact=validMail(q);
      matches.forEach(contact=>{
        const item=el('button','contact-option');item.type='button';
        const av=el('span','contact-avatar');
        if(contact.photo){const im=new Image();im.src=contact.photo;im.alt='';im.onerror=()=>{av.textContent=(contact.name||contact.email).charAt(0).toUpperCase();};av.append(im);}
        else av.textContent=(contact.name||contact.email).charAt(0).toUpperCase();
        const text=el('span','contact-copy');text.append(el('b','',contact.email),el('small','',contact.name||contact.email));
        item.append(av,text);item.onmousedown=e=>e.preventDefault();item.onclick=()=>{addAddress(key,contact.email);input.value='';close();input.focus();};suggest.append(item);
      });
      if(exact&&!matches.some(x=>x.email.toLowerCase()===q)){const item=el('button','contact-option contact-manual','Utiliser '+input.value);item.type='button';item.onclick=()=>{if(addAddress(key,input.value)){input.value='';close();}};suggest.append(item);}
      if(!suggest.childNodes.length){const none=el('div','contact-empty',q?'Aucun contact correspondant':'Aucun contact enregistré');suggest.append(none);}
      suggest.hidden=false;
    }
    input.oninput=suggestions;
    input.onkeydown=e=>{
      if(e.key==='Enter'||e.key===','||e.key===';'){e.preventDefault();const q=input.value.trim();if(q){if(addAddress(key,q)){input.value='';close();}}}
      if(e.key==='Backspace'&&!input.value&&recipients[key].length){recipients[key].pop();renderChips(key);}
      if(e.key==='Escape')close();
    };
    input.onblur=()=>setTimeout(close,160);
    input.onfocus=suggestions;
    if(initial){String(initial).split(/[;,]+/).forEach(x=>addAddress(key,x));}
    return wrap;
  }
  const toWrap=makeRow('to',p.to,false),ccWrap=makeRow('cc','',true),bccWrap=makeRow('bcc','',true);
  sj.placeholder='Objet';sj.value=p.subject||'';tx.value=p.body||'';
  fileInput.type='file';fileInput.multiple=true;fileInput.hidden=true;fileInput.accept='*/*';
  const attachments=[];let uploading=false;
  function renderFiles(){filesBox.replaceChildren();attachments.forEach((f,i)=>{const item=el('div','compose-file'),name=el('span','',f.name+' · '+(f.size/1024/1024).toFixed(2)+' Mo'),rm=el('button','act','Retirer');rm.type='button';rm.onclick=()=>{attachments.splice(i,1);renderFiles();};item.append(name,rm);filesBox.append(item);});}
  plus.type='button';plus.title='Ajouter des fichiers, photos, documents, audios ou vidéos de 60 secondes maximum';plus.setAttribute('aria-label','Ajouter une pièce jointe');plus.onclick=()=>fileInput.click();
  fileInput.onchange=async()=>{
    er.textContent='';uploading=true;send.disabled=true;
    const max=18*1024*1024;
    for(const file of [...fileInput.files]){
      if(file.type.startsWith('video/')||/\\.(mp4|mov|m4v|avi|mkv|webm|3gp|mpeg|mpg)$/i.test(file.name)){
        const duration=await new Promise(resolve=>{const url=URL.createObjectURL(file),v=document.createElement('video');v.preload='metadata';v.onloadedmetadata=()=>{const d=v.duration;URL.revokeObjectURL(url);resolve(d);};v.onerror=()=>{URL.revokeObjectURL(url);resolve(Infinity);};v.src=url;});
        if(!Number.isFinite(duration)||duration>60){er.textContent='Vidéo refusée : seules les vidéos de 1 minute maximum sont acceptées ('+file.name+').';continue;}
      }
      const total=attachments.reduce((n,x)=>n+x.size,0)+file.size;
      if(total>max){er.textContent='La taille totale des pièces jointes ne peut pas dépasser 18 Mo par envoi.';continue;}
      try{
        const id=(crypto.randomUUID?crypto.randomUUID():('oramail'+Date.now()+Math.random().toString(36).slice(2))).replace(/[^a-zA-Z0-9_-]/g,'');
        const chunkSize=900*1024,chunks=Math.ceil(file.size/chunkSize);
        for(let index=0;index<chunks;index++){
          const blob=file.slice(index*chunkSize,Math.min(file.size,(index+1)*chunkSize));
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(new Error('Lecture impossible : '+file.name));reader.readAsDataURL(blob);});
          await api('upload',{body:{acc:S.acc.id,id,index,data}});
        }
        attachments.push({name:file.name,type:file.type||'application/octet-stream',size:file.size,uploadId:id,chunks});
        renderFiles();
      }catch(e){er.textContent='Import impossible pour '+file.name+' : '+e.message;}
    }
    fileInput.value='';uploading=false;send.disabled=false;renderFiles();
  };
  c.onclick=()=>w.remove();
  send.onclick=async()=>{
    if(uploading){er.textContent='Attends la fin de l’import des pièces jointes.';return;}
    const pending=[['to',rows.to.input],['cc',rows.cc.input],['bcc',rows.bcc.input]];
    for(const [key,input] of pending){const value=input.value.trim();if(value){if(!addAddress(key,value))return;input.value='';}}
    if(!recipients.to.length){er.textContent='Ajoute au moins une adresse dans le champ À.';return;}
    send.disabled=true;er.textContent='';
    try{await api('send',{body:{acc:S.acc.id,to:recipients.to,cc:recipients.cc,bcc:recipients.bcc,subject:sj.value,body:tx.value,attachments:attachments.map(({name,type,uploadId,chunks})=>({name,type,uploadId,chunks}))}});w.remove();status('Message envoyé');if(S.folder==='sent')load();}
    catch(e){er.textContent=e.message;send.disabled=false;}
  };
  b.append(el('h3','','Nouveau message'),toggles,toWrap,ccWrap,bccWrap,sj,tx,plus,fileInput,filesBox,er,tb);
  tb.append(c,send);w.append(b);document.body.append(w);
  (p.to?tx:rows.to.input).focus();
  api('contacts?acc='+encodeURIComponent(S.acc.id)).then(j=>{contacts.push(...(j.items||[]));Object.values(rows).forEach(row=>{if(document.activeElement===row.input)row.input.dispatchEvent(new Event('input'));});}).catch(e=>{er.textContent='Contacts indisponibles pour le moment. Tu peux toujours saisir les adresses manuellement.';});
}
function accMenu() {
  const old = $('.pop'); if (old) return old.remove(); const p = el('div', 'pop');
  S.accounts.forEach(a => { const r = el('div', 'row' + (a === S.acc ? ' on' : '')); const s = el('span', '', a.email); s.title = a.email + ' (' + a.provider + ')';
    const sel = el('button', 'act', a === S.acc ? 'Actif' : 'Choisir'), sy = el('button', 'act', '↻'), rm = el('button', 'act', '✕'); sy.title = 'Synchroniser'; rm.title = 'Retirer ce compte';
    sel.onclick = () => { S.acc = a; S.cur = null; localStorage.setItem('acc', a.id); p.remove(); $('#acb').textContent = '● ' + a.email; load(); };
    sy.onclick = () => { S.acc = a; $('#acb').textContent = '● ' + a.email; p.remove(); load(); };
    rm.onclick = async () => { if (!confirm('Retirer ' + a.email + ' d\'Oramail ? Vos e-mails restent chez le fournisseur.')) return; await api('remove', { body: { acc: a.id } }); boot(); };
    r.append(s, sel, sy, rm); p.append(r); });
  p.append(el('hr'));
  if (S.accounts.length < 10) { [['google', 'Ajouter un compte Google'], ['microsoft', 'Ajouter un compte Microsoft']].filter(x => S.providers[x[0]]).forEach(([k, t]) => { const a = el('a', 'btn', t); a.href = `/api/auth/${k}/start`; p.append(a); }); const other=el('button','btn','Ajouter une autre adresse e-mail'); other.onclick=()=>{p.remove();connectOther();}; p.append(other); }
  else p.append(el('div', 'meta', 'Maximum de 10 comptes atteint'));
  const lo = el('button', 'act', 'Se déconnecter d\'Oramail'); lo.onclick = async () => { await api('logout', { body: {} }); boot(); }; p.append(lo); document.body.append(p);
}
async function boot() {
  const err = new URLSearchParams(location.search).get('error'); if (err) history.replaceState(null, '', '/');
  let me; try { me = await api('me'); } catch (e) { return login(e.message); }
  S.accounts = me.accounts; S.providers = me.providers || { google: true };
  if (!S.accounts.length) return login(err); const id = localStorage.getItem('acc');
  S.acc = S.accounts.find(a => a.id === id) || S.accounts[0]; S.folder = 'inbox'; shell(); load(); if (err) status(err, true);
}
setInterval(() => { if (S.acc && !document.hidden && !$('.modal') && $('#ls')) load(); }, 60000);
boot();
})();
