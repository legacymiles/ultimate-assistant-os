"use strict";
const PLANS=[{id:"starter",n:"Starter Line",p:19,num:1,min:500,txt:250,ai:0},{id:"business",n:"Business",p:39,num:3,min:2000,txt:1000,ai:0},{id:"ai",n:"AI Receptionist",p:99,num:3,min:2000,txt:1000,ai:300}];
const DAYS=22,LIM={calls:[1,60],mins:[1,10],texts:[0,9950],nums:[1,20]},TOP=5000;
const S={calls:12,mins:3,texts:200,nums:1,share:0,out:"charge"};
const usd=n=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}),n0=n=>n.toLocaleString("en-US");
function bill(p){const min=S.calls*S.mins*DAYS,ai=Math.ceil(min*S.share),r=[[`${p.n}, a month`,p.p]],xs=[];
  const add=(q,cap,rate,what)=>{const o=q-cap;if(o>0)xs.push([`${n0(o)} ${what}${o>1?"s":""}, ${usd(rate)} each`,o*rate])};
  add(S.nums,p.num,5,"extra number");add(min,p.min,.03,"extra call minute");add(S.texts,p.txt,.03,"extra text");
  if(p.ai&&(S.out==="charge"))add(ai,p.ai,.25,"extra AI minute");
  return{p,r,xs,ok:!S.share||p.ai>0,total:p.p+xs.reduce((a,x)=>a+x[1],0),min,ai}}
/* ---- the line: a month of calls, laid out by minutes; square-root scale so small shops can still aim ---- */
const mline=$("#mline"),pos=m=>.045+.91*Math.sqrt(Math.min(m,TOP)/TOP),inv=u=>TOP*Math.max(0,(u-.045)/.91)**2;
let shown=pos(792),plan=PLANS[0];
const tr=trace(mline,{at:u=>{const g=.043,i=Math.floor((u-.045)/g),a=.045+i*g,m=inv(u),on=u>.045&&u<shown;
    if(!on)return{a:0,c:u<=.045?INK:"#15180e4d"};
    const riley=S.share&&(i*.618%1)<S.share;return{a:burst(u,a+.003,Math.min(a+g-.003,shown)),c:m>plan.min?CORAL:riley?TEAL:INK}},
  over:(g,w,h)=>{const x=shown*w;g.fillStyle=INK;g.fillRect(x-1.5,h*.2,3,h*.6);g.beginPath();g.arc(x,h/2,15,0,7);g.fill();g.fillStyle="#fff";for(const s of[-1,1]){g.beginPath();g.moveTo(x+s*9,h/2);g.lineTo(x+s*3.5,h/2-5);g.lineTo(x+s*3.5,h/2+5);g.fill()}
    const n=$("#nowm"),nw=n.offsetWidth;n.style.left=Math.max(20,Math.min(w-nw-20,x-nw/2))+"px"}});
const ticks=()=>$$(".tick").forEach(t=>t.style.left=pos(+t.dataset.m)*100+"%");ticks();
let tw=0,seen=null;
function roll(to){const from=seen??to;seen=to;cancelAnimationFrame(tw);const t0=performance.now(),want=pos(S.calls*S.mins*DAYS),was=shown;
  const put=v=>{const[a,b]=v.toFixed(2).split(".");$("#totd").textContent="$"+n0(+a);$("#totc").textContent="."+b};
  const step=now=>{const k=CALM?1:Math.min(1,(now-t0)/420),e=1-(1-k)**3;put(from+(to-from)*e);if(!drag)shown=was+(want-was)*e;tr.wake(500);if(k<1)tw=requestAnimationFrame(step)};step(t0+(CALM?1:0))}
