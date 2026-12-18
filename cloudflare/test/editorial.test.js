import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
// Test the actual editorial code without the Cloudflare-only module or network.
const source=(await readFile(new URL("../src/worker.js",import.meta.url),"utf8"))
 .replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
 .replace('import { XMLParser } from "fast-xml-parser";','class XMLParser {}');
const {destinations,sendToChannels,needsWatermark,trialOpen,score,format,foreignFormat,compareCoverage,translatePart,isPersian,rssMedia,telegramMedia,mediaList,send,memberStatus,memberReply,handlePrivateUpdate}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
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
 assert.equal(out.split("\n").length,2);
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
  globalThis.fetch=async(url,opt)=>{calls.push([url.split("/").pop(),JSON.parse(opt.body)]);return Response.json({ok:true});};
  assert.equal(await send(env,"caption",[{kind:"video",url:"https://news.example.org/v.mp4"}]),"video");
  assert.deepEqual(calls[0],["sendVideo",{chat_id:"@test",video:"https://news.example.org/v.mp4",caption:"caption"}]);
  calls.length=0;
  globalThis.fetch=async(url,opt)=>{calls.push(url.split("/").pop());return calls.length===1?Response.json({ok:false,error_code:400},{status:400}):Response.json({ok:true});};
  assert.equal(await send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}]),"text");
  assert.deepEqual(calls,["sendPhoto","sendMessage"]);
  calls.length=0;
  globalThis.fetch=async(url)=>{calls.push(url.split("/").pop());throw Error("timeout");};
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
 const chain={transform:()=>chain,draw:(text,options)=>{overlays.push([text,options]);return chain;},output:async()=>({response:()=>new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/jpeg"}})})};
 const env={BALE_TOKEN:"test-only",BALE_CHAT_ID:"@test",IMAGES:{input:()=>chain,text:(s,o)=>({s,o})}};
 try{
  globalThis.fetch=async(url,opt)=>{
   calls.push([url,opt]);
   if(url==="https://news.example.org/p.jpg")return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/jpeg"}});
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
  assert.deepEqual(out,[{ok:true,kind:"text"},{ok:false},{ok:true,kind:"text"}]);
  Date.now=()=>Date.parse("2026-12-20T00:00:00Z");
  assert.deepEqual(await sendToChannels({BALE_TOKEN:"test-only"},"caption"),[]);
 }finally{globalThis.fetch=fetchOld;Date.now=nowOld;}
});
