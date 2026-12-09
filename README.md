# Oramail
Messagerie de bureau (Python + PySide6) : Gmail et Outlook, jusqu'à 10 comptes, synchronisation réelle, cache local SQLite.

## Installation
1. `pip install -r requirements.txt`
2. Copie `.env.example` en `.env` et remplis-le.
3. **Google** : crée un identifiant OAuth « Application de bureau » sur console.cloud.google.com (API Gmail activée), télécharge-le en `credentials.json` à la racine.
4. **Microsoft** : enregistre une application sur entra.microsoft.com (client public, redirect `http://localhost`), mets son ID dans `MICROSOFT_CLIENT_ID`.
5. **E-mail de bienvenue** : renseigne le SMTP du compte `oramail.equipe@ebv.com` dans `.env` (l'adresse doit réellement exister et être autorisée à envoyer).
6. Lancer : `python main.py`

## Sécurité
Jetons OAuth dans le coffre du système (Windows Credential Manager / Keychain) via `keyring` ; aucun mot de passe stocké ; `.env` et `credentials.json` exclus de Git.

## Structure
`main.py` · `oramail/config.py` · `store.py` (SQLite, anti-doublons) · `providers.py` (Gmail, Graph, bienvenue) · `ui.py` · `assets/logo.jpeg` (logo original, inchangé)
