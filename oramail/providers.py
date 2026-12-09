import json, base64, html, re, requests, keyring
from email.mime.text import MIMEText
from email.utils import parseaddr, parsedate_to_datetime
from . import config as C

def txt(h):
    h = re.sub(r"<(script|style).*?</\1>", "", h or "", flags=re.S | re.I)
    h = re.sub(r"<br\s*/?>|</p>", "\n", h, flags=re.I)
    return html.unescape(re.sub(r"<[^>]+>", "", h)).strip()
def b64(s):
    try: return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4)).decode("utf-8", "replace")
    except Exception: return ""
def secret_get(email): return keyring.get_password("oramail", email)
def secret_set(email, v): keyring.set_password("oramail", email, v)
def secret_del(email):
    try: keyring.delete_password("oramail", email)
    except Exception: pass

# ---------- connexion (authentification réelle OAuth2) ----------
def connect_google():
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build
    cred = InstalledAppFlow.from_client_secrets_file(C.GOOGLE_SECRETS, C.GOOGLE_SCOPES).run_local_server(port=0)
    email = build("gmail", "v1", credentials=cred).users().getProfile(userId="me").execute()["emailAddress"]
    secret_set(email, cred.to_json()); return {"provider": "Google", "email": email}
def connect_microsoft():
    import msal
    cache = msal.SerializableTokenCache()
    app = msal.PublicClientApplication(C.MS_CLIENT, authority="https://login.microsoftonline.com/common", token_cache=cache)
    r = app.acquire_token_interactive(C.MS_SCOPES)
    if "access_token" not in r: raise RuntimeError(r.get("error_description", "Connexion refusée"))
    me = requests.get("https://graph.microsoft.com/v1.0/me", headers={"Authorization": "Bearer " + r["access_token"]}, timeout=20).json()
    email = me.get("mail") or me["userPrincipalName"]
    secret_set(email, cache.serialize()); return {"provider": "Microsoft", "email": email}

# ---------- Gmail ----------
class Gmail:
    def __init__(self, acc):
        from google.oauth2.credentials import Credentials
        from google.auth.transport.requests import Request
        from googleapiclient.discovery import build
        self.acc = acc["email"]
        cr = Credentials.from_authorized_user_info(json.loads(secret_get(self.acc)), C.GOOGLE_SCOPES)
        if cr.expired and cr.refresh_token:
            cr.refresh(Request()); secret_set(self.acc, cr.to_json())
        self.s = build("gmail", "v1", credentials=cr, cache_discovery=False).users()
    @staticmethod
    def _body(p):
        if p.get("mimeType") == "text/plain" and p.get("body", {}).get("data"): return b64(p["body"]["data"])
        for x in p.get("parts", []):
            r = Gmail._body(x)
            if r: return r
        return txt(b64(p.get("body", {}).get("data", ""))) if p.get("mimeType") == "text/html" else ""
    @staticmethod
    def _files(p):
        out = [p["filename"]] if p.get("filename") else []
        for x in p.get("parts", []): out += Gmail._files(x)
        return out
    def sync(self, store, progress=lambda n: None):
        known, token, n = store.known(self.acc), None, 0
        while True:
            r = self.s.messages().list(userId="me", maxResults=100, pageToken=token, includeSpamTrash=True).execute()
            for ref in r.get("messages", []):
                if ref["id"] in known: continue
                d = self.s.messages().get(userId="me", id=ref["id"], format="full").execute()
                H = {h["name"].lower(): h["value"] for h in d["payload"].get("headers", [])}
                nom, adr = parseaddr(H.get("from", "")); L = d.get("labelIds", [])
                try: ts = parsedate_to_datetime(H["date"]).isoformat()
                except Exception: ts = ""
                f = ("Corbeille" if "TRASH" in L else "Brouillons" if "DRAFT" in L else
                     "Messages envoyés" if "SENT" in L else "Boîte de réception" if "INBOX" in L else "Archives")
                store.add(self.acc, dict(id=d["id"], folder=f, sender=nom or adr, addr=adr,
                    subject=H.get("subject") or "(Sans objet)", preview=d.get("snippet", ""),
                    body=self._body(d["payload"]), ts=ts, unread="UNREAD" in L, star="STARRED" in L,
                    thread=d.get("threadId", ""), attachments=", ".join(self._files(d["payload"]))))
                n += 1
                if n % 25 == 0: store.commit(); progress(n)
            token = r.get("nextPageToken")
            if not token: break
        store.commit(); return n
    def send(self, to, subject, body):
        m = MIMEText(body, "plain", "utf-8"); m["to"] = to; m["subject"] = subject
        self.s.messages().send(userId="me", body={"raw": base64.urlsafe_b64encode(m.as_bytes()).decode()}).execute()
    def act(self, id_, action, v=None):
        add, rem = {"read": ([], ["UNREAD"]) if not v else (["UNREAD"], []), "star": (["STARRED"], []) if v else ([], ["STARRED"]),
                    "archive": ([], ["INBOX"]), "delete": (["TRASH"], ["INBOX"])}[action]
        self.s.messages().modify(userId="me", id=id_, body={"addLabelIds": add, "removeLabelIds": rem}).execute()

