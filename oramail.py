
import sys
import os
import json
import base64
import re
import html
import requests

from datetime import datetime
from pathlib import Path
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import parseaddr

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QFont
from PySide6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout,
    QHBoxLayout, QLabel, QPushButton, QLineEdit,
    QListWidget, QListWidgetItem, QTextEdit, QFrame,
    QSplitter, QDialog, QFormLayout, QMessageBox,
    QComboBox, QMenu, QInputDialog
)

# ============================================================
# CONFIGURATION
# ============================================================

APP_NAME = "Oramail"

DOSSIER = Path.home() / "Oramail"
DOSSIER.mkdir(exist_ok=True)

FICHIER_COMPTES = DOSSIER / "comptes.json"

FICHIER_GOOGLE = Path("credentials.json")

MICROSOFT_CLIENT_ID = "REMPLACE_PAR_TON_CLIENT_ID_MICROSOFT"

MICROSOFT_AUTHORITY = "https://login.microsoftonline.com/common"

GOOGLE_SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/gmail.send"
]

MICROSOFT_SCOPES = [
    "User.Read",
    "Mail.ReadWrite",
    "Mail.Send",
    "offline_access"
]

MAX_COMPTES = 10


# ============================================================
# STYLE
# ============================================================

APP_STYLE = """
* {
    font-family: "Segoe UI";
}

QMainWindow, QWidget#root {
    background: #f5f7fb;
    color: #202938;
}

QFrame#sidebar {
    background: #17243a;
    border: none;
}

QLabel#brand {
    color: white;
    font-size: 23px;
    font-weight: 700;
    padding: 18px 16px 10px;
}

QLabel#brandSub {
    color: #aebbd0;
    padding: 0 18px 18px;
    font-size: 11px;
}

QPushButton#nav {
    color: #dce5f2;
    background: transparent;
    border: none;
    text-align: left;
    padding: 11px 16px;
    border-radius: 8px;
    font-size: 13px;
}

QPushButton#nav:hover {
    background: #263752;
}

QPushButton#nav:checked {
    background: #304765;
    color: white;
    font-weight: 600;
}

QPushButton#compose {
    color: #17243a;
    background: white;
    border: none;
    border-radius: 9px;
    padding: 12px 14px;
    font-weight: 700;
    text-align: left;
    margin: 4px 12px 18px;
}

QPushButton#compose:hover {
    background: #eaf0f8;
}

QFrame#readerPanel, QFrame#listPanel {
    background: white;
    border: 1px solid #e5eaf1;
    border-radius: 12px;
}

QLineEdit#search {
    background: white;
    border: 1px solid #dce3ed;
    border-radius: 9px;
    padding: 10px 14px;
    min-height: 20px;
    font-size: 13px;
}

QLabel#pageTitle {
    font-size: 22px;
    font-weight: 700;
    color: #17243a;
}

QLabel#muted {
    color: #758198;
    font-size: 12px;
}

QLabel#sectionTitle {
    font-size: 16px;
    font-weight: 700;
    color: #17243a;
}

QListWidget {
    border: none;
    outline: none;
    background: white;
}

QListWidget::item {
    padding: 13px 12px;
    border-bottom: 1px solid #edf0f5;
}

QListWidget::item:selected {
    background: #edf4ff;
    color: #17243a;
}

QPushButton#action {
    background: white;
    border: 1px solid #dce3ed;
    border-radius: 8px;
    padding: 8px 12px;
    color: #344258;
}

QPushButton#action:hover {
    background: #f2f6fb;
}

QPushButton#primary {
    background: #2864d8;
    color: white;
    border: none;
    border-radius: 8px;
    padding: 10px 16px;
    font-weight: 600;
}

QPushButton#primary:hover {
    background: #1e54bd;
}

QTextEdit {
    border: 1px solid #dce3ed;
    border-radius: 8px;
    padding: 8px;
}

QLineEdit, QComboBox {
    border: 1px solid #dce3ed;
    border-radius: 7px;
    padding: 8px;
}
"""


# ============================================================
# GESTION DES COMPTES
# ============================================================

def charger_comptes():
    if not FICHIER_COMPTES.exists():
        return []

    try:
        with open(FICHIER_COMPTES, "r", encoding="utf-8") as fichier:
            return json.load(fichier)
    except Exception:
        return []


def sauvegarder_comptes(comptes):
    with open(FICHIER_COMPTES, "w", encoding="utf-8") as fichier:
        json.dump(comptes, fichier, indent=4, ensure_ascii=False)


# ============================================================
# OUTILS TEXTE
# ============================================================

