# Oramail

Oramail comprend deux éditions :
- **Version web** à la racine : Next.js, destinée à Vercel et aux navigateurs.
- **Version PC** dans `desktop/` : application Python/PySide6 conservée pour plus tard.

## Version web — lancement local

Prérequis : Node.js 20 ou plus récent.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Puis ouvre http://localhost:3000.

## Configuration OAuth requise

Copie les variables de `.env.example` dans les variables d'environnement Vercel et dans `.env.local` en local. Les URI de redirection doivent être identiques à celles déclarées chez les fournisseurs.

### Google
1. Dans Google Cloud Console, crée un identifiant OAuth de type **Application Web**.
2. Active l'API Gmail.
3. Ajoute l'URI autorisée `https://TON-DOMAINE/api/auth/google/callback`.
4. Renseigne `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `GOOGLE_REDIRECT_URI`.

### Microsoft
1. Dans Microsoft Entra, crée une inscription d'application.
2. Ajoute une plateforme **Web** avec `https://TON-DOMAINE/api/auth/microsoft/callback`.
3. Crée un secret client et configure les autorisations déléguées Microsoft Graph : `User.Read`, `Mail.ReadWrite`, `Mail.Send`, `offline_access`.
4. Renseigne `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` et `MICROSOFT_REDIRECT_URI`.

Ajoute également `SESSION_PASSWORD` avec au moins 32 caractères aléatoires. Ne publie jamais les secrets OAuth dans GitHub.

## Fonctions présentes dans cette première version web

Connexion Google/Microsoft, réception et lecture, recherche parmi les messages chargés, envoi, réponse, transfert, suivi, lu/non lu, archivage et corbeille. Les pièces jointes, brouillons modifiables, pagination et gestion de plusieurs comptes restent à développer.

Les jetons OAuth sont conservés dans un cookie de session chiffré et HttpOnly. Pour un déploiement public durable, il faudra ensuite migrer les jetons vers un stockage serveur sécurisé plutôt que de dépendre de la capacité limitée des cookies.

## Version PC

Le code PySide6 d'origine est dans `desktop/`. Vercel ne déploie que l'application web.
