"use strict";{
const M="(937) 555-0142",J="(937) 555-0118",T="(800) 555-0199",LN={[M]:"Main line",[J]:"New jobs",[T]:"Toll-free"};
const DAYS=["Today, Wednesday December 30","Yesterday, Tuesday December 29","Monday, December 28"];
/* kind, number, day, time, seconds, line, what happened, extra */
const R=(p,d,h,m,s,l,w,x={})=>({k:"riley",p:P.full(p),d,h,m,s,l,w,...x});
const C=(k,p,d,h,m,s,l,w,x={})=>({k,p:P.full(p),d,h,m,s,l,w,...x});
const ALL=[
R("0163",0,18,42,108,M,"Riley took a request for 8 AM",{sum:"Water heater leaking, water is off. Asked for 8 AM tomorrow at her home.",text:"Follow-up text sent at 6:44 PM.",past:"First call",lines:[["r","Harbor Plumbing, this is Riley. How can I help?"],["k","Hi, my water heater is leaking all over the garage."],["r","I’m sorry, let’s get someone out. Is the water shut off?"],["k","Yes, just now."],["r","I can ask for 8 AM tomorrow, and the office will confirm it. Does that work?"],["k","Yes please."]]}),
C("miss","0177",0,16,15,0,M,"Missed, no message left",{note:"They hung up before anyone answered. Your missed-call text did not go through.",past:"First call"}),
C("out","0128",0,14,5,192,M,"You called",{by:"Sam Rourke",past:"3 calls since October"}),
C("in","0159",0,13,40,75,M,"Jo answered",{by:"Jo",past:"2 calls this month"}),
C("vm","0171",0,12,10,14,T,"Left a voicemail",{past:"First call"}),
R("0134",0,11,48,64,J,"Riley took a message",{sum:"Wants a price for a new sump pump. The old one runs but does not empty. Call back after 3 PM.",text:"Follow-up text sent at 11:50 AM.",past:"First call",lines:[["r","Harbor Plumbing, this is Riley. How can I help?"],["k","What do you charge to put in a new sump pump?"],["r","It depends on the pump and the pit. Can someone call you with a price?"],["k","Sure, any time after 3."],["r","I will pass that on. Is this the best number?"],["k","Yes, this one."]]}),
C("in","0112",0,10,50,140,M,"Jo answered",{by:"Jo",past:"1 earlier call"}),
C("out","0145",0,10,15,95,M,"You called",{by:"Sam Rourke",past:"6 calls this month"}),
C("out","0121",0,9,40,210,M,"You called",{by:"Jo",past:"2 calls this month"}),
C("in","0145",0,9,5,48,M,"Jo answered",{by:"Jo",past:"6 calls this month"}),
R("0167",0,7,20,71,J,"Riley took a message",{sum:"Toilet in the hall bath will not stop running. Wants a call back this morning.",text:"Follow-up text sent at 7:22 AM.",past:"First call",lines:[["r","Harbor Plumbing, this is Riley. How can I help?"],["k","The hall toilet will not stop running."],["r","Have you tried the shutoff behind the bowl?"],["k","Yes, that stopped it for now."],["r","Good. I will have the office call you this morning."],["k","Thank you."]]}),
R("0106",1,17,31,92,J,"Riley took a request for Friday",{sum:"Kitchen tap drips all night. Asked for Friday at 10 AM.",text:"Follow-up text sent at 5:33 PM.",past:"4 calls since May",lines:[["r","Harbor Plumbing, this is Riley. How can I help?"],["k","My kitchen tap drips all night long."],["r","We can look at that. What day suits you?"],["k","Friday, maybe 10 in the morning?"],["r","I will ask for Friday at 10. The office will confirm it."],["k","Great, thanks."]]}),
C("miss","0190",1,15,22,0,T,"Missed, text sent back",{note:"Your missed-call text went out at 3:23 PM. They replied STOP, so you cannot text them.",past:"First call"}),
C("in","0121",1,11,16,164,M,"Jo answered",{by:"Jo",past:"2 calls this month"}),
C("out","0106",1,9,12,58,M,"You called",{by:"Sam Rourke",past:"4 calls since May"}),
C("in","0150",2,14,44,121,M,"Jo answered",{by:"Jo",past:"5 calls since August",norec:1}),
C("out","0128",2,10,8,80,M,"You called",{by:"Sam Rourke",past:"3 calls since October",norec:1})];
const FILT=[["All",()=>1],["Incoming",a=>a.k!=="out"],["Outgoing",a=>a.k==="out"],["Missed",a=>a.k==="miss"],["Riley",a=>a.k==="riley"]];
const clock=a=>`${(a.h+11)%12+1}:${String(a.m).padStart(2,"0")} ${a.h<12?"AM":"PM"}`;
let f=0,q="",day=0,open=null,mode=0,shown=0,raf=0;
const want=new URLSearchParams(location.search).get("call");
const hit=a=>FILT[f][1](a)&&(a.p+" "+P.name(a.p)+" "+a.w+" "+a.p.replace(/\D/g,"")).toLowerCase().includes(q);
const list=()=>mode===1?[]:ALL;
function dayLine(){
  const el=$("#day");el.hidden=mode===1;if(mode===1)return;
  const on=ALL.filter(a=>a.d===day),n=k=>on.filter(a=>a.k===k).length,x=a=>((a.h+a.m/60-7)/12.2*94+2);
  el.innerHTML=`<div class="dh"><h2>${DAYS[day].split(",")[0]}<small class="num">${on.length} calls, ${n("riley")} by Riley, ${n("miss")} missed</small></h2><div class="acts"><button class="btn line small" data-day="1" ${day===2?"disabled":""}>Day before</button><button class="btn line small" data-day="-1" ${day===0?"disabled":""}>Day after</button></div></div>
  <div class="track" data-scroll><div><canvas aria-hidden="true"></canvas>${on.map(a=>`<button data-c="${ALL.indexOf(a)}" style="left:${x(a)}%" aria-label="${clock(a)}, ${esc(P.name(a.p))}, ${a.w}" title="${clock(a)}, ${esc(P.name(a.p))}" ${a===open?'aria-current="true"':""} ${hit(a)?"":"disabled"}></button>`).join("")}${[8,10,12,14,16,18].map(h=>`<span class="num" style="left:${(h-7)/12.2*94+2}%">${(h+11)%12+1} ${h<12?"AM":"PM"}</span>`).join("")}</div></div>`;
  const cv=$("canvas",el),tr=$(".track",el),t0=performance.now();
  const at=open&&open.d===day?open:null;if(at&&tr.scrollWidth>tr.clientWidth)tr.scrollLeft=x(at)/100*tr.scrollWidth-tr.clientWidth/2;
  cancelAnimationFrame(raf);const draw=now=>{if(!cv.isConnected)return;const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio||1);cv.width=w*d;cv.height=h*d;const g=cv.getContext("2d");g.scale(d,d);g.lineCap=g.lineJoin="round";const k=CALM?1:Math.min(1,(now-t0)/900),end=w*k;
    const B=on.map(a=>({a,x:x(a)/100*w,r:a.k==="miss"?13:Math.min(23,13+a.s/14)}));
    for(const[lag,lw,al]of[[9,1.5,.3],[0,3.4,1]]){g.lineWidth=lw;let col="",y=0;
      for(let i=0;i<=end;i+=1.5){const b=B.find(b=>Math.abs(i-b.x)<=b.r),u=b?(i-b.x+b.r)/(2*b.r):0,amp=b?(b.a.k==="miss"?.17:.24+Math.min(.2,b.a.s/600)):0,ok=b&&hit(b.a),c=(b?ok?{riley:TEAL,miss:CORAL}[b.a.k]||INK:"#15180e30":INK)+"|"+al;y=h/2+Math.max(-.46,Math.min(.46,amp*Math.sin(Math.PI*u)*osc(i-lag,0,b&&b.a.k==="miss"?.62:.3)*1.15))*h;
        if(c!==col){if(col){g.lineTo(i,y);g.stroke()}g.beginPath();g.moveTo(i,y);col=c;g.strokeStyle=c.split("|")[0];g.globalAlpha=al}else g.lineTo(i,y)}g.stroke()}
    g.globalAlpha=1;if(k<1)raf=requestAnimationFrame(draw)};
  if(shown===day+1)draw(t0+2000);else{shown=day+1;draw(performance.now())}}
