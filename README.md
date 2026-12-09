# Oramail

Oramail est une application de messagerie de bureau développée en Python avec PySide6.

## Fonctionnalités présentes dans le code

- Interface graphique Qt avec une barre latérale et une liste de messages.
- Gestion de plusieurs comptes, avec une limite configurée à 10.
- Préparation de l'authentification Google et Microsoft.
- Lecture, rédaction et transfert de messages selon les fonctions implémentées dans l'application.
- Stockage local des paramètres de comptes dans le dossier utilisateur `Oramail`.

## Prérequis

- Python 3.10 ou version ultérieure
- Windows, macOS ou Linux avec un environnement graphique compatible Qt

## Installation

Depuis la racine du dépôt :

```bash
python -m venv .venv
```

Sous Windows :

```powershell
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python oramail.py
```

Sous macOS ou Linux :

```bash
source .venv/bin/activate
pip install -r requirements.txt
python oramail.py
```

## Dépendances

Le code utilise notamment PySide6 et requests. Les dépendances exactes doivent être déclarées dans `requirements.txt`.

## Configuration des fournisseurs

L'authentification Google nécessite un fichier OAuth `credentials.json` configuré dans Google Cloud. Microsoft nécessite un identifiant d'application (Client ID) configuré dans Microsoft Entra.

Ne publie jamais de secret, jeton OAuth, mot de passe ou fichier de credentials dans ce dépôt. Utilise des variables d'environnement ou des fichiers locaux ignorés par Git.

## État du projet

Ce dépôt documente le code Python de bureau Oramail. Les connexions aux fournisseurs de messagerie nécessitent une configuration OAuth valide et des essais avec des comptes de test avant toute utilisation réelle.
