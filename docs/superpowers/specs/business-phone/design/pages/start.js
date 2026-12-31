"use strict";
const NUMS=[["937","0142","Dayton, OH"],["937","0118","Dayton, OH"],["937","0176","Springfield, OH"],["937","0195","Kettering, OH"],["614","0124","Columbus, OH"],["614","0151","Columbus, OH"],["614","0187","Dublin, OH"],["513","0137","Cincinnati, OH"],["513","0183","Hamilton, OH"],["216","0109","Cleveland, OH"],["312","0146","Chicago, IL"],["212","0172","New York, NY"],["404","0128","Atlanta, GA"],["713","0164","Houston, TX"],["305","0113","Miami, FL"],["206","0159","Seattle, WA"],["800","0199","Toll-free"],["888","0135","Toll-free"],["877","0162","Toll-free"]].map(n=>({a:n[0],n:`(${n[0]}) 555-${n[1]}`,w:n[2],toll:n[2]==="Toll-free"}));
const PLANS=[["starter","Starter Line",19,"1 number, 500 call minutes, 250 texts, voicemail and forwarding"],["business","Business",39,"3 numbers, 2,000 call minutes, 1,000 texts, business hours, missed-call text-back"],["ai","AI Receptionist",99,"Everything in Business, and Riley answers for up to 300 minutes a month"]];
const url=new URLSearchParams(location.search),TOLL=/^8(00|33|44|55|66|77|88)/;
const S={at:0,max:0,num:null,plan:"business",biz:"",acct:"",toll:false};
const dig=s=>String(s||"").replace(/\D/g,"").slice(-10),planOf=()=>PLANS.find(p=>p[0]===S.plan);
const byDigits=d=>NUMS.find(n=>dig(n.n)===d)||(d.length===10?{a:d.slice(0,3),n:`(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`,w:TOLL.test(d)?"Toll-free":NUMS.find(n=>n.a===d.slice(0,3))?.w||"Local number",toll:TOLL.test(d)}:null);
{const p=(url.get("plan")||"").toLowerCase();if(p)S.plan=/ai|recep/.test(p)?"ai":/bus/.test(p)?"business":/start/.test(p)?"starter":S.plan;
 const n=byDigits(dig(url.get("number")));if(n){S.num=n;S.at=S.max=1}
 const a=(url.get("area")||"").replace(/\D/g,"").slice(0,3);$("#q").value=a||(n&&!n.toll?n.a:"937");S.toll=!!n?.toll||TOLL.test(a);if(S.toll&&!a)$("#q").value=""}

/* ---- the line: one stretch for each step. Buying is spoken in ink, the order in teal, and at the end it rings. ---- */
let order=null;const BUY=["Number","Plan","Business","Account","Pay"],ORD=["Paid","Ordering","Connecting","Ready"];
const tEl=$("#track");
const tl=trace(tEl,{at:u=>{const n=(order?ORD:BUY).length,i=Math.min(n-1,Math.max(0,Math.floor((u-.02)/.96*n))),a=.02+i*.96/n,b=a+.96/n,p=.028*4/n;
  const done=order?order.done:S.max,now=order?order.done:S.at;
  if(order&&order.done>=n&&i===n-1){const m=(a+b)/2,g=.05;return{q:true,c:CORAL,a:Math.max(burst(u,m-g*1.75,m-g*.15),burst(u,m+g*.15,m+g*1.75))}}
  if(order&&order.bad===i)return{a:burst(u,a+p,b-p)*.22,c:CORAL,q:true};
  if(i<done&&(order||i!==now))return{a:burst(u,a+p,b-p)*(order?1:.8),c:order?TEAL:INK};
  if(i===now)return{a:burst(u,a+p,b-p)*(order?.5:.42),c:order?TEAL:CORAL};
  return{a:0,c:"#15180e59"}}});
function stations(){const L=order?ORD:BUY,n=L.length,at=order?order.done:S.at;$$(".sta",tEl).forEach(x=>x.remove());
  tEl.insertAdjacentHTML("beforeend",L.map((l,i)=>`<span class="sta${i<=at?" on":""}${order&&order.bad===i?" bad":""}" style="left:${(.02+(i+.5)*.96/n)*100}%">${l}</span>`).join(""));tl.wake(order?6000:2200)}
