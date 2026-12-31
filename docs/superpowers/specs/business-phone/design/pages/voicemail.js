"use strict";{
const M="(937) 555-0142",T="(800) 555-0199",LN={[M]:"Main line",[T]:"Toll-free"};
const FRESH=()=>[["0171","Today, 12:10 PM",14,T,1],["0145","Sunday, 4:12 PM",9,T,1],["0112","Sunday, 11:05 AM",22,T,1],["0159","December 26, 7:48 PM",31,T,0],["0121","December 26, 10:20 AM",18,T,0],["0194","December 24, 2:36 PM",12,M,0],["0128","December 22, 5:15 PM",26,T,0]].map(([p,w,s,l,n],i)=>({p:P.full(p),w,s,l,n:!!n,t:0,i}));
let V=[],f=0,mode=0,sel=null,on=null,queue=[],total=0,last=0,raf=0,keep=new Set();
const FILT=[["All",()=>1],["New",v=>v.n||keep.has(v)],["Heard",v=>!v.n]];
const secs=l=>l.reduce((a,v)=>a+v.s,0),news=()=>V.filter(v=>v.n);
function head(){
  const n=news(),b=$("#all");
  $("#sub").textContent=mode===1?"Messages callers leave show here.":n.length?`${n.length} new, ${secs(n)} seconds in all`:"You have heard them all";
  b.hidden=mode===1||(!n.length&&!queue.length&&!on);b.innerHTML=on?`${ic("pause")}Pause`:`${ic("play")}${n.length?`Play all new, ${secs(n)} s`:"Play all new"}`;
  if(!on&&!n.length)b.hidden=true;
  $("#tabs").innerHTML=FILT.map(([x],i)=>`<button data-f="${i}" aria-pressed="${i===f}">${x}</button>`).join("");$(".tools").hidden=mode===1;
  $("#now").textContent=on?`Playing ${total>1?`${total-queue.length} of ${total}, `:""}${P.name(on.p)}`:""}
function field(){
  head();const el=$("#field"),m=V.filter(FILT[f][1]);el.style.boxShadow=m.length?"":"none";$("#foot").hidden=mode===1;
  if(!m.length){el.innerHTML=mode===1?`<div class="empty"><p>No voicemail yet. When a caller leaves a message it waits here with their number.</p><a class="btn teal" href="numbers.html">Choose which numbers take voicemail</a></div>`:`<div class="empty"><p>${f===1?"No new messages. You have heard them all.":"You have not heard any messages yet."}</p><button class="btn line small" data-f="0">Show all messages</button></div>`;return}
  el.innerHTML=m.map(v=>{const nm=P.name(v.p),lost=mode===2&&v.i===0,open=sel===v;return `<section class="vm ${v.n?"new":""} ${open?"sel":""}" style="padding:0" data-v="${v.i}" aria-label="Message from ${esc(nm)}"><div class="ln"><button class="nm" data-sel aria-expanded="${open}"><h2 class="num">${esc(nm)}</h2><p class="w num">${v.n?"New. ":""}${v.w}</p></button>${lost?`<p class="lost">This message did not load.</p><button class="btn line small" data-load>Try again</button>`:`<div class="wv" role="slider" tabindex="0" aria-label="Place in the message from ${esc(nm)}" aria-valuemin="0" aria-valuemax="${v.s}" aria-valuenow="${Math.round(v.t)}"><canvas></canvas></div><button class="btn ${v.n?"teal":"line"} small num" data-play aria-label="Play message from ${esc(nm)}"></button>`}</div>${open?`<div class="more"><button class="btn line small" data-callnow="${v.p}" data-from="${v.l}">Call back</button><button class="btn line small" data-textnow="${v.p}" data-from="${v.l}">Text back</button><button class="btn line small" data-mark>${v.n?"Mark as heard":"Mark as new"}</button><p class="num">${nm===v.p?"":v.p+". "}Left on ${LN[v.l]}</p></div>`:""}</section>`}).join("");
  V.forEach(draw)}
const row=v=>$(`[data-v="${v.i}"]`);
function draw(v){
  const r=row(v),cv=r&&$("canvas",r);if(!cv)return;const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio||1);if(!w)return;
  if(cv.width!==Math.round(w*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
  const g=cv.getContext("2d");g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.lineCap=g.lineJoin="round";g.lineWidth=v.n?3.4:2.4;
  /* the line is as long as the message: 31 seconds fills it */
  const x1=6+(w-16)*(.34+.66*v.s/31),ph=6+(x1-6)*v.t/v.s,live=on===v,tm=live&&!CALM?v.t*5:0,seed=v.i*271+40;let col="";
  for(let x=6;x<=x1;x+=1.5){const u=(x-6)/(x1-6),gap=Math.min(1,.1+(Math.sin(u*v.s*.42+seed)/.45)**2),y=h/2+h*.43*ends(u)*syll(x*1.8+seed)*gap*osc(x+seed,x<=ph?tm:0,.24),c=x<=ph?(v.n||live?CORAL:"#5e6549"):v.n?(v.t?"#f0a797":CORAL):v.t?"#c4c8b2":"#8b9465";
    if(c!==col){if(col){g.lineTo(x,y);g.stroke()}g.beginPath();g.moveTo(x,y);g.strokeStyle=col=c}else g.lineTo(x,y)}g.stroke();
  if(v.t||live){g.fillStyle=INK;g.fillRect(ph-1.5,8,3,h-16);g.beginPath();g.arc(ph,h/2,8,0,7);g.fill()}
  const b=$("[data-play]",r),t=live?`${ic("pause")}${mmss(v.t)}`:`${ic("play")}${mmss(v.s)}`;if(b.dataset.t!==t){b.innerHTML=t;b.dataset.t=t;b.setAttribute("aria-label",`${live?"Pause":"Play"} message from ${P.name(v.p)}, ${v.s} seconds`)}
  $(".wv",r).setAttribute("aria-valuenow",Math.round(v.t));$(".wv",r).setAttribute("aria-valuetext",`${mmss(v.t)} of ${mmss(v.s)}`)}
function tick(now){raf=0;if(!on)return;const v=on;v.t+=last?Math.min(.1,(now-last)/1e3):0;last=now;
  if(v.t>=v.s){v.t=0;v.n=false;keep.add(v);on=queue.shift()||null;if(on){on.t=0;sel=on}else total=0;last=0;field();if(on){row(on)?.scrollIntoView({block:"nearest",behavior:CALM?"auto":"smooth"});raf=requestAnimationFrame(tick)}return}
  draw(v);raf=requestAnimationFrame(tick)}
function play(v,rest=[]){on=v;sel=v;queue=rest;total=rest.length+1;last=0;field();raf||=requestAnimationFrame(tick)}
const stop=()=>{on=null;queue=[];total=0;field()};
$("#all").onclick=()=>{if(on)return stop();const n=news().filter(v=>FILT[f][1](v)||(f=0,1)).filter(v=>!(mode===2&&v.i===0));if(n.length)play(n[0],n.slice(1))};
document.addEventListener("click",e=>{const b=e.target.closest("[data-f],[data-sel],[data-play],[data-mark],[data-load]");if(!b)return;const d=b.dataset;
  if(d.f){f=+d.f;keep.clear();field();return}
  const v=V[b.closest("[data-v]").dataset.v],back=s=>$(s,row(v)||document)?.focus({preventScroll:true});
  if("sel" in d){sel=sel===v?null:v;field();back("[data-sel]")}
  else if("play" in d){on===v?stop():play(v);back("[data-play]")}
  else if("load" in d){mode=0;$("#tell").innerHTML="";field();kit.toast("Message loaded")}
  else{const was=v.n;v.n=!was;keep.add(v);if(on===v)on=null;v.t=0;field();kit.toast(was?"Marked as heard":"Marked as new",()=>{v.n=was;field()})}});
const seek=(v,p)=>{v.t=Math.max(0,Math.min(.995,p))*v.s;draw(v)};let drag=null;
$("#field").addEventListener("pointerdown",e=>{const w=e.target.closest(".wv");if(!w)return;drag=[V[w.closest("[data-v]").dataset.v],w];move(e)});
const move=e=>{if(!drag)return;const[v,w]=drag,r=w.getBoundingClientRect();seek(v,(e.clientX-r.left-6)/((r.width-16)*(.34+.66*v.s/31)))};
addEventListener("pointermove",move);["pointerup","pointercancel"].forEach(x=>addEventListener(x,()=>drag=null));
$("#field").addEventListener("keydown",e=>{const w=e.target.closest(".wv");if(!w)return;const v=V[w.closest("[data-v]").dataset.v],k={ArrowRight:.05,ArrowUp:.05,ArrowLeft:-.05,ArrowDown:-.05}[e.key];if(k){e.preventDefault();seek(v,v.t/v.s+k)}if(e.key===" "){e.preventDefault();on===v?stop():play(v);$(".wv",row(v)).focus()}});
new ResizeObserver(()=>V.forEach(draw)).observe($("#field"));
P.states(["Normal","No voicemail yet","A message did not load"],i=>{mode=i;V=i===1?[]:FRESH();on=null;queue=[];f=0;keep.clear();sel=V[0]||null;if(V[0]&&i===0)V[0].t=5;field()});
}
