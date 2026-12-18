import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
// Test the actual editorial code without the Cloudflare-only module or network.
import {readMedia,charge} from "../src/delivery.js";
import {admin} from "../src/dashboard.js";
const jpg=new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,255,217]);
const source=(await readFile(new URL("../src/worker.js",import.meta.url),"utf8"))
 .replaceAll('from "./','from "'+new URL("../src/",import.meta.url).href)
 .replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
 .replace('import { XMLParser } from "fast-xml-parser";','class XMLParser {}');
const {coverageGroups,NewsEngine,conflict,saveState,destinations,sendToChannels,needsWatermark,trialOpen,score,format,foreignFormat,compareCoverage,translatePart,isPersian,rssMedia,telegramMedia,mediaList,send,memberStatus,memberReply,handlePrivateUpdate}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
test("editorial exclusions and priority",()=>{
 assert.equal(score("تعطیلی مدارس به دلیل بارش برف",""),0);
 assert.equal(score("تیم ملی فوتبال ایران",""),0);
 assert.equal(score("وزارت کشور وقوع تصادف را اعلام کرد",""),0);
 assert.ok(score("وزارت خارجه ایران حمله سایبری را تایید کرد","")>score("بانک مرکزی نرخ ارز را اعلام کرد",""));
});
test("approved format, no hashtags or publisher footer",()=>{
 const out=format("مقام مسئول هشدار داد افزایش حملات سایبری می‌تواند دسترسی مردم به حساب‌های بانکی را مختل کند.","این اختلال ممکن است در هفته‌های آینده رخ دهد. برداشت پول نقد نیز ممکن است با محدودیت مواجه شود.");
 assert.ok(out.startsWith("🔘مقام مسئول هشدار داد *افزایش"));
 assert.ok(out.includes("برداشت پول نقد"));
 assert.ok(out.includes("\n▪️"));
 assert.ok(out.endsWith("@Rasadefori"));
 assert.ok(!out.includes("#"));
 assert.equal(format("رویترز اعلام کرد مذاکرات آغاز شده است",""),"");
});

test("extract original media and prefer supported video",()=>{
 const m=rssMedia({enclosure:{"@_url":"https://news.example.org/clip.mp4","@_type":"video/mp4","@_length":"1000"},"media:thumbnail":{"@_url":"https://news.example.org/p.jpg"}},"https://news.example.org/rss");
 assert.deepEqual(m.map(x=>x.kind),["video","photo"]);
 assert.equal(mediaList([{url:"http://news.example.org/x.jpg",type:"image"},{url:"https://news.example.org/x.mp4",type:"video",size:51*1024*1024}],"https://news.example.org").length,0);
 assert.equal(mediaList([{url:"https://news.example.org/x.mp4",type:"video",size:50*1024*1024}],"https://news.example.org").length,1);
 const t=telegramMedia('<a class="tgme_widget_message_photo_wrap" style="background-image:url(\'https://cdn.example.org/p.jpg\')"></a><video src="https://cdn.example.org/v.mp4"></video>',"https://t.me/test/1");
 assert.deepEqual(t.map(x=>x.kind),["video","photo"]);
});
test("media captions, explicit rejection fallback, no ambiguous retry",async()=>{
 const old=globalThis.fetch,calls=[];
 const env={BALE_TOKEN:"test-only",BALE_CHAT_ID:"@test"};
 try{
  let mode="accept";
  globalThis.fetch=async(url,opt)=>{
   if(url.includes("example.org"))return url.endsWith("mp4")?new Response(new Uint8Array([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0])):new Response(jpg);
   calls.push([url.split("/").pop(),opt.body]);
   if(mode==="timeout")throw Error("timeout");
   if(mode==="reject"&&calls.length===1)return Response.json({ok:false,error_code:400},{status:400});
   return Response.json({ok:true});
  };
  assert.equal(await send(env,"caption",[{kind:"video",url:"https://news.example.org/v.mp4"}]),"video");
  assert.equal(calls[0][0],"sendVideo");
  assert.equal(calls[0][1].get("caption"),"caption");
  assert.equal(calls[0][1].get("video").size,16);
  calls.length=0;mode="reject";
  assert.equal(await send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}]),"text");
  assert.deepEqual(calls.map(c=>c[0]),["sendPhoto","sendMessage"]);
  calls.length=0;mode="timeout";
  await assert.rejects(send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}]));
  assert.equal(calls.length,1);
 }finally{globalThis.fetch=old;}
});

