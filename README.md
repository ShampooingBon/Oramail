# Oramail

Application de messagerie de bureau en Python avec PySide6. Le dépôt contient le code Python transmis, l'interface, le logo, un lanceur Windows et les dépendances.

## Démarrage rapide (Windows)

1. Installe Python 3.10 ou plus récent et coche l'option d'ajout au PATH.
2. Double-clique sur `lancer_oramail.bat`.
3. Le script crée l'environnement virtuel, installe les dépendances et lance Oramail.

## Configuration Gmail

Crée un identifiant OAuth de type **Application de bureau** dans Google Cloud, active l'API Gmail, télécharge le fichier JSON et place-le à côté de `oramail.py` sous le nom `credentials.json`. Ce fichier est ignoré par Git.

## Configuration Microsoft Outlook

Crée une application publique dans Microsoft Entra, autorise les flux clients publics et les autorisations déléguées Microsoft Graph nécessaires (`User.Read`, `Mail.ReadWrite`, `Mail.Send`, `offline_access`). Remplace la valeur `MICROSOFT_CLIENT_ID` dans `oramail.py` par l'identifiant de ton application.

## Installation manuelle

```powershell
py -3 -m venv .venv
.venv\\Scripts\\activate
python -m pip install -r requirements.txt
python oramail.py
```

## Données et sécurité

Les comptes et jetons sont conservés localement dans `%USERPROFILE%\\Oramail`. Ne publie jamais de jetons, mots de passe ni de fichier `credentials.json`. Le dépôt contient uniquement le code et les fichiers de démarrage.

## État fonctionnel et limites

Le code actuel implémente la connexion OAuth, la lecture des messages, la recherche locale, l'envoi, le suivi, l'archivage, la suppression, la réponse et le transfert. La connexion réelle dépend de la configuration OAuth des fournisseurs. La gestion des pièces jointes et la sauvegarde des brouillons ne sont pas implémentées dans cette version. Les opérations spécifiques à Microsoft et Gmail doivent être validées sur des comptes de test. La syntaxe Python du fichier fourni a été vérifiée; cela ne remplace pas un test de bout en bout avec des comptes configurés.