def nettoyer_texte(texte):
    texte = html.unescape(texte or "")
    texte = re.sub(r"<br\s*/?>", "\n", texte, flags=re.I)
    texte = re.sub(r"</p\s*>", "\n\n", texte, flags=re.I)
    texte = re.sub(r"<[^>]+>", "", texte)
    return texte.strip()


def decoder_base64(valeur):
    if not valeur:
        return ""

    try:
        return base64.urlsafe_b64decode(
            valeur + "=" * (-len(valeur) % 4)
        ).decode("utf-8", errors="replace")
    except Exception:
        return ""


def extraire_entete(headers, nom):
    for element in headers:
        if element.get("name", "").lower() == nom.lower():
            return element.get("value", "")
    return ""


def extraire_corps_google(payload):
    if payload.get("mimeType") == "text/plain":
        return decoder_base64(
            payload.get("body", {}).get("data", "")
        )

    parties = payload.get("parts", [])

    for partie in parties:
        resultat = extraire_corps_google(partie)
        if resultat:
            return resultat

    if payload.get("mimeType") == "text/html":
        return nettoyer_texte(
            decoder_base64(
                payload.get("body", {}).get("data", "")
            )
        )

    return ""


# ============================================================
# CONNEXION GOOGLE
# ============================================================

def connecter_google():
    try:
        from google_auth_oauthlib.flow import InstalledAppFlow

        if not FICHIER_GOOGLE.exists():
            raise FileNotFoundError(
                "Le fichier credentials.json est introuvable."
            )

        flow = InstalledAppFlow.from_client_secrets_file(
            str(FICHIER_GOOGLE),
            GOOGLE_SCOPES
        )

        credentials = flow.run_local_server(
            port=0,
            prompt="consent"
        )

        from googleapiclient.discovery import build

        service = build(
            "gmail",
            "v1",
            credentials=credentials
        )

        profil = service.users().getProfile(
            userId="me"
        ).execute()

        adresse = profil["emailAddress"]

        return {
            "provider": "Google",
            "email": adresse,
            "token": credentials.to_json()
        }

    except Exception as erreur:
        QMessageBox.critical(
            None,
            "Connexion Google impossible",
            str(erreur)
        )
        return None


# ============================================================
# CONNEXION MICROSOFT
# ============================================================

def connecter_microsoft():
    try:
        import msal

        if (
            not MICROSOFT_CLIENT_ID
            or MICROSOFT_CLIENT_ID.startswith("REMPLACE")
        ):
            raise ValueError(
                "Configure d'abord MICROSOFT_CLIENT_ID."
            )

        cache = msal.SerializableTokenCache()

        application = msal.PublicClientApplication(
            MICROSOFT_CLIENT_ID,
            authority=MICROSOFT_AUTHORITY,
            token_cache=cache
        )

        resultat = application.acquire_token_interactive(
            scopes=MICROSOFT_SCOPES
        )

        if "access_token" not in resultat:
            raise RuntimeError(
                resultat.get("error_description", "Connexion refusée.")
            )

        profil = requests.get(
            "https://graph.microsoft.com/v1.0/me",
            headers={
                "Authorization": "Bearer " + resultat["access_token"]
            },
            timeout=20
        )

        profil.raise_for_status()
        donnees = profil.json()

        adresse = (
            donnees.get("mail")
            or donnees.get("userPrincipalName")
        )

        return {
            "provider": "Microsoft",
            "email": adresse,
            "cache": cache.serialize()
        }

    except Exception as erreur:
        QMessageBox.critical(
            None,
            "Connexion Microsoft impossible",
            str(erreur)
        )
        return None


# ============================================================
# SERVICE DE MESSAGERIE
# ============================================================