test("membership status and join gate",()=>{
 const env={BALE_CHAT_ID:"@78900000"};
 for(const status of ["creator","administrator","member"])assert.equal(memberStatus({status}),true);
 for(const status of ["left","kicked"])assert.equal(memberStatus({status}),false);
 assert.equal(memberStatus({status:"restricted",is_member:false}),false);
 assert.equal(memberStatus(undefined),null);
 assert.equal(memberReply(false,env).reply_markup.inline_keyboard[0][0].url,"https://ble.ir/78900000");
 assert.equal(memberReply(false,env).reply_markup.inline_keyboard[1][0].callback_data,"check_membership");
 assert.equal(memberReply(true,env).reply_markup.inline_keyboard[1][0].callback_data,"latest_news");
});
test("private bot rechecks membership and fails closed",async()=>{
 const old=globalThis.fetch,calls=[];
 const env={BALE_TOKEN:"test-only",BALE_CHAT_ID:"@78900000"};
 const update={message:{from:{id:123},chat:{id:123,type:"private"},text:"/start"}};
 try{
  globalThis.fetch=async(url,opt)=>{calls.push([url.split("/").pop(),JSON.parse(opt.body)]);return Response.json({ok:true,result:{status:"left"}});};
  await handlePrivateUpdate(env,update);
  assert.equal(calls[0][0],"getChatMember");
  assert.equal(calls[1][0],"sendMessage");
  assert.match(calls[1][1].text,/ابتدا عضو/);
  calls.length=0;
  globalThis.fetch=async(url,opt)=>{calls.push([url.split("/").pop(),JSON.parse(opt.body)]);return calls.length===1?Response.json({ok:false},{status:403}):Response.json({ok:true});};
  await handlePrivateUpdate(env,update);
  assert.match(calls[1][1].text,/بررسی عضویت ممکن نیست/);
  calls.length=0;
  await handlePrivateUpdate(env,{message:{from:{id:123},chat:{id:456,type:"group"},text:"/start"}});
  assert.equal(calls.length,0);
 }finally{globalThis.fetch=old;}
});

test("24 hour publishing window stops at deadline",()=>{
 const end=Date.parse("2026-12-19T10:45:18Z");
 assert.equal(trialOpen(end-1),true);
 assert.equal(trialOpen(end),false);
 assert.equal(trialOpen(end+1),false);
});

test("foreign news stays attributed and unverified even with matching coverage",()=>{
 const x={name:"فرانس ۲۴ انگلیسی",title:"وزارت خارجه ایران از آغاز مذاکرات هسته ای با آمریکا خبر داد.",body:"",stamp:100};
 const others=[x,{...x,name:"ایرنا"}];
 assert.deepEqual(compareCoverage(x,others),["ایرنا"]);
 assert.match(foreignFormat(x),/^🔘فرانس ۲۴ انگلیسی گزارش داد:/u);
 assert.ok(foreignFormat(x).endsWith("\n⭐ تایید نشده\n@Rasadefori"));
});
test("translation requires Persian and preserves numeric claims",async()=>{
 const env={AI:{run:async()=>({translated_text:"ایران اعلام کرد مذاکرات در روز ۲۱ آغاز می شود."})}};
 assert.equal(await translatePart(env,"Iran said talks start on day 21.","en"),"ایران اعلام کرد مذاکرات در روز ۲۱ آغاز می شود.");
 assert.equal(isPersian("Iran says talks start tomorrow"),false);
 await assert.rejects(translatePart(env,"Iran said talks start on day 22.","en"));
 await assert.rejects(translatePart({},"Iran says talks begin.","en"));
});

test("watermark only for translated reports without matching monitored coverage",()=>{
 assert.equal(needsWatermark({foreign:true,corroboration:[]}),true);
 assert.equal(needsWatermark({foreign:true,corroboration:["ایرنا"]}),false);
 assert.equal(needsWatermark({foreign:false,corroboration:[]}),false);
 assert.equal(needsWatermark({foreign:true}),false);
});
test("watermarked photo is uploaded with original caption; missing binding falls back to text",async()=>{
 const old=globalThis.fetch,calls=[],overlays=[];
 const chain={transform:()=>chain,draw:(text,options)=>{overlays.push([text,options]);return chain;},output:async()=>({response:()=>new Response(jpg,{headers:{"Content-Type":"image/jpeg"}})})};
 const env={BALE_TOKEN:"test-only",BALE_CHAT_ID:"@test",IMAGES:{input:()=>chain,text:(s,o)=>({s,o})}};
 try{
  globalThis.fetch=async(url,opt)=>{
   calls.push([url,opt]);
   if(url==="https://news.example.org/p.jpg")return new Response(jpg,{headers:{"Content-Type":"image/jpeg"}});
   return Response.json({ok:true});
  };
  assert.equal(await send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}],true),"watermarked_photo");
  assert.equal(overlays[1][0].s,"@rasadefori");
  assert.equal(calls[1][1].body.get("caption"),"caption");
  assert.equal(calls[1][1].body.get("photo").name,"rasadefori.jpg");
  calls.length=0;
  assert.equal(await send({BALE_TOKEN:"test-only",BALE_CHAT_ID:"@test"},"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}],true),"text");
  assert.equal(calls.length,1);
  assert.match(calls[0][0],/sendMessage$/);
 }finally{globalThis.fetch=old;}
});

