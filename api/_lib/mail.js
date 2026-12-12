const { env } = require('./core');
const OA = 'https://login.microsoftonline.com/common/oauth2/v2.0/';
const P = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    id: () => env('GOOGLE_CLIENT_ID'), secret: () => env('GOOGLE_CLIENT_SECRET'),
    get scope() { return 'openid email profile https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/contacts.readonly' + (env('GOOGLE_FULL_DELETE') === '1' ? ' https://mail.google.com/' : ''); }, extra: { access_type: 'offline', prompt: 'consent' } },
  microsoft: { auth: OA + 'authorize', token: OA + 'token', id: () => env('MICROSOFT_CLIENT_ID'), secret: () => env('MICROSOFT_CLIENT_SECRET'),
    scope: 'offline_access User.Read Mail.ReadWrite Mail.Send Contacts.Read', extra: { prompt: 'select_account' } } };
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
exports.authUrl = (p, redirect, state, challenge) => { const c = P[p];
  return c.auth + '?' + new URLSearchParams({ client_id: c.id(), redirect_uri: redirect, response_type: 'code', scope: c.scope, state,
    code_challenge: challenge, code_challenge_method: 'S256', ...c.extra }); };
exports.exchange = async (p, code, redirect, verifier) => { const c = P[p];
  const j = await (await fetch(c.token, form({ client_id: c.id(), client_secret: c.secret(), code, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }))).json();
  if (!j.access_token || !j.refresh_token) throw new Error((j.error ? j.error + ' : ' : '') + (j.error_description || 'Autorisation refusée ou incomplète (pas de jeton de rafraîchissement)'));
  const email = p === 'google' ? (await api(GB + '/profile', j.access_token)).emailAddress : ((m) => m.mail || m.userPrincipalName)(await api(MB, j.access_token));
  let picture = ''; if (p === 'google') { try { picture = (await api('https://openidconnect.googleapis.com/v1/userinfo', j.access_token)).picture || ''; } catch (e) {} }
  return { email, refresh: j.refresh_token, picture }; };
exports.refresh = async (p, rt) => { const c = P[p];
  const j = await (await fetch(c.token, form({ client_id: c.id(), client_secret: c.secret(), refresh_token: rt, grant_type: 'refresh_token', ...(p === 'microsoft' ? { scope: c.scope } : {}) }))).json();
  if (!j.access_token) throw new Error('Session expirée : retire puis reconnecte ce compte'); return { at: j.access_token, rt: j.refresh_token }; };

exports.contacts = async (p, at) => {
  const people = [];
  if (p === 'google') {
    let token = '';
    do {
      const url = 'https://people.googleapis.com/v1/people/me/connections?pageSize=1000&personFields=names,emailAddresses,photos' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
      const j = await api(url, at);
      people.push(...(j.connections || [])); token = j.nextPageToken || '';
    } while (token);
    return people.flatMap(x => (x.emailAddresses || []).map(e => ({
      name: (x.names || []).find(n => n.metadata && n.metadata.primary)?.displayName || (x.names || [])[0]?.displayName || e.value,
      email: e.value, photo: (x.photos || []).find(z => z.default === false)?.url || ''
    }))).filter(x => x.email).sort((a,b) => a.name.localeCompare(b.name, 'fr'));
  }
  let url = MB + '/contacts?$top=500&$select=displayName,emailAddresses';
  do {
    const j = await api(url, at); people.push(...(j.value || [])); url = j['@odata.nextLink'] || '';
  } while (url);
  return people.flatMap(x => (x.emailAddresses || []).map(e => ({
    name: x.displayName || e.address, email: e.address, photo: ''
  }))).filter(x => x.email).sort((a,b) => a.name.localeCompare(b.name, 'fr'));
};