class MailService:

    def __init__(self, compte):
        self.compte = compte
        self.provider = compte["provider"]

        if self.provider == "Google":
            self.initialiser_google()

        elif self.provider == "Microsoft":
            self.initialiser_microsoft()

    def initialiser_google(self):
        from google.oauth2.credentials import Credentials
        from google.auth.transport.requests import Request
        from googleapiclient.discovery import build

        credentials = Credentials.from_authorized_user_info(
            json.loads(self.compte["token"]),
            GOOGLE_SCOPES
        )

        if credentials.expired and credentials.refresh_token:
            credentials.refresh(Request())
            self.compte["token"] = credentials.to_json()

        self.service = build(
            "gmail",
            "v1",
            credentials=credentials
        )

    def initialiser_microsoft(self):
        import msal

        self.cache = msal.SerializableTokenCache()

        if self.compte.get("cache"):
            self.cache.deserialize(self.compte["cache"])

        self.application = msal.PublicClientApplication(
            MICROSOFT_CLIENT_ID,
            authority=MICROSOFT_AUTHORITY,
            token_cache=self.cache
        )

        comptes = self.application.get_accounts(
            username=self.compte["email"]
        )

        resultat = None

        if comptes:
            resultat = self.application.acquire_token_silent(
                MICROSOFT_SCOPES,
                account=comptes[0]
            )

        if not resultat or "access_token" not in resultat:
            raise RuntimeError(
                "La session Microsoft a expiré. "
                "Supprime puis reconnecte ce compte."
            )

        self.access_token = resultat["access_token"]
        self.compte["cache"] = self.cache.serialize()

    def headers_graph(self):
        return {
            "Authorization": "Bearer " + self.access_token,
            "Content-Type": "application/json"
        }

    # --------------------------------------------------------
    # RÉCUPÉRER LES MESSAGES
    # --------------------------------------------------------

    def recuperer_messages(self, dossier):
        if self.provider == "Google":
            return self.recuperer_google(dossier)

        return self.recuperer_microsoft(dossier)

    def recuperer_google(self, dossier):
        correspondance = {
            "Boîte de réception": "INBOX",
            "Messages suivis": "STARRED",
            "Brouillons": "DRAFT",
            "Messages envoyés": "SENT",
            "Corbeille": "TRASH"
        }

        if dossier == "Archives":
            requete = "-in:inbox -in:sent -in:trash -in:drafts"
            resultat = self.service.users().messages().list(
                userId="me",
                q=requete,
                maxResults=50
            ).execute()
        else:
            label = correspondance[dossier]

            resultat = self.service.users().messages().list(
                userId="me",
                labelIds=[label],
                maxResults=50
            ).execute()

        messages = []

        for element in resultat.get("messages", []):
            detail = self.service.users().messages().get(
                userId="me",
                id=element["id"],
                format="full"
            ).execute()

            payload = detail.get("payload", {})
            headers = payload.get("headers", [])

            expediteur = extraire_entete(headers, "From")
            nom, adresse = parseaddr(expediteur)

            sujet = extraire_entete(headers, "Subject")
            date = extraire_entete(headers, "Date")

            corps = extraire_corps_google(payload)

            labels = detail.get("labelIds", [])

            messages.append({
                "id": detail["id"],
                "sender": nom or adresse or "Expéditeur inconnu",
                "email": adresse,
                "subject": sujet or "(Sans objet)",
                "preview": detail.get("snippet", ""),
                "body": corps,
                "time": date,
                "unread": "UNREAD" in labels,
                "star": "STARRED" in labels,
                "deleted": "TRASH" in labels,
                "folder": dossier
            })

        return messages

    def recuperer_microsoft(self, dossier):
        correspondance = {
            "Boîte de réception": "inbox",
            "Messages suivis": "inbox",
            "Brouillons": "drafts",
            "Messages envoyés": "sentitems",
            "Archives": "archive",
            "Corbeille": "deleteditems"
        }

        nom_dossier = correspondance[dossier]

        url = (
            "https://graph.microsoft.com/v1.0/me/mailFolders/"
            + nom_dossier
            + "/messages"
        )

        params = {
            "$top": 50,
            "$orderby": "receivedDateTime desc",
            "$select": (
                "id,subject,from,body,bodyPreview,"
                "receivedDateTime,isRead,flag"
            )
        }

        resultat = requests.get(
            url,
            headers=self.headers_graph(),
            params=params,
            timeout=25
        )

        resultat.raise_for_status()

        messages = []

        for element in resultat.json().get("value", []):
            expediteur = (
                element.get("from", {})
                .get("emailAddress", {})
            )

            adresse = expediteur.get("address", "")
            nom = expediteur.get("name", "")

            contenu = element.get("body", {}).get("content", "")

            corps = nettoyer_texte(contenu)

            est_suivi = (
                element.get("flag", {}).get("flagStatus")
                == "flagged"
            )

            if dossier == "Messages suivis" and not est_suivi:
                continue

            messages.append({
                "id": element["id"],
                "sender": nom or adresse,
                "email": adresse,
                "subject": element.get("subject") or "(Sans objet)",
                "preview": element.get("bodyPreview", ""),
                "body": corps,
                "time": element.get("receivedDateTime", ""),
                "unread": not element.get("isRead", True),
                "star": est_suivi,
                "deleted": False,
                "folder": dossier
            })

        return messages

    # --------------------------------------------------------
    # ENVOYER UN MESSAGE
    # --------------------------------------------------------

    def envoyer(self, destinataire, sujet, corps):
        if self.provider == "Google":
            message = MIMEText(corps, "plain", "utf-8")
            message["to"] = destinataire
            message["subject"] = sujet

            brut = base64.urlsafe_b64encode(
                message.as_bytes()
            ).decode()

            self.service.users().messages().send(
                userId="me",
                body={"raw": brut}
            ).execute()

        else:
            url = "https://graph.microsoft.com/v1.0/me/sendMail"

            donnees = {
                "message": {
                    "subject": sujet,
                    "body": {
                        "contentType": "Text",
                        "content": corps
                    },
                    "toRecipients": [
                        {
                            "emailAddress": {
                                "address": destinataire
                            }
                        }
                    ]
                },
                "saveToSentItems": True
            }

            resultat = requests.post(
                url,
                headers=self.headers_graph(),
                json=donnees,
                timeout=25
            )

            resultat.raise_for_status()

    # --------------------------------------------------------
    # ACTIONS SUR LES MESSAGES
    # --------------------------------------------------------

    def modifier_message(self, identifiant, action, valeur=None):
        if self.provider == "Google":
            if action == "read":
                ajouter = ["UNREAD"] if valeur else []
                retirer = [] if valeur else ["UNREAD"]

            elif action == "star":
                ajouter = ["STARRED"] if valeur else []
                retirer = [] if valeur else ["STARRED"]

            elif action == "archive":
                ajouter = []
                retirer = ["INBOX"]

            elif action == "delete":
                ajouter = ["TRASH"]
                retirer = ["INBOX"]

            else:
                return

            self.service.users().messages().modify(
                userId="me",
                id=identifiant,
                body={
                    "addLabelIds": ajouter,
                    "removeLabelIds": retirer
                }
            ).execute()

        else:
            url = (
                "https://graph.microsoft.com/v1.0/me/messages/"
                + identifiant
            )

            if action == "read":
                donnees = {"isRead": bool(valeur)}

            elif action == "star":
                donnees = {
                    "flag": {
                        "flagStatus": (
                            "flagged" if valeur else "notFlagged"
                        )
                    }
                }

            elif action == "archive":
                requests.post(
                    url + "/move",
                    headers=self.headers_graph(),
                    json={"destinationId": "archive"},
                    timeout=20
                ).raise_for_status()
                return

            elif action == "delete":
                requests.delete(
                    url,
                    headers=self.headers_graph(),
                    timeout=20
                ).raise_for_status()
                return

            else:
                return

            requests.patch(
                url,
                headers=self.headers_graph(),
                json=donnees,
                timeout=20
            ).raise_for_status()


