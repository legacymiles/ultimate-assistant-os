"use strict";{
const {customers,usd,tel,state,st,orders,logs,LABEL,by,views,glass}=AD;
let q="",f="all",sort="worst",open=new URLSearchParams(location.search).get("c")||"ruiz",mode="Normal",extra=[];
const loss=c=>c.profitCents<0&&!c.house;
const FILTER={all:["All",()=>true],act:["Needs a look",c=>loss(c)||c.sub==="past_due"||c.status==="suspended"],ok:["Paying",c=>c.live&&!c.house&&c.sub==="active"&&c.status==="active"],none:["No plan",c=>!c.live]};
const SORT={worst:["Lowest margin first",(a,b)=>rank(a)-rank(b)],name:["Name, A to Z",(a,b)=>a.name.localeCompare(b.name)],pay:["Paid most first",(a,b)=>b.revenueCents-a.revenueCents]};
const rank=c=>c.house?8e9:!c.live?9e9:c.percent===null?-9e8:c.percent;
const KIND=[["call_minutes","Call minutes","callMinutes"],["texts","Texts","texts"],["ai_minutes","AI minutes","aiMinutes"]];
/* the voice line runs as far as they have used; past the plan's limit it turns coral */
const wave=(x0,x1,h,seed)=>{let d="";for(let x=x0;x<=x1;x+=1.5)d+=(d?"L":"M")+x.toFixed(1)+" "+(h/2+h*.4*Math.min(1,(x-x0)/12+.05,(x1-x)/12+.05)*syll(x*2.1+seed)*osc(x,seed,.22)).toFixed(1);return d};
const line=(w,h,used,cap,seed)=>{const max=cap?Math.max(cap,used):Math.max(used,1),xu=Math.max(4,used/max*(w-4)),xc=cap?cap/max*(w-4):w-4;
 return`<path d="M2 ${h/2}H${w-2}" stroke="#15180e2e"/>${used?`<path d="${wave(2,Math.min(xu,xc),h,seed)}" stroke="${TEAL}"/>`:""}${cap&&used>cap?`<path d="${wave(xc,xu,h,seed)}" stroke="${CORAL}"/>`:""}${cap?`<path d="M${xc} 2V${h-2}" stroke="${INK}" style="stroke-width:2"/>`:""}`};
const top1=c=>{const l=c.plan&&c.plan.limits;if(!l)return null;return KIND.filter(k=>l[k[2]]).map(k=>({n:k[1],u:c.usage[k[0]],c:l[k[2]]})).sort((a,b)=>b.u/b.c-a.u/a.c)[0]};

function row(c){const t=top1(c),on=open===c.id;return`<tr class="cu" data-id="${c.id}" aria-expanded="${on}"><td><button class="go" aria-label="${on?"Close":"Open"} ${c.name}"><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M2 1l8 6-8 6z" fill="currentColor"/></svg>${c.name}</button></td><td data-l="Plan">${c.plan?c.plan.name:c.house?"House":"None"}</td><td data-l="Status">${state(c)}</td><td data-l="Numbers" class="r">${c.numbers.length}</td>
 <td data-l="Closest to its limit" class="full">${t&&t.u?`<svg class="ul" viewBox="0 0 168 26" preserveAspectRatio="none" aria-hidden="true">${line(168,26,t.u,t.c,c.name.length)}</svg><small>${t.n} ${t.u.toLocaleString()} of ${t.c.toLocaleString()}</small>`:`<small>${c.house?c.usage.call_minutes+" call minutes, no limit":"Nothing used yet"}</small>`}</td>
 <td data-l="Paid" class="r">${usd(c.revenueCents)}</td><td data-l="Cost" class="r">${usd(c.costCents)}</td><td data-l="Left" class="r"><b class="${loss(c)?"c":""}" style="font-weight:600">${usd(c.profitCents)}</b><small>${c.percent===null?"":(c.percent<0?"\u2212":"")+Math.abs(c.percent)+"%"}</small></td></tr>${on?`<tr class="det"><td class="open" colspan="8">${panel(c)}</td></tr>`:""}`}

function panel(c){
 const l=c.plan&&c.plan.limits,due=c.over.reduce((a,x)=>a+x.cents,0),os=orders.filter(o=>o.c===c.id),lg=[...extra.filter(x=>x.c===c.id),...logs.filter(x=>x.c===c.id)],w=innerWidth<761?300:560;
 const seq=KIND.map(([k,n,lim],i)=>{const u=c.usage[k],cap=l?l[lim]:0;if(l&&!cap&&!u)return"";const o=c.over.find(x=>n.toLowerCase()===x.label.toLowerCase());
  return`<div class="ln"><span>${n}</span><svg viewBox="0 0 ${w} 58" preserveAspectRatio="none" role="img" aria-label="${u} used${cap?" of "+cap:""}">${line(w,58,u,cap,c.name.length+i*7)}</svg><span class="num">${u.toLocaleString()}${cap?" of "+cap.toLocaleString():c.house?", no limit":""}<small ${o?'class="c"':""}>${o?`${o.qty.toLocaleString()} over, about ${usd(o.cents)}`:cap?(cap-u).toLocaleString()+" left":"House account"}</small></span></div>`}).join("");
 const why=c.house?`<div class="tell good"><span>This is your own account. It has no subscription and no limits, and Telnyx’s charges for it are yours.</span></div>`:
  c.status==="suspended"?`<div class="tell bad"><span>Suspended. Their calls are turned away, but Stripe still charges the card until you cancel the plan there.</span></div>`:
  c.sub==="past_due"?`<div class="tell bad"><span>The $39.00 payment failed today. Everything keeps working while Stripe tries the card again.</span></div>`:
  loss(c)?`<div class="tell bad"><span>This customer cost ${usd(-c.profitCents)} more than it paid. About ${usd(due)} of extra use goes on the ${c.renews} bill.</span></div>`:
  c.canceling?`<div class="tell"><span>They asked to cancel. The plan ends on ${c.renews} and no more payments are taken.</span></div>`:
  c.id==="tower"?`<div class="tell bad"><span>They paid, but their number was not bought.</span><a class="btn line small" href="admin-numbers.html">See the order</a></div>`:"";
 return`<div class="panel">${why}<div class="lines" data-standout="usage-line" style="margin-top:14px">${c.live&&(c.usage.call_minutes||c.usage.texts)?seq:`<p style="padding:16px 0">${c.live?"Paid today. No calls or texts yet.":"Signed up and picked a number, but has not paid. Nothing is charged and nothing is bought."}</p>`}</div>
 <div class="three"><div><h3>${c.house?"Account":"Subscription"}</h3>${li("Plan",c.plan?`${c.plan.name}, ${usd(c.plan.price_cents)}`:"None")}${c.sub?li(c.canceling?"Ends":"Renews",c.renews):""}${c.numbers.length>3&&c.plan?li("Extra number","$5.00 a month"):""}${li("Customer since",c.since)}${li("Email",`<span style="font-weight:400;overflow-wrap:anywhere">${c.email}</span>`)}</div>
 <div><h3>Numbers and orders</h3>${c.numbers.map(n=>li(tel(n.n),n.label)).join("")}${os.filter(o=>o.status!=="active").map(o=>li(tel(o.n),st(...LABEL[o.status]),o.error)).join("")}${!c.numbers.length&&!os.length?"<p>No numbers.</p>":""}</div>
 <div><h3>Log</h3>${lg.length?lg.slice(0,4).map(x=>li(x.message,"",x.at)).join(""):`<p style="color:var(--ink-2)">Nothing logged for this customer.</p>`}</div></div>
 <div class="pact">${c.house?`<a class="btn line small" href="admin-numbers.html#import">Bring in another number</a>`:`${c.sub?`<a class="btn line small" href="https://dashboard.stripe.com/customers" target="_blank" rel="noopener">Open in Stripe</a>`:""}<a class="btn line small" href="mailto:${c.email}">Email ${c.name}</a><button class="btn small ${c.status==="suspended"?"teal":"quiet c"}" data-pause="${c.id}">${c.status==="suspended"?"Restore service":"Suspend service"}</button>`}</div></div>`}

function normal(){
 $("#body").innerHTML=`<div class="tools"><div class="tabs" role="group" aria-label="Show">${Object.entries(FILTER).map(([k,[n,t]])=>`<button data-f="${k}" aria-pressed="${f===k}">${n} ${customers.filter(t).length}</button>`).join("")}</div><label class="seek">${glass}<input id="q" data-command placeholder="Name, email or number" aria-label="Find a customer" value="${esc(q)}"></label><select class="sel" id="sort" aria-label="Sort customers">${Object.entries(SORT).map(([k,[n]])=>`<option value="${k}" ${k===sort?"selected":""}>${n}</option>`).join("")}</select></div>
 <section class="box"><table class="tbl fold tight" id="list" data-component="expandable-card"><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th class="r">Numbers</th><th>Closest to its limit</th><th class="r">Paid</th><th class="r">Cost</th><th class="r">Left</th></tr></thead><tbody></tbody></table><div id="none" class="empty" hidden></div></section>`;
 rows();
 $("#q").oninput=e=>{q=e.target.value;rows()};$("#sort").onchange=e=>{sort=e.target.value;rows()};
 $(".tools .tabs").onclick=e=>{const b=e.target.closest("[data-f]");if(!b)return;f=b.dataset.f;$$(".tools [data-f]").forEach(x=>x.setAttribute("aria-pressed",x===b));rows()};
 $("#list tbody").onclick=e=>{const p=e.target.closest("[data-pause]");if(p)return ask(by(p.dataset.pause));const r=e.target.closest("tr.cu");if(!r)return;open=open===r.dataset.id?"":r.dataset.id;const id=r.dataset.id;rows();$(`tr[data-id=${id}] .go`).focus({preventScroll:true})};
}
function rows(){const s=q.trim().toLowerCase(),d=s.replace(/\D/g,"");
 const hit=customers.filter(FILTER[f][1]).filter(c=>!s||(c.name+" "+c.email).toLowerCase().includes(s)||d.length>2&&c.numbers.some(n=>n.n.includes(d))).sort(SORT[sort][1]);
 $("#list tbody").innerHTML=hit.map(row).join("");$("#list").hidden=!hit.length;const n=$("#none");n.hidden=!!hit.length;
 if(!hit.length){n.innerHTML=`<p>No customer matches “${esc(q)}”${f==="all"?"":" in "+FILTER[f][0]}.</p><button class="btn line small">Show all customers</button>`;$("button",n).onclick=()=>{q="";f="all";normal()}}}
function ask(c){const off=c.status!=="suspended";$("#ph").textContent=off?`Suspend ${c.name}?`:`Restore ${c.name}?`;
 $("#pb").innerHTML=off?`<p>Calls to their ${c.numbers.length===1?"number is":c.numbers.length+" numbers are"} turned away, and they cannot call, text or buy numbers. Nothing is deleted.</p><p style="margin-top:12px"><b>Stripe keeps charging their card.</b> To stop that too, cancel the plan in Stripe.</p>`:"<p>Their numbers start answering again right away, with the same settings as before.</p>";
 const b=$("#pgo");b.textContent=off?"Suspend service":"Restore service";b.className="btn "+(off?"danger":"teal");
 b.onclick=()=>{const was=c.status,set=(v,w)=>{c.status=v;extra.unshift({c:c.id,at:"Just now",message:`Account ${v==="active"?"reactivated":"suspended"} by the platform owner.`});normal();if(w)kit.toast(...w)};$("#pause").close();set(off?"suspended":"active",[off?`${c.name} is suspended.`:`${c.name} is back on.`,()=>set(was)])};
 $("#pause").showModal()}
const empty=()=>{$("#body").innerHTML=`<section class="box"><div class="empty"><h2 style="font-size:2.2rem">No customers yet</h2><p>A business appears here as soon as someone signs up, before they pay.</p><a class="btn teal" href="start.html">See the sign-up page</a></div></section>`};
const off=()=>{$("#body").innerHTML=`<div class="tell bad"><span>The customer list could not be loaded. Nothing was changed.</span><button class="btn line small" id="again">Try again</button><a class="btn quiet small" href="admin-connections.html">Check connections</a></div>`;$("#again").onclick=()=>kit.toast("Still no answer from the database.")};
const render=()=>({Normal:normal,"No customers yet":empty,"Database not reached":off})[mode]();
if(!by(open))open="";render();views(["Normal","No customers yet","Database not reached"],m=>{mode=m;render()});
}
