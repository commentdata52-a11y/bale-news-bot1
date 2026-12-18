import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
// Test the actual editorial code without the Cloudflare-only module or network.
const source=(await readFile(new URL("../src/worker.js",import.meta.url),"utf8"))
 .replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
 .replace('import { XMLParser } from "fast-xml-parser";','class XMLParser {}');
const {score,format}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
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