const player_=(a,box)=>{if(!box)return;const r=a.k==="riley";player(box,{lines:a.lines||Array.from({length:Math.max(3,Math.round(a.s/18))},(_,i)=>[i%2?"k":"r","x".repeat(8+(i*7+a.s)%26)]),secs:a.s,name:P.name(a.p).split(" ")[0],quiet:!r,at:a===ALL[0]?.36:0})};
function body(a){
  const off=mode===2||a.norec,first=P.name(a.p).startsWith("(")?"them":P.name(a.p).split(" ")[0],stop=P.STOPPED.has(a.p);let left="";
  if(a.k==="miss")left=`<div class="hush"><p>${a.note}</p></div>`;
  else if(a.k==="vm")left=`<div class="hush"><p>They left a 14 second message on the Toll-free line at ${clock(a)}.</p><div class="acts" style="margin-bottom:0"><a class="btn teal small" href="voicemail.html" style="color:#fff">Listen in Voicemail</a></div></div>`;
  else if(off)left=`<div class="hush"><p>Not recorded, so there is nothing to play. ${mode===2?"Recording is off.":"Recording was off on December 28."} When it is on, callers are told. <a href="settings.html">Recording settings</a></p></div>${a.lines?`<div class="rec"><div class="script">${a.lines.map(l=>`<button type="button" disabled class="${l[0]==="r"?"r":"k"}" style="cursor:default"><i>${l[0]==="r"?"Riley":first}</i><span>${esc(l[1])}</span></button>`).join("")}</div></div>`:""}`;
  else left=`<div data-player></div>${a.lines?"":`<p class="note">Calls your team answers are recorded, not written out. Only Riley’s calls have a transcript.</p>`}`;
  const acts=`<div class="acts"><button class="btn teal small" data-callnow="${a.p}" data-from="${a.l}">Call back</button><button class="btn line small" data-textnow="${a.p}" data-from="${a.l}">${stop?"Why can’t I text?":"Text back"}</button></div>`,r=a.k==="riley";
  return `<div class="open"><div>${r?left:`<p class="sumx" style="margin-bottom:12px">${a.w}${a.s?`, ${P.len(a.s)}`:""}.</p>${left}${acts}`}</div><div>${r?`<h3>Riley’s summary</h3><p class="sumx">${a.sum}</p>${acts}`:""}
   <dl class="facts num"${r?"":' style="border:0;padding-top:4px"'}><dt>Number</dt><dd>${a.p}</dd><dt>${a.k==="out"?"Called from":"Called"}</dt><dd>${LN[a.l]}, ${a.l}</dd>${a.by?`<dt>${a.k==="out"?"Caller":"Answered by"}</dt><dd>${a.by}</dd>`:""}<dt>History</dt><dd>${a.past}</dd>${a.text?`<dt>Text</dt><dd>${a.text}</dd>`:""}</dl>
   <p style="margin-top:12px"><a class="btn quiet small" style="margin-left:-14px;color:var(--teal)" href="contacts.html">Open contact</a><a class="btn quiet small" style="color:var(--teal)" href="messages.html?to=${a.p.slice(-4)}">See texts</a></p></div></div>`}
