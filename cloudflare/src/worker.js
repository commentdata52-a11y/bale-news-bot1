import {readMedia,charge,record,historyPage} from "./delivery.js";
import {admin} from "./dashboard.js";
const VERSION="rf-20261218-5";
// Cloudflare Workers + SQLite Durable Object. No credentials in source.
import { DurableObject } from "cloudflare:workers";
import { XMLParser } from "fast-xml-parser";
// Requested 24-hour publication window; cron can remain configured after expiry.
const TRIAL_END = "2026-12-19T10:45:18Z";
const trialOpen = (now=Date.now()) => now < Date.parse(TRIAL_END);
const FEEDS = [
 ["مهر","https://www.mehrnews.com/rss"],["ایسنا","https://www.isna.ir/rss"],
 ["ایرنا","https://www.irna.ir/rss"],["تسنیم","https://www.tasnimnews.ir/fa/rss/feed/0/0/8/1/TopStories"],
 ["خبرگزاری صداوسیما","https://www.irib-news.ir/fa/rss/allnews"],
 ["باشگاه خبرنگاران جوان","https://www.yjc.ir/fa/rss/allnews"],
 ["فارس","https://farsnews.ir/rss"],
 ["خبرآنلاین","https://www.khabaronline.ir/rss"],
 ["تابناک","https://www.tabnak.ir/fa/rss/allnews"],
 ["عصر ایران","https://www.asriran.com/fa/rss/allnews"],
 ["بی‌بی‌سی","https://feeds.bbci.co.uk/news/world/rss.xml","en"],
 ["الجزیره انگلیسی","https://www.aljazeera.com/xml/rss/all.xml","en"],
 ["فرانس ۲۴ انگلیسی","https://www.france24.com/en/rss","en"],
 ["دویچه وله","https://rss.dw.com/rdf/rss-en-world","en"],
 ["گاردین","https://www.theguardian.com/world/rss","en"]
];
const CHANNELS=[
 ["خبرگزاری صداوسیما","iribnews"],
 ["باشگاه خبرنگاران جوان","YjcNewsChannel"],
 ["فارس","farsna"],
 ["ایرنا","irna_1313"],
 ["ایسنا","isna94"],
 ["مهر","mehrnews"],
 ["تسنیم","Tasnimnews"],
 ["الجزیره انگلیسی","AJENews_Official","en"],
 ["فرانس ۲۴ انگلیسی","france24_en","en"],
 ["راشاتودی انگلیسی","rtnews","en"],
 ["تی‌آرتی ورلد","trtworld","en"]
];
const TOPICS=["حمله نظامی|حمله موشکی|حمله هوایی|پدافند|آتش بس|جنگ|حمله سایبری|نیروی دریایی|نیروهای مسلح|امنیت ملی|تنگه هرمز|محاصره دریایی","آمریکا|اسرائیل|فلسطین|غزه|لبنان|یمن|روسیه|اوکراین|چین|سازمان ملل|وزیر خارجه|وزارت خارجه|مذاکرات|تحریم|آژانس بین المللی","رئیس جمهور|رهبر انقلاب|رئیس مجلس|مجلس شورای اسلامی|هیئت دولت|هیات دولت|شورای عالی امنیت ملی|سخنگوی دولت|وزیر کشور|انتخابات|استیضاح|رئیس قوه قضاییه","قیمت دلار|نرخ ارز|قیمت بنزین|بنزین|یارانه|کالابرگ|تورم|حقوق کارمندان|حقوق بازنشستگان|حداقل دستمزد|بانک مرکزی|بودجه|صادرات نفت|قطعی برق|قیمت سوخت","تعطیلی مدارس|تعطیلی ادارات|آموزش غیرحضوری|امتحانات|وزارت بهداشت|آلودگی هوا|اینترنت","صداوسیما|رسانه ملی|فضای مجازی|شبکه های اجتماعی"];
const EXCLUDED="ورزشی|فوتبال|فوتسال|والیبال|بسکتبال|کشتی آزاد|کشتی فرنگی|تیم ملی|لیگ برتر|جام جهانی|المپیک|پرسپولیس|باشگاه استقلال|قهرمانی جهان|تنیس|کاراته|تکواندو|حوادث|تصادف|سانحه رانندگی|سانحه هوایی|آتش سوزی|غرق شد|غرق شدن|قتل|سرقت|نزاع|مسمومیت|سقوط خودرو|ریزش ساختمان|آواربرداری|حادثه رانندگی|حادثه کار|هواشناسی|بارش|بارندگی|برودت هوا|کاهش دما|افزایش دما|وزش باد|کولاک|یخبندان|زلزله|زمین لرزه|سیلاب|سیل|طوفان|توفان|گرد و غبار|مه گرفتگی|سامانه بارشی|هشدار جوی";
const REJECT="تبلیغات|رپورتاژ|خرید اینترنتی|فروش ویژه|فال روزانه|آشپزی|طرز تهیه|معرفی کتاب|جدول پخش|گزارش تصویری|افتتاح نمایشگاه|نشست تخصصی|تجلیل از|پیام تبریک|آگهی استخدام|پیام تسلیت|روابط عمومی شرکت|مراسم افتتاحیه";
const URGENT="حمله موشکی|حمله هوایی|حمله نظامی|حمله سایبری|آتش بس|وضعیت اضطراری|تعطیلی مدارس|تعطیلی ادارات|قطع سراسری|محاصره دریایی";
const ACTIONS="اعلام شد|تصویب شد|ابلاغ شد|آغاز شد|تایید کرد|تکذیب کرد|لغو شد|متوقف شد|افزایش یافت|کاهش یافت|خبر داد|اعلام کرد|تصویب کرد|هشدار داد|دستور داد";
const UNCERTAIN="احتمال|گمانه زنی|شایعه|تحلیل|پیش بینی|تکذیب|اگر|در صورت|ادعا";
const PUBLISHER=/خبرگزاری|رویترز|آسوشیتد\s*پرس|فرانس\s*پرس|ایرنا|ایسنا|ایلنا|تسنیم|خبرآنلاین|بلومبرگ|فاکس نیوز|بی‌بی‌سی|سی‌ان‌ان|فارس\s*(?:نوشت|گزارش|خبر داد)|مهر\s*(?:نوشت|گزارش|خبر داد)|به\s*(?:نقل|گزارش)\s*از/u;
const BOILER=/^(?:به\s*(?:گزارش|نقل\s*از)\s*(?:خبرگزاری\s*)?(?:مهر|فارس|ایرنا|ایسنا|تسنیم|ایلنا)\s*[:،,]\s*|(?:گروه\s*\S+\s*)?خبرگزاری\s*(?:مهر|فارس|ایرنا|ایسنا|تسنیم|ایلنا)\s*[-–—:،]\s*)/u;
const STOP=new Set("از به در با برای که و را این آن یک نیز شد است شده می های خبر داد گفت کرد اعلام بر تا یا خود پس درباره هم".split(" "));
const norm=s=>String(s??"").replaceAll("ي","ی").replaceAll("ك","ک").replace(/[أآ]/gu,"ا").replace(/[\u064b-\u065f\u200c\u200d]/gu," ").replace(/[^\p{L}\p{N}_\s]/gu," ").toLowerCase().trim().replace(/\s+/g," ");
const terms=s=>s.split("|").map(norm);
const has=(s,t)=>(" "+s+" ").includes(" "+t+" ");
const any=(s,t)=>t.some(x=>has(s,x));
const exclude=terms(EXCLUDED), reject=terms(REJECT), urgent=terms(URGENT), actions=terms(ACTIONS), uncertain=terms(UNCERTAIN), topics=TOPICS.map(terms);
const words=s=>new Set(norm(s).split(" ").filter(w=>w.length>2&&!STOP.has(w)));
const overlap=(a,b)=>{let n=0;for(const w of a)if(b.has(w))n++;return n;};
const similar=(a,b)=>overlap(a,b)>=4&&overlap(a,b)/Math.max(1,Math.min(a.size,b.size))>=.78;
function entity(s){return String(s??"").replace(/&(?:#(\d+)|#x([\da-f]+)|amp|lt|gt|quot|apos|nbsp);/gi,(m,d,h)=>{if(d||h){try{return String.fromCodePoint(d?Number(d):parseInt(h,16));}catch{return "";}}return ({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&nbsp;":" "})[m.toLowerCase()]??m;});}
function clean(s){return entity(String(s??"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<br\s*\/?>|<\/p>/gi,"\n").replace(/<[^>]*>/g," ")).trim();}
function plain(s){return clean(s).replace(/https?:\/\/\S+|(?:^|\s)@[\w_]+|#[\p{L}\p{N}_\u200c]+/gu," ").replace(/^[\s🔘▪️🔴🔹🔸📌]+/u,"").replace(/[🔺▪️#]/gu," ").replace(/[*ـ\x60]/gu,"").replace(/\s+/g," ").trim().replace(BOILER,"").trim();}
function score(title,body){const h=norm(title),w=norm(title+" "+body);if(any(w,exclude)||any(w,reject))return 0;const scores=topics.map(t=>t.reduce((n,x)=>n+(has(h,x)?4:0)+(has(w,x)?1:0),0)).filter(Boolean).sort((a,b)=>b-a);if(!scores.length)return 0;let p=Math.min(9,scores[0])+Math.min(3,scores.length-1)+(any(w,actions)?2:0);if(any(h,urgent)&&!any(h,uncertain))p+=9;else if(any(h,uncertain))p-=2;return p;}
function sentences(s){return String(s??"").split(/(?<=[.!؟؛])\s+|\n+/u).map(plain).filter(Boolean);}
function highlight(s){const m=/(?:هشدار داد|اعلام کرد|خبر داد|تاکید کرد|تأکید کرد|تصریح کرد|توضیح داد|گفت|نوشت|افزود|اظهار کرد|ادعا کرد|تایید کرد|تأیید کرد|تکذیب کرد|گزارش داد)(?:\s*[:：،]\s*|\s+)(?:که\s+)?/u.exec(s);let pre="",core=s;if(m&&m.index>=3&&m.index<=180&&s.slice(m.index+m[0].length).trim().length>=18){pre=s.slice(0,m.index+m[0].length).trim()+" ";core=s.slice(m.index+m[0].length).trim();}const end=/[.؟!؛]$/u.test(core)?core.slice(-1):"";if(end)core=core.slice(0,-1);return pre+"*"+core.trim()+"*"+end;}
function format(title,body){title=plain(title);if(!title||PUBLISHER.test(title)||any(norm(title+" "+body),exclude))return "";if(title.length>750)title=sentences(title).find(x=>x.length>=18&&x.length<=750&&!PUBLISHER.test(x))||"";if(!title)return "";let used=words(title),details=[];for(const c of sentences(body)){if(c.length<18||c.length>520||PUBLISHER.test(c)||norm(title).includes(norm(c)))continue;let cw=words(c);if(!details.length&&used.size>=4&&overlap(cw,used)/used.size>=.85&&c.length>title.length+20){title=c;used=cw;continue;}if(cw.size-overlap(cw,used)<3||details.some(x=>similar(cw,words(x))))continue;if(title.length+details.join(" ").length+c.length+3>750)continue;details.push(c);for(const w of cw)used.add(w);if(details.length>=3)break;}let out=highlight(title);if(details.length)out+=(/[.؟!؛:]$/u.test(title)?"":".")+"\n▪️"+details.join("\n▪️");if(!/[.؟!؛]$/u.test(out))out+=".";return "🔘"+out+"\n@Rasadefori";}
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false,processEntities:false});
const arr=x=>Array.isArray(x)?x:x?[x]:[];
const val=x=>typeof x==="object"&&x!==null?String(x["#text"]??x["@_href"]??""):String(x??"");
// Public media attached to the original feed/post only. No article scraping or invented images.
function mediaURL(raw,base){
 try{const u=new URL(entity(raw),base);if(u.protocol!=="https:"||u.username||u.password)return "";
 if(!u.hostname.includes(".")||/^(?:\d+\.){3}\d+$/.test(u.hostname)||/[:\[\]]/.test(u.hostname)||/\.(?:local|internal|localhost)$/i.test(u.hostname))return "";
 return u.href;}catch{return "";}
}
function mediaList(entries,base){
 const out=[];
 for(const item of entries){
  const url=mediaURL(item.url,base);if(!url)continue;
  const type=String(item.type??"").toLowerCase(),path=new URL(url).pathname;
  const kind=type==="video"||type.startsWith("video/")||/\.mp4$/i.test(path)?"video":type==="image"||type.startsWith("image/")||/\.(?:jpe?g|png|webp)$/i.test(path)?"photo":"";
  if(!kind||kind==="video"&&type&&type!=="video"&&type!=="video/mp4"&&!/\.mp4$/i.test(path))continue;
  const size=Number(item.size)||0;if(size>(kind==="video"?50:5)*1024*1024)continue;
  if(!out.some(x=>x.url===url))out.push({kind,url});
 }
 return out.sort((a,b)=>Number(b.kind==="video")-Number(a.kind==="video")).slice(0,3);
}
function htmlMedia(html){
 const rows=[];
 for(const m of String(html??"").matchAll(/<(img|video|source)\b[^>]*>/gi)){
  const tag=m[0], attr=n=>tag.match(new RegExp("\\b"+n+"\\s*=\\s*[\"']([^\"']+)[\"']","i"))?.[1];
  const isImage=m[1].toLowerCase()==="img";
  const url=attr("data-src")||attr("src");if(url&&!/avatar|emoji|logo|placeholder|pixel|tracking/i.test(url))rows.push({url,type:isImage?"image":attr("type")||"video"});
 }
 return rows;
}
function rssMedia(e,base){
 const rows=[];
 const add=(x,forced)=>{for(const v of arr(x)){if(typeof v==="string"){rows.push({url:v,type:forced});continue;}if(v&&typeof v==="object")rows.push({url:v["@_url"]??v["@_href"]??v["@_src"]??v["#text"]??v.url,type:forced||v["@_type"]||v["@_medium"],size:v["@_length"]??v["@_fileSize"]});}};
 for(const n of [e,...arr(e["media:group"])]){
  add(n.enclosure);add(n["media:content"]);add(n["media:thumbnail"],"image");add(n["media:video"],"video");add(n["media:image"],"image");add(n.image,"image");
 }
 for(const l of arr(e.link))if(l?.["@_rel"]==="enclosure")add(l);
 rows.push(...htmlMedia(val(e.description??e.summary)),...htmlMedia(val(e["content:encoded"]??e.content)));
 return mediaList(rows,base);
}
function telegramMedia(chunk,base){
 const rows=htmlMedia(chunk).filter(x=>x.type!=="image");
 for(const m of chunk.matchAll(/<a\b[^>]*class="[^"]*\btgme_widget_message_photo_wrap\b[^"]*"[^>]*>/gi)){
  const url=m[0].match(/background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i)?.[1];
  if(url)rows.push({url,type:"image"});
 }
 return mediaList(rows,base);
}
async function fetchText(url){const r=await fetch(url,{headers:{"User-Agent":"RasadeforiNews/1.0"},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("HTTP "+r.status);const s=await r.text();if(s.length>1500000)throw Error("Feed too large");return s;}
async function rss(name,url,lang="fa"){try{const doc=parser.parse(await fetchText(url));const entries=arr(doc?.rss?.channel?.item??doc?.feed?.entry??doc?.["rdf:RDF"]?.item);return entries.slice(0,35).map(e=>({title:clean(val(e.title)),body:clean(val(e.description??e.summary??e["content:encoded"]??e.content)),link:val(arr(e.link)[0]),media:rssMedia(e,url),stamp:Date.parse(val(e.pubDate??e.published??e.updated??e["dc:date"]))/1000,name,lang}));}catch{console.log("RSS unavailable:",name);return Object.assign([],{error:"fetch_or_parse"});}}
async function channel(name,id,lang="fa"){try{const html=await fetchText("https://t.me/s/"+id);const blocks=html.split(/<div\b(?=[^>]*\bdata-post=")[^>]*>/gi);const ids=[...html.matchAll(/<div\b(?=[^>]*\bdata-post=")[^>]*\bdata-post="([^"]+)"[^>]*>/gi)];const result=[];for(let i=1;i<blocks.length;i++){const post=ids[i-1]?.[1]??"";if(!post.toLowerCase().startsWith(id.toLowerCase()+"/"))continue;const chunk=blocks[i];const date=chunk.match(/<time\b[^>]*datetime="([^"]+)"/i)?.[1];const text=chunk.match(/<div\b[^>]*class="[^"]*\btgme_widget_message_text\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1];if(!date||!text)continue;const lines=clean(text).split("\n").map(x=>x.trim()).filter(x=>x&&!/^[@#]|^https?:/u.test(x));if(lines[0])result.push({title:lines[0],body:lines.slice(1).join("\n"),link:"https://t.me/"+post,media:telegramMedia(chunk,"https://t.me/"+post),stamp:Date.parse(date)/1000,name,lang});}return result.slice(-25);}catch{console.log("Public channel unavailable:",name);return Object.assign([],{error:"fetch_or_parse"});}}
async function sha(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
// Translation is deliberately fail-closed. Only public headline/excerpt is sent to AI.
const FOREIGN_TOPIC=/\b(iran|iranian|tehran|hormuz|israel|israeli|gaza|palestin\w*|lebanon|hezbollah|yemen|houthi\w*|syria|iraq|qatar|saudi|ukrain\w*|russia\w*|china|trump|washington|pentagon|nuclear|sanction\w*|ceasefire|missile\w*|military|diplomac\w*|oil|opec|tariff\w*|central bank|united nations)\b/i;
const FOREIGN_SKIP=/\b(football|soccer|basketball|tennis|premier league|world cup|olympic\w*|sports|horoscope|celebrity|daily news brief)\b/i;
function isPersian(s){
 const t=String(s??"");const ar=(t.match(/[\u0600-\u06ff]/g)||[]).length,latin=(t.match(/[A-Za-z]/g)||[]).length;
 return ar>=12&&ar>latin*2;
}
function numericClaims(s){
 return (String(s??"").replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/(?<=\d)[,٬](?=\d{3}\b)/g,"").match(/\d+(?:[.٫]\d+)?/g)||[]).map(x=>x.replace("٫",".")).sort().join("|");
}
async function translatePart(env,text,lang){
 const input=plain(text);if(!input)return "";
 if(!env.AI)throw Error("translation unavailable");
 let timer,result;
 try{
  result=await Promise.race([env.AI.run("@cf/meta/m2m100-1.2b",{text:input,source_lang:lang,target_lang:"fa"}),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("translation timeout")),5000)})]);
 }finally{clearTimeout(timer);}
 const output=plain(result?.translated_text??result?.translation_text??"");
 if(!isPersian(output)||/[a-z]{3,}\s+[a-z]{3,}/i.test(output)||numericClaims(input)!==numericClaims(output))throw Error("translation validation failed");
 return output;
}
function boundedExcerpt(text,limit){
 const v=plain(text);if(v.length<=limit)return v;
 const sentences=v.match(/[^.!?]+[.!?]+/g)||[];
 let out="";for(const part of sentences){if((out+part).length>limit)break;out+=part;}
 return out.trim();
}
function compareCoverage(x,others){
 const a=words(x.title),nums=numericClaims(x.title);
 return [...new Set(others.filter(y=>y.name!==x.name&&Math.abs(y.stamp-x.stamp)<=4500&&numericClaims(y.title)===nums&&similar(a,words(y.title))).map(y=>y.name))];
}
// Shared agencies and identical copy are evidence of syndication only.
function coverageGroups(x,pool){
 const agencies=[[/\breuters\b|رویترز/i,"رویترز"],[/\bafp\b|فرانس پرس/i,"فرانس پرس"],[/associated press|\bAP\b|آسوشیتد پرس/,"آسوشیتد پرس"]];
 const origin=y=>agencies.find(([re])=>re.test([y.original,y.title,y.body].join(" ")))?.[1];
 const same=[],other=[];
 for(const y of pool){
  if(!x.corroboration.includes(y.name)||!similar(words(x.title),words(y.title)))continue;
  const shared=origin(x)&&origin(x)===origin(y)||norm(x.title)===norm(y.title);
  (shared?same:other).push(y.name);
 }
 return {shared:[...new Set(same)],unresolved:[...new Set(other)].filter(n=>!same.includes(n))};
}
function foreignFormat(x){
 const msg=format(x.title,x.body);
 if(!msg)return "";
 // Similar coverage is not independent verification. Attribute the original report;
 // until primary evidence is actually verified, keep the uncertainty label.
 return msg.replace(/^🔘/u,"🔘"+x.name+" گزارش داد: ").replace("\n@Rasadefori","\n⭐ تایید نشده\n@Rasadefori");
}
async function prepareForeign(env,storage,items,stats){
 const output=[];let newCalls=0;const until=Date.now()+10000;
 const candidates=items.filter(x=>FOREIGN_TOPIC.test(x.title+" "+x.body)&&!FOREIGN_SKIP.test(x.title+" "+x.body)).sort((a,b)=>b.stamp-a.stamp).slice(0,20);
 for(const x of candidates){
  const k="translation:"+await sha(x.link+"|"+x.title+"|"+x.body);
  try{
   let cached=await storage.get(k);
   if(cached?.failed&&Date.now()-cached.at<900000){stats.translation_failed++;continue;}
   if(!cached||cached.failed){
    if(newCalls>=6||Date.now()>=until){stats.quota_skipped++;continue;}
    const rawTitle=plain(x.title);if(rawTitle.length>480)continue;
    const rawBody=boundedExcerpt(x.body,600);
    const cost=rawBody?2:1;
    if(newCalls+cost>6||!await charge(storage,"translations",Number(env.TRANSLATION_DAILY_LIMIT??300),cost)){stats.quota_skipped++;continue;}
    newCalls+=cost;
    const title=await translatePart(env,rawTitle,x.lang);
    const body=rawBody?await translatePart(env,rawBody,x.lang):"";
    cached={title,body,at:Date.now()};stats.newTranslations=(stats.newTranslations||0)+1;
    await storage.put(k,cached);
    const index=(await storage.get("translations")||[]).filter(key=>key!==k);
    if(index.length>=500)await storage.delete(index.splice(0,index.length-499));
    await storage.put("translations",[...index,k]);
   }
   output.push({...x,original:x.title+" "+x.body,title:cached.title,body:cached.body,foreign:true});
  }catch{
   stats.translation_failed++;
   await storage.put(k,{failed:true,at:Date.now()});
   const index=await storage.get("translations")||[];
   if(!index.includes(k)){
    if(index.length>=500)await storage.delete(index.splice(0,index.length-499));
    await storage.put("translations",[...index,k]);
   }
  }
 }
 stats.translated=output.length;
 return output;
}
function needsWatermark(x){return x?.foreign===true&&Array.isArray(x.corroboration)&&x.corroboration.length===0;}
async function watermarkPhoto(env,data){
 if(!env.IMAGES)return null;
 try{
  const label="@rasadefori";
  // A small high-contrast signature: navy shadow, warm cream text, no cropping.
  const out=await env.IMAGES.input(data.stream()).transform({width:1080,fit:"scale-down"})
    .draw(env.IMAGES.text(label,{color:"#082e43",size:30}),{bottom:15,right:17,opacity:0.95})
    .draw(env.IMAGES.text(label,{color:"#ffe1a0",size:30}),{bottom:17,right:19})
    .output({format:"image/jpeg",quality:86});
  return await readMedia(out.response(),"photo");
 }catch{return null;}
}
async function prepareMedia(env,media,mark,storage){
 for(const m of media.slice(0,2)){
  if(!mediaURL(m.url,m.url)||mark&&m.kind==="photo"&&!env.IMAGES)continue;
  try{
   let blob=await readMedia(await fetch(m.url,{redirect:"manual",signal:AbortSignal.timeout(12000)}),m.kind);
   if(!blob)continue;
   const marked=mark&&m.kind==="photo";
   if(marked){
    if(!env.IMAGES||storage&&!await charge(storage,"images",Number(env.IMAGE_DAILY_LIMIT??100)))continue;
    blob=await watermarkPhoto(env,blob);
    if(!blob)continue;
   }
   return {blob,kind:m.kind,marked};
  }catch{ /* No request has reached Bale yet. */ }
 }
 return null;
}
async function baleRequest(env,method,body,receipt){
 if(env.enforceTrial&&!trialOpen())throw Error("expired");
 receipt.method=method;
 if(!env.BALE_TOKEN)throw Error("missing_binding");
 const r=await fetch("https://tapi.bale.ai/bot"+env.BALE_TOKEN+"/"+method,{method:"POST",redirect:"manual",headers:body instanceof FormData?{}:{"Content-Type":"application/json"},body:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 receipt.http=r.status;
 let res;try{res=await r.json();}catch{}
 if(r.ok&&res?.ok===true){
  receipt.messageId=String(res.result?.message_id??"").slice(0,30);
  return true;
 }
 const code=r.ok?Number(res?.error_code):r.status;
 if(res?.ok===false&&[400,413,415,422].includes(code)){receipt.rejected=code;return false;}
 if(code===429)receipt.retryAfter=Math.max(60,Number(res?.parameters?.retry_after)||60);
 throw Error([401,403,429].includes(code)?"bale_"+code:"unknown");
}
// Explicit destinations only; becoming a channel admin never opts a channel in.
function destinations(env){
 const primary=String(env.BALE_CHAT_ID||"@78900000").trim()||"@78900000";
 const raw=[primary,...String(env.BALE_CHAT_IDS||"").split(/[,;\s]+/)];
 const out=[],seen=new Set();
 for(const v of raw){
  if(!/^(?:@[A-Za-z0-9_]{3,64}|-?\d{1,20})$/.test(v))continue;
  const key=v.toLowerCase();if(seen.has(key))continue;
  seen.add(key);out.push(v);
  if(out.length>=5)break;
 }
 return out;
}
async function sendToChannels(env,text,media=[],mark=false,storage=null,progress=null){
 const results=[];
 if(!trialOpen())return results;
 const prepared=await prepareMedia(env,media,mark,storage);
 for(const chat of destinations(env)){
  if(!trialOpen()||storage&&await storage.get("paused"))break;
  const receipt={chat};
  if(media.length&&!prepared)receipt.mediaSkipped=true;
  const key="delay:"+chat.toLowerCase();
  try{
   if(storage&&(await storage.get(key))>Date.now())throw Error("cooldown");
   const kind=await deliver({...env,enforceTrial:true,BALE_CHAT_ID:chat},text,prepared,receipt);
   results.push({...receipt,ok:true,kind});
  }catch(e){
   if(storage&&receipt.retryAfter)await storage.put(key,Date.now()+receipt.retryAfter*1000);
   results.push({...receipt,ok:false,error:/^(bale_\d+|expired|cooldown|missing_binding|rejected)$/.test(e.message)?e.message:"unknown"});
  }
  if(progress)await progress(results);
 }
 return results;
}
async function send(env,text,media=[],mark=false){
 return deliver(env,text,await prepareMedia(env,media,mark),{});
}
async function deliver(env,text,prepared,receipt){
 const chat_id=env.BALE_CHAT_ID||"@78900000";
 if(prepared){
  const {blob,kind,marked}=prepared;
  const form=new FormData();
  form.append("chat_id",chat_id);
  if(kind==="photo")form.append("from_chat_id",chat_id);
  form.append("caption",text);
  form.append(kind,blob,"rasadefori."+blob.type.split("/")[1].replace("jpeg","jpg"));
  if(await baleRequest(env,kind==="video"?"sendVideo":"sendPhoto",form,receipt))return marked?"watermarked_photo":kind;
 }
 if(!await baleRequest(env,"sendMessage",{chat_id,text},receipt))throw Error("rejected");
 return "text";
}
// Membership is checked live for every private bot request; never grant access on API failure.
function memberStatus(m){
 const status=String(m?.status??"").toLowerCase();
 if(["creator","owner","administrator","member"].includes(status))return true;
 if(status==="restricted")return m.is_member===true;
 if(["left","kicked","banned"].includes(status))return false;
 return null;
}
async function botAPI(env,method,body){
 const r=await fetch("https://tapi.bale.ai/bot"+env.BALE_TOKEN+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 let j;try{j=await r.json();}catch{}
 if(!r.ok||!j?.ok)throw Error("Bot API request failed: "+method+" "+r.status);
 return j.result;
}
function membershipChannel(env){
 return env.BALE_MEMBER_CHANNEL||env.BALE_CHAT_ID||"@78900000";
}
function channelLink(env){
 const id=String(membershipChannel(env)).replace(/^@/,"");
 return /^[a-zA-Z0-9_]+$/.test(id)?"https://ble.ir/"+id:"";
}
function memberReply(status,env,latest=""){
 const url=channelLink(env);
 const rows=[];
 if(url)rows.push([{text:status===true?"مشاهده کانال رصد فوری":"عضویت در کانال رصد فوری",url}]);
 if(status!==true)rows.push([{text:"عضو شدم | بررسی عضویت",callback_data:"check_membership"}]);
 else rows.push([{text:"آخرین خبر",callback_data:"latest_news"}]);
 const text=status===true?(latest||"عضویت شما تأیید شد. به ربات رصد فوری خوش آمدید. برای دریافت آخرین خبر، دکمه زیر را انتخاب کنید."):status===false?"برای استفاده از ربات رصد فوری، ابتدا عضو کانال شوید و سپس دکمه «عضو شدم» را بزنید.":"در حال حاضر بررسی عضویت ممکن نیست. لطفاً مجدداً تلاش کنید.";
 return {text,reply_markup:{inline_keyboard:rows}};
}
async function handlePrivateUpdate(env,u){
 const q=u.callback_query,m=q?.message??u.message,from=q?.from??m?.from;
 if(m?.chat?.type!=="private"||!from||from.is_bot||String(m.chat.id)!==String(from.id))return;
 if(q&&!(["check_membership","latest_news"].includes(q.data)))return;
 if(q?.id)try{await botAPI(env,"answerCallbackQuery",{callback_query_id:q.id});}catch{}
 let status=null;
 try{status=memberStatus(await botAPI(env,"getChatMember",{chat_id:membershipChannel(env),user_id:from.id}));}catch{}
 let latest="";
 if(status===true&&(q?.data==="latest_news"||/^\/news(?:@\w+)?(?:\s|$)/i.test(m.text??""))){
  try{const r=await env.NEWS_ENGINE.get(env.NEWS_ENGINE.idFromName("primary")).fetch("https://internal/latest");if(r.ok)latest=(await r.json()).text||"هنوز خبر تازه‌ای ثبت نشده است.";}catch{}
 }
 const reply=memberReply(status,env,latest);
 await botAPI(env,"sendMessage",{chat_id:m.chat.id,...reply});
}
async function saveState(db,state){
 const keys=state.keys.slice(-6000);
 const parts=Math.ceil(keys.length/1000);
 const batch={state:{parts,urgent_at:state.urgent_at??0,recent:(state.recent||[]).slice(-100).map(x=>({at:x.at,words:x.words.slice(0,35).map(w=>w.slice(0,10))}))}};
 for(let i=0;i<parts;i++)batch["keys:"+i]=keys.slice(i*1000,i*1000+1000);
 await db.put(batch);
}
function conflict(x,pool){
 const sig=words(x.title);
 return pool.some(y=>y!==x&&/تکذیب|رد کرد|صحت ندارد|کذب|واقعیت ندارد/.test(y.title+" "+y.body)
  &&overlap(sig,words(y.title+" "+y.body))>=Math.max(3,Math.ceil(sig.size*.55)));
}
function immediate(x){return any(norm(x.title),urgent)&&!any(norm(x.title),uncertain)&&x.points>=14;}
export class NewsEngine extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;this.running=false;}
 async fetch(request){
  const url=new URL(request.url),path=url.pathname,db=this.ctx.storage;
  const status=async()=>({version:VERSION,cycle:await db.get("cycle_status")||null,last_delivery:await db.get("last_delivery")||null});
  if(path==="/status"){
   const [id]=await db.get("history")||[];
   const last=id?await db.get("post:"+id):null;
   const outcome=last?{at:last.at,pending:last.pending,results:last.results.map(({ok,kind,error,http,method,rejected,mediaSkipped})=>
    ({ok,kind,error,http,method,rejected,mediaSkipped}))}:null;
   return Response.json({...await status(),last_complete:await db.get("finished")||null,last_attempt:outcome});
  }
  if(path==="/latest")return Response.json({text:await db.get("latest_news")||""});
  if(path==="/admin/data"){
   const page=Math.min(4,Math.max(0,parseInt(url.searchParams.get("page"))||0));
   return Response.json({...await status(),...await historyPage(db,page),page,totals:await db.get("totals")||{},
    paused:!!await db.get("paused"),enabled:this.enabled(),until:TRIAL_END,open:trialOpen(),
    channels:destinations(this.env),disabled:await db.get("disabled")||[],lastCycle:await db.get("finished"),
    errors:await db.get("errors")||[],usage:[await db.get("usage:translations"),await db.get("usage:images")]});
  }
  if(path==="/admin/stop"){await db.put("paused",true);return Response.json({ok:true});}
  if(this.running)return Response.json({error:"busy"},{status:409});
  this.running=true;
  try{
   if(path==="/admin/start"){
    if(!trialOpen()||!this.enabled())return Response.json({error:"disabled"},{status:403});
    await db.put("paused",false);return Response.json({ok:true});
   }
   if(path==="/admin/channels"){
    const {disabled}=await request.json();
    if(!Array.isArray(disabled)||disabled.some(c=>!destinations(this.env).includes(c)))return Response.json({error:"invalid"},{status:400});
    await db.put("disabled",disabled);return Response.json({ok:true});
   }
   if(path==="/admin/test"){
    const chat="@78900000";
    if(!trialOpen()||!this.enabled()||await db.get("paused")||!(await this.active()).includes(chat))
     return Response.json({error:"disabled"},{status:403});
    if(Date.now()-(await db.get("testAt")||0)<60000||!await this.slot())return Response.json({error:"limit"},{status:429});
    await db.put("testAt",Date.now());
    const text="🔘*آزمون اتصال رصد فوری*\n@Rasadefori";
    const results=await this.dispatch([chat],text,{name:"آزمون",test:true});
    return Response.json({ok:!!results[0]?.ok,error:results[0]?.error});
   }
   if(path==="/members")return Response.json(await this.memberCycle());
   if(path!=="/run")return new Response(null,{status:404});
   const previous=await db.get("cycle_status");
   if(previous?.stage&&previous.stage!=="finished"&&previous.status!=="error"){
    await db.put("errors",[{at:previous.at,reason:"interrupted_"+previous.stage},...(await db.get("errors")||[])].slice(0,30));
   }
   await db.put("cycle_status",{at:new Date().toISOString(),stage:"fetching"});
   const result=await this.cycle();
   const finished={...result,at:new Date().toISOString(),stage:"finished"};
   await db.put("cycle_status",finished);
   await db.put("finished",finished);
   return Response.json(result);
  }catch(e){
   const reason=/Previous history unavailable/.test(e.message)?"history_unavailable":/timeout|aborted/i.test(e.message)?"timeout":"internal_error";
   const entry={status:"error",reason,path,at:new Date().toISOString()};
   await db.put("errors",[entry,...(await db.get("errors")||[])].slice(0,30));
   if(path==="/run")await db.put("cycle_status",entry);
   return Response.json({error:reason},{status:500});
  }finally{this.running=false;}
 }
 enabled(){return this.env.PUBLISH_ENABLED==="yes"&&!!this.env.BALE_TOKEN;}
 async active(){
  const disabled=await this.ctx.storage.get("disabled")||[];
  return destinations(this.env).filter(c=>!disabled.some(d=>d.toLowerCase()===c.toLowerCase()));
 }
 async slot(){
  const db=this.ctx.storage;
  const times=(await db.get("slots")||[]).filter(t=>Date.now()-t<60000);
  if(times.length>=5)return false;
  await db.put("slots",[...times,Date.now()]);return true;
 }
 async count(delta){
  const db=this.ctx.storage,totals=await db.get("totals")||{};
  for(const [k,v] of Object.entries(delta))totals[k]=(totals[k]||0)+v;
  await db.put("totals",totals);
 }
 async dispatch(channels,text,x){
  const db=this.ctx.storage;
  const event={at:new Date().toISOString(),source:x.name,text,channels,link:x.link,foreign:!!x.foreign,
   groups:x.groups,coverage:x.corroboration||[],test:!!x.test,pending:true,results:[]};
  event.id=await record(db,event);
  const env={...this.env,BALE_TOKEN:this.env.BALE_TOKEN,IMAGES:this.env.IMAGES,BALE_CHAT_ID:channels[0],BALE_CHAT_IDS:channels.slice(1).join(",")};
  const results=await sendToChannels(env,text,x.media,needsWatermark(x),db,async results=>{
   event.results=results;
   await db.put("post:"+event.id,event);
  });
  await db.put("post:"+event.id,{...event,pending:false,results});
  if(!x.test){
   const ok=results.filter(d=>d.ok);
   await this.count({published:+!!ok.length,unverified:+(!!ok.length&&text.includes("⭐ تایید نشده")),
    photos:ok.filter(d=>d.kind.endsWith("photo")).length,videos:ok.filter(d=>d.kind==="video").length,
    failed:results.length-ok.length});
  }
  return results;
 }
 async memberCycle(){
  if(this.env.PUBLISH_ENABLED!=="yes"||!this.env.BALE_TOKEN)return {status:"disabled"};
  const offset=await this.ctx.storage.get("member_offset")||0;
  // Never remove an existing webhook or interfere with another bot integration.
  const info=await botAPI(this.env,"getWebhookInfo",{});
  if(info?.url)return {status:"existing_webhook"};
  const updates=await botAPI(this.env,"getUpdates",{offset,limit:8,timeout:0});
  if(!Array.isArray(updates))return {status:"invalid_updates"};
  let processed=0;
  for(const u of updates.sort((a,b)=>a.update_id-b.update_id)){
   if(!Number.isSafeInteger(u.update_id)||u.update_id<offset)continue;
   await this.ctx.storage.put("member_offset",u.update_id+1);
   // Ignore stale private requests from before the recent deployment.
   const date=u.callback_query?.message?.date??u.message?.date;
   if(!u.callback_query&&date&&Date.now()/1000-date>3600)continue;
   try{await handlePrivateUpdate(this.env,u);processed++;}catch{console.log("Private reply failed; user may retry");}
  }
  return {status:"ok",processed};
 }
 async cycle(){
  if(this.env.PUBLISH_ENABLED!=="yes"||!this.env.BALE_TOKEN)return {status:"disabled",published:0};
  if(!trialOpen())return {status:"trial_ended",published:0};
  const db=this.ctx.storage;
  if(await db.get("paused"))return {status:"paused",published:0};
  const channels=await this.active();
  if(!channels.length)return {status:"no_channels",published:0};
  let state=await this.ctx.storage.get("state");
  if(!state){
   // Import previous GitHub deduplication history on first run; fail closed if unavailable.
   const r=await fetch("https://raw.githubusercontent.com/commentdata52-a11y/bale-news-bot1/main/sent.json",{cache:"no-store"});
   if(!r.ok)throw Error("Previous history unavailable; do not publish until migration succeeds.");
   state=await r.json();if(Array.isArray(state))state={keys:state,recent:[],urgent_at:0};
   await saveState(db,state);
  }
  const now=Date.now()/1000;
  let recent=(state.recent??[]).filter(x=>x.at>=now-43200);
  const known=new Set(state.keys??[]);
  for(let i=0;i<(state.parts||0);i++)for(const key of await db.get("keys:"+i)||[])known.add(key);
  const tasks=[...FEEDS.map(x=>()=>rss(...x)),...CHANNELS.map(x=>()=>channel(...x))];
  // Limit simultaneous feed requests to avoid exceeding Worker connection limits.
  const results=new Array(tasks.length);
  let cursor=0;
  await Promise.all(Array.from({length:5},async()=>{
   while(cursor<tasks.length){
    const i=cursor++;
    results[i]=await tasks[i]();
   }
  }));
  await db.put("cycle_status",{at:new Date().toISOString(),stage:"translating",fetched:results.flat().length});
  const fresh=results.flat().filter(x=>x.title.length<=1600&&x.body.length<=12000&&x.stamp>=now-4500&&x.stamp<=now+300&&/^https?:\/\//.test(x.link));
  const domestic=fresh.filter(x=>!x.lang||x.lang==="fa");
  const foreign=fresh.filter(x=>x.lang&&x.lang!=="fa");
  const translationStats={quota_skipped:0,foreign_received:foreign.length,translated:0,translation_failed:0,corroborated:0,unverified:0};
  const translated=await prepareForeign(this.env,this.ctx.storage,foreign,translationStats);
  await db.put("cycle_status",{at:new Date().toISOString(),stage:"ranking",...translationStats});
  const pool=[...domestic,...translated];
  for(const x of translated){x.corroboration=compareCoverage(x,pool);x.groups=coverageGroups(x,pool);if(x.corroboration.length)translationStats.corroborated++;translationStats.unverified++;}
  const candidates=pool.filter(x=>!x.foreign||!conflict(x,pool));
  const ranked=candidates.map(x=>({...x,points:score(x.title,x.body)})).filter(x=>x.points>=7).sort((a,b)=>Number(immediate(b))-Number(immediate(a))||b.points-a.points||b.stamp-a.stamp);
  const stats={conflicts:pool.length-candidates.length,...translationStats,sources:results.map(x=>x.length),source_counts:[...FEEDS,...CHANNELS].map((x,i)=>({name:x[0],type:i<FEEDS.length?"rss":"channel",count:results[i]?.length??0,error:results[i]?.error||null})),fetched:results.flat().length,fresh:fresh.length,qualified:ranked.length,duplicates:0,filtered:0,urgent_hold:0};
  await this.ctx.storage.put("cycle_status",{at:new Date().toISOString(),stage:"ranked",...stats});
  let published=0,attempted=0;
  await this.count({fetched:stats.fetched,translated:translationStats.newTranslations||0,translation_failed:stats.translation_failed});
  stats.destination_count=channels.length;
  stats.delivery_success=0;stats.delivery_failed=0;
  for(const x of ranked){
   if(attempted>=5||!trialOpen()||await db.get("paused"))break;
   if(Date.now()/1000-(state.urgent_at??0)<900&&!immediate(x)){stats.urgent_hold++;continue;}
   const sig=words(x.title);
   if(recent.some(y=>similar(sig,new Set(y.words)))){stats.duplicates++;continue;}
   let msg=x.foreign?foreignFormat(x):format(x.title,x.body);
   if(msg&&!x.foreign&&/ادعا کرد|گزارش تأییدنشده|منابع آگاه|تایید نشده|تأیید نشده/.test(msg)){
    if(conflict(x,pool)){stats.filtered++;continue;}
    msg=msg.replace(/^🔘/u,"🔘به گزارش "+x.name+"، ").replace("\n@Rasadefori","\n⭐ تایید نشده\n@Rasadefori");
   }if(!msg){stats.filtered++;continue;}
   const keys=await Promise.all([sha(x.link),sha(x.title.replaceAll("ي","ی").replaceAll("ك","ک").toLowerCase().replace(/[^\p{L}\p{N}_]/gu,"")),sha(norm(x.title))]);
   if(keys.some(k=>known.has(k))){stats.duplicates++;continue;}
   if(Date.now()/1000-x.stamp>4500)continue;
   if(!trialOpen()||!await this.slot())break;
   // Reserve before sending: on uncertain network outcome, prefer no duplicate.
   for(const k of keys)known.add(k);
   recent.push({at:Date.now()/1000,words:[...sig]});
   state={keys:[...known].slice(-6000),recent:recent.slice(-350),urgent_at:state.urgent_at??0};
   await saveState(db,state);
   attempted++;
   const delivery=await this.dispatch(channels,msg,x);
   const ok=delivery.filter(d=>d.ok);
   stats.delivery_success+=ok.length;stats.delivery_failed+=delivery.length-ok.length;
   if(ok.length){
    published++;
    if(immediate(x)){state.urgent_at=Date.now()/1000;await saveState(db,state);}
    await this.ctx.storage.put("last_delivery",{at:new Date().toISOString(),kind:ok[0].kind,channels_succeeded:ok.length,channels_failed:delivery.length-ok.length});
    await this.ctx.storage.put("latest_news",msg);
    console.log("Published priority",x.points,"successful destinations",ok.length);
   }
   await this.ctx.storage.put("cycle_status",{at:new Date().toISOString(),stage:"sending",published,attempted,...stats});
  }
  return {status:"ok",published,attempted,...stats};
 }
}
export {coverageGroups,rss,saveState,conflict,immediate,destinations,sendToChannels,needsWatermark,watermarkPhoto,trialOpen,score,format,foreignFormat,compareCoverage,translatePart,isPersian,rssMedia,telegramMedia,mediaList,send,memberStatus,memberReply,handlePrivateUpdate};
export default {
 async scheduled(controller,env,ctx){ctx.waitUntil((async()=>{const r=await env.NEWS_ENGINE.get(env.NEWS_ENGINE.idFromName("primary")).fetch("https://internal/run");if(!r.ok)throw Error("News cycle failed");console.log("News cycle",r.status);})());ctx.waitUntil((async()=>{try{const r=await env.NEWS_ENGINE.get(env.NEWS_ENGINE.idFromName("membership")).fetch("https://internal/members");console.log("Membership cycle",await r.text());}catch{console.log("Membership cycle unavailable");}})());},
 async fetch(request,env){if(new URL(request.url).pathname.startsWith("/admin"))return admin(request,env);if(new URL(request.url).pathname==="/status"){try{const r=await env.NEWS_ENGINE.get(env.NEWS_ENGINE.idFromName("primary")).fetch("https://internal/status");return new Response(r.body,{status:r.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}catch{return Response.json({status:"diagnostic_unavailable"},{status:503});}}return Response.json({version:VERSION,service:"Rasadefori",schedule:"every minute",max_per_cycle:5,multi_channel:true,max_channels:5,configured_channels:destinations(env).length,publication_until:TRIAL_END,publication_window:trialOpen()?"open":"ended",max_video_mb:50,foreign_translation:"fa",foreign_photo_watermark:"@rasadefori",foreign_verification:"corroboration_check_unverified_label",media:["photo","video"],media_fallback:"text",membership_required:true});}
};