let drag=false;
function draw(){
  const all=PLANS.map(bill),best=all.filter(b=>b.ok).sort((a,b)=>a.total-b.total)[0];plan=best.p;const{min,ai}=best;
  for(const k of["calls","mins","texts","nums"])if(document.activeElement!==$("#"+k))$("#"+k).value=S[k];
  $("#nw").textContent=S.nums===1?"number":"numbers";
  $$("[data-s]").forEach(b=>{const[k,d]=b.dataset.s.split(":");b.disabled=+d<0?S[k]<=LIM[k][0]:S[k]>=LIM[k][1];b.style.opacity=b.disabled?.35:""});
  $$("#share button").forEach(b=>{const on=+b.dataset.v===S.share;b.setAttribute("aria-checked",on);b.tabIndex=on?0:-1});
  $("#nowm").textContent=`${n0(min)} call minutes`;mline.setAttribute("aria-valuemin",DAYS);mline.setAttribute("aria-valuemax",60*S.mins*DAYS);mline.setAttribute("aria-valuenow",min);mline.setAttribute("aria-valuetext",`${n0(min)} call minutes a month`);
  $("#lnote").textContent=min>plan.min?`Your month on the line. The coral part is past what ${plan.n} includes. Drag it, or change the numbers above.`:S.share?"Your month on the line. Riley’s calls are teal. Drag it, or change the numbers above.":"Your month on the line. Drag it, or change the numbers above.";
  $("#fit").innerHTML=`${S.share?"Riley comes with "+plan.n:plan.n+" costs you the least"}. <span style="color:var(--ink-2)">Each month:</span>`;
  const used=[`${n0(min)} of ${n0(plan.min)} call minutes`,`${n0(S.texts)} of ${n0(plan.txt)} texts`,`${S.nums} of ${plan.num} number${plan.num>1?"s":""}`];if(S.share)used.push(`${n0(ai)} of ${plan.ai} AI minutes`);
  $("#bill").innerHTML=li(best.r[0][0],usd(plan.p),"Uses "+used.join(", "))+best.xs.map(x=>li(x[0],usd(x[1])).replace('class="li"','class="li x"')).join("")+(best.xs.length?"":li("Extra use",usd(0),"Everything fits inside the plan"));
  $("#ranout").hidden=!(S.share&&ai>300);$$("[data-o]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.o===S.out));
  $("#choose").href=$("#end").href=`start.html?plan=${plan.id}`;$("#choose").textContent=`Choose ${plan.n}`;
  $("#rest").innerHTML=all.filter(b=>b!==best).map(b=>`<p><span>${b.p.n} for the same month</span><span class="num">${b.ok?usd(b.total):"No Riley"}</span></p>`).join("");
  $("#basis").textContent="Counts 22 working days a month. "+(S.share?"A call Riley answers uses both call minutes and AI minutes. ":"")+(S.share&&ai>300&&S.out==="stop"?"With Riley stopped, later calls go to your phone or voicemail. ":"")+"Tax is not included.";
  roll(best.total)}
const set=(k,v)=>{S[k]=Math.max(LIM[k][0],Math.min(LIM[k][1],Math.round(v)||0));draw()};
$("#ask").addEventListener("click",e=>{const b=e.target.closest("[data-s]");if(b){const[k,d]=b.dataset.s.split(":");set(k,S[k]+ +d)}const r=e.target.closest("[data-v]");if(r){S.share=+r.dataset.v;draw()}});
$$("#ask input").forEach(i=>{i.addEventListener("focus",()=>i.select());i.addEventListener("input",()=>{i.value=i.value.replace(/\D/g,"");if(i.value)set(i.id,+i.value)});i.addEventListener("blur",()=>{i.value=S[i.id];draw()});
  i.addEventListener("keydown",e=>{const d={ArrowUp:1,ArrowDown:-1}[e.key];if(d){e.preventDefault();set(i.id,S[i.id]+d*(i.id==="texts"?50:1));i.value=S[i.id]}})});
$("#share").addEventListener("keydown",e=>{const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;e.preventDefault();const a=$$("#share button"),n=a[(a.indexOf(document.activeElement)+d+a.length)%a.length];n.click();n.focus()});
$("#ranout").onclick=e=>{const b=e.target.closest("[data-o]");if(b){S.out=b.dataset.o;draw()}};
const byMin=m=>{const c=Math.max(1,Math.min(60,Math.round(m/DAYS/S.mins)));if(c!==S.calls){S.calls=c;draw()}};
const go=e=>{const r=mline.getBoundingClientRect(),u=Math.max(pos(DAYS*S.mins),Math.min(pos(60*S.mins*DAYS),(e.clientX-r.left)/r.width));shown=u;byMin(inv(u));tr.wake(600)};
mline.addEventListener("pointerdown",e=>{drag=true;mline.setPointerCapture(e.pointerId);go(e)});mline.addEventListener("pointermove",e=>drag&&go(e));
["pointerup","pointercancel"].forEach(x=>mline.addEventListener(x,()=>{if(drag){drag=false;draw()}}));
mline.addEventListener("keydown",e=>{const d={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1,PageUp:5,PageDown:-5}[e.key];if(d){e.preventDefault();set("calls",S.calls+d)}});
new IntersectionObserver(([e])=>e.isIntersecting&&tr.wake(2600)).observe(mline);

/* ---- the table ---- */
const Y="Included",N="Not included";
const ROWS=[["Each month"],["Phone numbers","Local or toll-free","1","3","3"],["Call minutes","In and out, added together","500","2,000","2,000"],["Texts","In and out, added together","250","1,000","1,000"],["AI minutes","Time Riley spends on calls",N,N,"300"],
 ["Calls"],["Forward calls to your phone","",Y,Y,Y],["Voicemail","",Y,Y,Y],["Different answer when you are closed","Set your business hours",N,Y,Y],
 ["Texts"],["Texting from your number","",Y,Y,Y],["Text back after a missed call","One message you write",N,Y,Y],["Shared inbox","Calls and texts from every number",N,Y,Y],
 ["Riley"],["Answers your calls","",N,N,Y],["Written call and summary","",N,N,Y],["Caller’s name and reason saved","",N,N,Y],["Appointment requests","You confirm each one",N,N,Y],
 ["Past what is included"],["Extra call minute","","$0.03","$0.03","$0.03",1],["Extra text","","$0.03","$0.03","$0.03",1],["Extra AI minute","Only if you choose to keep Riley on",N,N,"$0.25",1],["Extra phone number","A month, each","$5","$5","$5",1]];
$("#rows").outerHTML=ROWS.reduce((h,r)=>r.length===1?h+(h?"</tbody>":"")+`<tbody><tr class="grp"><th scope="rowgroup">${r[0]}</th><td class="s"></td><td class="b"></td><td class="ai"></td></tr>`:h+`<tr><th scope="row">${r[0]}${r[1]?`<small>${r[1]}</small>`:""}</th>${["s","b","ai"].map((c,i)=>`<td class="${c}${r[i+2]===N?" no":""}${r[5]&&r[i+2]!==N?" hot":""}">${r[i+2]}</td>`).join("")}</tr>`,"")+"</tbody>";
$(".pickp").onclick=e=>{const b=e.target.closest("[data-p]");if(b){$("#cmp").dataset.show=b.dataset.p;$$(".pickp button").forEach(x=>x.setAttribute("aria-pressed",x===b))}};
$("#qas").innerHTML=[["When does my card get charged?","When you order your number, then on the same day each month. Extra use from the month is added to the next bill."],
 ["What happens when I go past my plan?","Calls and texts keep working at the extra prices in the table. For AI minutes you choose: keep Riley on at $0.25 a minute, or stop, and calls go to your phone or voicemail."],
 ["How are minutes counted?","Each call is rounded up to the next whole minute. A call Riley answers uses call minutes and AI minutes. The estimate counts both."],
 ["Can I change plans?","Yes, in Billing, whenever you like. The price difference for the days left goes on your bill."],
 ["What if I cancel?","Your plan runs until the end of the month you paid for, then stops. Releasing a number is permanent, so we ask for its last 4 digits first."],
 ["Is texting ready the day I start?","Calls are. Texting takes one more step: US phone carriers need your business registered before its texts are delivered."]].map(q=>`<div class="qa"><h3>${q[0]}</h3><p>${q[1]}</p></div>`).join("");
draw();
