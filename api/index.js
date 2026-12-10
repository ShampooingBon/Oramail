const crypto = require('crypto');
const { env, enc, dec, db, cookies, setCookie, session, startSession } = require('./_lib/core');
const M = require('./_lib/mail');
const MAX = 10;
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
      const miss = M.missing(m[1]); if (miss.length) return go('/?error=' + encodeURIComponent('Configuration manquante sur Vercel : ' + miss.join(', ')));
      const st = crypto.randomBytes(16).toString('hex'); setCookie(res, 'st', enc(JSON.stringify({ st, p: m[1] })), 600);
      return go(M.authUrl(m[1], `${base}/api/auth/${m[1]}/callback`, st));
    }
    if (m) {
      try {
        const s = JSON.parse(dec(cookies(req).st || ''));
        if (s.st !== q.state || s.p !== m[1]) throw new Error('Session de connexion invalide, réessaie');
        if (q.error) throw new Error(q.error_description || q.error);
        const t = await M.exchange(m[1], q.code, `${base}/api/auth/${m[1]}/callback`), mail = t.email.toLowerCase();
        let uid = session(req) || await db.get('e:' + mail) || crypto.randomUUID();
        const user = (await db.get('u:' + uid)) || { accounts: [] }, id = rid(m[1], t.email), first = user.accounts.length === 0;
        const ex = user.accounts.find(a => a.id === id);
        if (ex) ex.rt = enc(t.refresh); else { if (user.accounts.length >= MAX) throw new Error('Maximum 10 comptes atteint'); user.accounts.push({ id, provider: m[1], email: t.email, rt: enc(t.refresh) }); }
        await db.set('u:' + uid, user); await db.set('e:' + mail, uid); startSession(res, uid); setCookie(res, 'st', '', 0);
        if (first && await db.once('welcome:' + uid)) { try { await M.welcome(t.email); } catch (e) { await db.del('welcome:' + uid); } } // une seule fois
        return go('/');
      } catch (e) { return go('/?error=' + encodeURIComponent(e.message)); }
    }
    const uid = session(req);
    if (route === 'me' && !uid) return json(200, { accounts: [] });
    if (!uid) return json(401, { error: 'Non connecté' });
    if (req.method === 'POST' && req.headers['x-oramail'] !== '1') return json(403, { error: 'Requête refusée' });
    const b = req.body || {}, user = (await db.get('u:' + uid)) || { accounts: [] };
    const acc = () => { const a = user.accounts.find(x => x.id === (q.acc || b.acc)); if (!a) throw new Error('Compte introuvable'); return a; };
    const tok = async a => { const old = dec(a.rt), t = await M.refresh(a.provider, old); if (t.rt && t.rt !== old) { a.rt = enc(t.rt); await db.set('u:' + uid, user); } return t.at; };
    if (route === 'me') return json(200, { accounts: user.accounts.map(({ id, provider, email }) => ({ id, provider, email })) });
    if (route === 'messages') { const a = acc(); return json(200, await M.list(a.provider, await tok(a), q.folder, q.page)); }
    if (route === 'attachment') { const a = acc(), buf = await M.attachment(a.provider, await tok(a), q.id, q.aid);
      res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(q.name || 'piece-jointe')); return res.end(buf); }
    if (route === 'action') { const a = acc(); await M.act(a.provider, await tok(a), b.id, b.action, b.value); return json(200, { ok: true }); }
    if (route === 'send') { const a = acc(); await M.send(a.provider, await tok(a), b.to, b.subject, b.body); return json(200, { ok: true }); }
    if (route === 'remove') { acc(); user.accounts = user.accounts.filter(x => x.id !== b.acc); await db.set('u:' + uid, user); return json(200, { ok: true }); }
    if (route === 'logout') { setCookie(res, 'sid', '', 0); return json(200, { ok: true }); }
    return json(404, { error: 'Introuvable' });
  } catch (e) { return json(500, { error: e.message }); }
};
