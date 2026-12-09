import os, json
from pathlib import Path
from dotenv import load_dotenv
load_dotenv()
ROOT = Path(__file__).resolve().parent.parent
DATA = Path.home() / ".oramail"; DATA.mkdir(exist_ok=True)
DB = DATA / "oramail.db"
COMPTES = DATA / "comptes.json"      # adresses uniquement, jamais de secrets
LOGO = ROOT / "assets" / "logo.jpeg"
MAX_COMPTES = 10
GOOGLE_SECRETS = os.getenv("GOOGLE_CLIENT_SECRETS", "credentials.json")
MS_CLIENT = os.getenv("MICROSOFT_CLIENT_ID", "")
GOOGLE_SCOPES = ["https://www.googleapis.com/auth/gmail.modify",
                 "https://www.googleapis.com/auth/gmail.send"]
MS_SCOPES = ["User.Read", "Mail.ReadWrite", "Mail.Send"]
def charger():
    try: return json.loads(COMPTES.read_text("utf-8"))
    except Exception: return []
def sauver(c): COMPTES.write_text(json.dumps(c, indent=2, ensure_ascii=False), "utf-8")
