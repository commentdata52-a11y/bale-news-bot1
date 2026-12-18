import os, json, hashlib, re, time, html, calendar, sys
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import feedparser
import requests

FEEDS = {
    "مهر": "https://www.mehrnews.com/rss",
    "ایسنا": "https://www.isna.ir/rss",
    "ایرنا": "https://www.irna.ir/rss",
    "تسنیم": "https://www.tasnimnews.ir/fa/rss/feed/0/0/8/1/TopStories",
}
# These Telegram channels are linked by the publishers' official websites.
CHANNELS = {"مهر": "mehrnews", "تسنیم": "Tasnimnews"}
STATE = Path("sent.json")
SIGNATURE = "@Rasadefori"
TOPICS = {
    "امنیتی": ("حمله نظامی", "حمله موشکی", "حمله هوایی", "پدافند", "آتش بس", "جنگ", "انفجار", "حمله سایبری", "نیروی دریایی", "نیروهای مسلح", "امنیت ملی", "تنگه هرمز", "محاصره دریایی"),
    "بین_الملل": ("آمریکا", "اسرائیل", "رژیم صهیونیستی", "فلسطین", "غزه", "لبنان", "یمن", "روسیه", "اوکراین", "چین", "سازمان ملل", "وزیر خارجه", "وزارت خارجه", "مذاکرات", "تحریم", "آژانس بین المللی"),
    "سیاسی": ("رئیس جمهور", "رهبر انقلاب", "رئیس مجلس", "مجلس شورای اسلامی", "هیئت دولت", "هیات دولت", "شورای عالی امنیت ملی", "سخنگوی دولت", "وزیر کشور", "انتخابات", "استیضاح", "رئیس قوه قضاییه"),
    "اقتصادی": ("قیمت دلار", "نرخ ارز", "قیمت بنزین", "بنزین", "یارانه", "کالابرگ", "تورم", "حقوق کارمندان", "حقوق بازنشستگان", "حداقل دستمزد", "بانک مرکزی", "بودجه", "صادرات نفت", "قطعی برق", "قیمت سوخت"),
    "اجتماعی": ("تعطیلی مدارس", "تعطیلی ادارات", "آموزش غیرحضوری", "امتحانات", "وزارت بهداشت", "آلودگی هوا", "اینترنت"),
    "رسانه": ("صداوسیما", "رسانه ملی", "فضای مجازی", "شبکه های اجتماعی"),
}
SPECIFIC = {
    "ایران": ("ایران",), "مذاکرات": ("مذاکرات", "گفت وگوهای تهران"),
    "تنگه_هرمز": ("تنگه هرمز",), "بنزین": ("بنزین",),
    "ارز": ("نرخ ارز", "قیمت دلار"), "مدارس": ("مدارس", "آموزش غیرحضوری"),
    "هواشناسی": ("هواشناسی", "هشدار قرمز"), "اینترنت": ("اینترنت",),
    "یارانه": ("یارانه", "کالابرگ"), "غزه": ("غزه",),
    "تحریم": ("تحریم",), "آمریکا": ("آمریکا",),
}
URGENT = ("حمله موشکی", "حمله هوایی", "حمله نظامی", "حمله سایبری",
          "آتش بس", "وضعیت اضطراری",
           "تعطیلی مدارس", "تعطیلی ادارات", "قطع سراسری", "محاصره دریایی")
ACTIONS = ("اعلام شد", "تصویب شد", "ابلاغ شد", "آغاز شد", "تایید کرد",
           "تکذیب کرد", "لغو شد", "متوقف شد", "افزایش یافت", "کاهش یافت",
           "خبر داد", "اعلام کرد", "تصویب کرد", "هشدار داد", "دستور داد")
REJECT = ("تبلیغات", "رپورتاژ", "خرید اینترنتی", "فروش ویژه", "فال روزانه",
          "آشپزی", "طرز تهیه", "معرفی کتاب", "جدول پخش", "گزارش تصویری",
          "افتتاح نمایشگاه", "نشست تخصصی", "تجلیل از", "پیام تبریک", "آگهی استخدام",
          "پیام تسلیت", "روابط عمومی شرکت", "مراسم افتتاحیه")