new IntersectionObserver(([e])=>e.isIntersecting&&tl.wake(2600)).observe(tEl);

/* ---- numbers ---- */
const row=(n,q,words)=>`<li><span class="n num">${q&&n.n.startsWith("("+q)?n.n.replace("("+q,`(<mark>${q}</mark>`):n.n}</span><span class="w">${n.w}<span>${n.toll?"Free for the caller":"Local number"}</span></span><button type="button" class="btn line small" data-num="${dig(n.n)}" aria-label="${words} ${n.n}">${words}</button></li>`;
function find(){const raw=$("#q").value.trim(),q=raw.toLowerCase(),d=q.replace(/\D/g,"").slice(0,3);
  const l=NUMS.filter(n=>n.toll===S.toll&&(!q||(d?n.a.startsWith(d):n.w.toLowerCase().includes(q)))).slice(0,5);
  $$("#kind button").forEach(b=>b.setAttribute("aria-pressed",(b.dataset.t==="toll")===S.toll));$("#q").placeholder=S.toll?"800":"937";
  $("#list").innerHTML=l.length?l.map(n=>row(n,d,"Choose")).join(""):`<li class="none"><span>No open numbers for “${esc(raw)}”. Try one of these.</span><span class="acts">${(S.toll?["800","888"]:["937","614","513"]).map(a=>`<button type="button" class="btn line small" data-try="${a}">Search ${a}</button>`).join("")}</span></li>`}
$("#q").oninput=()=>{const v=$("#q").value.replace(/\D/g,"");if(v.length===3)S.toll=TOLL.test(v);find()};
$("#kind").onclick=e=>{const t=e.target.dataset.t;if(!t)return;S.toll=t==="toll";$("#q").value="";find()};
$("#list").onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.try){$("#q").value=b.dataset.try;find();$("#q").focus()}else{S.num=byDigits(b.dataset.num);next()}};

/* ---- steps ---- */
const got={number:()=>[S.num?.n,S.num&&(S.num.toll?"Toll-free, free for the caller":S.num.w)],plan:()=>{const p=planOf();return[`${p[1]}, $${p[2]} a month`,p[3]]},biz:()=>[S.biz],acct:()=>[S.acct],pay:()=>[""]};
const setErr=(id,m)=>{$("#"+id+"E").textContent=m;m?$("#"+id).setAttribute("aria-invalid","true"):$("#"+id).removeAttribute("aria-invalid")};
function hear(){const n=S.biz||$("#biz").value.trim()||"Harbor Plumbing";$("#hear").textContent=S.plan==="ai"?`${n}, this is Riley. How can I help?`:`You have reached ${n}. Please leave a message after the tone.`;$("#hl").textContent=S.plan==="ai"?"When Riley answers, callers hear":"When a call goes to voicemail, callers hear"}
function draw(){
  $$(".step").forEach((el,i)=>{const done=i<S.max&&i!==S.at;el.classList.toggle("open",i===S.at);el.classList.toggle("todo",i!==S.at&&!done);
    if(done){const[a,b]=got[el.dataset.k]();$(".got",el).innerHTML=`<span>${esc(a||"")}${b?`<small>${esc(b)}</small>`:""}</span><button type="button" class="btn line small" data-edit-step="${i}" aria-label="Change ${$("h2",el).textContent.toLowerCase()}">Change</button>`}});
  $$("#plans input").forEach(r=>r.checked=r.value===S.plan);hear();
  if(S.at===4){const p=planOf();$("#rev").innerHTML=li(S.num.n,"Included",S.num.toll?"Toll-free number":`${S.num.w}, local number`)+li(p[1],`$${p[2]}.00`,"Each month. Next charge January 30.")+li("Past what the plan includes","",`Calls $0.03 a minute, texts $0.03 each${S.plan==="ai"?", AI minutes $0.25 if you keep Riley on":""}`);$("#due").textContent="$"+p[2];
    $("#regn").textContent="No contract. Cancel in Billing and the plan runs to the end of the month you paid for. Calls work once the number is ready. Texts are delivered after US phone carriers register your business."}
  try{const u=new URLSearchParams();if(S.num)u.set("number",dig(S.num.n));u.set("plan",S.plan);history.replaceState(null,"","?"+u)}catch{/* a file opened from disk may refuse; the page works without it */}
  stations()}
