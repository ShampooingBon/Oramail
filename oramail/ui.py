from PySide6.QtCore import Qt, QTimer, QThread, Signal, QByteArray
from PySide6.QtGui import QPixmap, QIcon, QPainter, QColor, QLinearGradient
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import *
from . import config as C, providers as P
from .store import Store

# Icônes SVG : dégradé bleu + reflet blanc (style du logo)
PATHS = {
 "Boîte de réception": "M3 13l3-8h12l3 8v6H3z M3 13h5l1 3h6l1-3h5",
 "Messages suivis": "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
 "Brouillons": "M4 20h4L19 9l-4-4L4 16z M14 6l4 4",
 "Messages envoyés": "M3 11L21 3l-8 18-2-7z M11 14l10-11",
 "Archives": "M3 4h18v4H3z M5 8v12h14V8 M10 12h4",
 "Corbeille": "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
}
def icon(name, size=22, light="#9fc0ff", dark="#2864d8"):
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></linearGradient></defs>
    <path d="{PATHS[name]}" fill="url(#g)" fill-opacity=".35" stroke="url(#g)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="{PATHS[name]}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".6" transform="translate(-.4,-.5)"/></svg>'''
    pm = QPixmap(size * 2, size * 2); pm.fill(Qt.transparent)
    p = QPainter(pm); QSvgRenderer(QByteArray(svg.encode())).render(p); p.end()
    return QIcon(pm)

STYLE = """
* { font-family: "Segoe UI", "Inter", sans-serif; }
QMainWindow, QWidget#root { background: qlineargradient(x1:0,y1:0,x2:1,y2:1, stop:0 #f7f9fe, stop:1 #e9eefa); color:#202938; }
QFrame#sidebar { background: qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #1f3150, stop:1 #101b2e); border-radius:16px; }
QLabel#brand { color:white; font-size:22px; font-weight:700; }
QLabel#brandSub { color:#aebbd0; font-size:10px; letter-spacing:2px; }
QPushButton#nav { color:#dce5f2; background:transparent; border:none; text-align:left; padding:10px 14px; border-radius:10px; font-size:13px; }
QPushButton#nav:hover { background:rgba(255,255,255,.08); }
QPushButton#nav:checked { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #4a6cae, stop:1 #2c4670);
  border-top:1px solid rgba(255,255,255,.35); border-bottom:2px solid #16253f; color:white; font-weight:600; }
QPushButton#compose { color:white; border-radius:12px; padding:12px; font-weight:700; margin:6px 4px 14px;
  background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #6e8cff, stop:.5 #4c5fe0, stop:1 #3a3fc0);
  border:1px solid #2f35a8; border-top:1px solid #a9b9ff; border-bottom:3px solid #262c8c; }
QPushButton#compose:hover { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #8aa2ff, stop:1 #4a50d0); }
QPushButton#compose:pressed { border-bottom:1px solid #262c8c; padding-top:14px; }
QPushButton#primary { color:white; border-radius:9px; padding:9px 18px; font-weight:600;
  background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #4f86f0, stop:1 #2864d8); border:1px solid #1e54bd; border-bottom:3px solid #17409a; }
QPushButton#primary:hover { background:#3b78ea; } QPushButton#primary:pressed { border-bottom:1px solid #17409a; }
QPushButton#action { color:#344258; border-radius:9px; padding:8px 12px;
  background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #eef2f9); border:1px solid #d5dce8; border-bottom:2px solid #c3ccdc; }
QPushButton#action:hover { background:#f4f8ff; border-color:#9db6ee; }
QPushButton#account { color:#dce5f2; text-align:left; padding:10px; border-radius:10px; background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.12); }
QPushButton#account:hover { background:rgba(255,255,255,.14); }
QFrame#readerPanel, QFrame#listPanel { background:white; border:1px solid #e1e7f1; border-radius:14px; }
QLineEdit#search { background:white; border:1px solid #d5dce8; border-radius:11px; padding:10px 14px; }
QLineEdit#search:focus { border:1px solid #4f86f0; }
QLabel#pageTitle { font-size:22px; font-weight:700; color:#17243a; } QLabel#muted { color:#758198; font-size:12px; }
QListWidget { border:none; outline:none; background:white; }
QListWidget::item { padding:12px; border-bottom:1px solid #edf0f5; }
QListWidget::item:hover { background:#f6f9ff; } QListWidget::item:selected { background:#e6efff; color:#17243a; }
QTextEdit, QLineEdit, QComboBox { border:1px solid #dce3ed; border-radius:8px; padding:8px; }
"""

class Worker(QThread):
    done = Signal(object); fail = Signal(str); step = Signal(int)
    def __init__(self, fn): super().__init__(); self.fn = fn
    def run(self):
        try: self.done.emit(self.fn(self.step.emit))
        except Exception as e: self.fail.emit(str(e))

class Login(QDialog):
    def __init__(self, parent=None, first=False):
        super().__init__(parent); self.setWindowTitle("Connexion — Oramail"); self.setFixedWidth(420)
        l = QVBoxLayout(self); l.setSpacing(12); l.setContentsMargins(28, 24, 28, 24)
        logo = QLabel(); logo.setPixmap(QPixmap(str(C.LOGO)).scaledToWidth(130, Qt.SmoothTransformation)); logo.setAlignment(Qt.AlignCenter); l.addWidget(logo)
        t = QLabel("Bienvenue sur Oramail" if first else "Ajouter un compte"); t.setStyleSheet("font-size:20px;font-weight:700;color:#17243a"); t.setAlignment(Qt.AlignCenter); l.addWidget(t)
        s = QLabel("Choisis ton fournisseur : une fenêtre sécurisée s'ouvrira pour t'authentifier réellement (OAuth2)."); s.setWordWrap(True); s.setObjectName("muted"); l.addWidget(s)
        self.choice = None
        for nom in ("Google / Gmail", "Microsoft / Outlook"):
            b = QPushButton("Continuer avec " + nom); b.setObjectName("primary"); b.clicked.connect(lambda _, n=nom: self.pick(n)); l.addWidget(b)
    def pick(self, n): self.choice = n; self.accept()

class Compose(QDialog):
    def __init__(self, svc, parent=None, to="", subj="", body=""):
        super().__init__(parent); self.svc = svc; self.resize(640, 500); self.setWindowTitle("Nouveau message — Oramail")
        l = QVBoxLayout(self); f = QFormLayout(); self.to = QLineEdit(to); self.sj = QLineEdit(subj)
        f.addRow("À :", self.to); f.addRow("Objet :", self.sj); l.addLayout(f)
        self.bd = QTextEdit(); self.bd.setPlainText(body); l.addWidget(self.bd, 1)
        b = QPushButton("Envoyer"); b.setObjectName("primary"); b.clicked.connect(self.send); l.addWidget(b, 0, Qt.AlignRight)
    def send(self):
        if "@" not in self.to.text(): return QMessageBox.warning(self, "Oramail", "Adresse invalide.")
        try: self.svc.send(self.to.text().strip(), self.sj.text(), self.bd.toPlainText()); self.accept()
        except Exception as e: QMessageBox.critical(self, "Erreur d'envoi", str(e))

class Window(QMainWindow):
    FOLDERS = list(PATHS)
    def __init__(self):
        super().__init__(); self.setWindowTitle("Oramail"); self.setWindowIcon(QIcon(str(C.LOGO))); self.resize(1380, 850)
        self.store = Store(); self.accounts = C.charger(); self.acc = None; self.svc = None
        self.folder = "Boîte de réception"; self.mails = []; self.cur = None; self.workers = []
        self.build()
        QTimer.singleShot(0, self.start)
        t = QTimer(self); t.timeout.connect(self.sync); t.start(120000)
    def build(self):
        root = QWidget(); root.setObjectName("root"); self.setCentralWidget(root)
        o = QHBoxLayout(root); o.setContentsMargins(12, 12, 12, 12); o.setSpacing(12)
        sb = QFrame(); sb.setObjectName("sidebar"); sb.setFixedWidth(250); s = QVBoxLayout(sb); s.setContentsMargins(12, 16, 12, 12)
        logo = QLabel(); logo.setPixmap(QPixmap(str(C.LOGO)).scaledToWidth(96, Qt.SmoothTransformation))
        head = QHBoxLayout(); head.addWidget(logo); tb = QVBoxLayout(); b = QLabel("Oramail"); b.setObjectName("brand")
        sub = QLabel("VOTRE MESSAGERIE"); sub.setObjectName("brandSub"); tb.addStretch(); tb.addWidget(b); tb.addWidget(sub); tb.addStretch(); head.addLayout(tb); s.addLayout(head)
        c = QPushButton("＋  Nouveau message"); c.setObjectName("compose"); c.clicked.connect(lambda: self.compose()); s.addWidget(c)
        self.nav = {}
        for n in self.FOLDERS:
            b = QPushButton("  " + n); b.setObjectName("nav"); b.setCheckable(True); b.setIcon(icon(n)); b.setIconSize(b.iconSize() * 1.2)
            b.clicked.connect(lambda _, n=n: self.go(n)); self.nav[n] = b; s.addWidget(b)
        s.addStretch()
        self.accbtn = QPushButton("●  Ajouter un compte"); self.accbtn.setObjectName("account"); self.accbtn.clicked.connect(self.menu); s.addWidget(self.accbtn)
        o.addWidget(sb)
        col = QVBoxLayout(); top = QHBoxLayout(); hb = QVBoxLayout()
        self.title = QLabel(self.folder); self.title.setObjectName("pageTitle"); self.status = QLabel("Prêt"); self.status.setObjectName("muted")
        hb.addWidget(self.title); hb.addWidget(self.status); top.addLayout(hb); top.addStretch()
        self.search = QLineEdit(); self.search.setObjectName("search"); self.search.setPlaceholderText("🔍  Rechercher…"); self.search.setFixedWidth(340); self.search.textChanged.connect(self.refresh); top.addWidget(self.search)
        r = QPushButton("↻"); r.setObjectName("action"); r.clicked.connect(self.sync); top.addWidget(r); col.addLayout(top)
        sp = QSplitter(Qt.Horizontal); lp = QFrame(); lp.setObjectName("listPanel"); ll = QVBoxLayout(lp)
        self.lst = QListWidget(); self.lst.currentRowChanged.connect(self.show_mail); ll.addWidget(self.lst); sp.addWidget(lp)
        rp = QFrame(); rp.setObjectName("readerPanel"); rl = QVBoxLayout(rp); rl.setContentsMargins(22, 18, 22, 18); tl = QHBoxLayout()
        for txt_, fn in (("☆ Suivre", self.star), ("Lu / non lu", self.read), ("Archiver", lambda: self.act("archive")), ("Supprimer", lambda: self.act("delete")), ("↶ Répondre", self.reply)):
            b = QPushButton(txt_); b.setObjectName("action"); b.clicked.connect(fn); tl.addWidget(b)
        tl.addStretch(); rl.addLayout(tl)
        self.subj = QLabel("Sélectionne un message"); self.subj.setWordWrap(True); self.subj.setStyleSheet("font-size:21px;font-weight:700;color:#17243a;padding:14px 0 6px"); rl.addWidget(self.subj)
        self.meta = QLabel(""); self.meta.setObjectName("muted"); rl.addWidget(self.meta)
        self.att = QLabel(""); self.att.setStyleSheet("color:#2864d8"); rl.addWidget(self.att)
        self.body = QTextEdit(); self.body.setReadOnly(True); self.body.setStyleSheet("border:none;font-size:14px"); rl.addWidget(self.body, 1)
        sp.addWidget(rp); sp.setSizes([420, 700]); col.addWidget(sp, 1); o.addLayout(col, 1)
        self.nav[self.folder].setChecked(True)
    # ---- comptes ----
    def start(self):
        if not self.accounts: self.add_account(first=True)
        else: self.select(0)
    def add_account(self, first=False):
        if len(self.accounts) >= C.MAX_COMPTES: return QMessageBox.warning(self, "Oramail", "Maximum 10 comptes.")
        d = Login(self, first)
        if d.exec() != QDialog.Accepted: return
        self.status.setText("Authentification en cours…")
        w = Worker(lambda _: P.connect_google() if d.choice.startswith("Google") else P.connect_microsoft())
        w.done.connect(self.added); w.fail.connect(lambda e: QMessageBox.critical(self, "Connexion impossible", e)); self.run(w)
    def added(self, acc):
        if any(a["email"].lower() == acc["email"].lower() for a in self.accounts): return QMessageBox.information(self, "Oramail", "Compte déjà ajouté.")
        self.accounts.append(acc); C.sauver(self.accounts); self.select(len(self.accounts) - 1)
        if self.store.flag_once("welcome:" + acc["email"].lower()):      # une seule fois
            w = Worker(lambda _: P.send_welcome(acc["email"]))
            w.fail.connect(lambda e: (self.store.unflag("welcome:" + acc["email"].lower()), self.status.setText("Bienvenue non envoyé : " + e))); self.run(w)
    def select(self, i):
        self.acc = self.accounts[i]; self.accbtn.setText("●  " + self.acc["email"])
        try: self.svc = P.service(self.acc)
        except Exception as e: self.svc = None; QMessageBox.critical(self, "Connexion impossible", str(e))
        self.refresh(); self.sync()
    def menu(self):
        m = QMenu(self)
        for i, a in enumerate(self.accounts):
            sm = m.addMenu(("✓ " if a is self.acc else "") + a["email"])
            sm.addAction("Sélectionner", lambda i=i: self.select(i)); sm.addAction(a["email"]).setEnabled(False)
            sm.addAction("Synchroniser maintenant", lambda i=i: (self.select(i)))
            sm.addAction("Retirer ce compte", lambda i=i: self.remove(i))
        m.addSeparator(); m.addAction("＋ Ajouter un compte", self.add_account)
        m.exec(self.accbtn.mapToGlobal(self.accbtn.rect().topLeft()))
    def remove(self, i):
        a = self.accounts[i]
        if QMessageBox.question(self, "Retirer", f"Retirer {a['email']} d'Oramail ?\n(Vos e-mails restent chez le fournisseur.)") != QMessageBox.Yes: return
        P.secret_del(a["email"]); self.store.purge(a["email"]); self.accounts.pop(i); C.sauver(self.accounts)
        self.acc = self.svc = None; self.refresh(); self.start()
    # ---- synchro (thread séparé : l'interface ne gèle jamais) ----
    def run(self, w): self.workers.append(w); w.finished.connect(lambda: self.workers.remove(w)); w.start()
    def sync(self):
        if not self.svc: return
        self.status.setText("Synchronisation…"); svc, st = self.svc, Store()
        w = Worker(lambda step: svc.sync(st, step)); w.step.connect(lambda n: self.status.setText(f"Synchronisation… {n} nouveaux messages"))
        w.done.connect(lambda n: (self.status.setText(f"{self.acc['email']} — à jour ({n} nouveaux)"), self.refresh()))
        w.fail.connect(lambda e: self.status.setText("Erreur : " + e)); self.run(w)
    # ---- affichage ----
    def go(self, f):
        self.folder = f; self.title.setText(f)
        for n, b in self.nav.items(): b.setChecked(n == f)
        self.refresh()
    def refresh(self):
        self.lst.blockSignals(True); self.lst.clear()
        self.mails = self.store.list(self.acc["email"], self.folder, self.search.text().strip()) if self.acc else []
        for m in self.mails:
            it = QListWidgetItem(f"{'● ' if m['unread'] else ''}{m['sender']}{' ★' if m['star'] else ''}\n{m['subject']}\n{m['preview'][:90]}\n{m['ts'][:16].replace('T', ' ')}")
            if m["unread"]: f = it.font(); f.setBold(True); it.setFont(f)
            self.lst.addItem(it)
        self.lst.blockSignals(False)
        if self.mails: self.lst.setCurrentRow(0); self.show_mail(0)
        else: self.cur = None; self.subj.setText("Aucun message"); self.meta.setText(""); self.att.setText(""); self.body.clear()
    def show_mail(self, r):
        if not 0 <= r < len(self.mails): return
        m = self.cur = self.mails[r]; self.subj.setText(m["subject"]); self.meta.setText(f"{m['sender']} <{m['addr']}> · {m['ts'][:16].replace('T', ' ')}")
        self.att.setText("📎 " + m["attachments"] if m["attachments"] else ""); self.body.setPlainText(m["body"])
        if m["unread"]: self.set_read(m, True)
    def do(self, fn, ok=None):
        w = Worker(lambda _: fn()); w.done.connect(lambda _: ok and ok()); w.fail.connect(lambda e: QMessageBox.warning(self, "Erreur", e)); self.run(w)
    def set_read(self, m, read):
        svc = self.svc; self.do(lambda: svc.act(m["id"], "read", not read), lambda: (self.store.update(self.acc["email"], m["id"], unread=int(not read))))
        m["unread"] = int(not read)
    def read(self):
        if self.cur: self.set_read(self.cur, bool(self.cur["unread"])); self.refresh()
    def star(self):
        m = self.cur
        if m: v = not m["star"]; svc = self.svc; self.do(lambda: svc.act(m["id"], "star", v), lambda: (self.store.update(self.acc["email"], m["id"], star=int(v)), self.refresh()))
    def act(self, a):
        m = self.cur
        if m: svc = self.svc; self.do(lambda: svc.act(m["id"], a), lambda: (self.store.update(self.acc["email"], m["id"], folder="Archives" if a == "archive" else "Corbeille"), self.refresh()))
    def compose(self, **kw):
        if not self.svc: return QMessageBox.warning(self, "Oramail", "Connecte d'abord un compte.")
        Compose(self.svc, self, **kw).exec()
    def reply(self):
        if self.cur: s = self.cur["subject"]; self.compose(to=self.cur["addr"], subj=s if s.lower().startswith("re:") else "Re: " + s, body="\n\n--- Message d'origine ---\n" + self.cur["body"])
