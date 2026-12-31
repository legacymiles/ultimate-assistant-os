/* shell.js: header, footer, sidebars, icons, the voice line and the call player.
   <body data-shell="site|app|admin" data-page="<id>">; the page writes only <main>. Load after kit.js, both with defer. */
"use strict";
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const CALM=matchMedia("(prefers-reduced-motion: reduce)").matches;
const INK="#15180e",CORAL="#ff4d36",TEAL="#006a5e";
const ic=n=>`<svg aria-hidden="true" viewBox="0 0 20 20"><use href="#i-${n}"/></svg>`;
const esc=s=>String(s).replace(/[&<"]/g,c=>({"&":"&amp;","<":"&lt;",'"':"&quot;"}[c]));
const mmss=t=>`${t/60|0}:${String(Math.floor(t%60)).padStart(2,"0")}`;
const li=(a,b,c)=>`<div class="li"><span>${a}</span><span class="num">${b}</span>${c?`<small>${c}</small>`:""}</div>`;
const meter=(n,a,b)=>`<div class="meter"><p>${n}<span class="num">${a.toLocaleString()} of ${b.toLocaleString()}</span></p><div><i style="width:${Math.min(100,a/b*100)}%"></i></div></div>`;
/* ---- a voice, as a function of distance along the line ---- */
const syll=s=>.3+.7*Math.abs(Math.sin(s*.0193+1.1)*Math.cos(s*.0071+.4));
const osc=(s,t,k)=>.62*Math.sin(s*k-t*2.6)+.3*Math.sin(s*k*1.71+t*1.7)+.16*Math.sin(s*k*2.6-t*3.4);
const ends=u=>Math.min(1,Math.sin(Math.PI*Math.min(1,Math.max(0,u)))*2.2);

/* ---- one call that can be played, used by the demo and by the dashboard ---- */
class Call{
  constructor(lines,dur,on){this.dur=dur;this.on=on;this.t=0;this.playing=false;this.speed=1;this.set(lines)}
  set(lines){this.lines=lines;const tot=lines.reduce((a,l)=>a+l[1].length+9,0);let c=0;
    this.segs=lines.map(l=>{const a=c/tot;c+=l[1].length+9;return{a:a+.006,b:c/tot-.006,who:l[0]}});this.t=0}
  get p(){return this.dur?this.t/this.dur:0}
  get at(){return this.segs.findIndex(s=>this.p<=s.b+.006)}
  seek(p){this.t=Math.max(0,Math.min(1,p))*this.dur;this.touched=true;this.on(this)}
  play(){if(this.t>=this.dur-.05)this.t=0;this.touched=true;this.playing=true;this.last=0;this.on(this);if(CALM&&this.quick){this.t=this.dur;this.playing=false;this.on(this)}}
  pause(){this.playing=false;this.on(this)}
  tick(now){if(!this.playing)return;const d=this.last?Math.min(.1,(now-this.last)/1e3):0;this.last=now;this.t+=d*this.speed;if(this.t>=this.dur){this.t=this.dur;this.playing=false}this.on(this)}
}
const script=(call,el)=>{el.innerHTML=call.lines.map((l,i)=>`<button class="${l[0]=="r"?"r":"k"}" data-i="${i}"><i>${l[0]=="r"?(call.riley||"Riley"):(call.name||"Caller")}</i><span>${esc(l[1])}</span></button>`).join("");
  el.onclick=e=>{const b=e.target.closest("[data-i]");if(b)call.seek(call.segs[b.dataset.i].a+.004)}};
const mark=(call,el)=>{const at=call.at,idle=!call.touched||call.t>=call.dur;[...el.children].forEach((b,i)=>{b.classList.toggle("wait",!idle&&at>-1&&i>at);b.classList.toggle("now",!idle&&i===at)})};
const slider=(el,call,span)=>{let d=false;const go=e=>{const r=el.getBoundingClientRect(),[a,b]=span?span():[0,r.width];call.seek((e.clientX-r.left-a)/(b-a))};
  el.addEventListener("pointerdown",e=>{d=true;el.setPointerCapture(e.pointerId);call.playing=false;go(e)});
  el.addEventListener("pointermove",e=>d&&go(e));["pointerup","pointercancel"].forEach(x=>el.addEventListener(x,()=>d=false));
  el.addEventListener("keydown",e=>{const k={ArrowRight:.03,ArrowLeft:-.03,ArrowUp:.03,ArrowDown:-.03}[e.key];if(k){e.preventDefault();call.seek(call.p+k)}if(e.key=="Home"||e.key=="End"){e.preventDefault();call.seek(e.key=="End"?1:0)}if(e.key==" "){e.preventDefault();call.playing?call.pause():call.play()}})};


/* LL.player(el,{lines:[["r","..."],["k","..."]],secs,riley:"Riley",name:"Dana",quiet:true}) : waveform, play, script. */
function player(box,o){
  box.classList.add("player","rec");
  box.innerHTML=`<div class="scrub" role="slider" tabindex="0" aria-label="Place in the call" aria-valuemin="0" aria-valuemax="${o.secs}" aria-valuenow="0"><canvas></canvas></div><div class="pl"><button class="btn teal small" data-pp></button><button class="btn line small" data-rp>${ic("again")}Replay</button><span class="num" data-tm></span></div>${o.quiet?"":'<div class="script"></div>'}`;
  const el=$(".scrub",box),sc=$(".script",box),cv=$("canvas",box);let raf=0;const kick=()=>{raf||=requestAnimationFrame(paint)};
  const c=new Call(o.lines,o.secs,c=>{sc&&mark(c,sc);$("[data-pp]",box).innerHTML=c.playing?ic("pause")+"Pause":ic("play")+"Play";$("[data-tm]",box).textContent=`${mmss(c.t)} of ${mmss(c.dur)}`;el.setAttribute("aria-valuenow",Math.round(c.t));el.setAttribute("aria-valuetext",mmss(c.t));kick()});
  c.riley=o.riley;c.name=o.name;c.speed=o.speed||2;if(sc)script(c,sc);slider(el,c,()=>[16,el.clientWidth-16]);if(o.at){c.t=o.secs*o.at;c.touched=true}
  function paint(now){raf=0;if(!cv.isConnected)return;c.tick(now);const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(devicePixelRatio||1,2);if(!w)return;if(cv.width!==Math.round(w*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
    const g=cv.getContext("2d");g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.lineWidth=3;g.lineCap=g.lineJoin="round";const x0=16,x1=w-16,ph=x0+(x1-x0)*c.p,tm=CALM?0:c.t*.8;let col="";
    for(let x=x0;x<=x1;x+=1.5){const p=(x-x0)/(x1-x0),s=c.segs.find(q=>p>=q.a&&p<=q.b),n=c.segs.find(q=>p<=q.b+.006),done=x<=ph,a=s?h*.4*ends((p-s.a)/(s.b-s.a))*syll(x*1.7+o.secs*31):0,y=h/2+a*(done?1:.62)*osc(x,done?tm:0,.27),cc=n&&n.who=="k"?(done?CORAL:"#f3b3a6"):(done?TEAL:"#9cc6bd");
      if(cc!==col){if(col){g.lineTo(x,y);g.stroke()}g.beginPath();g.moveTo(x,y);g.strokeStyle=col=cc}else g.lineTo(x,y)}g.stroke();
    g.fillStyle=INK;g.fillRect(ph-1.5,8,3,h-16);g.beginPath();g.arc(ph,h/2,9,0,7);g.fill();if(c.playing)kick()}
  new ResizeObserver(kick).observe(el);
  $("[data-pp]",box).onclick=()=>c.playing?c.pause():c.play();$("[data-rp]",box).onclick=()=>{c.t=0;c.play()};c.on(c);return c}

/* <span class="voice" data-voice="r:.1-.4 k:.5-.85"></span> : the line drawn as it scrolls into view. r teal, k coral, x ink ring. */
function voice(el){
  const segs=(el.dataset.voice||"r:.12-.46 k:.54-.88").split(/\s+/).map(x=>{const[k,r]=x.split(":"),[a,b]=r.split("-").map(Number);return{k,a,b}});
  const cv=el.appendChild(document.createElement("canvas"));el.setAttribute("aria-hidden","true");let raf=0,head=CALM?1:0,time=0,last=0,seen=false,awake=0;
  const kick=()=>{raf||=requestAnimationFrame(paint)},wake=()=>{awake=performance.now()+2600;last=0;kick()};
  function paint(now){raf=0;const w=el.clientWidth,h=el.clientHeight,d=Math.min(devicePixelRatio||1,1.5);if(!w)return;if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
    const dt=last?Math.min(.05,(now-last)/1e3):0;last=now;if(!CALM){time+=dt*Math.min(1,Math.max(0,(awake-now)/1200));if(seen)head=Math.min(1,head+dt*.62)}
    const g=cv.getContext("2d");g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.lineCap=g.lineJoin="round";const k=w<761?.24:.165,end=w*head;
    for(const[lag,sc,lw,al]of[[17,.72,w<761?1.4:2,.3],[0,1,w<761?3:4,1]]){g.lineWidth=lw;g.globalAlpha=al;let col="";
      for(let x=0;x<=end;x+=2){const u=x/w,s=segs.find(q=>u>=q.a&&u<=q.b),prev=[...segs].reverse().find(q=>u>=q.a),c={r:TEAL,k:CORAL,x:CORAL}[prev?.k]||INK,a=s?h*.42*ends((u-s.a)/(s.b-s.a))*(s.k=="x"?.35:syll(x*1.9)):0,y=h/2+a*sc*osc(x-lag,time,s?.k=="x"?k*3:k);
        if(c!==col){if(col){g.lineTo(x,y);g.stroke()}g.beginPath();g.moveTo(x,y);g.strokeStyle=col=c}else g.lineTo(x,y)}if(col)g.stroke()}
    g.globalAlpha=1;if(head<1&&seen)g.beginPath(),g.arc(end,h/2,7,0,7),g.fillStyle=CORAL,g.fill();
    if(!CALM&&!document.hidden&&((seen&&head<1)||now<awake))kick();else last=0}
  new IntersectionObserver(([e])=>{if(e.isIntersecting){seen=true;wake()}},{threshold:.2}).observe(el);new ResizeObserver(kick).observe(el);
  addEventListener("scroll",()=>seen&&wake(),{passive:true})}

const SITE=[["home","Home"],["lines","Business Phone Lines"],["receptionist","AI Receptionist"],["features","Features"],["pricing","Pricing"],["login","Login"]];
const NAV=[["Overview","M3 11l7-7 7 7v6H3z"],["Phone Numbers","M7 2L5 18M15 2l-2 16M3 7h15M2 13h15"],["Calls","M4 3h3l2 4-2 2c1 2 2 3 4 4l2-2 4 2v3c-7 2-15-6-13-13z"],["Messages","M3 4h14v9H9l-4 4v-4H3z"],["Contacts","M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c0-7 12-7 12 0"],["Voicemail","M5.5 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM14.5 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5.5 13h9"],["AI Receptionist","M1 10h3l2-6 3 12 3-9 2 3h5"],["Business Settings","M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4"],["Billing","M2 5h16v11H2zM2 9h16"],["Support","M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM7.5 8a2.5 2.5 0 1 1 3.5 2.300c-1 .4-1 1-1 1.700M10 14.500v.2"]];
const APP=["overview","numbers","calls","messages","contacts","voicemail","riley","settings","billing","support"];
const ADM=[["admin","Overview",0],["admin-customers","Customers",4],["admin-numbers","Numbers and orders",1],["admin-plans","Plans and rates",8],["admin-support","Support",9],["admin-logs","Logs and webhooks",2],["admin-connections","Connections",7]];
const icon=d=>`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const brand=(to)=>`<a class="brand" href="${to}"><svg aria-hidden="true"><use href="#i-mark"/></svg>Legacy Line</a>`;
{
  const b=document.body,shell=b.dataset.shell,page=b.dataset.page,main=$("main");
  b.insertAdjacentHTML("afterbegin",`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><symbol id="i-play" viewBox="0 0 20 20"><path d="M5 3.2v13.6L16.5 10z" fill="currentColor"/></symbol><symbol id="i-pause" viewBox="0 0 20 20"><path d="M5 3h3.6v14H5zM11.4 3H15v14h-3.6z" fill="currentColor"/></symbol><symbol id="i-again" viewBox="0 0 20 20"><path d="M4 10a6 6 0 1 0 2-4.5M6 2v4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol><symbol id="i-mark" viewBox="0 0 38 24"><path d="M1 12h6c3 0 2.5-9 5-9s2.5 18 5 18 2.5-14 5-14 2 5 5 5h3" fill="none" stroke="#15180e" stroke-width="3.2" stroke-linecap="round"/><circle cx="34" cy="12" r="3.6" fill="#ff4d36"/></symbol><symbol id="i-plus" viewBox="0 0 22 22"><path d="M11 2v18M2 11h18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></symbol></defs></svg>`);
  const cur=p=>p===(b.dataset.nav||page)?' aria-current="page"':"";
  if(shell==="site"){
    main.insertAdjacentHTML("beforebegin",`<header class="top">${brand("home.html")}<nav class="links" aria-label="Main">${SITE.map(([p,n])=>`<a href="${p}.html"${cur(p)}>${n}</a>`).join("")}</nav><a class="btn fill small" href="start.html">Get Started</a><button class="menu-btn" data-open="menu">Menu</button></header>`);
    main.insertAdjacentHTML("afterend",`<footer><div class="in"><div class="fcols"><div><p>Business phone numbers, calling and texting, with an AI receptionist for the calls you can’t take.</p></div><div><h3>Phone service</h3><ul>${SITE.slice(1,5).map(([p,n])=>`<li><a href="${p}.html">${n}</a></li>`).join("")}</ul></div><div><h3>Help</h3><ul><li><a href="home.html#faq">Questions</a></li><li><a href="support.html">Support</a></li><li><a href="login.html">Login</a></li><li><a href="start.html">Get Started</a></li></ul></div><div><h3>Legal</h3><ul><li><a href="legal.html#privacy">Privacy</a></li><li><a href="legal.html#terms">Terms</a></li><li><a href="legal.html#texting">Texting consent policy</a></li></ul></div></div><p class="word" aria-hidden="true">Legacy <span>Line</span></p></div></footer>
<dialog id="menu" aria-label="Menu"><div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="menu-btn" data-close style="display:inline-flex;align-items:center">Close</button></div><nav>${SITE.map(([p,n])=>`<a href="${p}.html">${n}</a>`).join("")}<a href="start.html" class="btn fill">Get Started</a></nav></dialog>`);
    addEventListener("scroll",()=>$(".top").classList.toggle("off",scrollY>innerHeight*.6),{passive:true});
  }else if(shell){
    const adm=shell==="admin",list=adm?ADM.map(([p,n,i])=>[p,n,NAV[i][1]]):APP.map((p,i)=>[p,NAV[i][0],NAV[i][1]]);
    const app=document.createElement("div");app.id="app";if(adm)app.className="admin";main.classList.add("dmain");main.before(app);
    app.innerHTML=`<aside class="side">${brand("home.html")}<button class="menu-btn dmenu" data-toggle="dnav" aria-expanded="false" aria-controls="dnav">Menu</button><nav id="dnav" aria-label="${adm?"Platform admin":"Dashboard"}">${list.map(([p,n,d])=>`<a href="${p}.html"${cur(p)}>${icon(d)}${n}</a>`).join("")}</nav><p class="who">${adm?"<b>Platform owner</b>Example data":"<b>Harbor Plumbing</b>Example data"}</p></aside>`;
    app.append(main);
  }
  $$("[data-voice]").forEach(voice);
}
window.LL={Call,player,voice,li,meter,icon,ic,esc,mmss,NAV};
document.dispatchEvent(new Event("ll:ready"));
