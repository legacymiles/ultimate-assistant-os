"use strict";{
const {customers,T,orders,usd,tel,state,st,by}=AD;
const wave=(c,x)=>`<svg class="w" viewBox="0 0 42 26" aria-hidden="true"><path d="${x?"M1 13h12l3-6 4 12 3-6h18":"M1 13h7c3 0 3-10 6-10s3 20 7 20 3-16 6-16 3 6 6 6h8"}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const share=v=>Math.round(v/T.revenue*100)+"% of money in";
const PARTS=[["calls","Calls and texts",T.metered],["ai","AI minutes",T.ai],["rent","Number rent",T.rent],["card","Card fees",T.card]];
const real=customers.filter(c=>!c.estimated).length,used=customers.filter(c=>c.usage.call_minutes+c.usage.texts>0).length;
let gone=new Set(),mode="Normal",raf;

function normal(){
 const todo=[
  ["o","tower",`Tower Auto Glass paid, but ${tel("9375550139")} was not bought`,"The phone network could not complete the order. Try again, or ask them to pick another number.",`<button class="btn teal small" data-retry>Order it again</button>`],
  ["p","corner","Corner Cuts: a $39.00 payment failed","Stripe keeps trying the card. Their two numbers still work while it does.",`<a class="btn line small" href="admin-customers.html?c=corner">Open customer</a>`],
  ["m","ruiz",`Ruiz Landscaping costs ${usd(-by("ruiz").profitCents)} more than it pays`,`They went past the plan. ${usd(by("ruiz").over.reduce((a,x)=>a+x.cents,0))} of extra use goes on the next bill.`,`<a class="btn line small" href="admin-customers.html?c=ruiz">Open customer</a>`],
  ["q","lake",`Lakeview Cleaning is still waiting for ${tel("6145550127")}`,"Telnyx did not answer twice. The timer tries again every few minutes.",`<a class="btn line small" href="admin-numbers.html">See the order</a>`]].filter(x=>!gone.has(x[0]));
 const rows=[...customers].filter(c=>c.live).sort((a,b)=>(a.percent===null?a.house?1e4:-1e4:a.percent)-(b.percent===null?b.house?1e4:-1e4:b.percent));
 $("#body").innerHTML=`
 <div class="now">
  <div><b data-component="number-ticker">${usd(T.mrr)}</b>Monthly recurring revenue</div>
  <div><b>${T.paying}</b>Active subscriptions</div><div><b>${T.numbers}</b>Numbers live</div><div><b class="${T.percent<30?"c":"t"}">${T.percent}%</b>Margin this month</div></div>
 <section class="box split" aria-label="Where the money goes">
  <div class="flow" data-standout="line-that-splits" id="flow"></div>
  <div class="sum2"><h2>Where December’s money went</h2><table class="tbl"><thead><tr><th>Part</th><th class="r">Amount</th></tr></thead><tbody>
   <tr data-k="in" tabindex="0"><td>Paid by customers</td><td class="r">${usd(T.revenue)}</td></tr>
   ${PARTS.map(([k,n,v])=>`<tr data-k="${k}" tabindex="0"><td>${n}</td><td class="r">${usd(-v)}</td></tr>`).join("")}
   <tr class="tot" data-k="left" tabindex="0"><td>What is left</td><td class="r">${usd(T.profit)}</td></tr></tbody></table>
   <p id="read" aria-live="polite">Calls and texts are Telnyx’s own charge for ${real} of ${used} accounts and an estimate for the rest. AI minutes and number rent are always estimates.</p></div>
 </section>
 <div class="cols wide" style="margin-top:20px;align-items:stretch">
  <section class="box"><div class="bh"><h2>Needs you</h2><span class="num" style="color:var(--ink-2)">${todo.length} open</span></div><ul class="todo" data-component="animated-list">${todo.map(([k,c,h,p,b])=>`<li data-k="${k}">${wave(CORAL,k!=="m")}<div><b>${h}</b><span>${p}</span></div>${b}</li>`).join("")}</ul></section>
  <section class="box"><h2>Usage today</h2>${li("Call minutes",312,T.minutes.toLocaleString()+" this month")}${li("Texts",148,T.texts.toLocaleString()+" this month")}${li("AI minutes",39,T.aim.toLocaleString()+" this month")}
   <h2 style="margin-top:14px">Recurring and received</h2>${li(`${T.paying} plans`,usd(T.plans))}${li(`${T.extra} extra number`,usd(T.extra*500))}${li("Failed payment",usd(-3900))}${li("Extra AI minutes billed this month",usd(550))}<div class="li" style="font-weight:600"><span>Received in December</span><span class="num">${usd(T.revenue)}</span></div></section>
 </div>
 <section class="box" style="margin-top:20px"><div class="bh"><h2>What each customer leaves you</h2><a class="btn quiet small" href="admin-customers.html">All customers</a></div>
  <table class="tbl fold tight" id="cust"><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th class="r">Paid</th><th class="r">Cost</th><th class="r">Left</th><th>Margin</th></tr></thead><tbody>
  ${rows.map(c=>{const loss=c.profitCents<0&&!c.house,p=c.percent===null?null:c.percent;return`<tr class="${loss?"loss":""}"><td><a href="admin-customers.html?c=${c.id}">${c.name}</a></td><td data-l="Plan" class="half">${c.plan?c.plan.name:"No subscription"}</td><td data-l="Status">${loss&&c.sub!=="past_due"?st("bad","Losing money"):state(c)}</td><td data-l="Paid" class="r">${usd(c.revenueCents)}</td><td data-l="Cost" class="r"><span>${usd(c.costCents)}${c.estimated?" est.":""}</span></td><td data-l="Left" class="r ${loss?"c":""}"><b style="font-weight:600">${usd(c.profitCents)}</b></td><td data-l="Margin"><span>${p===null?c.house?"Not sold":"No payment yet":`<span class="bar"><i class="${p<0?"neg":""}" style="${p<0?`right:70%;width:${Math.min(30,-p*.7)}%`:`left:calc(30% + 1px);width:${p*.7}%`}"></i></span><span class="num">${p<0?"\u2212":""}${Math.abs(p)}%</span>`}</span></td></tr>`}).join("")}
  </tbody></table><p class="note">“est.” means calls and texts are estimated because Telnyx has not sent the charge yet.</p></section>`;
 draw();
 const lit=k=>{$$("#flow [data-k]").forEach(x=>x.toggleAttribute("data-dim",!!k&&x.dataset.k!==k&&!(k==="cost"&&PARTS.some(p=>p[0]===x.dataset.k))));};
 const words=Object.fromEntries([["in","Money in",T.revenue],...PARTS,["left","What is left",T.profit],["cost","Cost",T.cost]].map(([k,n,v])=>[k,`${n}: ${usd(v)}, ${k==="in"?"received from "+customers.filter(c=>c.revenueCents).length+" customers":share(v)}.`]));
 const base=$("#read").textContent;const on=e=>{const x=e.target.closest?.("[data-k]");if(!x||!words[x.dataset.k])return;lit(x.dataset.k);$("#read").textContent=words[x.dataset.k]},off=()=>{lit();if($("#read"))$("#read").textContent=base};
 const s=$(".split");s.onpointerover=on;s.onfocusin=on;s.onpointerleave=off;s.addEventListener("focusout",off);
 const r=$("[data-retry]");if(r)r.onclick=()=>{const row=r.closest("li");row.dataset.leaving="";setTimeout(()=>{gone.add("o");render()},CALM?0:300);kit.toast("Ordered again. It turns active when Telnyx confirms it.")};
}
/* one line in; it splits in proportion to the dollars */
function draw(){
 const f=$("#flow");if(!f)return;const w=f.clientWidth,h=f.clientHeight,ph=w<560,full=ph?96:128,u=full/T.revenue,x0=0,xs=ph?w*.3:w*.36,xl=w-(ph?140:178),xe=xl-14,cy=ph?218:232;
 const pw=T.profit*u,cw=T.cost*u,top=cy-full/2,pY=ph?120:108,cY=cy+cw*.15+(ph?44:52);
 const bend=(a,y,b,z)=>`M${a} ${y}C${(a+b)/2} ${y} ${(a+b)/2} ${z} ${b} ${z}`;
 let y=cY-cw/2;const ends=ph?[210,262,314,366]:[218,276,334,392],xm=ph?xs+38:xs+70;
 const br=PARTS.map(([k,n,v],i)=>{const t=v*u,m=y+t/2;y+=t;return{k,n,v,t,d:bend(xm,m,xe,ends[i]),e:ends[i]}});
 const sq=(a,b,yy,amp,k)=>{let d="";for(let x=a;x<=b;x+=2){const p=(x-a)/(b-a);d+=(d?"L":"M")+x+" "+(yy+amp*Math.min(1,Math.sin(Math.PI*p)*2)*syll(x*1.9)*osc(x,0,k)).toFixed(1)}return d};
 f.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${usd(T.revenue)} came in. ${usd(T.cost)} went on costs and ${usd(T.profit)} is left.">
  <g data-k="in"><path d="M${x0} ${cy}H${xs+1}" stroke="${INK}" stroke-width="${full}"/><path d="${sq(16,xs-12,cy,full*.3,ph?.2:.13)}" stroke="#e3f24f" stroke-width="${ph?2.5:3.5}" stroke-linecap="round" stroke-linejoin="round"/></g>
  <g data-k="left"><path d="${bend(xs,top+pw/2,xe,pY)}" stroke="${TEAL}" stroke-width="${pw}"/></g>
  <g data-k="cost"><path d="${bend(xs,top+pw+cw/2+1,xm,cY)}" stroke="${CORAL}" stroke-width="${cw}"/></g>
  ${br.map(b=>`<g data-k="${b.k}"><path d="${b.d}" stroke="${CORAL}" stroke-width="${Math.max(2,b.t-1.500)}"/></g>`).join("")}</svg>
  <span class="lab big at" data-k="in" style="left:${ph?16:24}px;top:${ph?16:22}px">Paid by customers<b>${usd(T.revenue)}</b></span>
  <span class="lab" data-k="left" style="left:${xl}px;top:${pY}px">What is left<b class="t" style="font-size:${ph?24:32}px;letter-spacing:-.04em">${usd(T.profit)}</b></span>
  ${br.map(b=>`<span class="lab" data-k="${b.k}" style="left:${xl}px;top:${b.e}px">${b.n}<b>${usd(b.v)}</b></span>`).join("")}
  <span class="lab" data-k="cost" style="left:${ph?16:24}px;top:${ph?348:380}px">${ph?"Cost":"Cost, partly estimated"}<b class="c" style="font-size:${ph?24:32}px;letter-spacing:-.04em">${usd(T.cost)}</b></span>`;
}
const empty=()=>{$("#body").innerHTML=`<section class="box"><span class="voice" data-voice="r:0-0"></span><div class="empty"><h2 style="font-size:2.2rem">No customers yet</h2><p>Money in, cost and what is left appear here after the first payment. Until then you can put your own number on the line and try everything.</p><div class="acts"><a class="btn teal" href="admin-connections.html#own">Connect my own number</a><a class="btn line" href="pricing.html">See the public prices</a></div></div></section>`;$$(".voice").forEach(voice)};
const off=()=>{$("#body").innerHTML=`<div class="tell bad"><span>This page could not reach the database, so no money figures are shown. Calls and texts are not affected by this page.</span><button class="btn line small" id="again">Try again</button><a class="btn quiet small" href="admin-connections.html">Check connections</a></div>`;$("#again").onclick=()=>{kit.toast("Still no answer from the database.")}};
const render=()=>({Normal:normal,"No customers yet":empty,"Database not reached":off})[mode]();
render();new ResizeObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(draw)}).observe($("main"));
AD.views(["Normal","No customers yet","Database not reached"],m=>{mode=m;render()});
}