test("explicit destinations preserve current channel and remove duplicates",()=>{
 assert.deepEqual(destinations({}),["@78900000"]);
 assert.deepEqual(destinations({BALE_CHAT_ID:"@78900000",BALE_CHAT_IDS:"@one, @two; @ONE @78900000 invalid"}),["@78900000","@one","@two"]);
 assert.equal(destinations({BALE_CHAT_IDS:"@aaa,@bbb,@ccc,@ddd,@eee,@fff"}).length,5);
});
test("multi-channel delivery continues after a destination fails",async()=>{
 const fetchOld=globalThis.fetch,nowOld=Date.now,calls=[];
 try{
  Date.now=()=>Date.parse("2026-12-18T12:00:00Z");
  globalThis.fetch=async(url,opt)=>{
   const body=JSON.parse(opt.body);calls.push(body.chat_id);
   if(body.chat_id==="@badchannel")return Response.json({ok:false,error_code:403},{status:403});
   return Response.json({ok:true});
  };
  const out=await sendToChannels({BALE_TOKEN:"test-only",BALE_CHAT_ID:"@78900000",BALE_CHAT_IDS:"@badchannel,@goodchannel"},"caption");
  assert.deepEqual(calls,["@78900000","@badchannel","@goodchannel"]);
  assert.deepEqual(out.map(d=>d.kind||d.error),["text","bale_403","text"]);
  Date.now=()=>Date.parse("2026-12-20T00:00:00Z");
  assert.deepEqual(await sendToChannels({BALE_TOKEN:"test-only"},"caption"),[]);
 }finally{globalThis.fetch=fetchOld;Date.now=nowOld;}
});
function memory(){
 const map=new Map();
 return {
  async get(k){return structuredClone(Array.isArray(k)?new Map(k.map(x=>[x,map.get(x)])):map.get(k))},
  async put(k,v){for(const [a,b] of typeof k==="string"?[[k,v]]:Object.entries(k)){
   assert.ok(Buffer.byteLength(JSON.stringify(b))<128*1024);map.set(a,structuredClone(b));
  }},
  async delete(k){for(const key of [k].flat())map.delete(key)}
 };
}
test("stream limits even without length, MIME and signature",async()=>{
 assert.equal(await readMedia(new Response(new Uint8Array(5242881)),"photo"),null);
 assert.equal(await readMedia(new Response(jpg,{headers:{"content-type":"video/mp4"}}),"photo"),null);
 assert.equal(await readMedia(new Response(jpg),"video"),null);
 assert.equal(await readMedia(new Response("error"),"photo"),null);
 assert.equal((await readMedia(new Response(jpg),"photo")).size,jpg.length);
});
test("quota and storage shards",async()=>{
 const db=memory();
 assert.ok(await charge(db,"images",1));
 assert.equal(await charge(db,"images",1),false);
 await saveState(db,{keys:Array(6000).fill("a".repeat(64)),recent:[]});
 assert.equal((await db.get("state")).parts,6);
});
test("denial blocks overlapping claim",()=>{
 assert.ok(conflict({title:"آغاز مذاکرات هسته ای ایران و آمریکا در مسقط"},[{title:"وزارت خارجه آغاز مذاکرات هسته ای ایران و آمریکا در مسقط را تکذیب کرد"}]));
});
test("admin fail closed, CSRF guard and HTML",async()=>{
 const url="https://test.example/admin",env={ADMIN_PASSWORD:"a".repeat(32)};
 assert.equal((await admin(new Request(url),{})).status,503);
 assert.equal((await admin(new Request(url),env)).status,401);
 const headers={authorization:"Basic "+btoa("admin:"+env.ADMIN_PASSWORD)};
 const html=await (await admin(new Request(url,{headers}),env)).text();
 assert.match(html,/رصد فوری/);
 new Function(html.split(/<script[^>]*>/)[1].split("</script>")[0]);
 assert.equal((await admin(new Request(url+"/start",{headers,method:"POST"}),env)).status,403);
});
test("test button locked to trial, destination, history and pause",async()=>{
 const db=memory(),e=new NewsEngine({storage:db},{PUBLISH_ENABLED:"yes",BALE_TOKEN:"mock",BALE_CHAT_IDS:"@secondary"});
 const run=path=>e.fetch(new Request("https://internal/admin/"+path));
 const old=Date.now,prev=fetch;let n=0;
 try{
  Date.now=()=>Date.parse("2026-12-18T16:30:00Z");
  globalThis.fetch=async(u,o)=>{n++;assert.equal(JSON.parse(o.body).chat_id,"@78900000");return Response.json({ok:true,result:{message_id:7}})};
  assert.equal((await (await run("test")).json()).ok,true);
  assert.equal((await run("test")).status,429);
  assert.equal((await (await run("data")).json()).history[0].results[0].messageId,"7");
  await run("stop");assert.equal((await run("test")).status,403);
  Date.now=()=>Date.parse("2026-12-19T10:45:18Z");
  assert.equal((await run("start")).status,403);assert.equal(n,1);
 }finally{Date.now=old;globalThis.fetch=prev}
});
test("reprints do not count as independent evidence",()=>{
 const x={title:"تحریم جدید آمریکا علیه بانک مرکزی ایران",original:"Reuters reports",corroboration:["الف","ب"]};
 assert.deepEqual(coverageGroups(x,[{title:x.title,name:"الف"},{title:x.title+" اعلام شد",name:"ب",body:"رویترز"}]),{shared:["الف","ب"],unresolved:[]});
});
test("rolling limit, urgent hold only after success, and no retry on timeout",async()=>{
 const old=Date.now,prev=fetch,db=memory(),e=new NewsEngine({storage:db},{PUBLISH_ENABLED:"yes",BALE_TOKEN:"mock"});
 let time=Date.parse("2026-12-18T16:30:00Z"),calls=0;
 try{
  Date.now=()=>time;
  await db.put("state",{keys:[],recent:[]});
  for(let i=0;i<5;i++)assert.equal(await e.slot(),true);
  assert.equal(await e.slot(),false);time+=60001;
  const post=(id,title)=>'<div data-post="iribnews/'+id+'"><time datetime="'+new Date(time).toISOString()+'"></time><div class="tgme_widget_message_text">'+title+'</div></div>';
  globalThis.fetch=async u=>{
   if(u.includes("tapi.bale")){calls++;if(calls===2)throw Error("timeout");return Response.json({ok:true})}
   return new Response(u.endsWith("/iribnews")?post(1,"وزارت خارجه حمله موشکی به پایگاه نظامی را تایید کرد")+post(2,"بانک مرکزی نرخ ارز و قیمت دلار را اعلام کرد"):"");
  };
  const first=await e.cycle();assert.equal(first.published,1);assert.equal(first.urgent_hold,1);
  time+=900001;assert.equal((await e.cycle()).delivery_failed,1);
  await e.cycle();assert.equal(calls,2);
 }finally{Date.now=old;globalThis.fetch=prev}
});
test("public diagnostics exclude destinations, text, secrets and IDs",async()=>{
 const storage=memory(),e=new NewsEngine({storage},{BALE_TOKEN:"private"});
 await storage.put("history",["private"]);
 await storage.put("post:private",{at:"now",text:"private",results:[{chat:"private",messageId:"private",http:403,ok:false,error:"bale_403"}]});
 const result=await (await e.fetch(new Request("https://internal/status"))).text();
 assert.doesNotMatch(result,/private/);assert.match(result,/bale_403/);
});
test("Workers-compatible manual redirects for media and Bale, never replay a POST",async()=>{
 const old=fetch,redirects=[];
 globalThis.fetch=async (url,options)=>{
  redirects.push(options.redirect);
  return new Response(null,{status:307,headers:{Location:"https://example.org/other"}});
 };
 try{
  await assert.rejects(send({BALE_TOKEN:"mock"},"caption",[{kind:"photo",url:"https://example.org/image.jpg"}]));
  assert.deepEqual(redirects,["manual","manual"]);
 }finally{globalThis.fetch=old}
});
