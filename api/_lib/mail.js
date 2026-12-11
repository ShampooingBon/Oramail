const { env } = require('./core');
const OA = 'https://login.microsoftonline.com/common/oauth2/v2.0/';
const P = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    id: () => env('GOOGLE_CLIENT_ID'), secret: () => env('GOOGLE_CLIENT_SECRET'),
    get scope() { return 'openid email profile https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send' + (env('GOOGLE_FULL_DELETE') === '1' ? ' https://mail.google.com/' : ''); }, extra: { access_type: 'offline', prompt: 'consent' } },
  microsoft: { auth: OA + 'authorize', token: OA + 'token', id: () => env('MICROSOFT_CLIENT_ID'), secret: () => env('MICROSOFT_CLIENT_SECRET'),
    scope: 'offline_access User.Read Mail.ReadWrite Mail.Send', extra: { prompt: 'select_account' } } };
const GB = 'https://gmail.googleapis.com/gmail/v1/users/me', MB = 'https://graph.microsoft.com/v1.0/me';
const api = async (url, at, o = {}) => {
  const r = await fetch(url, { ...o, headers: { Authorization: 'Bearer ' + at, 'Content-Type': 'application/json', ...(o.headers || {}) } });
  if (!r.ok) throw new Error('Fournisseur (' + r.status + ') ' + (await r.text()).slice(0, 160)); return r.status === 204 ? null : r.json(); };