function open(i){S.at=i;draw();const el=$$(".step")[i];$("h2",el).focus({preventScroll:true});el.scrollIntoView({block:"start",behavior:CALM?"auto":"smooth"})}
const next=()=>{S.max=Math.max(S.max,S.at+1);open(S.max)};
$("#plans").innerHTML=PLANS.map(p=>`<label class="opt"><input type="radio" name="plan" value="${p[0]}"><b>${p[1]}</b><em class="num">$${p[2]}</em><p>${p[3]}</p></label>`).join("");
$("#plans").onchange=e=>{S.plan=e.target.value;hear()};
$("#choose").addEventListener("click",e=>{const c=e.target.closest("[data-edit-step]");if(c)open(+c.dataset.editStep);if(e.target.closest("[data-next]"))next()});
$("#biz").oninput=()=>{setErr("biz","");S.biz="";hear()};
$('[data-k="biz"] form').onsubmit=e=>{e.preventDefault();const v=$("#biz").value.trim();if(v.length<2){setErr("biz","Type the name of your business.");return $("#biz").focus()}S.biz=v;next()};
$("#show").onclick=e=>{const p=$("#pw"),on=p.type==="password";p.type=on?"text":"password";e.target.textContent=on?"Hide":"Show";e.target.setAttribute("aria-pressed",on);e.target.setAttribute("aria-label",on?"Hide password":"Show password")};
for(const x of["em","pw"])$("#"+x).oninput=()=>setErr(x,"");
$("#goog").onclick=()=>{S.acct="Signed in with Google";next()};
$('[data-k="acct"] form').onsubmit=e=>{e.preventDefault();const m=$("#em").value.trim(),a=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m),b=$("#pw").value.length>=8;setErr("em",a?"":"Type an email address, like name@yourshop.com.");setErr("pw",b?"":"Use at least 8 characters.");if(!a)return $("#em").focus();if(!b)return $("#pw").focus();S.acct=m;$("#pw").value="";next()};
$("#ok").onchange=()=>setErr("ok","");
$('[data-k="pay"] form').onsubmit=e=>{e.preventDefault();if(!$("#ok").checked){setErr("ok","Tick the box to agree before you pay.");return $("#ok").focus()}$("#stripe").showModal()};
$("#stripe").addEventListener("click",e=>{const g=e.target.dataset?.go;if(!g)return;$("#stripe").close();if(g==="back"){show("choose");open(Math.min(S.max,4));kit.toast("You left before paying. Nothing was charged, and your choices are saved.")}else show(g)});

/* ---- after payment ---- */
let timer=0;
const LOG=[["Payment received",()=>`${planOf()[1]}, $${planOf()[2]}.00`],["Ordering your number",()=>S.num.n],["Connecting it to your account",()=>"So calls and texts reach you"],["Ready to ring",()=>"Try it from your own phone"]];
const btn=(t,a,c="fill")=>a.includes(".html")?`<a class="btn ${c}" href="${a}">${t}</a>`:`<button class="btn ${c}" data-do="${a}">${t}</button>`;
const V={
 setup:{h:"Setting up your number.",s:"Payment received. Watch it here, or leave and come back.",done:1,say:()=>`<p class="lead">You can close this page. The order carries on, and the number appears in Phone Numbers.</p><div class="acts">${btn("Go to Phone Numbers","numbers.html","line")}</div>`},
 slow:{h:"Still working on it.",s:"The phone company is taking longer than usual. Your payment is safe.",done:1,slow:1,say:()=>`<p class="lead">We keep trying every few minutes. You do not need to order again, and you will not be charged again.</p><div class="acts">${btn("Check again","setup")}${btn("Go to Phone Numbers","numbers.html","line")}</div>`},
 ready:{h:"Your number is ready.",s:"Call it from your own phone to hear what customers hear.",done:4,say:()=>`<p class="lead">Next, choose who answers: ${S.plan==="ai"?"Riley, ":""}your own phone or voicemail.</p><div class="acts">${btn("Choose who answers","number-detail.html","teal")}${btn("Open your dashboard","overview.html","line")}</div><p class="note">Texts are delivered after US phone carriers register your business.</p>`},
 taken:{h:"That number was just taken.",s:"Someone else got it while you were paying. Pick another one. You are not charged twice.",done:1,bad:1,say:()=>`<p class="lead">Your payment covers the next number you pick, at the same price.</p><div class="acts">${btn("Get help","support.html","line")}</div>`},
 failed:{h:"The payment did not go through.",s:"Your card was not charged, and no number was ordered.",done:0,bad:0,say:()=>`<p class="lead">Your choices are saved. Try again, or use a different card on Stripe’s page.</p><div class="acts">${btn("Try the payment again","pay")}${btn("Check my choices","review","line")}</div>`},
 closed:{h:"Numbers are not on sale yet.",s:"We are still connecting the phone service, so nothing can be ordered and nothing is charged.",done:-1,say:()=>`<p class="lead">Your choices are saved on this page. Until sales open, you can see how Riley takes a call.</p><div class="acts">${btn("See Riley take a call","receptionist.html","teal")}${btn("Change my choices","review","line")}</div>`}};