EXCLUDED = (
    "ورزشی", "فوتبال", "فوتسال", "والیبال", "بسکتبال", "کشتی آزاد", "کشتی فرنگی", "تیم ملی", "لیگ برتر", "جام جهانی", "المپیک", "پرسپولیس", "باشگاه استقلال", "قهرمانی جهان", "تنیس", "کاراته", "تکواندو", "رقابت های ورزشی",
    "حوادث", "تصادف", "سانحه رانندگی", "سانحه هوایی", "آتش سوزی", "غرق شد", "غرق شدن", "قتل", "سرقت", "نزاع", "مسمومیت", "سقوط خودرو", "ریزش ساختمان", "آواربرداری", "حادثه رانندگی", "حادثه کار",
    "هواشناسی", "بارش باران", "بارش برف", "بارش", "بارندگی", "برودت هوا", "کاهش دما", "افزایش دما", "وزش باد", "کولاک", "یخبندان", "زلزله", "زمین لرزه", "سیلاب", "سیل", "طوفان", "توفان", "گرد و غبار", "مه گرفتگی", "سامانه بارشی", "هشدار جوی",
)
PUBLISHER = re.compile(r"خبرگزاری|خبرگزاری‌ها|رویترز|آسوشیتد\s*پرس|فرانس\s*پرس|ایرنا|ایسنا|ایلنا|تسنیم|خبرآنلاین|فارس\s*(?:نوشت|گزارش|خبر داد)|مهر\s*(?:نوشت|گزارش|خبر داد)|به\s*(?:نقل|گزارش)\s*از|(?:رویترز|بلومبرگ|فاکس نیوز|بی‌بی‌سی|سی‌ان‌ان)", re.I)
BOILERPLATE = re.compile(r"^(?:به\s*(?:گزارش|نقل\s*از)\s*(?:خبرگزاری\s*)?(?:مهر|فارس|ایرنا|ایسنا|تسنیم|ایلنا)\s*[:،,]\s*|(?:گروه\s*\S+\s*)?خبرگزاری\s*(?:مهر|فارس|ایرنا|ایسنا|تسنیم|ایلنا)\s*[-–—:،]\s*)")

def excluded_news(title,body):
    whole=norm(title+" "+body)
    return any(contains(whole,x) for x in EXCLUDED)

STOP = set("از به در با برای که و را این آن یک نیز شد است شده می های خبر داد گفت کرد اعلام بر تا یا خود پس درباره هم".split())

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

def norm(s):
    s = str(s).replace("ي","ی").replace("ك","ک").replace("أ","ا").replace("آ","ا")
    s = re.sub(r"[\u064b-\u065f\u200c\u200d]", " ", s)
    return " ".join(re.sub(r"[^\w\s]", " ", s).lower().split())

def contains(s, phrase):
    return (" " + norm(phrase) + " ") in (" " + s + " ")

def words(s):
    return set(w for w in norm(s).split() if len(w)>2 and w not in STOP)

def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def score(title, body):
    head = norm(title)
    whole = norm(title + " " + body[:900])
    if excluded_news(title,body) or any(contains(head, x) for x in REJECT):
        return 0, []
    topic_scores = []
    for tag, terms in TOPICS.items():
        h = sum(contains(head, x) for x in terms)
        b = sum(contains(whole, x) for x in terms)
        if h or b:
            topic_scores.append((h*4 + b, tag))
    if not topic_scores:
        return 0, []
    topic_scores.sort(reverse=True)
    total = min(9, topic_scores[0][0]) + min(3, len(topic_scores)-1)
    if any(contains(whole, x) for x in ACTIONS):
        total += 2
    # A hypothetical, analysis, denial or quotation is never marked breaking just for mentioning a crisis.
    urgent = any(contains(head, x) for x in URGENT)
    uncertain = any(contains(head, x) for x in ("احتمال", "گمانه زنی", "شایعه", "تحلیل", "پیش بینی", "تکذیب", "اگر", "در صورت", "ادعا"))
    if urgent and not uncertain:
        total += 9
    elif uncertain:
        total -= 2
    tags = [topic_scores[0][1]]
    for tag, terms in SPECIFIC.items():
        if any(contains(head, x) for x in terms):
            tags.append(tag)
    return total, list(dict.fromkeys(tags))[:3]

def read_feed(name, url):
    try:
        r = requests.get(url, timeout=12, headers={"User-Agent":"BaleNewsRSS/2.0"})
        r.raise_for_status()
        out = []
        for e in feedparser.parse(r.content).entries[:35]:
            title = clean(e.get("title"))
            link = e.get("link","")
            parsed = e.get("published_parsed") or e.get("updated_parsed")
            if title and parsed and urlparse(link).scheme in ("http","https"):
                out.append((calendar.timegm(parsed), title, clean(e.get("summary","")), name, link))
        return out
    except Exception:
        print("RSS unavailable:", name)
        return []

