import sqlite3
from .config import DB
class Store:
    def __init__(self):
        self.c = sqlite3.connect(DB, check_same_thread=False)
        self.c.execute("""CREATE TABLE IF NOT EXISTS mails(
          account TEXT, id TEXT, folder TEXT, sender TEXT, addr TEXT, subject TEXT,
          preview TEXT, body TEXT, ts TEXT, unread INT, star INT, thread TEXT,
          attachments TEXT, PRIMARY KEY(account,id))""")
        self.c.execute("CREATE TABLE IF NOT EXISTS flags(k TEXT PRIMARY KEY)")
        self.c.commit()
    def known(self, acc):
        return {r[0] for r in self.c.execute("SELECT id FROM mails WHERE account=?", (acc,))}
    def add(self, acc, m):  # INSERT OR IGNORE = zéro doublon
        self.c.execute("INSERT OR IGNORE INTO mails VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
          (acc, m["id"], m["folder"], m["sender"], m["addr"], m["subject"], m["preview"],
           m["body"], m["ts"], m["unread"], m["star"], m.get("thread", ""), m.get("attachments", "")))
    def commit(self): self.c.commit()
    def list(self, acc, folder, q=""):
        sql = "SELECT * FROM mails WHERE account=? AND "
        sql += "star=1" if folder == "Messages suivis" else "folder=?"
        args = [acc] + ([] if folder == "Messages suivis" else [folder])
        if q: sql += " AND (subject||sender||addr||body) LIKE ?"; args.append(f"%{q}%")
        cur = self.c.execute(sql + " ORDER BY ts DESC LIMIT 500", args)
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in cur]
    def update(self, acc, id_, **kw):
        for k, v in kw.items():
            self.c.execute(f"UPDATE mails SET {k}=? WHERE account=? AND id=?", (v, acc, id_))
        self.c.commit()
    def purge(self, acc): self.c.execute("DELETE FROM mails WHERE account=?", (acc,)); self.c.commit()
    def flag_once(self, k):  # True seulement la 1re fois
        try: self.c.execute("INSERT INTO flags VALUES(?)", (k,)); self.c.commit(); return True
        except sqlite3.IntegrityError: return False
    def unflag(self, k): self.c.execute("DELETE FROM flags WHERE k=?", (k,)); self.c.commit()
