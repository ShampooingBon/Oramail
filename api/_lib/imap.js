const dns = require('dns').promises;
const net = require('net');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');

const PRESETS = {
  free: { imapHost: 'imap.free.fr', imapPort: 993, smtpHost: 'smtp.free.fr', smtpPort: 465 },
  orange: { imapHost: 'imap.orange.fr', imapPort: 993, smtpHost: 'smtp.orange.fr', smtpPort: 465 },
  sfr: { imapHost: 'imap.sfr.fr', imapPort: 993, smtpHost: 'smtp.sfr.fr', smtpPort: 465 },
  laposte: { imapHost: 'imap.laposte.net', imapPort: 993, smtpHost: 'smtp.laposte.net', smtpPort: 465 }
};
const privateIp = ip => {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    return p[0] === 10 || p[0] === 127 || p[0] === 0 || p[0] >= 224 ||
      (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168);
  }
  if (net.isIPv6(ip)) return ip === '::1' || ip === '::' || ip.toLowerCase().startsWith('fc') ||
    ip.toLowerCase().startsWith('fd') || ip.toLowerCase().startsWith('fe80:') || ip.toLowerCase().startsWith('::ffff:127.');
  return true;
};
async function safeHost(host) {
  host = String(host || '').trim().toLowerCase();
  if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) || host.includes('..')) throw new Error('Nom de serveur invalide.');
  const rows = await dns.lookup(host, { all: true });
  if (!rows.length || rows.some(x => privateIp(x.address))) throw new Error('Ce serveur n’est pas autorisé.');
  return host;
}
function config(input) {
  const provider = String(input.provider || '').toLowerCase();
  const preset = PRESETS[provider];
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Adresse e-mail invalide.');
  if (!password || password.length > 1024) throw new Error('Mot de passe manquant ou invalide.');
  const custom = provider === 'other';
  if (!preset && !custom) throw new Error('Fournisseur non pris en charge.');
  const imapHost = preset ? preset.imapHost : input.imapHost;
  const smtpHost = preset ? preset.smtpHost : input.smtpHost;
  const imapPort = preset ? preset.imapPort : Number(input.imapPort);
  const smtpPort = preset ? preset.smtpPort : Number(input.smtpPort);
  if (![993, 143].includes(imapPort) || ![465, 587].includes(smtpPort)) throw new Error('Ports non pris en charge. IMAP : 993 ou 143 ; SMTP : 465 ou 587.');
  return { provider, email, password, imapHost, imapPort, smtpHost, smtpPort };
}
async function connect(c) {
  const host = await safeHost(c.imapHost);
  const client = new ImapFlow({ host, port: c.imapPort, secure: c.imapPort === 993, doSTARTTLS: c.imapPort === 143,
    auth: { user: c.email, pass: c.password }, logger: false, tls: { rejectUnauthorized: true }, socketTimeout: 20000 });
  await client.connect();
  return client;
}
async function test(c) {
  const client = await connect(c);
  try { await client.mailboxOpen('INBOX'); }
  finally { await client.logout().catch(() => {}); }
  const host = await safeHost(c.smtpHost);
  const transport = nodemailer.createTransport({ host, port: c.smtpPort, secure: c.smtpPort === 465,
    requireTLS: c.smtpPort === 587, auth: { user: c.email, pass: c.password }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
  await transport.verify();
  return true;
}
const decode = s => Buffer.from(s, 'base64url').toString('utf8');
const encode = s => Buffer.from(s).toString('base64url');
const msgId = (folder, uid) => 'imap:' + encode(folder) + ':' + uid;
function parseId(id) {
  const m = /^imap:([A-Za-z0-9_-]+):(\d+)$/.exec(String(id));
  if (!m) throw new Error('Identifiant de message invalide.');
  return { folder: decode(m[1]), uid: Number(m[2]) };
}
function addressList(list) {
  const a = (list || []).flatMap(x => x.group ? x.group.flatMap(y => y.address ? [{ name: y.name || y.address, address: y.address }] : []) :
    x.address ? [{ name: x.name || x.address, address: x.address }] : []);
  return a;
}
async function parsedMessage(client, uid) {
  const rows = await client.fetchAll(String(uid), { uid: true, source: true, flags: true, internalDate: true }, { uid: true });
  if (!rows.length || !rows[0].source) throw new Error('Message introuvable.');
  const row = rows[0], parsed = await simpleParser(row.source);
  const from = addressList(parsed.from && parsed.from.value)[0] || {};
  const attachments = (parsed.attachments || []).map((a, i) => ({ id: String(i), name: a.filename || 'piece-jointe',
    size: a.size || (a.content && a.content.length) || 0, type: a.contentType || 'application/octet-stream',
    contentId: String(a.contentId || '').replace(/[<>]/g, ''), inline: !!a.related }));
  const body = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
  return { row, parsed, message: { id: msgId(row.mailbox || '', uid), sender: from.name || from.address || 'Inconnu',
    addr: from.address || '', subject: parsed.subject || '(Sans objet)', preview: (body || '').slice(0, 180),
    body, html: typeof parsed.html === 'string' && parsed.html.length < 300000 ? parsed.html : '',
    ts: (parsed.date || row.internalDate || new Date()).toISOString(), unread: !(row.flags || new Set()).has('\\Seen'),
    star: (row.flags || new Set()).has('\\Flagged'), attachments } };
}
async function folderNames(client) {
  const boxes = await client.list();
  const byUse = {};
  for (const b of boxes) { const uses = Array.isArray(b.specialUse) ? b.specialUse : (b.specialUse ? [b.specialUse] : []); for (const use of uses) byUse[use] = b.path; }
  const find = (terms, fallback) => boxes.find(b => terms.some(t => (b.path || '').toLowerCase().includes(t)))?.path || fallback;
  return { inbox: byUse['\\Inbox'] || 'INBOX', drafts: byUse['\\Drafts'] || find(['draft'], 'Drafts'),
    sent: byUse['\\Sent'] || find(['sent'], 'Sent'), trash: byUse['\\Trash'] || find(['trash', 'deleted'], 'Trash'),
    spam: byUse['\\Junk'] || find(['spam', 'junk'], 'Junk'), archive: find(['archive'], byUse['\\All'] || 'INBOX') };
}
exports.config = config;
exports.test = test;
exports.list = async (c, folder, page) => {
  const client = await connect(c);
  try {
    const folders = await folderNames(client);
    const target = folder === 'starred' ? folders.inbox : (folders[folder] || folders.inbox);
    await client.mailboxOpen(target);
    const criteria = folder === 'starred' ? { flagged: true } : { all: true };
    const uids = await client.search(criteria, { uid: true });
    const skip = Math.max(0, Number(page) || 0), selected = uids.sort((a,b) => b-a).slice(skip, skip + 20);
    const items = [];
    for (const uid of selected) {
      const result = await parsedMessage(client, uid);
      result.message.id = msgId(target, uid);
      items.push(result.message);
    }
    return { items, next: skip + 20 < uids.length ? String(skip + 20) : null };
  } finally { await client.logout().catch(() => {}); }
};
exports.attachment = async (c, id, aid) => {
  const { folder, uid } = parseId(id), client = await connect(c);
  try {
    await client.mailboxOpen(folder);
    const result = await parsedMessage(client, uid), a = result.parsed.attachments[Number(aid)];
    if (!a) throw new Error('Pièce jointe introuvable.');
    return a.content;
  } finally { await client.logout().catch(() => {}); }
};
exports.act = async (c, id, action, value) => {
  const { folder, uid } = parseId(id), client = await connect(c);
  try {
    const folders = await folderNames(client);
    await client.mailboxOpen(folder);
    if (action === 'read') return value ? client.messageFlagsAdd(uid, ['\\Seen'], { uid: true }) : client.messageFlagsRemove(uid, ['\\Seen'], { uid: true });
    if (action === 'star') return value ? client.messageFlagsAdd(uid, ['\\Flagged'], { uid: true }) : client.messageFlagsRemove(uid, ['\\Flagged'], { uid: true });
    if (action === 'purge') return client.messageDelete(uid, { uid: true });
    const target = action === 'archive' ? folders.archive : action === 'delete' ? folders.trash : action === 'spam' ? folders.spam : action === 'notspam' ? folders.inbox : null;
    if (!target) throw new Error('Action inconnue.');
    return client.messageMove(uid, target, { uid: true });
  } finally { await client.logout().catch(() => {}); }
};
exports.send = async (c, data) => {
  const clean = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[;,]+/)).map(x => String(x).trim()).filter(Boolean))];
  const to = clean(data.to), cc = clean(data.cc), bcc = clean(data.bcc), all = [...to, ...cc, ...bcc];
  if (!to.length || all.some(x => !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x))) throw new Error('Vérifie les adresses : au moins un destinataire À est obligatoire.');
  const host = await safeHost(c.smtpHost);
  const transport = nodemailer.createTransport({ host, port: c.smtpPort, secure: c.smtpPort === 465,
    requireTLS: c.smtpPort === 587, auth: { user: c.email, pass: c.password }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
  return transport.sendMail({ from: c.email, to, cc, bcc, subject: String(data.subject || '').replace(/[\r\n]/g, ' '),
    text: String(data.body || ''), attachments: (data.attachments || []).map(a => ({ filename: String(a.name || 'fichier').replace(/[\r\n"]/g, ''), content: Buffer.from(String(a.data || ''), 'base64'), contentType: String(a.type || 'application/octet-stream') })) });
};
exports.contacts = async () => [];