class TelegramPreview(HTMLParser):
    # Parse public message markup only; no login, no private channels.
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.post = None
        self.capture = None
        self.items = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class","").split()
        if a.get("data-post") and "tgme_widget_message" in cls:
            self.finish()
            self.post = {"link":"https://t.me/" + a["data-post"], "parts":[], "stamp":None}
        if self.post and tag == "time" and a.get("datetime"):
            try:
                self.post["stamp"] = datetime.fromisoformat(a["datetime"].replace("Z","+00:00")).timestamp()
            except ValueError:
                pass
        if tag in ("br","img","hr","input","meta","link","source","wbr"):
            if self.capture is not None and self.post and tag == "br":
                self.post["parts"].append("\n")
            return
        self.stack.append(tag)
        if self.post and "tgme_widget_message_text" in cls:
            self.capture = len(self.stack)
    def handle_endtag(self, tag):
        if tag not in self.stack:
            return
        while self.stack:
            depth = len(self.stack)
            v = self.stack.pop()
            if self.capture == depth:
                self.capture = None
            if v == tag:
                break
    def handle_data(self, data):
        if self.post and self.capture is not None:
            self.post["parts"].append(data)
    def finish(self):
        if self.post:
            self.items.append(self.post)
            self.post = None
            self.capture = None

def read_channel(name, channel):
    try:
        r = requests.get("https://t.me/s/" + channel, timeout=12, headers={"User-Agent":"Mozilla/5.0"})
        r.raise_for_status()
        p = TelegramPreview()
        p.feed(r.text)
        p.finish()
        out = []
        for post in p.items:
            if not post["stamp"]:
                continue
            lines = []
            for line in "".join(post["parts"]).splitlines():
                line = line.strip()
                if not line or line.startswith(("@","http","🔗","📡")):
                    continue
                line = re.sub(r"^[^\w\u0600-\u06ff]+", "", line).strip()
                if line and not re.fullmatch(r"#[\w_]+",line):
                    lines.append(line)
            if lines and len(lines[0])>=15 and post["link"].lower().startswith("https://t.me/" + channel.lower() + "/"):
                out.append((post["stamp"], lines[0], "\n".join(lines[1:]), name, post["link"]))
        if not out:
            print("Public Telegram preview has no parsed recent posts:", name)
        return out
    except Exception:
        print("Telegram preview unavailable:", name)
        return []

def send(token, chat, text):
    try:
        r = requests.post(f"https://tapi.bale.ai/bot{token}/sendMessage",
                          json={"chat_id":chat,"text":text}, timeout=25)
        data = r.json()
    except Exception:
        raise SystemExit("Bale connection failed.") from None
    if not r.ok or not data.get("ok"):
        print("Bale API status:", r.status_code, "error code:", data.get("error_code"))
        raise SystemExit("Bale rejected the message.")

def load_state():
    raw = json.loads(STATE.read_text()) if STATE.exists() else {}
    if isinstance(raw, list):
        return {"keys":raw, "recent":[], "urgent_at":0}
    return raw

def similar(a,b):
    a,b = set(a),set(b)
    return len(a & b)>=4 and len(a & b)/max(1,min(len(a),len(b)))>=.78

def choose(items, state, now):
    known=set(state.get("keys",[]))
    recent=[x for x in state.get("recent",[]) if x["at"]>=now-12*3600]
    candidates=[]
    for stamp,title,body,source,link in items:
        if not now-75*60 <= stamp <= now+300:
            continue
        # Never turn a media-only claim into an unattributed assertion.
        if PUBLISHER.search(plain(title)):
            continue
        keys=[digest(link),digest(re.sub(r"\W+","",title.replace("ي","ی").replace("ك","ک")).lower()),digest(norm(title))]
        sig=words(title)
        if known.intersection(keys) or any(similar(sig,x["words"]) for x in recent):
            continue
        points,tags=score(title,body)
        if points<7 or not format_news(title,body,tags):
            continue
        # A breaking-news event suppresses routine items for 15 minutes.
        if now-state.get("urgent_at",0)<900 and points<14:
            continue
        candidates.append((points,stamp,title,body,source,link,keys,sig,tags))
    return max(candidates,key=lambda x:(x[0],x[1])) if candidates else None

def sentences(text):
    return [x.strip() for x in re.split(r"(?<=[.!؟؛])\s+|\n+", text.strip()) if x.strip()]

def plain(text):
    text=re.sub(r"https?://\S+|(?:^|\s)@[\w_]+", " ", str(text))
    text=re.sub(r"#[\w\u200c]+", " ", text)
    text=re.sub(r"^[\s🔘▪️🔴🔹🔸📌]+", "", text)
    text=" ".join(text.replace("*","").replace("ـ","").replace(chr(96),"").split())
    return BOILERPLATE.sub("",text).strip()

