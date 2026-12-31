/* admin-data.js: one made-up set of customers for every admin screen. margin() and overage() are copied from src/lib/business-phone/plans.ts. */
"use strict";
window.AD=(()=>{
const RATES={extraNumberCents:500,callMinuteCents:3,textCents:3,aiMinuteCents:25,estNumberCents:110,estCallMinuteCents:1,estTextCents:1,estAiMinuteCents:9,cardPercent:2.9,cardFixedCents:30};
const PLANS=[
 {id:"starter",name:"Starter Line",tagline:"One business number for calls and texts",price_cents:1900,active:true,sort:1,limits:{numbers:1,callMinutes:500,texts:250,aiMinutes:0,businessHours:false,textBack:false,ai:false},features:["1 business number","500 call minutes","250 texts","Voicemail","Call forwarding"]},
 {id:"business",name:"Business",tagline:"Several lines and a shared inbox",price_cents:3900,active:true,sort:2,limits:{numbers:3,callMinutes:2000,texts:1000,aiMinutes:0,businessHours:true,textBack:true,ai:false},features:["3 business numbers","2,000 call minutes","1,000 texts","Business hours","Missed-call text-back","Shared inbox"]},
 {id:"ai",name:"AI Receptionist",tagline:"Every call answered, day and night",price_cents:9900,active:true,sort:3,limits:{numbers:3,callMinutes:2000,texts:1000,aiMinutes:300,businessHours:true,textBack:true,ai:true},features:["Everything in Business","300 AI minutes","Call summaries","Lead capture","Appointment requests"]}];
const margin=({revenueCents,charges,numbers,usage:u,rates:r})=>{const real=u.provider_cost>0,metered=real?u.provider_cost*100:u.call_minutes*r.estCallMinuteCents+u.texts*r.estTextCents;
 const costCents=Math.round(metered+numbers*r.estNumberCents+u.ai_minutes*r.estAiMinuteCents+revenueCents*r.cardPercent/100+charges*r.cardFixedCents),profitCents=revenueCents-costCents;
 return{costCents,profitCents,percent:revenueCents>0?Math.round(profitCents/revenueCents*100):null,estimated:!real,metered:Math.round(metered)}};
const overage=(u,l,r)=>[["call_minutes","call minutes",l.callMinutes,r.callMinuteCents],["texts","texts",l.texts,r.textCents],["ai_minutes","AI minutes",l.aiMinutes,r.aiMinuteCents]].map(([k,label,cap,rate])=>{const qty=Math.max(0,Math.ceil(u[k]-cap));return{label,qty,cents:Math.round(qty*rate)}}).filter(x=>x.cents>0);
/* id, name, person's email, plan, subscription, status, paid (cents), charges, [minutes, texts, ai, real cost $], numbers, since, renews */
const raw=[
 ["harbor","Harbor Plumbing","sam@harborplumbing.example","ai","active","active",9900,1,[1140,412,162,13.86],["9375550142 Main line","9375550118 New jobs","8005550199 Toll-free"],"August 14","January 14"],
 ["kettering","Kettering Heating","office@ketteringheating.example","business","active","active",4400,1,[1480,620,0,17.92],["9375550120 Main line","9375550121 Service","9375550122 Billing","9375550156 Yard signs"],"July 3","January 3"],
 ["paws","Bright Paws Grooming","hello@brightpaws.example","ai","active","active",9900,1,[610,388,214,0],["5135550143 Front desk"],"November 20","January 20"],
 ["elm","Elm Street Dental","desk@elmstreetdental.example","ai","active","active",10450,1,[1820,540,341,20.1],["9375550110 Front desk","9375550111 After hours"],"June 9","January 9"],
 ["ruiz","Ruiz Landscaping","marta@ruizlandscaping.example","starter","active","active",1900,1,[1610,380,0,0],["9375550132 Main line"],"September 22","January 22"],
 ["corner","Corner Cuts","book@cornercuts.example","business","past_due","active",0,0,[540,210,0,0],["6145550104 Shop","6145550105 Second chair"],"October 27","January 27"],
 ["quick","Quick Key Locksmith","quickkey@example.com","starter","active","suspended",1900,1,[122,35,0,0],["9375550173 Main line"],"December 2","January 2"],
 ["oak","Oak and Iron Fitness","front@oakandiron.example","business","active","active",3900,1,[930,810,0,14.36],["5135550116 Front desk","5135550117 Classes","8885550150 Toll-free"],"May 18","January 18",true],
 ["tower","Tower Auto Glass","dispatch@towerautoglass.example","starter","active","active",1900,1,[0,0,0,0],[],"December 30","January 30"],
 ["lake","Lakeview Cleaning","nora@lakeviewcleaning.example","starter","active","active",1900,1,[0,0,0,0],[],"December 30","January 30"],
 ["pine","Pine Hill Bakery","orders@pinehillbakery.example",null,null,"active",0,0,[0,0,0,0],[],"December 30",null],
 ["house","Your own business line","you@example.com",null,null,"active",0,0,[96,41,0,0],["9375550100 My line"],"December 1",null]];
const customers=raw.map(([id,name,email,p,sub,status,revenueCents,charges,u,nums,since,renews,canceling])=>{const plan=PLANS.find(x=>x.id===p)||null,house=id==="house",usage={call_minutes:u[0],texts:u[1],ai_minutes:u[2],provider_cost:u[3]};
 const numbers=nums.map(n=>({n:n.slice(0,10),label:n.slice(11),toll:/^8(00|88|66)/.test(n)}));
 return{id,name,email,plan,sub,status,house,since,renews,canceling:!!canceling,revenueCents,charges,usage,numbers,live:house||!!plan,over:plan?overage(usage,plan.limits,RATES):[],...margin({revenueCents,charges,numbers:numbers.length,usage,rates:RATES})}});
const sum=f=>customers.reduce((a,c)=>a+f(c),0);
const extra=sum(c=>c.plan?Math.max(0,c.numbers.length-c.plan.limits.numbers):0),paying=customers.filter(c=>c.live&&!c.house);
const T={revenue:sum(c=>c.revenueCents),cost:sum(c=>c.costCents),numbers:sum(c=>c.numbers.length),paying:paying.length,plans:paying.reduce((a,c)=>a+c.plan.price_cents,0),extra,metered:sum(c=>c.metered),rent:sum(c=>c.numbers.length)*RATES.estNumberCents,ai:sum(c=>c.usage.ai_minutes)*RATES.estAiMinuteCents,minutes:sum(c=>c.usage.call_minutes),texts:sum(c=>c.usage.texts),aim:sum(c=>c.usage.ai_minutes)};
T.mrr=T.plans+extra*RATES.extraNumberCents;T.profit=T.revenue-T.cost;T.percent=Math.round(T.profit/T.revenue*100);T.card=T.cost-T.metered-T.rent-T.ai;
/* orders: id, customer, number, status, when, attempts, reason */
const orders=[
 ["o-1041","tower","9375550139","failed","Today, 2:36 PM",1,"The phone network could not complete the order."],
 ["o-1042","lake","6145550127","queued","Today, 3:02 PM",2,"Telnyx answered 503."],
 ["o-1043","elm","9375550185","ordering","Today, 3:19 PM",1,""],
 ["o-1040","paws","5135550144","ordered","Today, 1:50 PM",1,""],
 ["o-1044","pine","5135550161","awaiting_payment","Today, 3:21 PM",0,""],
 ["o-1032","quick","9375550173","active","December 2",1,""],
 ["o-1029","paws","5135550143","active","November 20",1,""],
 ["o-1027","corner","6145550105","active","October 27",1,""],
 ["o-1026","corner","6145550104","active","October 27",2,""],
 ["o-1038","pine","5135550160","canceled","December 28",0,"The payment page expired before anyone paid."]
].map(([id,c,n,status,at,attempts,error])=>({id,c,n,status,at,attempts,error}));
const logs=[
 ["3:04 PM","error","numbers","lake","Telnyx answered 503."],
 ["2:37 PM","error","numbers","tower","Buying +19375550139 failed: The phone network could not complete the order."],
 ["1:12 PM","error","webhooks",null,"The recording could not be fetched (403)."],
 ["11:40 AM","warn","calls","quick","A call to +19375550173 was turned away: account suspended."],
 ["10:20 AM","warn","admin","quick","Account suspended by the platform owner."],
 ["9:48 AM","error","webhooks",null,"This delivery report arrived before its text was saved."],
 ["8:06 AM","warn","billing","corner","A payment of $39.00 failed."],
 ["Yesterday, 9:31 PM","error","receptionist","elm","+19375550111: the receptionist did not start (Telnyx answered 500.). The caller went to voicemail."],
 ["Yesterday, 4:15 PM","info","admin",null,"Plan Business saved."],
 ["December 2","info","numbers","quick","+19375550173 is active."],
 ["December 1","info","numbers","house","+19375550100 was connected from the Telnyx account."],
 ["December 1","info","setup",null,"Telnyx call and texting profiles are connected to this site."]
].map(([at,level,area,c,message],i)=>({id:"l"+i,at,level,area,c,message}));
const usd=(c,sign)=>(c<0?"\u2212":sign&&c>0?"+":"")+"$"+(Math.abs(c)/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const tel=n=>`(${n.slice(0,3)}) ${n.slice(3,6)}-${n.slice(6)}`;
const LABEL={awaiting_payment:["off","Awaiting payment"],queued:["warn","Queued"],ordering:["warn","Ordering"],ordered:["warn","Ordered"],active:["","Active"],failed:["bad","Failed"],canceled:["off","Canceled"]};
const st=(k,t)=>`<span class="st ${k}">${t}</span>`;
const state=c=>c.house?st("","Your own"):c.status==="suspended"?st("bad","Suspended"):!c.sub?st("off","No plan yet"):c.sub==="past_due"?st("bad","Payment failed"):c.canceling?st("warn","Ends "+c.renews):st("","Active");
/* "Mockup view" switch at the foot of a page */
const views=(list,on)=>{const d=document.createElement("div");d.className="tabs";d.dataset.states="";d.style.cssText="margin-top:44px;align-items:center";
 d.innerHTML=`<span style="font-size:16px;color:var(--ink-2);margin-right:8px">Mockup view</span>`+list.map((n,i)=>`<button aria-pressed="${!i}">${n}</button>`).join("");
 d.onclick=e=>{const b=e.target.closest("button");if(!b)return;[...d.querySelectorAll("button")].forEach(x=>x.setAttribute("aria-pressed",x===b));on(b.textContent);scrollTo(0,0)};document.querySelector("main").append(d)};
return{RATES,PLANS,margin,overage,customers,T,orders,logs,usd,tel,LABEL,st,state,views,by:id=>customers.find(c=>c.id===id),glass:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zm4.5-1.500L18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'};
})();
/* the sidebar says "Example data" on a laptop; it is hidden on a phone, so the page says it there */
document.head.insertAdjacentHTML("beforeend","<style>.tabs [aria-selected=true]:hover,.tabs [aria-pressed=true]:hover{background:var(--ink)}.st::before{flex:none}.ph{display:none!important}@media(max-width:760px){.ph{display:inline!important}#app .tbl.tight tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 12px;padding:14px 0}#app .tbl.tight td.pd{display:none}#app .tbl.tight td:not(.pd){display:block;height:auto!important;text-align:left;padding:0;border:0;min-width:0}#app .tbl.tight td:first-child,#app .tbl.tight td.full{grid-column:1/-1}#app .tbl.tight td[data-l]::before{display:block;font-weight:400;color:var(--ink-2)}#app .tbl.tight .st{white-space:normal}}</style>");