const form = o => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
const NEED = { google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], microsoft: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'] };
exports.missing = p => { const bad = [...NEED[p], 'APP_SECRET', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'].filter(n => !env(n));
  if (!bad.length) { const id = env(p === 'google' ? 'GOOGLE_CLIENT_ID' : 'MICROSOFT_CLIENT_ID');
    if (p === 'google' && !/\.apps\.googleusercontent\.com$/.test(id)) bad.push('GOOGLE_CLIENT_ID (format invalide : doit finir par .apps.googleusercontent.com)');
    if (p === 'microsoft' && !/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) bad.push('MICROSOFT_CLIENT_ID (format invalide : doit ressembler à xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)'); }
  return bad; };
exports.authUrl = (p, redirect, state) => { const c = P[p];
  return c.auth + '?' + new URLSearchParams({ client_id: c.id(), redirect_uri: redirect, response_type: 'code', scope: c.scope, state, ...c.extra }); };
exports.exchange = async (p, code, redirect) => { const c = P[p];
  const j = await (await fetch(c.token, form({ client_id: c.id(), client_secret: c.secret(), code, redirect_uri: redirect, grant_type: 'authorization_code' }))).json();
  if (!j.access_token || !j.refresh_token) throw new Error((j.error ? j.error + ' : ' : '') + (j.error_description || 'Autorisation refusée ou incomplète (pas de jeton de rafraîchissement)'));
  const email = p === 'google' ? (await api(GB + '/profile', j.access_token)).emailAddress : ((m) => m.mail || m.userPrincipalName)(await api(MB, j.access_token));
  let picture = ''; if (p === 'google') { try { picture = (await api('https://openidconnect.googleapis.com/v1/userinfo', j.access_token)).picture || ''; } catch (e) {} }
  return { email, refresh: j.refresh_token, picture }; };
exports.refresh = async (p, rt) => { const c = P[p];
  const j = await (await fetch(c.token, form({ client_id: c.id(), client_secret: c.secret(), refresh_token: rt, grant_type: 'refresh_token', ...(p === 'microsoft' ? { scope: c.scope } : {}) }))).json();
  if (!j.access_token) throw new Error('Session expirée : retire puis reconnecte ce compte'); return { at: j.access_token, rt: j.refresh_token }; };

const strip = h => (h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
const b64u = s => Buffer.from(s || '', 'base64url').toString('utf8');
const walk = (p, o) => { const d = p.body && p.body.data;
  if (p.mimeType === 'text/plain' && d && !o.t) o.t = b64u(d); else if (p.mimeType === 'text/html' && d && !o.h) o.h = b64u(d);
  if (p.filename && p.body && p.body.attachmentId) o.a.push({ id: p.body.attachmentId, name: p.filename, size: p.body.size });
  (p.parts || []).forEach(x => walk(x, o)); return o; };
const who = f => { const m = /^"?([^"<]*?)"?\s*<([^>]+)>$/.exec((f || '').trim()); return m ? [m[1].trim() || m[2], m[2]] : [f, f]; };
const gMap = d => { const H = {}; (d.payload.headers || []).forEach(h => H[h.name.toLowerCase()] = h.value);
  const o = walk(d.payload, { a: [] }), L = d.labelIds || [], [s, a] = who(H.from);
  return { id: d.id, sender: s || 'Inconnu', addr: a || '', subject: H.subject || '(Sans objet)', preview: d.snippet || '', body: o.t || strip(o.h),
    ts: new Date(+d.internalDate).toISOString(), unread: L.includes('UNREAD'), star: L.includes('STARRED'), thread: d.threadId, attachments: o.a, html: o.h && o.h.length < 300000 ? o.h : '' }; };
const GL = { inbox: 'INBOX', starred: 'STARRED', drafts: 'DRAFT', sent: 'SENT', trash: 'TRASH', spam: 'SPAM' };
const WK = { inbox: 'inbox', drafts: 'drafts', sent: 'sentitems', archive: 'archive', trash: 'deleteditems', spam: 'junkemail' };
exports.list = async (p, at, folder, page) => {
  if (!(folder in GL) && folder !== 'archive') throw new Error('Dossier inconnu');
  if (p === 'google') {
    const u = GB + '/messages?maxResults=20' + (page ? '&pageToken=' + encodeURIComponent(page) : '') +
      (folder === 'archive' ? '&q=' + encodeURIComponent('-in:inbox -in:sent -in:trash -in:drafts -in:spam') : '&labelIds=' + GL[folder] + (folder === 'spam' || folder === 'trash' ? '&includeSpamTrash=true' : ''));
    const l = await api(u, at);
    return { items: await Promise.all((l.messages || []).map(m => api(`${GB}/messages/${m.id}?format=full`, at).then(gMap))), next: l.nextPageToken || null };
  }
  const skip = +page || 0, star = folder === 'starred';
  const u = `${star ? MB + '/messages' : MB + '/mailFolders/' + WK[folder] + '/messages'}?$top=20&$skip=${skip}` +
    '&$select=id,subject,from,body,bodyPreview,receivedDateTime,isRead,flag,conversationId&$expand=attachments($select=id,name,size)' +
    (star ? '&$filter=' + encodeURIComponent("flag/flagStatus eq 'flagged'") : '&$orderby=receivedDateTime%20desc');
  const j = await api(u, at, { headers: { Prefer: 'outlook.body-content-type="text"' } }), v = j.value || [];
  return { items: v.map(e => { const f = (e.from || {}).emailAddress || {};
    return { id: e.id, sender: f.name || f.address || 'Inconnu', addr: f.address || '', subject: e.subject || '(Sans objet)', preview: e.bodyPreview || '',
      body: (e.body || {}).content || '', ts: e.receivedDateTime, unread: !e.isRead, star: (e.flag || {}).flagStatus === 'flagged', thread: e.conversationId,
      attachments: (e.attachments || []).map(a => ({ id: a.id, name: a.name, size: a.size })) }; }), next: v.length === 20 ? String(skip + 20) : null };
};
exports.attachment = async (p, at, id, aid) => p === 'google'
  ? Buffer.from((await api(`${GB}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(aid)}`, at)).data, 'base64url')
  : Buffer.from((await api(`${MB}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(aid)}`, at)).contentBytes, 'base64');
exports.act = async (p, at, id, action, v) => {
  id = encodeURIComponent(id);
  if (action === 'purge') { try { return await api(`${p === 'google' ? GB : MB}/messages/${id}`, at, { method: 'DELETE' }); }
    catch (e) { throw new Error(/403|insufficient/i.test(e.message) ? 'Google refuse la suppression définitive : ajoute GOOGLE_FULL_DELETE=1 dans Vercel, redéploie, puis reconnecte ton compte Google.' : e.message); } }
  if (p === 'google') {
    const m = { read: v ? [[], ['UNREAD']] : [['UNREAD'], []], star: v ? [['STARRED'], []] : [[], ['STARRED']], archive: [[], ['INBOX']], delete: [['TRASH'], ['INBOX']], notspam: [['INBOX'], ['SPAM']], spam: [['SPAM'], ['INBOX']] }[action];
    if (!m) throw new Error('Action inconnue'); return api(`${GB}/messages/${id}/modify`, at, { method: 'POST', body: JSON.stringify({ addLabelIds: m[0], removeLabelIds: m[1] }) });
  }
  if (action === 'archive' || action === 'delete') return api(`${MB}/messages/${id}/move`, at, { method: 'POST', body: JSON.stringify({ destinationId: action === 'archive' ? 'archive' : 'deleteditems' }) });
  const d = action === 'read' ? { isRead: !!v } : action === 'star' ? { flag: { flagStatus: v ? 'flagged' : 'notFlagged' } } : null;
  if (!d) throw new Error('Action inconnue'); return api(`${MB}/messages/${id}`, at, { method: 'PATCH', body: JSON.stringify(d) });
};
exports.send = async (p, at, to, subject, body) => {
  to = String(to).replace(/[\r\n]/g, '').trim(); subject = String(subject || '').replace(/[\r\n]/g, ' ');
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new Error('Adresse du destinataire invalide');
  if (p === 'google') { const raw = [`To: ${to}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, 'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(String(body || '')).toString('base64')].join('\r\n');
    return api(GB + '/messages/send', at, { method: 'POST', body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url') }) }); }
  return api(MB + '/sendMail', at, { method: 'POST', body: JSON.stringify({ message: { subject, body: { contentType: 'Text', content: String(body || '') }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: true }) });
};
const WELCOME = `Bonjour,

Bienvenue dans Oramail !

Toute l'équipe Oramail est heureuse de vous accueillir dans votre nouvel espace de messagerie.

Vous pourrez utiliser Oramail pour envoyer et recevoir vos e-mails, gérer vos pièces jointes et organiser vos conversations simplement.

Merci de faire confiance à Oramail.

À bientôt,

L'équipe Oramail
`;
exports.welcome = async to => { const port = +env('WELCOME_SMTP_PORT') || 587;
  const t = require('nodemailer').createTransport({ host: env('WELCOME_SMTP_HOST'), port, secure: port === 465, auth: { user: env('WELCOME_SMTP_USER'), pass: env('WELCOME_SMTP_PASSWORD') } });
  await t.sendMail({ from: '"Équipe Oramail" <oramail.equipe@ebv.com>', to, subject: 'Bienvenue sur Oramail !', text: WELCOME }); };