function log(){
  const el=$("#log"),m=list().filter(hit);
  $("#tabs").innerHTML=FILT.map(([n,t],i)=>`<button data-f="${i}" aria-pressed="${i===f}">${n}</button>`).join("");
  if(mode===1){el.innerHTML=`<div class="empty"><p>No calls yet. Call (937) 555-0142 from your own phone to try it.<br>The call shows here a few seconds after it ends.</p><div class="cta"><a class="btn teal" href="numbers.html">Choose who answers</a><button class="btn line" data-callnow="">Make a call</button></div></div>`;return}
  if(!m.length){el.innerHTML=`<div class="empty"><p>No calls match${q?` “${esc(q)}”`:""}${f?` in ${FILT[f][0]}`:""}.</p><button class="btn line small" data-all>Show all calls</button></div>`;return}
  el.innerHTML=DAYS.map((d,i)=>{const g=m.filter(a=>a.d===i);return g.length?`<div><h2>${d}</h2>${g.map(a=>{const o=a===open,n=ALL.indexOf(a);return `<div class="row k-${a.k}"><button data-r="${n}" aria-expanded="${o}">${P.mini(a.k)}<b class="num">${esc(P.name(a.p))}</b><span class="d">${a.w}</span><span class="ln">${LN[a.l]}</span><time class="num">${clock(a)}</time><span class="s num">${P.len(a.s)}</span></button>${o?body(a):""}</div>`}).join("")}</div>`:""}).join("")+`<div class="more"><span>${f||q?`${m.length} of the last ${ALL.length} calls match.`:`The last ${ALL.length} of 214 calls. Older ones load as you scroll on the finished site.`}</span></div>`;
  if(open)player_(open,$("[data-player]",el))}
const all=()=>{dayLine();log()};
document.addEventListener("click",e=>{const b=e.target.closest("[data-f],[data-r],[data-c],[data-day],[data-all]");if(!b)return;const d=b.dataset;
  if(d.f){f=+d.f;open=null;all()}else if("all" in d){f=0;q=$("#q").value="";all()}else if(d.day){day+=+d.day;all();$(`#day [data-day="${d.day}"]:not([disabled])`)?.focus()}
  else{const a=ALL[d.r??d.c];open=open===a&&d.r?null:a;day=a.d;all();const r=$(`[data-r="${ALL.indexOf(a)}"]`);if(d.c)r.scrollIntoView({block:"center",behavior:CALM?"auto":"smooth"});r.focus({preventScroll:true})}});
$("#q").oninput=e=>{q=e.target.value.trim().toLowerCase();if(open&&!hit(open))open=null;all()};
P.states(["Normal","No calls yet","Recording off"],i=>{mode=i;f=0;q="";day=0;open=ALL.find(a=>a.p===P.full(want||"0163"))||ALL[0];day=open.d;shown=0;
  $("#sub").textContent=i===1?"Every call in and out shows here.":"214 this month. 148 in, 66 out, 9 missed.";$(".tools").hidden=i===1;
  $("#tell").innerHTML=i===2?`<div class="tell" style="margin-bottom:20px"><span>Recording is off. You still get Riley’s summary and transcript, but no sound to play.</span><a class="btn line small" href="settings.html">Recording settings</a></div>`:"";all()});
addEventListener("resize",()=>{shown=day+1;dayLine()});
$(".seek").insertAdjacentHTML("afterbegin",P.SEEK);
}
