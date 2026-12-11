(() => {
const KW = /(code|vérif|verif|otp|one.?time|usage unique|sécurité|security|connexion|login|log.?in|sign.?in|mot de passe|password|\bpin\b|confirm)/i;
// Détecte un code de vérification : un mot-clé doit précéder le code ; dates, années et numéros de téléphone sont écartés.
function findCode(t) {
  t = (t || '').slice(0, 6000);
  const re = /(?<![\w+\-.\/:@#€$])(?:G-)?(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8})(?![\w\-\/:@%€$]|\.\d)/g;
  let m;
  while ((m = re.exec(t))) {
    const v = m[1], before = t.slice(Math.max(0, m.index - 90), m.index);
    if (!KW.test(before)) continue;
    if (/(tel|tél|phone|téléphone|appel|call|fax|n°|numéro|number)\s*[:.]?\s*$/i.test(before.slice(-16))) continue;
    if (/^(19|20)\d{2}$/.test(v) && !/(code|pin)\s*(est|is|:)?\s*$/i.test(before.slice(-14))) continue;
    if (/^\d{3}[ -]\d{3}$/.test(v) && /\d[ -]$/.test(before.slice(-2))) continue;
    return v.replace(/[ -]/g, '');
  }
  return null;
}
// Nettoyage HTML : scripts et contenus dangereux retirés ; les URL des liens ne sont jamais modifiées.
function cleanHtml(h) {
  const doc = new DOMParser().parseFromString(h, 'text/html');
  const css = [...doc.querySelectorAll('style')].map(s => s.textContent.replace(/@import[^;]*;?/gi, '')).join('\n');
  doc.querySelectorAll('script,iframe,frame,frameset,object,embed,applet,form,input,textarea,select,link,meta,base,noscript,template,audio,video,svg,math').forEach(n => n.remove());
  doc.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { const k = a.name.toLowerCase(), v = a.value.trim();
    if (k.startsWith('on') || k === 'srcdoc' || k === 'formaction') n.removeAttribute(a.name);
    else if (['href', 'src', 'background', 'action', 'xlink:href'].includes(k) && !/^(https?:|mailto:|tel:|#|data:image\/(png|jpe?g|gif|webp);)/i.test(v)) n.removeAttribute(a.name); }));
  doc.querySelectorAll('a[href]').forEach(a => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer nofollow'); });
  return { css, html: doc.body.innerHTML };
}
function linkText(t) {
  const f = document.createDocumentFragment();
  (t || '').split(/(https?:\/\/[^\s<>"]+)/g).forEach(p => {
    if (/^https?:\/\//.test(p)) { const m = p.match(/^(.*?)([).,;:!?'"]*)$/), a = document.createElement('a'); a.href = m[1]; a.textContent = m[1]; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; f.append(a, m[2]); }
    else f.append(p); });
  return f;
}
function rootDomain(addr) { const p = ((addr || '').split('@')[1] || '').toLowerCase().split('.'); if (p.length < 2) return ''; const n = p.length > 2 && p[p.length - 2].length <= 3 && p[p.length - 1].length === 2 ? 3 : 2; return p.slice(-n).join('.'); }
window.OM = { findCode, cleanHtml, linkText, rootDomain };
})();
