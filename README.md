# Oramail

Messagerie web moderne : Gmail et Outlook, jusqu'à 10 comptes, vrais e-mails, interface 3D brillante inspirée du logo.
Conçue pour **Vercel** : zéro dépendance lourde (la fonction serveur pèse quelques Ko + nodemailer), une seule fonction serveur.

## Structure
- `public/` : le site (page, style, logo officiel inchangé)
- `api/index.js` : l'unique fonction serveur (connexion OAuth2, lecture, envoi, actions)
- `api/_lib/` : chiffrement/sessions/base de données (`core.js`) et Gmail/Microsoft Graph (`mail.js`)
- `desktop/oramail.py` : l'ancienne version de bureau Python (non déployée, exclue par `.vercelignore`)
- `vercel.json`, `.vercelignore`, `package.json`, `.env.example`

## Installation (une seule fois)
1. Mets le contenu de ce dossier dans ton dépôt GitHub, puis importe le dépôt dans Vercel.
2. Base de données : Vercel > Storage > ajoute **Upstash Redis** (gratuit). Il remplit `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`.
3. `APP_SECRET` : génère-le avec `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Il chiffre sessions et jetons : ne le perds pas.
4. `BASE_URL` : l'adresse de ton site, ex. `https://oramail.vercel.app`.
5. **Google** : console.cloud.google.com > nouveau projet > active « Gmail API » > écran de consentement > identifiants « Application Web ». URI de redirection : `BASE_URL/api/auth/google/callback`. Copie `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`. En mode test, ajoute les adresses autorisées. Pour ouvrir au public, Google exige une validation (les droits Gmail sont « restreints »).
6. **Microsoft** : entra.microsoft.com > Inscriptions d'applications > comptes professionnels et personnels > plateforme Web, redirection `BASE_URL/api/auth/microsoft/callback` > crée un secret client. Renseigne `MICROSOFT_CLIENT_ID` et `MICROSOFT_CLIENT_SECRET`.
7. **Message de bienvenue** : message officiel interne créé par Oramail (rubrique « Officiel » + haut de la boîte de réception), une seule fois par utilisateur. Rien n'est envoyé par Gmail ni par SMTP.
8. Ajoute toutes ces variables dans Vercel > Settings > Environment Variables, puis redéploie.

## Sécurité
Aucun mot de passe : connexion OAuth2 uniquement. Jetons de rafraîchissement chiffrés (AES-256-GCM), session en cookie HttpOnly/Secure/SameSite, protection anti-falsification des requêtes, en-têtes de sécurité et CSP stricte, textes d'e-mails affichés sans HTML. Les e-mails ne sont pas copiés sur le serveur : ils sont lus en direct chez le fournisseur.

## Limites connues
Lecture en direct (pas de copie hors ligne) · pièces jointes téléchargeables jusqu'à ~4 Mo (limite Vercel) · e-mails affichés en texte brut · Yahoo/IMAP non pris en charge.

## Options
- `MICROSOFT_ENABLED=1` réactive Microsoft (masqué par défaut ; l'intégration est conservée).
- `GOOGLE_FULL_DELETE=1` demande le droit Gmail complet, nécessaire à « Supprimer définitivement » dans Spam. Après l'avoir mis, redéploie et reconnecte le compte Google.
- Les images distantes des e-mails sont bloquées (anti-pistage) ; les liens et boutons restent cliquables.