# ============================================================
# FENÊTRE DE CONNEXION
# ============================================================

class LoginDialog(QDialog):

    def __init__(self, parent=None):
        super().__init__(parent)

        self.setWindowTitle("Ajouter un compte — Oramail")
        self.resize(430, 220)

        layout = QVBoxLayout(self)

        titre = QLabel("Connecter une adresse mail")
        titre.setStyleSheet(
            "font-size:21px;font-weight:700;color:#17243a;"
        )

        layout.addWidget(titre)

        explication = QLabel(
            "Choisis ton fournisseur pour ouvrir une connexion sécurisée."
        )
        explication.setWordWrap(True)
        layout.addWidget(explication)

        self.provider = QComboBox()
        self.provider.addItems(["Google / Gmail", "Microsoft / Outlook"])

        layout.addWidget(self.provider)

        boutons = QHBoxLayout()

        annuler = QPushButton("Annuler")
        annuler.clicked.connect(self.reject)

        confirmer = QPushButton("Continuer")
        confirmer.setObjectName("primary")
        confirmer.clicked.connect(self.accept)

        boutons.addStretch()
        boutons.addWidget(annuler)
        boutons.addWidget(confirmer)

        layout.addLayout(boutons)


# ============================================================
# FENÊTRE DE RÉDACTION
# ============================================================

class ComposeDialog(QDialog):

    def __init__(self, compte, service, parent=None):
        super().__init__(parent)

        self.compte = compte
        self.service = service

        self.setWindowTitle("Nouveau message — Oramail")
        self.resize(650, 520)

        layout = QVBoxLayout(self)

        titre = QLabel("Nouveau message")
        titre.setStyleSheet(
            "font-size:20px;font-weight:700;color:#17243a;"
        )
        layout.addWidget(titre)

        form = QFormLayout()

        self.to_field = QLineEdit()
        self.subject_field = QLineEdit()

        form.addRow("À :", self.to_field)
        form.addRow("Objet :", self.subject_field)

        layout.addLayout(form)

        self.body_field = QTextEdit()
        self.body_field.setPlaceholderText("Écris ton message…")

        layout.addWidget(self.body_field, 1)

        boutons = QHBoxLayout()
        boutons.addStretch()

        fermer = QPushButton("Fermer")
        fermer.setObjectName("action")
        fermer.clicked.connect(self.reject)

        envoyer = QPushButton("Envoyer")
        envoyer.setObjectName("primary")
        envoyer.clicked.connect(self.envoyer_message)

        boutons.addWidget(fermer)
        boutons.addWidget(envoyer)

        layout.addLayout(boutons)

    def envoyer_message(self):
        destinataire = self.to_field.text().strip()
        sujet = self.subject_field.text().strip()
        corps = self.body_field.toPlainText()

        if not destinataire or "@" not in destinataire:
            QMessageBox.warning(
                self,
                "Adresse incorrecte",
                "Entre une adresse mail valide."
            )
            return

        try:
            self.service.envoyer(
                destinataire,
                sujet,
                corps
            )

            QMessageBox.information(
                self,
                "Oramail",
                "Message envoyé avec succès."
            )

            self.accept()

        except Exception as erreur:
            QMessageBox.critical(
                self,
                "Erreur d'envoi",
                str(erreur)
            )


