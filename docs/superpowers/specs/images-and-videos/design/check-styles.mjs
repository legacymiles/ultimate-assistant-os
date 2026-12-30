// Drives the three style pages at 390 and 1440: the main job, every dialog, sideways scroll, small text and targets.
import {createRequire} from "node:module";import os from "node:os";import path from "node:path";import {fileURLToPath,pathToFileURL} from "node:url";
const {chromium}=createRequire(path.join(os.homedir(),".claude/tools/dev-team/package.json"))("playwright-core");
const here=path.dirname(fileURLToPath(import.meta.url)),out=process.argv[2];const b=await chromium.launch({channel:"chrome"});
await Promise.all(["a-table","b-year","c-faces"].flatMap(n=>[390,1440].map(async w=>{const p=await b.newPage({viewport:{width:w,height:w<500?844:900}});const er=[];p.on("pageerror",e=>er.push(e.message));p.on("requestfailed",r=>er.push("404 "+r.url().split("/").pop()));
try{await p.goto(pathToFileURL(path.join(here,"screens",n+".html")).href);await p.waitForTimeout(1200);
await p.evaluate(()=>document.querySelectorAll("img").forEach(i=>i.loading="eager"));await p.waitForTimeout(500);
await p.screenshot({path:`${out}/${n}-${w}.png`});await p.screenshot({path:`${out}/${n}-${w}-full.png`,fullPage:true});
const r=await p.evaluate(()=>{const v=e=>{const r=e.getBoundingClientRect();return r.width&&r.height};return{over:document.documentElement.scrollWidth-innerWidth,small:[...document.querySelectorAll("body *")].filter(e=>v(e)&&[...e.childNodes].some(c=>c.nodeType==3&&c.data.trim())&&parseFloat(getComputedStyle(e).fontSize)<15).length,tiny:[...document.querySelectorAll("button,input")].filter(e=>v(e)&&(e.offsetHeight<44)).map(e=>e.textContent.slice(0,20)),prim:document.querySelectorAll("[data-primary]").length}});
await p.click('[data-q="Brandy at Christmas"]');const before=await p.locator("#results .shot").count();
await p.fill('form[data-name="w1"] input',"Brandy");await p.press('form[data-name="w1"] input',"Enter");await p.waitForTimeout(900);
if(n=="a-table"||n=="c-faces"){await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:`${out}/${n}-${w}-named.png`})}
await p.click('[data-q="Brandy at Christmas"]');const after=await p.locator("#results .shot").count();
let drag="-";if(w>500&&n!="b-year"){const s=n=="a-table"?".pile .prints":"#face";await p.locator(s).first().scrollIntoViewIfNeeded();const q=await p.locator(s).first().boundingBox();await p.mouse.move(q.x+80,q.y+80);await p.mouse.down();await p.mouse.move(n=="a-table"?q.x+90:q.x+420,n=="a-table"?890:q.y+90,{steps:8});await p.mouse.up()}else await p.click('[data-keep="w1"]');
drag=await p.evaluate(()=>st("w1").kept);await p.click("[data-undo]");const undo=await p.evaluate(()=>!st("w1").kept);
const dl=[];for(const k of["who","clean","phone","store","client","up"]){await p.evaluate(k=>D[k](),k);await p.waitForTimeout(60);dl.push(await p.evaluate(()=>dlg.open&&dlg.scrollWidth<=dlg.clientWidth+1));if(k=="client")await p.waitForTimeout(300),await p.screenshot({path:`${out}/${n}-${w}-dlg.png`});await p.click("#dlg header [data-close]")}
await p.evaluate(()=>D.photo("kid-2"));await p.fill("#note","dinosaur plates");await p.press("#note","Enter");await p.click("#dlg header [data-close]");await p.fill("#q","dinosaur");await p.press("#q","Enter");const note=await p.locator("#results .shot").count();
console.log(n,w,JSON.stringify({...r,brandy:before+"->"+after,kept:drag,undo,dialogs:dl.filter(Boolean).length+"/6",note,er:[...new Set(er)].slice(0,12)}))}catch(e){console.log(n,w,"FAIL",e.message.slice(0,400),er.slice(0,3))}await p.close()})));await b.close();
