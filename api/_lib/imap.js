const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const dns = require('node:dns').promises;
const net = require('node:net');

const PRESETS = {
  free: { label: 'Free', imapHost: 'imap.free.fr', smtpHost: 'smtp.free.fr' },
  orange: { label: 'Orange', imapHost: 'imap.orange.fr', smtpHost: 'smtp.orange.fr' },
  sfr: { label: 'SFR', imapHost: 'imap.sfr.fr', smtpHost: 'smtp.sfr.fr' },
  laposte: { label: 'La Poste', imapHost: 'imap.laposte.net', smtpHost: 'smtp.laposte.net' }
};
const cleanHost = value => {
  const host = String(value || '').trim().toLowerCase();
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
      /(^|\.)(localhost|local|internal|test|invalid)$/.test(host)) throw new Error('Nom de serveur invalide.');
  return host;
};
const config = value => {
  const c = { ...value };
  c.email = String(c.email || '').trim().toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c.email)) throw new Error('Adresse e-mail invalide.');
  if (!c.password || String(c.password).length > 512) throw new Error('Mot de passe manquant ou invalide.');
  c.imapHost = cleanHost(c.imapHost); c.smtpHost = cleanHost(c.smtpHost);
  c.imapPort = Number(c.imapPort || 993); c.smtpPort = Number(c.smtpPort || 465);
  if (![993, 143].includes(c.imapPort) || ![465, 587, 25].includes(c.smtpPort)) throw new Error('Ports IMAP/SMTP non autorisés.');
  c.imapSecure = c.imapPort === 993;
  c.smtpSecure = c.smtpPort === 465;
  return c;
};

function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const n = ip.split('.').map(Number), a=n[0], b=n[1];
    return a===0 || a===10 || a===127 || a>=224 || (a===100&&b>=64&&b<=127) ||
      (a===169&&b===254) || (a===172&&b>=16&&b<=31) || (a===192&&b===168) ||
      (a===192&&b===0) || (a===198&&(b===18||b===19));
  }
  const x = ip.toLowerCase();
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') ||
    x.startsWith('fe8') || x.startsWith('fe9') || x.startsWith('fea') || x.startsWith('feb') ||
    x.startsWith('::ffff:127.') || x.startsWith('::ffff:10.') || x.startsWith('::ffff:192.168.');
}
async function assertPublicHost(host) {
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length || records.some(r => privateAddress(r.address))) throw new Error('Ce serveur ne peut pas être utilisé pour des raisons de sécurité.');
}