# ============================================================
# FENÊTRE PRINCIPALE
# ============================================================

class OramailWindow(QMainWindow):

    DOSSIERS = [
        ("Boîte de réception", "✉"),
        ("Messages suivis", "☆"),
        ("Brouillons", "▤"),
        ("Messages envoyés", "➤"),
        ("Archives", "▣"),
        ("Corbeille", "⌫")
    ]

    def __init__(self):
        super().__init__()

        self.setWindowTitle("Oramail")
        self.resize(1380, 850)
        self.setMinimumSize(980, 650)

        self.comptes = charger_comptes()
        self.compte_actif = None
        self.service = None

        self.emails = []
        self.visible_indices = []
        self.current_email_index = None
        self.current_folder = "Boîte de réception"

        self.build_ui()

        if not self.comptes:
            self.ajouter_compte()
        else:
            self.choisir_compte(0)

        # Actualisation automatique
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.actualiser)
        self.timer.start(60000)

    # --------------------------------------------------------
    # INTERFACE
    # --------------------------------------------------------

    def build_ui(self):
        root = QWidget()
        root.setObjectName("root")
        self.setCentralWidget(root)

        outer = QHBoxLayout(root)
        outer.setContentsMargins(12, 12, 12, 12)
        outer.setSpacing(12)

        sidebar = QFrame()
        sidebar.setObjectName("sidebar")
        sidebar.setFixedWidth(235)

        side = QVBoxLayout(sidebar)
        side.setContentsMargins(8, 8, 8, 12)
        side.setSpacing(5)

        brand = QLabel("Oramail")
        brand.setObjectName("brand")
        side.addWidget(brand)

        sub = QLabel("VOTRE MESSAGERIE")
        sub.setObjectName("brandSub")
        side.addWidget(sub)

        compose = QPushButton("＋   Nouveau message")
        compose.setObjectName("compose")
        compose.clicked.connect(self.open_compose)
        side.addWidget(compose)

        self.nav_buttons = {}

        for nom, icone in self.DOSSIERS:
            bouton = QPushButton(f"{icone}   {nom}")
            bouton.setObjectName("nav")
            bouton.setCheckable(True)
            bouton.clicked.connect(
                lambda checked=False, n=nom: self.change_folder(n)
            )

            self.nav_buttons[nom] = bouton
            side.addWidget(bouton)

        side.addStretch()

        self.account_button = QPushButton("●  Ajouter un compte")
        self.account_button.setStyleSheet(
            "color:#dce5f2;background:transparent;"
            "border:none;text-align:left;padding:12px;"
        )
        self.account_button.clicked.connect(
            self.ouvrir_menu_comptes
        )

        side.addWidget(self.account_button)

        outer.addWidget(sidebar)

        content = QVBoxLayout()
        content.setSpacing(12)

        top = QHBoxLayout()
        heading_box = QVBoxLayout()

        self.page_title = QLabel("Boîte de réception")
        self.page_title.setObjectName("pageTitle")

        self.page_subtitle = QLabel(
            "Vos messages, au même endroit."
        )
        self.page_subtitle.setObjectName("muted")

        heading_box.addWidget(self.page_title)
        heading_box.addWidget(self.page_subtitle)

        top.addLayout(heading_box)
        top.addStretch()

        self.search = QLineEdit()
        self.search.setObjectName("search")
        self.search.setPlaceholderText(
            "⌕   Rechercher un message, un contact…"
        )
        self.search.setFixedWidth(340)
        self.search.textChanged.connect(self.refresh_list)

        top.addWidget(self.search)

        actualiser = QPushButton("↻")
        actualiser.setObjectName("action")
        actualiser.setToolTip("Actualiser la boîte de réception")
        actualiser.clicked.connect(self.actualiser)
        top.addWidget(actualiser)

        content.addLayout(top)

        splitter = QSplitter(Qt.Horizontal)

        list_panel = QFrame()
        list_panel.setObjectName("listPanel")

        list_layout = QVBoxLayout(list_panel)
        list_layout.setContentsMargins(12, 12, 12, 12)

        list_header = QHBoxLayout()

        label = QLabel("Messages")
        label.setObjectName("sectionTitle")

        self.message_count = QLabel("")
        self.message_count.setObjectName("muted")

        list_header.addWidget(label)
        list_header.addStretch()
        list_header.addWidget(self.message_count)

        list_layout.addLayout(list_header)

        self.email_list = QListWidget()
        self.email_list.currentRowChanged.connect(self.show_email)

        list_layout.addWidget(self.email_list)

        splitter.addWidget(list_panel)

        reader = QFrame()
        reader.setObjectName("readerPanel")

        reader_layout = QVBoxLayout(reader)
        reader_layout.setContentsMargins(22, 20, 22, 20)

        toolbar = QHBoxLayout()

        self.star_button = QPushButton("☆ Suivre")
        self.star_button.setObjectName("action")
        self.star_button.clicked.connect(self.toggle_star)

        self.mark_button = QPushButton("Marquer comme lu")
        self.mark_button.setObjectName("action")
        self.mark_button.clicked.connect(self.toggle_unread)

        archive_button = QPushButton("Archiver")
        archive_button.setObjectName("action")
        archive_button.clicked.connect(self.archive_email)

        delete_button = QPushButton("Supprimer")
        delete_button.setObjectName("action")
        delete_button.clicked.connect(self.delete_email)

        toolbar.addWidget(self.star_button)
        toolbar.addWidget(self.mark_button)
        toolbar.addWidget(archive_button)
        toolbar.addWidget(delete_button)
        toolbar.addStretch()

        reader_layout.addLayout(toolbar)

        self.subject = QLabel("Sélectionne un message")
        self.subject.setWordWrap(True)
        self.subject.setStyleSheet(
            "font-size:22px;font-weight:700;"
            "color:#17243a;padding:20px 0 12px;"
        )

        reader_layout.addWidget(self.subject)

        self.sender = QLabel("")
        self.sender.setStyleSheet(
            "font-weight:600;color:#344258;"
        )
        reader_layout.addWidget(self.sender)

        self.sender_address = QLabel("")
        self.sender_address.setObjectName("muted")
        reader_layout.addWidget(self.sender_address)

        self.date_label = QLabel("")
        self.date_label.setObjectName("muted")
        reader_layout.addWidget(self.date_label)

        self.body = QTextEdit()
        self.body.setReadOnly(True)
        self.body.setPlaceholderText(
            "Le contenu du message apparaîtra ici."
        )
        self.body.setStyleSheet(
            "border:none;background:white;font-size:14px;"
        )

        reader_layout.addWidget(self.body, 1)

        bottom = QHBoxLayout()

        reply = QPushButton("↶  Répondre")
        reply.setObjectName("action")
        reply.clicked.connect(self.reply_to_email)

        forward = QPushButton("Transférer")
        forward.setObjectName("action")
        forward.clicked.connect(self.forward_email)

        bottom.addWidget(reply)
        bottom.addWidget(forward)
        bottom.addStretch()

        reader_layout.addLayout(bottom)

        splitter.addWidget(reader)
        splitter.setSizes([390, 700])

        content.addWidget(splitter, 1)
        outer.addLayout(content, 1)

        self.nav_buttons[self.current_folder].setChecked(True)

    # --------------------------------------------------------
    # COMPTES
    # --------------------------------------------------------

    def ajouter_compte(self):
        if len(self.comptes) >= MAX_COMPTES:
            QMessageBox.warning(
                self,
                "Limite atteinte",
                "Oramail accepte au maximum 10 comptes."
            )
            return

        dialogue = LoginDialog(self)

        if dialogue.exec() != QDialog.Accepted:
            return

        if dialogue.provider.currentIndex() == 0:
            compte = connecter_google()
        else:
            compte = connecter_microsoft()

        if not compte:
            return

        if any(
            c["email"].lower() == compte["email"].lower()
            for c in self.comptes
        ):
            QMessageBox.information(
                self,
                "Compte déjà ajouté",
                "Cette adresse est déjà enregistrée dans Oramail."
            )
            return

        confirmation = QMessageBox.question(
            self,
            "Confirmer l'adresse",
            "Est-ce bien cette adresse mail ?\n\n"
            + compte["email"],
            QMessageBox.Yes | QMessageBox.No
        )

        if confirmation != QMessageBox.Yes:
            return

        self.comptes.append(compte)
        sauvegarder_comptes(self.comptes)

        self.choisir_compte(len(self.comptes) - 1)

    def choisir_compte(self, index):
        if index < 0 or index >= len(self.comptes):
            return

        self.compte_actif = self.comptes[index]

        try:
            self.service = MailService(self.compte_actif)

            sauvegarder_comptes(self.comptes)

            self.account_button.setText(
                "●  " + self.compte_actif["email"]
            )

            self.actualiser()

        except Exception as erreur:
            QMessageBox.critical(
                self,
                "Connexion impossible",
                str(erreur)
            )

            self.service = None

    def ouvrir_menu_comptes(self):
        menu = QMenu(self)

        for index, compte in enumerate(self.comptes):
            action = menu.addAction(compte["email"])
            action.triggered.connect(
                lambda checked=False, i=index: self.choisir_compte(i)
            )

        menu.addSeparator()

        ajouter = menu.addAction("＋ Ajouter une adresse mail")
        ajouter.triggered.connect(self.ajouter_compte)

        menu.addSeparator()

        changer = menu.addAction("Changer de compte")
        changer.triggered.connect(self.choisir_compte_dialogue)

        menu.exec(
            self.account_button.mapToGlobal(
                self.account_button.rect().topLeft()
            )
        )

    def choisir_compte_dialogue(self):
        adresses = [c["email"] for c in self.comptes]

        if not adresses:
            self.ajouter_compte()
            return

        adresse, ok = QInputDialog.getItem(
            self,
            "Changer de compte",
            "Sélectionne une adresse :",
            adresses,
            0,
            False
        )

        if ok:
            for index, compte in enumerate(self.comptes):
                if compte["email"] == adresse:
                    self.choisir_compte(index)
                    break

    # --------------------------------------------------------
    # DOSSIERS ET MESSAGES
    # --------------------------------------------------------

    def change_folder(self, folder):
        self.current_folder = folder

        for nom, bouton in self.nav_buttons.items():
            bouton.setChecked(nom == folder)

        self.page_title.setText(folder)
        self.refresh_list()

        self.actualiser()

    def actualiser(self):
        if not self.service:
            return

        try:
            self.emails = self.service.recuperer_messages(
                self.current_folder
            )

            sauvegarder_comptes(self.comptes)

            self.refresh_list()

            self.page_subtitle.setText(
                "Compte : " + self.compte_actif["email"]
            )

        except Exception as erreur:
            self.page_subtitle.setText(
                "Erreur de synchronisation : " + str(erreur)
            )

    def visible_emails(self):
        query = self.search.text().strip().lower()
        resultat = []

        for index, mail in enumerate(self.emails):
            if query:
                recherche = " ".join([
                    mail["sender"],
                    mail["email"],
                    mail["subject"],
                    mail["preview"],
                    mail["body"]
                ]).lower()

                if query not in recherche:
                    continue

            resultat.append(index)

        return resultat

    def refresh_list(self):
        self.email_list.blockSignals(True)
        self.email_list.clear()

        self.visible_indices = self.visible_emails()

        for index in self.visible_indices:
            mail = self.emails[index]

            marqueur = "● " if mail["unread"] else ""
            etoile = " ★" if mail["star"] else ""

            texte = (
                f"O   {marqueur}{mail['sender']}{etoile}\n"
                f"     {mail['subject']}\n"
                f"     {mail['preview']}\n"
                f"     {mail['time']}"
            )

            item = QListWidgetItem(texte)

            if mail["unread"]:
                item.setFont(
                    QFont("Segoe UI", 10, QFont.Bold)
                )

            self.email_list.addItem(item)

        self.message_count.setText(
            f"{len(self.visible_indices)} message(s)"
        )

        self.email_list.blockSignals(False)

        if self.visible_indices:
            self.email_list.setCurrentRow(0)
        else:
            self.current_email_index = None
            self.subject.setText("Aucun message")
            self.sender.setText("")
            self.sender_address.setText("")
            self.date_label.setText("")
            self.body.clear()

    def show_email(self, row):
        if row < 0 or row >= len(self.visible_indices):
            return

        index = self.visible_indices[row]
        self.current_email_index = index

        mail = self.emails[index]

        self.subject.setText(mail["subject"])
        self.sender.setText(mail["sender"])
        self.sender_address.setText(mail["email"])
        self.date_label.setText(mail["time"])
        self.body.setPlainText(mail["body"])

        self.star_button.setText(
            "★ Suivi" if mail["star"] else "☆ Suivre"
        )

        self.mark_button.setText(
            "Marquer comme non lu"
            if not mail["unread"]
            else "Marquer comme lu"
        )

        # Ouverture : marquer comme lu
        if mail["unread"]:
            try:
                self.service.modifier_message(
                    mail["id"],
                    "read",
                    False
                )
                mail["unread"] = False
                self.mark_button.setText("Marquer comme non lu")
                self.refresh_list_keep_selection(row)
            except Exception:
                pass

    def refresh_list_keep_selection(self, row):
        self.email_list.blockSignals(True)
        self.email_list.clear()

        for index in self.visible_indices:
            mail = self.emails[index]

            marqueur = "● " if mail["unread"] else ""
            etoile = " ★" if mail["star"] else ""

            texte = (
                f"O   {marqueur}{mail['sender']}{etoile}\n"
                f"     {mail['subject']}\n"
                f"     {mail['preview']}\n"
                f"     {mail['time']}"
            )

            self.email_list.addItem(QListWidgetItem(texte))

        if self.email_list.count():
            self.email_list.setCurrentRow(
                min(row, self.email_list.count() - 1)
            )

        self.email_list.blockSignals(False)

    # --------------------------------------------------------
    # ACTIONS
    # --------------------------------------------------------

    def toggle_star(self):
        if self.current_email_index is None:
            return

        mail = self.emails[self.current_email_index]
        nouvelle_valeur = not mail["star"]

        try:
            self.service.modifier_message(
                mail["id"],
                "star",
                nouvelle_valeur
            )

            mail["star"] = nouvelle_valeur
            self.star_button.setText(
                "★ Suivi" if nouvelle_valeur else "☆ Suivre"
            )

            self.refresh_list_keep_selection(
                self.email_list.currentRow()
            )

        except Exception as erreur:
            QMessageBox.warning(self, "Erreur", str(erreur))

    def toggle_unread(self):
        if self.current_email_index is None:
            return

        mail = self.emails[self.current_email_index]
        nouvelle_valeur = not mail["unread"]

        try:
            self.service.modifier_message(
                mail["id"],
                "read",
                nouvelle_valeur
            )

            mail["unread"] = nouvelle_valeur

            self.mark_button.setText(
                "Marquer comme non lu"
                if not nouvelle_valeur
                else "Marquer comme lu"
            )

            self.refresh_list_keep_selection(
                self.email_list.currentRow()
            )

        except Exception as erreur:
            QMessageBox.warning(self, "Erreur", str(erreur))

    def archive_email(self):
        self.action_message("archive")

    def delete_email(self):
        self.action_message("delete")

    def action_message(self, action):
        if self.current_email_index is None:
            return

        mail = self.emails[self.current_email_index]

        try:
            self.service.modifier_message(
                mail["id"],
                action
            )

            self.actualiser()

        except Exception as erreur:
            QMessageBox.warning(self, "Erreur", str(erreur))

    # --------------------------------------------------------
    # RÉDACTION
    # --------------------------------------------------------

    def open_compose(self):
        if not self.service:
            QMessageBox.warning(
                self,
                "Aucun compte",
                "Connecte d'abord une adresse mail."
            )
            return

        dialogue = ComposeDialog(
            self.compte_actif,
            self.service,
            self
        )

        dialogue.exec()

        self.actualiser()

    def reply_to_email(self):
        if self.current_email_index is None:
            return

        mail = self.emails[self.current_email_index]

        dialogue = ComposeDialog(
            self.compte_actif,
            self.service,
            self
        )

        dialogue.to_field.setText(mail["email"])

        sujet = mail["subject"]
        if not sujet.lower().startswith("re:"):
            sujet = "Re: " + sujet

        dialogue.subject_field.setText(sujet)

        dialogue.body_field.setPlainText(
            "\n\n---------- Message d'origine ----------\n"
            + mail["body"]
        )

        dialogue.exec()
        self.actualiser()

    def forward_email(self):
        if self.current_email_index is None:
            return

        mail = self.emails[self.current_email_index]

        dialogue = ComposeDialog(
            self.compte_actif,
            self.service,
            self
        )

        sujet = mail["subject"]
        if not sujet.lower().startswith("tr:"):
            sujet = "Tr: " + sujet

        dialogue.subject_field.setText(sujet)

        dialogue.body_field.setPlainText(
            "\n\n---------- Message transféré ----------\n"
            + mail["body"]
        )

        dialogue.exec()
        self.actualiser()


# ============================================================
# DÉMARRAGE
# ============================================================

def main():
    app = QApplication(sys.argv)

    app.setApplicationName(APP_NAME)
    app.setStyle("Fusion")
    app.setStyleSheet(APP_STYLE)

    window = OramailWindow()
    window.show()

    sys.exit(app.exec())


if __name__ == "__main__":
    main()