def highlight(text):
    # Keep the speaker and reporting verb unbolded; emphasize the reported fact.
    m=re.search(r"(?:هشدار داد|اعلام کرد|خبر داد|تاکید کرد|تأکید کرد|تصریح کرد|توضیح داد|گفت|نوشت|افزود|اظهار کرد|ادعا کرد|تایید کرد|تأیید کرد|تکذیب کرد|گزارش داد)(?:\s*[:：،]\s*|\s+)(?:که\s+)?",text)
    if m and 3<=m.start()<=180 and len(text[m.end():].strip(" .،؛"))>=18:
        pre=text[:m.end()].rstrip()
        core=text[m.end():].strip()
    else:
        pre=""
        core=text
    end=""
    if core.endswith((".","؟","!","؛")):
        core,end=core[:-1],core[-1]
    return (pre+" " if pre else "")+"*"+core.strip()+"*"+end

def format_news(title,body,tags=None,breaking=False):
    title=plain(title)
    if not title or PUBLISHER.search(title) or excluded_news(title,body):
        return ""
    # Prefer the fuller factual sentence when the headline is contained in the lead.
    # Do not truncate quotations or numbers mid-sentence.
    if len(title)>750:
        chunks=sentences(title)
        title=next((x for x in chunks if 18<=len(x)<=750 and not PUBLISHER.search(x)), "")
        if not title:
            return ""
    details=[]
    used=words(title)
    for raw in sentences(body):
        candidate=plain(raw)
        if not 18<=len(candidate)<=520 or PUBLISHER.search(candidate):
            continue
        if norm(candidate)==norm(title) or norm(candidate) in norm(title):
            continue
        cw=words(candidate)
        if not details and len(used)>=4 and len(cw & used)/max(1,len(used))>=.85 and len(candidate)>len(title)+20:
            title=candidate
            used=cw
            continue
        if len(cw-used)<3 or any(similar(cw,words(x)) for x in details):
            continue
        if len(title)+sum(len(x)+2 for x in details)+len(candidate)>750:
            continue
        details.append(candidate)
        used.update(cw)
        if len(details)>=3:
            break
    paragraph=highlight(title)
    if details:
        if not title.endswith((".","؟","!","؛",":")):
            paragraph+="."
        paragraph+=" "+" ".join(details)
    if not paragraph.endswith((".","؟","!","؛")):
        paragraph+="."
    # One paragraph, no headings, no hashtags, no source footer.
    return "🔘"+paragraph+"\n"+SIGNATURE

def run_once(token,chat):
    state=load_state()
    tasks=[(read_feed,k,v) for k,v in FEEDS.items()]+[(read_channel,k,v) for k,v in CHANNELS.items()]
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures=[pool.submit(fn,k,v) for fn,k,v in tasks]
        items=[x for f in futures for x in f.result()]
    published=0
    for _ in range(5):
        now=time.time()
        item=choose(items,state,now)
        if not item:
            break
        points,stamp,title,body,source,link,keys,sig,tags=item
        message=format_news(title,body,tags,points>=14 and now-stamp<=20*60)
        send(token,chat,message)
        state["keys"]=(state.get("keys",[])+keys)[-6000:]
        state["recent"]=([x for x in state.get("recent",[]) if x["at"]>=now-12*3600]+[{"at":now,"words":sorted(sig)}])[-350:]
        if points>=14:
            state["urgent_at"]=now
        tmp=STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps(state,ensure_ascii=False,indent=2))
        tmp.replace(STATE)
        published+=1
        print("News accepted by Bale. Priority:",points, "Batch:",published)
        if published<5:
            time.sleep(2)
    print("Batch finished. Published:",published)


def main():
    if os.getenv("GITHUB_ACTIONS") == "true":
        print("Legacy publisher retired. Cloudflare owns the trial and delivery history.")
        return
    token=os.environ.get("BALE_TOKEN","").strip()
    chat=os.environ.get("BALE_CHAT_ID","").strip() or "@78900000"
    if not token:
        print("BALE_TOKEN missing; no message sent.")
        return
    if os.getenv("TEST_ONLY")=="true":
        send(token,chat,"خبررسان رصد فوری | پیام آزمایشی اتصال")
        print("Test message accepted by Bale.")
        return
    if "--watch" not in sys.argv:
        run_once(token,chat)
        return
    # For a dedicated, always-on host, not GitHub-hosted CI runners.
    while True:
        start=time.monotonic()
        try:
            run_once(token,chat)
        except (Exception,SystemExit):
            print("Polling cycle failed; retrying on next interval.")
        time.sleep(max(1,60-(time.monotonic()-start)))

if __name__=="__main__":
    main()