function clientFor(c) {
  return new ImapFlow({ host: c.imapHost, port: c.imapPort, secure: c.imapSecure,
    auth: { user: c.email, pass: c.password }, logger: false, doSTARTTLS: c.imapPort === 143, tls: { rejectUnauthorized: true },
    socketTimeout: 20000, greetingTimeout: 15000 });
}
async function withClient(c, fn) {
  const client = clientFor(c);
  try { await client.connect(); return await fn(client); }
  finally { try { if (client.usable) await client.logout(); else client.close(); } catch (_) {} }
}
exports.presets = PRESETS;
exports.normalize = (input, preset) => {
  const p = PRESETS[preset];
  if (preset !== 'custom' && !p) throw new Error('Fournisseur non pris en charge.');
  return config({ ...input, ...(p || {}) });
};
exports.test = async input => {
  const c = config(input);
  await Promise.all([assertPublicHost(c.imapHost), assertPublicHost(c.smtpHost)]);
  await withClient(c, async client => { await client.mailboxOpen('INBOX'); });
  const transport = nodemailer.createTransport({ host: c.smtpHost, port: c.smtpPort, secure: c.smtpSecure,
    auth: { user: c.email, pass: c.password }, requireTLS: c.smtpPort === 587, disableFileAccess: true, disableUrlAccess: true, tls: { rejectUnauthorized: true }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
  await transport.verify();
  return { email: c.email };
};
const folderNames = {
  inbox: ['inbox'], sent: ['sent'], drafts: ['drafts'], trash: ['trash', 'deleted'], spam: ['junk', 'spam'], archive: ['archive']
};
async function mailboxFor(client, folder) {
  const boxes = await client.list();
  if (folder === 'starred') return 'INBOX';
  const names = folderNames[folder] || [];
  const found = boxes.find(b => {
    const su = String(b.specialUse || '').toLowerCase();
    const path = String(b.path || '').toLowerCase();
    return (folder === 'inbox' && (su.includes('inbox') || path === 'inbox')) ||
      (folder === 'sent' && (su.includes('sent') || names.some(n => path.includes(n)))) ||
      (folder === 'drafts' && (su.includes('drafts') || names.some(n => path.includes(n)))) ||
      (folder === 'trash' && (su.includes('trash') || names.some(n => path.includes(n)))) ||
      (folder === 'spam' && (su.includes('junk') || names.some(n => path.includes(n)))) ||
      (folder === 'archive' && (su.includes('archive') || names.some(n => path.includes(n))));
  });
  return found ? found.path : (folder === 'inbox' ? 'INBOX' : null);
}
function who(addr) {
  const a = addr && addr.value && addr.value[0];
  return a ? { sender: a.name || a.address, addr: a.address || '' } : { sender: 'Inconnu', addr: '' };
}
async function parseMessage(msg, mailbox) {
  const parsed = await simpleParser(msg.source);
  const from = who(parsed.from);
  const attachments = (parsed.attachments || []).map((a, i) => ({
    id: String(i), name: a.filename || 'piece-jointe', size: a.size || a.content.length,
    type: a.contentType || 'application/octet-stream', contentId: String(a.contentId || '').replace(/[<>]/g, ''), inline: !!a.contentId
  }));
  return { id: 'imap:' + Buffer.from(mailbox).toString('base64url') + ':' + msg.uid, ...from, subject: parsed.subject || '(Sans objet)',
    preview: String(parsed.text || '').replace(/\s+/g, ' ').slice(0, 180),
    body: parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]*>/g, ' ') : ''),
    html: typeof parsed.html === 'string' && parsed.html.length < 300000 ? parsed.html : '',
    ts: (parsed.date || msg.internalDate || new Date()).toISOString(),
    unread: !msg.flags.has('\\Seen'), star: msg.flags.has('\\Flagged'), thread: parsed.messageId || '',
    attachments };
}
exports.list = async (input, folder, page) => {
  await Promise.all([assertPublicHost(input.imapHost)]);
  if (!['inbox','starred','drafts','sent','archive','spam','trash'].includes(folder)) throw new Error('Dossier inconnu');
  return withClient(input, async client => {
    const box = await mailboxFor(client, folder);
    if (!box) return { items: [], next: null };
    const lock = await client.getMailboxLock(box);
    try {
      const uids = await client.search(folder === 'starred' ? { flagged: true } : { all: true }, { uid: true });
      const sorted = uids.sort((a,b) => b-a), offset = Math.max(0, Number(page) || 0), selected = sorted.slice(offset, offset + 20);
      if (!selected.length) return { items: [], next: null };
      const messages = await client.fetchAll(selected.join(','), { uid: true, flags: true, internalDate: true, source: true }, { uid: true });
      const items = await Promise.all(messages.sort((a,b) => b.uid-a.uid).map(m => parseMessage(m, box)));
      return { items, next: offset + 20 < sorted.length ? String(offset + 20) : null };
    } finally { lock.release(); }
  });
};
const splitId = id => {
  const m = /^imap:([A-Za-z0-9_-]+):(\d+)$/.exec(String(id || ''));
  if (!m) throw new Error('Identifiant de message invalide.');
  return { mailbox: Buffer.from(m[1], 'base64url').toString('utf8'), uid: Number(m[2]) };
};
exports.attachment = async (input, id, aid) => { await assertPublicHost(input.imapHost); return withClient(input, async client => {
  const ref = splitId(id); await client.mailboxOpen(ref.mailbox);
  const msg = await client.fetchOne(ref.uid, { source: true }, { uid: true });
  if (!msg) throw new Error('Message introuvable.');
  const parsed = await simpleParser(msg.source), a = (parsed.attachments || [])[Number(aid)];
  if (!a) throw new Error('Pièce jointe introuvable.');
  return a.content;
}); };
exports.act = async (input, id, action, value, folder) => { await assertPublicHost(input.imapHost); return withClient(input, async client => {
  const ref = splitId(id), uid = ref.uid, box = ref.mailbox;
  await client.mailboxOpen(box);
  if (action === 'read') return value ? client.messageFlagsAdd(uid, ['\\Seen'], { uid: true }) : client.messageFlagsRemove(uid, ['\\Seen'], { uid: true });
  if (action === 'star') return value ? client.messageFlagsAdd(uid, ['\\Flagged'], { uid: true }) : client.messageFlagsRemove(uid, ['\\Flagged'], { uid: true });
  if (action === 'archive' || action === 'delete' || action === 'spam') {
    const boxes = await client.list(), target = boxes.find(b => {
      const su = String(b.specialUse || '').toLowerCase(), path = String(b.path || '').toLowerCase();
      return action === 'archive' ? su.includes('archive') || path.includes('archive') :
        action === 'delete' ? su.includes('trash') || path.includes('trash') || path.includes('deleted') :
        su.includes('junk') || path.includes('spam') || path.includes('junk');
    });
    if (!target) throw new Error('Le dossier de destination est introuvable chez ce fournisseur.');
    return client.messageMove(uid, target.path, { uid: true });
  }
  if (action === 'purge') return client.messageDelete(uid, { uid: true });
  throw new Error('Action non disponible pour ce fournisseur.');
}); };
exports.send = async (input, data) => {
  await assertPublicHost(input.smtpHost);
  const clean = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[;,]+/)).map(x => String(x).trim()).filter(Boolean))];
  const to = clean(data.to), cc = clean(data.cc), bcc = clean(data.bcc);
  if (!to.length || [...to, ...cc, ...bcc].some(x => !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x))) throw new Error('Vérifie les adresses : au moins un destinataire À est obligatoire.');
  const transport = nodemailer.createTransport({ host: input.smtpHost, port: input.smtpPort, secure: input.smtpSecure,
    auth: { user: input.email, pass: input.password }, requireTLS: input.smtpPort === 587, disableFileAccess: true, disableUrlAccess: true, tls: { rejectUnauthorized: true }, connectionTimeout: 15000, socketTimeout: 20000 });
  return transport.sendMail({ from: input.email, to, cc, bcc, subject: String(data.subject || '').replace(/[\r\n]/g, ' '),
    text: String(data.body || ''), attachments: (data.attachments || []).map(a => ({ filename: String(a.name || 'fichier'), content: Buffer.from(String(a.data || ''), 'base64'), contentType: a.type || 'application/octet-stream' })) });
};
exports.contacts = async () => [];
