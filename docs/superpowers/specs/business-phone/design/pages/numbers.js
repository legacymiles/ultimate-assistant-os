"use strict";{
const OWN=[
 {id:"0142",p:78,r:38,m:5,who:"Dispatch",now:"Closed now. Riley answers.",then:"From 8 AM it rings Jo’s cell. If nobody picks up, Riley answers."},
 {id:"0118",p:22,r:40,m:2,who:"Sam Rourke",now:"Closed now. Riley answers.",then:"Riley answers first during open hours too."},
 {id:"0199",p:18,r:9,m:2,who:"Crew",now:"Closed now. Callers leave a voicemail.",then:"From 8 AM it rings the crew phone, then voicemail."}];
const CODES={dayton:[937],springfield:[937],columbus:[614,380],cincinnati:[513],cleveland:[216],akron:[330,234],toledo:[419,567],athens:[740]};
const TOWN={937:"Dayton, OH",614:"Columbus, OH",380:"Columbus, OH",513:"Cincinnati, OH",216:"Cleveland, OH",330:"Akron, OH",234:"Akron, OH",419:"Toledo, OH",567:"Toledo, OH",740:"Athens, OH"};
let mode=0,orders=[],kind="local",list=[],picked;
const paint=()=>{
  const none=mode===2,own=none?[]:OWN,b=$("#body"),n=own.length+orders.filter(o=>o.s!=="failed").length;
  $("#sub").textContent=none&&!orders.length?"Your plan includes 3 numbers. None added yet.":`${n} ${n===1?"number":"numbers"}. Your plan includes 3${n>3?`, ${n-3} extra at $5 a month`:""}.`;
  $("#tell").innerHTML=mode===3?`<div class="tell bad" style="margin-bottom:22px"><span>Phone service is not connected yet, so numbers cannot be ordered. You can still change how calls are answered.</span><a class="btn line small" href="support.html">Ask support</a></div>`:"";
  const max=121,row=(o,i)=>{const x=P.NUMS[i],t=o.p+o.r+o.m,a=o.p/t,c=(o.p+o.r)/t;
    return `<li><div><p class="lab">${x.l}</p><a class="big num" href="number-detail.html?n=${o.id}">${x.n}</a><p class="calls"><span class="voice" style="width:${Math.round(t/max*68)}%" data-voice="p:.01-${(a-.015).toFixed(3)} r:${a.toFixed(3)}-${(c-.01).toFixed(3)} k:${c.toFixed(3)}-.985"></span><span><b class="num">${t}</b> calls</span></p></div><div><p class="now">${o.now}</p><p class="then">${o.then}</p><p class="then">Assigned to ${o.who}</p></div><div class="acts"><a class="btn line small" href="number-detail.html?n=${o.id}" aria-label="Open ${x.n}">Open</a></div></li>`};
  const wait=(o,i)=>`<li class="wait"><div><p class="lab">${esc(o.l||"New number")}</p><p class="big num">${o.n}</p></div><div role="status">${o.s==="failed"?`<p class="st bad">The order did not go through</p><p class="then">The order timed out. Nothing was added to your bill.</p><div class="acts" style="margin-top:12px"><button class="btn teal small" data-again="${i}">Try again</button><button class="btn line small" data-drop="${i}">Remove</button></div>`:o.s==="ready"?`<p class="st">Ready</p><p class="then">Callers leave a voicemail until you choose who answers.</p>`:`<p class="st warn">Ordering</p><p class="then">Usually a few minutes. You can leave this page.</p>`}</div><div class="acts">${o.s==="ready"?`<a class="btn teal small" href="number-detail.html?n=new">Set up calls</a>`:""}</div></li>`;
  b.innerHTML=own.length||orders.length?`${own.length?`<p class="key"><span><b>Calls this month</b></span><span><i class="p"></i>Your team</span><span><i class="s2"></i>Riley</span><span><i class="s3"></i>Missed</span></p>`:""}<ul class="own" data-component="number-ticker">${orders.map(wait).join("")}${own.map(row).join("")}</ul>`:
   `<div class="empty"><p class="big0 num">(937) 555-01__</p><p>You have no numbers yet. Choose one and customers can call and text it.<br>Three are included in your plan.</p><button class="btn teal" data-add>Add a number</button></div>`;
  $$(".voice",b).forEach(voice)};
const used=()=>(mode===2?0:3)+orders.filter(o=>o.s!=="failed").length;
function add(){
  if(mode===3)return P.sheet("add-sheet",`<h2>Ordering is not open yet</h2><p>We are still connecting your phone service. We will email sam@harborplumbing.example when you can add numbers.</p><div class="acts"><a class="btn teal" href="support.html">Ask support</a><button class="btn line" data-close>Close</button></div>`);
  const d=P.sheet("add-sheet",`<h2>Add a number</h2><div class="tabs kind" role="group" aria-label="Kind of number"><button data-kind="local" aria-pressed="${kind==="local"}">Local</button><button data-kind="toll" aria-pressed="${kind==="toll"}">Toll-free</button></div>
   <form novalidate ${kind==="toll"?"hidden":""}><label class="f">Area code or city<input name="q" value="937" autocomplete="off"><span class="err"></span></label></form><div id="found" aria-live="polite"></div>`);
  const f=$("form",d);f.onsubmit=e=>{e.preventDefault();find()};f.q.oninput=()=>find();$(".kind",d).onclick=e=>{const b=e.target.closest("[data-kind]");if(b){kind=b.dataset.kind;add()}};find()}
function find(){
  const d=$("#add-sheet"),q=kind==="toll"?"":$("[name=q]",d).value.trim().toLowerCase(),box=$("#found",d);let codes;
  if(kind==="toll")codes=[800,888,877];else if(/^\d*$/.test(q)){if(q.length<3){box.innerHTML=`<p class="note">Type three digits, or a city such as Columbus.</p>`;return}codes=TOWN[q]?[+q]:[]}else codes=q.length<3?[]:Object.entries(CODES).filter(([c])=>c.startsWith(q.replace(/,.*/,""))).flatMap(x=>x[1]);
  const tail=["0108","0164","0173","0181","0196"];list=codes.length?tail.map((t,i)=>{const c=codes[i%codes.length];return{n:`(${c}) 555-${t}`,w:kind==="toll"?"Toll-free, all of the US":TOWN[c]}}):[];
  box.innerHTML=list.length?`<ul class="found">${list.map((x,i)=>`<li><span><b class="num">${x.n}</b><small>${x.w}</small></span><button class="btn line small" data-pick="${i}" aria-label="Choose ${x.n}">Choose</button></li>`).join("")}</ul><p class="note">These are examples. The finished site shows only numbers you can really buy.</p>`:`<div class="empty" style="padding:26px 0"><p>No numbers found for “${esc(q)}”.</p><div class="chips" style="margin:0">${["937","614","Cincinnati"].map(c=>`<button class="chip" data-try="${c}">Try ${c}</button>`).join("")}</div></div>`}
function confirm(){
  const extra=used()>=3,d=P.sheet("add-sheet",`<h2>Order this number</h2><p class="chosen num">${picked.n}</p><form novalidate><label class="f">What you call it<span>Only your team sees this.</span><input name="l" maxlength="40" placeholder="Second crew"></label>
   ${extra?`<div class="pick"><label class="agree"><input type="checkbox" name="ok"><span>Add $5 a month to my bill for this number. The 3 numbers in my plan are used.</span></label><span class="err" role="alert"></span></div>`:`<p class="tell good" style="margin-top:18px">Included in your plan. Nothing extra to pay.</p>`}
   <p class="note">Texting from a new number works once your carrier registration covers it.</p><div class="acts"><button class="btn teal">Order this number</button><button type="button" class="btn line" data-back>Back to numbers</button></div></form>`);
  $("form",d).onsubmit=e=>{e.preventDefault();const k=e.target.elements.ok;if(k){if(!k.checked){P.fail(k,"Tick the box to agree to $5 a month more.");return}}
    const o={n:picked.n,l:e.target.elements.l.value.trim(),s:"ordering"};orders.unshift(o);d.close();paint();run(o)};
  $("form",d).onchange=e=>e.target.name==="ok"&&e.target.checked&&P.fail(e.target,"")}
const run=o=>setTimeout(()=>{if(!orders.includes(o))return;o.s="ready";paint();kit.toast(`${o.n} is ready`)},3500);
document.addEventListener("click",e=>{const b=e.target.closest("[data-add],#add.btn,[data-pick],[data-try],[data-back],[data-again],[data-drop]");if(!b)return;const d=b.dataset;
  if(b.id==="add"||"add" in d)add();else if(d.pick){picked=list[d.pick];confirm()}else if(d.try){$("#add-sheet [name=q]").value=d.try;find()}else if("back" in d)add();
  else if(d.again){const o=orders[d.again];o.s="ordering";paint();run(o)}else if(d.drop){const o=orders.splice(d.drop,1)[0];paint();kit.toast(`${o.n} removed from the list`,()=>{orders.unshift(o);paint()})}});
P.states(["Normal","Orders","No numbers yet","Not connected"],i=>{mode=i;orders=i===1?[{n:"(937) 555-0164",l:"Second crew",s:"ordering"},{n:"(614) 555-0108",l:"Columbus jobs",s:"failed"}]:[];paint()});
}