$("[data-states]").innerHTML=[["choose","Choosing"],["setup","Setting up"],["slow","Taking longer"],["ready","Ready"],["taken","Number taken"],["failed","Payment failed"],["closed","Not open yet"]].map(n=>`<button data-v="${n[0]}" aria-pressed="${n[0]==="choose"}">${n[1]}</button>`).join("");
$("[data-states]").onclick=e=>e.target.dataset.v&&show(e.target.dataset.v);
function logs(v){const k=order.done;$("#log").innerHTML=LOG.map((l,i)=>{const bad=order.bad===i,on=i<k,now=i===k&&!bad,st=bad?["bad",i?"Not available":"Declined"]:on?["","Done"]:now?["warn",v.slow?"Still trying":"Working"]:["off",k<0?"Not open":"Next"];
  return`<li class="${on?"on":now||bad?"now":""}"><span>${(bad&&!i)||k<0&&!i?"Payment":l[0]}<small>${esc(l[1]())}</small></span><span class="st ${st[0]}">${st[1]}</span></li>`}).join("")}
function show(k){clearInterval(timer);const v=V[k];$$("[data-states] button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.v===k));$("#choose").hidden=!!v;$("#after").hidden=!v;$("#have").hidden=!!v;
  if(!v){order=null;$("#h").textContent="Get your business number.";$("#sub").textContent="Five short steps. You pay at the end.";draw();return}
  S.num||=NUMS[0];order={done:v.done,bad:v.bad};$("#h").textContent=v.h;$("#sub").textContent=v.s;const big=$("#big");big.textContent=S.num.n;big.style.color=k==="taken"?"#15180e80":"";big.style.textDecoration=k==="taken"?"line-through .045em":"";
  logs(v);$("#say").innerHTML=v.say();$("#swap").hidden=k!=="taken";
  if(k==="taken"){const rest=NUMS.filter(n=>n.n!==S.num.n&&n.toll===S.num.toll),near=rest.filter(n=>n.a===S.num.a);$("#alts").innerHTML=[...near,...rest.filter(n=>n.a!==S.num.a)].slice(0,4).map(n=>row(n,"","Choose")).join("")}
  stations();$("#h").focus({preventScroll:true});scrollTo({top:0,behavior:CALM?"auto":"smooth"});
  if(k==="setup")timer=setInterval(()=>{order.done++;if(order.done>3)show("ready");else{logs(v);stations()}},2800)}
$("#after").addEventListener("click",e=>{const n=e.target.closest("[data-num]"),d=e.target.closest("[data-do]")?.dataset.do;if(n){S.num=byDigits(n.dataset.num);show("setup")}
  if(d==="pay")$("#stripe").showModal();else if(d==="review"){show("choose");S.max=Math.max(S.max,1);open(Math.min(S.max,4))}else if(d)show(d)});
find();draw();
