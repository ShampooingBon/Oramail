const crypto = require('crypto');
const { env, enc, dec, db, cookies, setCookie, session, startSession } = require('./_lib/core');
const M = require('./_lib/mail');
const IMAP = require('./_lib/imap');
const CENTRE_BV = require('./_lib/centre-bv');
const MAX = 10, MS_ON = env('MICROSOFT_ENABLED') === '1', PROV = { google: true, microsoft: MS_ON };
const WELCOME_TXT = 'Bonjour bienvenue dans Oramail!\n\nToute l’équipe Oramail est heureuse de vous accueillir dans votre nouvel espace de messagerie.\n\nVous pourrez bientôt utiliser Oramail pour envoyer et recevoir vos e-mails, gérer vos pièces jointes et organiser vos conversations simplement.\n\nMerci de faire confiance à Oramail.\n\nÀ bientôt,\n\nL’équipe Oramail';
// Messages officiels Oramail : stockés par utilisateur, indépendants de Gmail.
// Le message est créé une seule fois, mais toute absence accidentelle est réparée automatiquement.
async function official(uid) {
  const key = 'o:' + uid, stampKey = 'ow:' + uid;
  let l = await db.get(key);
  if (!Array.isArray(l)) l = [];

  let welcome = l.find(x => x && x.id === 'oramail:welcome');
  let stamp = await db.get(stampKey);
  const validStamp = typeof stamp === 'string' && !Number.isNaN(Date.parse(stamp));

  if (!welcome) {
    // Si l'ancien message a été perdu, restaurer sa date sauvegardée si disponible.
    const ts = validStamp ? stamp : new Date().toISOString();
    welcome = { id: 'oramail:welcome', official: true, pin: true, sender: 'Équipe Oramail', addr: 'Oramail@équipe.ebv', subject: 'Bienvenue dans Oramail',
      preview: 'Bonjour bienvenue dans Oramail!', body: WELCOME_TXT, ts, unread: true, star: false, attachments: [], html: '' };
    l.unshift(welcome);
    await db.set(key, l);
    if (!validStamp) await db.set(stampKey, ts);
  } else {
    // Garantir le caractère officiel et épinglé, sans modifier la date d'origine.
    let changed = false;
    if (welcome.official !== true) { welcome.official = true; changed = true; }
    if (welcome.pin !== true) { welcome.pin = true; changed = true; }
    if (!validStamp && welcome.ts) { await db.set(stampKey, welcome.ts); }
    if (changed) await db.set(key, l);
  }
  return l;
}
const rid = (p, e) => crypto.createHash('sha1').update(p + e.toLowerCase()).digest('hex').slice(0, 10);

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const route = (url.searchParams.get('r') || url.pathname.replace(/^\/api\//, '')).replace(/\/$/, '');
  const q = Object.fromEntries(url.searchParams); delete q.r;
  const base = env('BASE_URL').replace(/\/+$/, '') || 'https://' + req.headers.host;
  const json = (c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  const go = l => { res.statusCode = 302; res.setHeader('Location', l); res.end(); };
  try {
    const m = route.match(/^auth\/(google|microsoft)\/(start|callback)$/);
    if (route === 'status') return json(200, { baseUrl: base, redirectUris: { google: base + '/api/auth/google/callback', microsoft: base + '/api/auth/microsoft/callback' },
      missing: { google: M.missing('google'), microsoft: M.missing('microsoft') }, welcomeSmtp: ['WELCOME_SMTP_HOST', 'WELCOME_SMTP_USER', 'WELCOME_SMTP_PASSWORD'].filter(n => !env(n)) });
    if (m && m[2] === 'start') {
      if (m[1] === 'microsoft' && !MS_ON) return go('/?error=' + encodeURIComponent('La connexion Microsoft est temporairement désactivée'));
      const miss = M.missing(m[1]); if (miss.length) return go('/?error=' + encodeURIComponent('Configuration manquante sur Vercel : ' + miss.join(', ')));
      const st = crypto.randomBytes(32).toString('hex');
      const verifier = crypto.randomBytes(32).toString('base64url');
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      setCookie(res, 'st', enc(JSON.stringify({ st, p: m[1], verifier })), 600);
      return go(M.authUrl(m[1], `${base}/api/auth/${m[1]}/callback`, st, challenge));
    }
    if (m) {
      try {
        const s = JSON.parse(dec(cookies(req).st || ''));
        if (s.st !== q.state || s.p !== m[1] || typeof s.verifier !== 'string') throw new Error('Session de connexion invalide, réessaie');
        if (q.error) throw new Error(q.error_description || q.error);
        const t = await M.exchange(m[1], q.code, `${base}/api/auth/${m[1]}/callback`, s.verifier), mail = t.email.toLowerCase();
        const id = rid(m[1], t.email);
        // Le compte Oramail conserve une liste commune de comptes connectés.
        // Chaque adresse garde toutefois son propre UID pour ses messages officiels.
        const accountUid = 'account:' + id;
        const uid = await session(req, res) || crypto.randomUUID();
        const user = (await db.get('u:' + uid)) || { accounts: [] };
        const ex = user.accounts.find(a => a.id === id);
        if (ex) { ex.rt = enc(t.refresh); ex.uid = accountUid; if (t.picture) ex.picture = t.picture; }
        else {
          if (user.accounts.length >= MAX) throw new Error('Maximum 10 comptes atteint');
          user.accounts.push({ id, uid: accountUid, provider: m[1], email: t.email, rt: enc(t.refresh), picture: t.picture || '' });
        }
        await db.set('u:' + uid, user); await db.set('e:' + mail, accountUid); await startSession(res, uid); setCookie(res, 'st', '', 0);
        await official(accountUid); // messages officiels propres à cette adresse
        return go('/');
      } catch (e) { return go('/?error=' + encodeURIComponent(e.message)); }
    }
    let uid = await session(req, res);
    if (route === 'me' && !uid) return json(200, { accounts: [], providers: PROV });
    if (!uid && route === 'connect/other') uid = crypto.randomUUID();
    if (!uid) return json(401, { error: 'Non connecté' });
    if (req.method === 'POST' && req.headers['x-oramail'] !== '1') return json(403, { error: 'Requête refusée' });
    const b = req.body || {}, user = (await db.get('u:' + uid)) || { accounts: [] };
    if (route === 'centre-bv') {
      if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
      const result = await CENTRE_BV.sendToCentreBV({
        message: b.message,
        explanation: b.explanation,
        type: b.type,
      });
      return json(200, result);
    }
    const acc = () => { const a = user.accounts.find(x => x.id === (q.acc || b.acc)); if (!a) throw new Error('Compte introuvable'); return a; };
    if (route === 'connect/other') {
      if (user.accounts.length >= MAX && !user.accounts.some(x => x.email.toLowerCase() === String(b.email || '').trim().toLowerCase())) throw new Error('Maximum 10 comptes atteint');
      const config = IMAP.config(b);
      await IMAP.test(config);
      const id = rid('imap', config.email), accountUid = 'account:' + id;
      const account = { id, uid: accountUid, provider: 'imap', email: config.email, secret: enc(JSON.stringify(config)), picture: '' };
      const index = user.accounts.findIndex(x => x.id === id);
      if (index >= 0) user.accounts[index] = account; else user.accounts.push(account);
      await db.set('u:' + uid, user); await db.set('e:' + config.email, accountUid); await startSession(res, uid);
      await official(accountUid);
      return json(200, { ok: true, account: { id, email: config.email, provider: 'imap' } });
    }
    const tok = async a => { if (a.provider === 'imap') return JSON.parse(dec(a.secret)); const old = dec(a.rt), t = await M.refresh(a.provider, old); if (t.rt && t.rt !== old) { a.rt = enc(t.rt); await db.set('u:' + uid, user); } return t.at; };
    if (route === 'me') return json(200, { providers: PROV, accounts: user.accounts.map(({ id, provider, email, picture }) => ({ id, provider, email, picture })) });
    if (route === 'messages') {
      const a = acc(), accountUid = a.uid || uid;
      if (q.folder === 'official') return json(200, { items: await official(accountUid), next: null });
      const r = a.provider === 'imap' ? await IMAP.list(await tok(a), q.folder, q.page) : await M.list(a.provider, await tok(a), q.folder, q.page);
      if (q.folder === 'inbox' && !q.page) r.items = (await official(accountUid)).filter(x => x.pin).concat(r.items); // même message que dans « Officiel »
      return json(200, r); }
    if (route === 'attachment') { const a = acc(), buf = a.provider === 'imap' ? await IMAP.attachment(await tok(a), q.id, q.aid) : await M.attachment(a.provider, await tok(a), q.id, q.aid);
      const imageType = /^image\/(png|jpeg|gif|webp|avif)$/i.test(q.type || '') ? q.type : 'application/octet-stream';
      const inline = q.inline === '1' && imageType !== 'application/octet-stream';
      res.setHeader('Content-Type', imageType); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(q.name || 'piece-jointe')); return res.end(buf); }
    if (route === 'action' && String(b.id).startsWith('oramail:')) {
      const a = acc(), accountUid = a.uid || uid, l = await official(accountUid), x = l.find(y => y.id === b.id);
      if (!x || !['read', 'star'].includes(b.action)) throw new Error('Action indisponible pour un message officiel');
      if (b.action === 'read') x.unread = !b.value; else x.star = !!b.value; await db.set('o:' + accountUid, l); return json(200, { ok: true }); }
    if (route === 'action') { const a = acc(); if (a.provider === 'imap') await IMAP.act(await tok(a), b.id, b.action, b.value); else await M.act(a.provider, await tok(a), b.id, b.action, b.value); return json(200, { ok: true }); }
    if (route === 'contacts') { const a = acc(); return json(200, { items: a.provider === 'imap' ? await IMAP.contacts() : await M.contacts(a.provider, await tok(a)) }); }
    if (route === 'upload') {
      acc();
      const id = String(b.id || ''), index = Number(b.index), data = String(b.data || '');
      if (!/^[a-zA-Z0-9_-]{12,80}$/.test(id) || !Number.isInteger(index) || index < 0 || index > 100 || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length > 1800000) throw new Error('Bloc de pièce jointe invalide');
      await db.setex('oa:upload:' + uid + ':' + id + ':' + index, 1800, enc(data));
      return json(200, { ok: true });
    }
    if (route === 'send') {
      const a = acc(), at = await tok(a), source = Array.isArray(b.attachments) ? b.attachments : [], used = [];
      const attachments = [];
      for (const f of source) {
        if (!f.uploadId) { attachments.push(f); continue; }
        const id = String(f.uploadId), count = Number(f.chunks);
        if (!/^[a-zA-Z0-9_-]{12,80}$/.test(id) || !Number.isInteger(count) || count < 1 || count > 100) throw new Error('Pièce jointe incomplète');
        const keys = Array.from({ length: count }, (_, i) => 'oa:upload:' + uid + ':' + id + ':' + i);
        const stored = await Promise.all(keys.map(key => db.get(key)));
        const parts = stored.map(part => part ? dec(part) : null);
        if (parts.some(part => !part)) throw new Error('Import incomplet pour ' + (f.name || 'une pièce jointe') + '. Réessaie de la joindre.');
        used.push(...keys);
        attachments.push({ name: f.name, type: f.type, data: parts.join('') });
      }
      const total = attachments.reduce((n,f)=>n+Buffer.byteLength(String(f.data||''),'base64'),0);
      const max = 18*1024*1024;
      if (total > max) throw new Error('Les pièces jointes ne peuvent pas dépasser 18 Mo au total par envoi.');
      if (a.provider === 'imap') await IMAP.send(at, { ...b, attachments }); else await M.send(a.provider, at, { ...b, attachments });
      if (used.length) await Promise.all(used.map(k=>db.del(k)));
      return json(200, { ok: true });
    }
    if (route === 'remove') { acc(); user.accounts = user.accounts.filter(x => x.id !== b.acc); await db.set('u:' + uid, user); return json(200, { ok: true }); }
    if (route === 'logout') { await revokeSession(req); setCookie(res, 'sid', '', 0); return json(200, { ok: true }); }
    return json(404, { error: 'Introuvable' });
  } catch (e) { return json(500, { error: e.message }); }
};