const strip = h => (h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
const b64u = s => Buffer.from(s || '', 'base64url').toString('utf8');
const walk = (p, o) => { const d = p.body && p.body.data;
  if (p.mimeType === 'text/plain' && d && !o.t) o.t = b64u(d); else if (p.mimeType === 'text/html' && d && !o.h) o.h = b64u(d);
  if (p.filename && p.body && p.body.attachmentId) { const h=(p.headers||[]).find(x=>x.name.toLowerCase()==='content-id'); o.a.push({ id:p.body.attachmentId,name:p.filename,size:p.body.size,contentId:h?h.value.replace(/[<>]/g,''):'',type:p.mimeType||'application/octet-stream',inline:!!h }); }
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
    '&$select=id,subject,from,body,bodyPreview,receivedDateTime,isRead,flag,conversationId&$expand=attachments($select=id,name,size,contentType,isInline,contentId)' +
    (star ? '&$filter=' + encodeURIComponent("flag/flagStatus eq 'flagged'") : '&$orderby=receivedDateTime%20desc');
  const j = await api(u, at, { headers: { Prefer: 'outlook.body-content-type="html"' } }), v = j.value || [];
  return { items: v.map(e => { const f = (e.from || {}).emailAddress || {};
    return { id: e.id, sender: f.name || f.address || 'Inconnu', addr: f.address || '', subject: e.subject || '(Sans objet)', preview: e.bodyPreview || '',
      body: (e.body || {}).contentType === 'html' ? strip((e.body || {}).content) : (e.body || {}).content || '', html: (e.body || {}).contentType === 'html' ? (e.body || {}).content : '', ts: e.receivedDateTime, unread: !e.isRead, star: (e.flag || {}).flagStatus === 'flagged', thread: e.conversationId,
      attachments: (e.attachments || []).map(a => ({ id:a.id,name:a.name,size:a.size,type:a.contentType||'application/octet-stream',contentId:a.contentId||'',inline:!!a.isInline })) }; }), next: v.length === 20 ? String(skip + 20) : null };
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
exports.send = async (p, at, data) => {
  const clean = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[;,]+/)).map(x => String(x).trim()).filter(Boolean))];
  const to = clean(data.to), cc = clean(data.cc), bcc = clean(data.bcc), all = [...to, ...cc, ...bcc];
  if (!to.length || all.some(x => !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x))) throw new Error('Vérifie les adresses : au moins un destinataire À est obligatoire.');
  const subject = String(data.subject || '').replace(/[\r\n]/g, ' ');
  const body = String(data.body || ''), attachments = Array.isArray(data.attachments) ? data.attachments : [];
  if (p === 'google') {
    const wrap64 = value => (String(value).match(/.{1,76}/g) || ['']).join('\r\n');
    const boundary = 'oramail_' + require('crypto').randomBytes(12).toString('hex'), headers = [];
    if (to.length) headers.push('To: ' + to.join(', '));
    if (cc.length) headers.push('Cc: ' + cc.join(', '));
    if (bcc.length) headers.push('Bcc: ' + bcc.join(', '));
    headers.push('Subject: =?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + boundary + '"');
    let raw = headers.join('\r\n') + '\r\n\r\n--' + boundary + '\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + wrap64(Buffer.from(body, 'utf8').toString('base64'));
    for (const a of attachments) {
      const name = String(a.name || 'fichier').replace(/["\r\n]/g, '');
      raw += '\r\n--' + boundary + '\r\nContent-Type: ' + String(a.type || 'application/octet-stream').replace(/[\r\n]/g, '') + '; name="' + name + '"\r\nContent-Disposition: attachment; filename="' + name + '"\r\nContent-Transfer-Encoding: base64\r\n\r\n' + wrap64(a.data || '');
    }
    raw += '\r\n--' + boundary + '--\r\n';
    return api(GB + '/messages/send', at, { method: 'POST', body: JSON.stringify({ raw: Buffer.from(raw, 'utf8').toString('base64url') }) });
  }
  const recipients = list => list.map(address => ({ emailAddress: { address } }));
  const message = { subject, body: { contentType: 'Text', content: body }, toRecipients: recipients(to), ccRecipients: recipients(cc), bccRecipients: recipients(bcc) };
  if (!attachments.length) return api(MB + '/sendMail', at, { method: 'POST', body: JSON.stringify({ message, saveToSentItems: true }) });
  const draft = await api(MB + '/messages', at, { method: 'POST', body: JSON.stringify(message) });
  for (const a of attachments) {
    const bytes = Buffer.from(String(a.data || ''), 'base64'), name = String(a.name || 'fichier');
    if (bytes.length <= 3 * 1024 * 1024) {
      await api(MB + '/messages/' + encodeURIComponent(draft.id) + '/attachments', at, { method: 'POST',
        body: JSON.stringify({ '@odata.type': '#microsoft.graph.fileAttachment', name, contentType: String(a.type || 'application/octet-stream'), contentBytes: bytes.toString('base64') }) });
    } else {
      const session = await api(MB + '/messages/' + encodeURIComponent(draft.id) + '/attachments/createUploadSession', at, { method: 'POST',
        body: JSON.stringify({ AttachmentItem: { attachmentType: 'file', name, size: bytes.length, contentType: String(a.type || 'application/octet-stream') } }) });
      const chunkSize = 10 * 320 * 1024;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const part = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)), last = offset + part.length - 1;
        const r = await fetch(session.uploadUrl, { method: 'PUT', headers: { 'Content-Length': String(part.length), 'Content-Range': 'bytes ' + offset + '-' + last + '/' + bytes.length }, body: part });
        if (!r.ok) throw new Error('Échec du transfert de la pièce jointe Outlook (' + r.status + ')');
      }
    }
  }
  const sent = await fetch(MB + '/messages/' + encodeURIComponent(draft.id) + '/send', { method: 'POST', headers: { Authorization: 'Bearer ' + at } });
  if (!sent.ok) throw new Error('Outlook n’a pas pu envoyer le message (' + sent.status + ') ' + (await sent.text()).slice(0,160));
  return { ok: true };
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
