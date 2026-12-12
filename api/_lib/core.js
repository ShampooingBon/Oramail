const crypto = require('crypto');
const env = n => (process.env[n] || '').trim().replace(/^["']|["']$/g, '');
const key = () => crypto.createHash('sha256').update(env('APP_SECRET')).digest();
const enc = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const e = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), e]).toString('base64url'); };
const dec = s => { const b = Buffer.from(s, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
const redis = async (...a) => {
  const r = await fetch(env('UPSTASH_REDIS_REST_URL'), { method: 'POST', headers: { Authorization: 'Bearer ' + env('UPSTASH_REDIS_REST_TOKEN') }, body: JSON.stringify(a) });
  const j = await r.json(); if (j.error) throw new Error('Base de données : ' + j.error); return j.result; };
const db = { get: async k => { const v = await redis('GET', k); return v ? JSON.parse(v) : null; }, set: (k, v) => redis('SET', k, JSON.stringify(v)),
  once: async k => (await redis('SETNX', k, '1')) === 1, setex: (k, sec, v) => redis('SET', k, JSON.stringify(v), 'EX', sec), del: k => redis('DEL', k) };
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (res, n, v, age) => res.setHeader('Set-Cookie', [].concat(res.getHeader('Set-Cookie') || [], `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`));
const sessionKey = token => 'session:' + crypto.createHash('sha256').update(String(token)).digest('hex');
const session = async (req, res) => {
  const token = cookies(req).sid;
  if (!token || token.length > 200) return null;
  try {
    const s = await db.get(sessionKey(token));
    if (s && s.exp > Date.now() && typeof s.uid === 'string') return s.uid;
  } catch { return null; }
  // Migration transparente des anciennes sessions chiffrées : conserver les comptes déjà connectés.
  try {
    const old = JSON.parse(dec(token));
    if (old && old.exp > Date.now() && typeof old.uid === 'string') {
      if (res) await startSession(res, old.uid);
      return old.uid;
    }
  } catch {}
  return null;
};
const startSession = async (res, uid) => {
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = Date.now() + 30 * 864e5;
  await db.setex(sessionKey(token), 2592000, { uid, exp });
  setCookie(res, 'sid', token, 2592000);
};
const revokeSession = async req => {
  const token = cookies(req).sid;
  if (token && token.length <= 200) await db.del(sessionKey(token));
};
module.exports = { env, enc, dec, db, cookies, setCookie, session, startSession, revokeSession };
