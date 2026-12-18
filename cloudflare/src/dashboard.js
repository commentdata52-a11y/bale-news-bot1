const digest=s=>crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
export async function admin(request,env){
 const url=new URL(request.url);
 const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"};
 const reply=(status,message)=>new Response(message,{status,headers});
 if(url.protocol!=="https:"||!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<20)return reply(503,"Admin unavailable");
 const input=request.headers.get("authorization")||"";
 const [a,b]=await Promise.all([digest(input),digest("Basic "+btoa("admin:"+env.ADMIN_PASSWORD))]);
 const left=new Uint8Array(a),right=new Uint8Array(b);
 let diff=0;for(let i=0;i<32;i++)diff|=left[i]^right[i];
 if(diff){headers["WWW-Authenticate"]='Basic realm="RasadeFori"';return reply(401,"Authentication required");}
 if(request.method==="GET"&&/^\/admin\/?$/.test(url.pathname)){
  const nonce=crypto.randomUUID();
  headers["Content-Type"]="text/html; charset=utf-8";
  headers["Content-Security-Policy"]="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  return reply(200,html.replaceAll("NONCE",nonce));
 }
 const read=url.pathname==="/admin/data"&&request.method==="GET";
 if(!read&&!(request.method==="POST"&&/^\/admin\/(start|stop|test|channels)$/.test(url.pathname)
  &&request.headers.get("Origin")===url.origin&&request.headers.get("Content-Type")==="application/json"
  &&request.headers.get("X-Panel")==="1"))return reply(403,"Forbidden");
 const stub=env.NEWS_ENGINE.get(env.NEWS_ENGINE.idFromName("primary"));
 const r=await stub.fetch("https://internal"+url.pathname+url.search,{method:request.method,body:read?undefined:await request.text()});
 headers["Content-Type"]="application/json";
 return new Response(r.body,{status:r.status,headers});
}
const html=`<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>رصد فوری | مدیریت انتشار</title>
<style nonce="NONCE">
*{box-sizing:border-box}body{margin:0;background:#f8f6ef;color:#102b40;font:14px/1.95 Abar,Tahoma,sans-serif}
header{background:#09263d;color:#fff4d8;border-bottom:4px solid #d5ab61}main,header div{width:min(1160px,94%);margin:auto;padding:20px 0}
h1,h2,p{margin:0}h1{font-size:25px}h1 span{color:#eac67e}h2{font-size:17px;margin-bottom:12px}
.row,nav,label{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.row{justify-content:space-between}
button,input{font:inherit;padding:6px 14px;border:1px solid #cdd7db;border-radius:10px;background:white;color:inherit;max-width:100%}button{cursor:pointer;background:#123957;color:white;border:0}button:hover{background:#25597e}button:disabled{opacity:.55;cursor:default}
#test,#save{background:#edcc87;color:#09263d}#stop{background:#923d3c}
section,article{background:white;border:1px solid #e8e4d9;border-radius:17px;padding:18px;min-width:0;overflow-wrap:anywhere}
#cards,.columns{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin:16px 0}.columns{grid-template-columns:1.75fr 1fr;align-items:start}
strong{display:block;font-size:26px}small,footer{color:#516779;font-size:12px}aside section{margin-bottom:14px}
li{border-top:1px solid #eee;padding:10px 0;list-style:none;white-space:pre-line}ul{padding:0;margin:6px 0}
.bad{color:#a63634}.good{color:#13725d}#online{color:#ffdc95}#note{font-weight:bold}label{padding:6px 0}
@media(max-width:850px){#cards{grid-template-columns:repeat(3,1fr)}.columns{grid-template-columns:1fr}}
@media(max-width:480px){#cards{grid-template-columns:repeat(2,1fr)}section,article{padding:12px}nav{gap:5px}}
</style>
<header><div class="row"><h1><span>◉ رصد فوری</span> / مدیریت انتشار</h1><b id="online">در حال بررسی</b></div></header>
<main><div class="row"><p id="last"></p><nav><button id="start">شروع</button><button id="stop">توقف</button><button id="test">ارسال آزمایشی</button></nav></div>
<p id="note" role="status"></p><div id="cards"></div>
<footer>آمار از زمان نصب این نسخه است. دریافتی‌ها شامل تکرار در پایش‌های متوالی هستند. تعداد رسانه‌ها به تفکیک ارسال موفق محاسبه می‌شود.</footer>
<div class="columns"><section><div class="row"><h2>تاریخچه انتشار</h2><input id="query" placeholder="جست‌وجو در ۲۵۰ رکورد اخیر"></div><ul id="posts"></ul></section>
<aside><section><h2>کانال‌های مجاز بله</h2><div id="channels"></div><button id="save">ذخیره انتخاب</button><p><small>فهرست مجاز از BALE_CHAT_ID و BALE_CHAT_IDS خوانده می‌شود.</small></p></section>
<section><h2>گزارش خطاها</h2><ul id="errors"></ul></section><section><h2>منابع | آخرین پایش کامل</h2><ul id="feeds"></ul></section>
<section><h2>مصرف امروز به وقت جهانی</h2><div id="usage"></div></section></aside></div>
<footer id="foot"></footer></main>
<script nonce="NONCE">
const $=id=>document.getElementById(id),num=n=>Number(n||0).toLocaleString('fa-IR');
const date=v=>v?new Date(v).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'ثبت نشده';
const add=(el,tag,s,cls='')=>{let n=document.createElement(tag);n.textContent=s;n.className=cls;el.append(n);return n};
const labels={text:'متن',photo:'تصویر',video:'ویدئو',watermarked_photo:'تصویر نشان‌دار',unknown:'نتیجه نامشخص',cooldown:'وقفه بله',rejected:'رد درخواست',busy:'چرخه فعال است، دوباره تلاش کنید',disabled:'ارسال مجاز نیست',limit:'محدودیت تعداد ارسال',expired:'پایان دوره'};
let rows=[],dirty=false,loading=false;
function render(){
 $('posts').replaceChildren();
 for(const x of rows.filter(x=>(x.text+x.source+x.channels.join()).includes($('query').value.trim()))){
  const li=add($('posts'),'li','');
  add(li,'b',x.source+' · '+date(x.at));add(li,'p',x.text);
  for(const d of x.results)add(li,'small',d.chat+' · '+(labels[d.kind||d.error]||d.error)+(d.messageId?' · '+d.messageId:'')+'\\n',d.ok?'good':'bad');
  if(x.pending||x.results.length<x.channels.length)add(li,'small','ارسال ناقص یا بدون تأیید','bad');
  if(x.groups?.shared.length)add(li,'small','احتمال بازنشر مشترک · '+x.groups.shared.join('، ')+'\\n');
  if(x.foreign)add(li,'small','پوشش مشابه بدون احراز استقلال منابع · '+(x.coverage.join('، ')||'یافت نشد'));
 }
 if(!$('posts').children.length)add($('posts'),'li','رکوردی یافت نشد.');
}
async function api(path,body){
 const res=await fetch('/admin/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Panel':'1'},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await res.json();if(!res.ok||data.ok===false)throw Error(labels[data.error]||'عملیات تأیید نشد');return data;
}
async function load(){
 if(loading)return;loading=true;
 try{
 const d=await api('data'),c=d.lastCycle||d.cycle||{};
 rows=d.history;
 for(let p=1;p*50<d.total;p++)rows.push(...(await api('data?page='+p)).history);
 const fresh=Date.now()-Date.parse(d.cycle?.at)<150000;
 $('online').textContent=!d.open?'دوره پایان یافته':!d.enabled?'غیرفعال':d.paused?'متوقف':d.cycle?.status==='error'?'خطای پایش':c.status==='no_channels'?'بدون مقصد':fresh?'پایش فعال':'در انتظار پایش';
 $('last').textContent='آخرین ارسال موفق به وقت تهران · '+date(d.last_delivery?.at);
 $('foot').textContent='پایان آزمایش · '+date(d.until)+' | آخرین چرخه · '+date(d.cycle?.at)+' | '+d.version;
 $('cards').replaceChildren();
 for(const [k,v] of Object.entries({fetched:'دریافتی',published:'منتشرشده',unverified:'تأییدنشده',translated:'ترجمه تازه',photos:'تصویر',videos:'ویدئو'}))add(add($('cards'),'article',v),'strong',num(d.totals[k]));
 if(!dirty){
 $('channels').replaceChildren();
 for(const channel of d.channels){let l=add($('channels'),'label',''),box=add(l,'input','');box.type='checkbox';box.value=channel;box.checked=!d.disabled.includes(channel);box.onchange=()=>dirty=true;add(l,'bdi',channel);}
 }
 $('feeds').replaceChildren();$('errors').replaceChildren();
 for(const f of c.source_counts||[])add($('feeds'),'li',f.name+' · '+(f.type==='rss'?'خوراک':'تلگرام')+' · '+(f.error?'خطای دریافت':f.count?num(f.count):'بدون داده'),f.count?'good':'bad');
 for(const e of d.errors)add($('errors'),'li',date(e.at)+' · '+e.reason,'bad');
 for(const x of rows)for(const r of x.results)if(!r.ok||r.rejected||r.mediaSkipped)add($('errors'),'li',date(x.at)+' · '+r.chat+' · '+(labels[r.error]||r.error||(r.rejected?'رد رسانه '+r.rejected:'رسانه قابل استفاده نبود')),'bad');
 if(c.translation_failed)add($('errors'),'li','خطای ترجمه در چرخه اخیر · '+num(c.translation_failed),'bad');
 if(!$('errors').children.length)add($('errors'),'li','خطایی ثبت نشده است.');
 $('usage').textContent=d.usage.map((v,i)=>(i?'تصویر':'ترجمه')+' '+num(v?.day===new Date().toISOString().slice(0,10)?v.used:0)).join(' | ');
 render();
 }catch{$('online').textContent='دریافت وضعیت ناموفق بود'}finally{loading=false}
}
$('query').oninput=render;
for(const id of ['start','stop','test','save'])$(id).onclick=async()=>{
 if(id==='test'&&!confirm('پیام آزمایشی در @78900000 منتشر شود؟'))return;
 $(id).disabled=true;
 try{await api(id==='save'?'channels':id,id==='save'?{disabled:[...document.querySelectorAll('input[type=checkbox]:not(:checked)')].map(e=>e.value)}:{});
 $('note').textContent=id==='test'?'بله ارسال را تأیید کرد.':'تغییر ثبت شد.';if(id==='save')dirty=false;await load();
 }catch(e){$('note').textContent=e.message}finally{$(id).disabled=false}
};
load();setInterval(load,30000);
</script></html>`;
