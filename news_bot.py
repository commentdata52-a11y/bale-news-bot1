import os, json, hashlib, re, time, html, calendar
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse
import feedparser
import requests

FEEDS = {
    "مهر": "https://www.mehrnews.com/rss",
    "ایسنا": "https://www.isna.ir/rss",
    "ایرنا": "https://www.irna.ir/rss",
    "تسنیم": "https://www.tasnimnews.ir/fa/rss/feed/0/0/8/1/TopStories",
}
STATE = Path("sent.json")

class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
    def handle_data(self, data):
        self.parts.append(data)

def clean(value):
    p = Text()
    p.feed(str(value or ""))
    return " ".join(html.unescape(" ".join(p.parts)).split())

def send(token, chat, text):
    try:
        r = requests.post(f"https://tapi.bale.ai/bot{token}/sendMessage",
                          json={"chat_id": chat, "text": text}, timeout=25)
        data = r.json()
    except Exception:
        raise SystemExit("Bale connection failed; check connectivity and token.") from None
    if not r.ok or not data.get("ok"):
        print("Bale API status:", r.status_code, "error code:", data.get("error_code"))
        raise SystemExit("Bale rejected the message. Check the channel ID and bot permissions.")

def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def main():
    token = os.environ.get("BALE_TOKEN", "").strip()
    chat = os.environ.get("BALE_CHAT_ID", "").strip() or "@78900000"
    if not token:
        print("BALE_TOKEN is not configured; no message sent.")
        return
    if os.getenv("TEST_ONLY") == "true":
        send(token, chat, "خبررسان رصد فوری | پیام آزمایشی اتصال")
        print("Test message accepted by Bale.")
        return
    sent = json.loads(STATE.read_text()) if STATE.exists() else []
    known = set(sent)
    items = []
    now = time.time()
    for name, url in FEEDS.items():
        try:
            response = requests.get(url, timeout=15, headers={"User-Agent": "BaleNewsRSS/1.0"})
            response.raise_for_status()
            feed = feedparser.parse(response.content)
        except Exception:
            print("Feed unavailable:", name)
            continue
        for e in feed.entries[:40]:
            title = clean(e.get("title"))
            link = e.get("link", "")
            parsed = e.get("published_parsed") or e.get("updated_parsed")
            if not title or urlparse(link).scheme not in ("http", "https") or not parsed:
                continue
            stamp = calendar.timegm(parsed)
            if not now - 6*3600 <= stamp <= now + 600:
                continue
            k = digest(link)
            t = digest(re.sub(r"\W+", "", title.replace("ي","ی").replace("ك","ک")).lower())
            if k not in known and t not in known:
                items.append((stamp, title, name, link, k, t))
    if not items:
        print("No recent unsent news.")
        return
    _, title, name, link, k, t = max(items, key=lambda x:x[0])
    send(token, chat, f"🔴 {title}\n\nمنبع: {name}\n{link}\n\nرصد فوری")
    STATE.write_text(json.dumps((sent + [k,t])[-4000:], indent=2))
    print("One news item accepted by Bale.")

if __name__ == "__main__":
    main()
