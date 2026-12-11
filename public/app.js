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
  <a class="btn" href="/api/auth/google/start">Continuer avec Google / Gmail</a>${S.providers.microsoft ? '<a class="btn" href="/api/auth/microsoft/start">Continuer avec Microsoft / Outlook</a>' : ''}<div class="err" id="e"></div></div>`;
  if (err) $('#e').textContent = err;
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
    const { css, html } = cleanHtml(m.html), f = el('iframe', 'mailframe');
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
  const w = el('div', 'modal'), b = el('div', 'box'), to = el('input'), sj = el('input'), tx = el('textarea'), plus = el('button', 'attach-plus', '+'), tb = el('div', 'tb'), er = el('div', 'err');
  to.placeholder = 'À : adresse du destinataire'; to.value = p.to || ''; sj.placeholder = 'Objet'; sj.value = p.subject || ''; tx.value = p.body || '';
  const c = el('button', 'act', 'Fermer'), s = el('button', 'pri', 'Envoyer'); c.onclick = () => w.remove();
  s.onclick = async () => { s.disabled = true; try { await api('send', { body: { acc: S.acc.id, to: to.value, subject: sj.value, body: tx.value } }); w.remove(); status('Message envoyé'); if (S.folder === 'sent') load(); } catch (e) { er.textContent = e.message; s.disabled = false; } };
  plus.type = 'button'; plus.title = 'Ajouter une pièce jointe'; plus.setAttribute('aria-label', 'Ajouter une pièce jointe'); plus.disabled = true; plus.title = 'Import de pièces jointes : bientôt disponible';
  tb.append(c, s); b.append(el('h3', '', 'Nouveau message'), to, sj, tx, plus, er, tb); w.append(b); document.body.append(w); (p.to ? tx : to).focus();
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
  if (S.accounts.length < 10) { [['google', 'Ajouter un compte Google'], ['microsoft', 'Ajouter un compte Microsoft']].filter(x => S.providers[x[0]]).forEach(([k, t]) => { const a = el('a', 'btn', t); a.href = `/api/auth/${k}/start`; p.append(a); }); }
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