# ---------- Microsoft Graph ----------
G = "https://graph.microsoft.com/v1.0"
class Graph:
    FOLD = {"inbox": "Boîte de réception", "drafts": "Brouillons", "sentitems": "Messages envoyés",
            "archive": "Archives", "deleteditems": "Corbeille"}
    def __init__(self, acc):
        import msal
        self.acc = acc["email"]; cache = msal.SerializableTokenCache(); cache.deserialize(secret_get(self.acc))
        app = msal.PublicClientApplication(C.MS_CLIENT, authority="https://login.microsoftonline.com/common", token_cache=cache)
        a = app.get_accounts(username=self.acc)
        r = app.acquire_token_silent(C.MS_SCOPES, account=a[0]) if a else None
        if not r or "access_token" not in r: raise RuntimeError("Session expirée : retire puis reconnecte ce compte.")
        secret_set(self.acc, cache.serialize()); self.h = {"Authorization": "Bearer " + r["access_token"]}
    def sync(self, store, progress=lambda n: None):
        known, n = store.known(self.acc), 0
        for wk, nom in self.FOLD.items():
            url = f"{G}/me/mailFolders/{wk}/messages"
            params = {"$top": 100, "$select": "id,subject,from,body,bodyPreview,receivedDateTime,isRead,flag,hasAttachments,conversationId"}
            while url:
                r = requests.get(url, headers=self.h, params=params, timeout=30); r.raise_for_status(); j = r.json()
                for e in j.get("value", []):
                    if e["id"] in known: continue
                    f = e.get("from", {}).get("emailAddress", {})
                    store.add(self.acc, dict(id=e["id"], folder=nom, sender=f.get("name") or f.get("address", ""),
                        addr=f.get("address", ""), subject=e.get("subject") or "(Sans objet)", preview=e.get("bodyPreview", ""),
                        body=txt(e.get("body", {}).get("content", "")), ts=e.get("receivedDateTime", ""),
                        unread=not e.get("isRead", True), star=e.get("flag", {}).get("flagStatus") == "flagged",
                        thread=e.get("conversationId", ""), attachments="(pièces jointes)" if e.get("hasAttachments") else ""))
                    n += 1
                store.commit(); progress(n); url, params = j.get("@odata.nextLink"), None
        return n
    def send(self, to, subject, body):
        requests.post(f"{G}/me/sendMail", headers=self.h, timeout=30, json={"message": {"subject": subject,
            "body": {"contentType": "Text", "content": body}, "toRecipients": [{"emailAddress": {"address": to}}]},
            "saveToSentItems": True}).raise_for_status()
    def act(self, id_, action, v=None):
        u = f"{G}/me/messages/{id_}"
        if action == "archive": requests.post(u + "/move", headers=self.h, json={"destinationId": "archive"}, timeout=20).raise_for_status()
        elif action == "delete": requests.post(u + "/move", headers=self.h, json={"destinationId": "deleteditems"}, timeout=20).raise_for_status()
        else:
            d = {"isRead": not v} if action == "read" else {"flag": {"flagStatus": "flagged" if v else "notFlagged"}}
            requests.patch(u, headers=self.h, json=d, timeout=20).raise_for_status()
def service(acc): return (Gmail if acc["provider"] == "Google" else Graph)(acc)

# ---------- e-mail de bienvenue (vrai envoi SMTP, une seule fois) ----------
WELCOME = """Bonjour,

Bienvenue dans Oramail !

Toute l'équipe Oramail est heureuse de vous accueillir dans votre nouvel espace de messagerie.

Vous pourrez utiliser Oramail pour envoyer et recevoir vos e-mails, gérer vos pièces jointes et organiser vos conversations simplement.

Merci de faire confiance à Oramail.

À bientôt,

L'équipe Oramail
"""
def send_welcome(to):
    import os, smtplib, ssl
    host, user, pw = os.getenv("WELCOME_SMTP_HOST"), os.getenv("WELCOME_SMTP_USER", "oramail.equipe@ebv.com"), os.getenv("WELCOME_SMTP_PASSWORD")
    if not (host and pw): raise RuntimeError("SMTP de bienvenue non configuré (.env)")
    m = MIMEText(WELCOME, "plain", "utf-8"); m["From"] = "Équipe Oramail <oramail.equipe@ebv.com>"
    m["To"] = to; m["Subject"] = "Bienvenue sur Oramail !"
    with smtplib.SMTP(host, int(os.getenv("WELCOME_SMTP_PORT", 587)), timeout=30) as s:
        s.starttls(context=ssl.create_default_context()); s.login(user, pw); s.send_message(m)
