"use strict";{
const q=new URLSearchParams(location.search).get("n")||"0142";
const DATA={
 "0142":{n:"(937) 555-0142",l:"Main line",who:"Dispatch",open:"forward",closed:"ai",to:"(937) 555-0186",miss:"ai",greet:"You’ve reached Harbor Plumbing. Leave your name, your number and what is going on, and we will call you back."},
 "0118":{n:"(937) 555-0118",l:"New jobs",who:"Sam Rourke",open:"ai",closed:"ai",to:"(937) 555-0185",miss:"voicemail",greet:"You’ve reached Harbor Plumbing. Tell us about the job and the best number to reach you."},
 "0199":{n:"(800) 555-0199",l:"Toll-free",who:"Crew",open:"forward",closed:"voicemail",to:"(937) 555-0187",miss:"voicemail",greet:"Thanks for calling Harbor Plumbing. Leave a message and we will call you back."},
 "new":{n:"(937) 555-0164",l:"Second crew",who:"",open:"voicemail",closed:"voicemail",to:"",miss:"voicemail",greet:""}};
const RECENT={"0142":[["riley","0163","Riley took a request for 8 AM","6:42 PM"],["miss","0177","Missed, no message left","4:15 PM"],["out","0128","You called, 3 min 12 s","2:05 PM"]],"0118":[["riley","0134","Riley took a message","11:48 AM"],["riley","0106","Riley took a request for Friday","Yesterday"]],"0199":[["vm","0171","Left a voicemail, 14 s","12:10 PM"],["miss","0190","Missed, text sent back","Yesterday"]]};
let saved={...(DATA[q]||DATA["0142"])},s={...saved},when="open",mode=0,gone=false;
const whoAt=n=>(P.PHONES.find(p=>p[1]===n)||["your phone"])[0];
const VM=["They leave a voicemail","It plays your greeting, then records their message."],AI=["Riley answers","Takes a message or an appointment request."];
function path(anim){
  const w=s[when],to=P.tel(s.to)||s.to,stops=[["A customer calls",s.n,"k"]];
  if(w==="ai")stops.push([...AI,"r"]);else if(w==="voicemail")stops.push([...VM,"v"]);
  else{stops.push([`Rings ${whoAt(to)}`,P.tel(s.to)?`${to}. Pick up and you are talking.`:"Add the phone to ring below.","x"]);stops.push(s.miss==="ai"?["If nobody picks up, Riley",AI[1],"r"]:["If nobody picks up, voicemail",VM[1],"v"])}
  const n=stops.length,seg=stops.map(([,,k],i)=>{const a=i/n+.012,b=(i+1)/n-.05;return k==="v"?`p:${a.toFixed(3)}-${(a+(b-a)*.36).toFixed(3)} k:${(a+(b-a)*.44).toFixed(3)}-${b.toFixed(3)}`:k==="x"?`x:${a.toFixed(3)}-${b.toFixed(3)}`:`${k}:${a.toFixed(3)}-${b.toFixed(3)}`}).join(" ");
  $("#path").innerHTML=`<span class="voice" data-voice="${seg}"></span><div class="stops">${stops.map(([a,b])=>`<div><b>${a}</b><span class="num">${b}</span></div>`).join("")}</div>`;voice($("#path .voice"));
  $$("[data-when]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.when===when));
  $("#ph").textContent=when==="open"?"When you are open":"When you are closed"}
const tri=(k,v)=>`<div class="tri">${[["ai","Riley answers"],["forward","Ring a phone"],["voicemail","Voicemail"]].map(([a,b])=>`<label class="radio"><input type="radio" name="${k}" value="${a}"${v===a?" checked":""}>${b}</label>`).join("")}</div>`;
function draw(){
  const b=$("#body");
  if(gone){b.innerHTML=`<a class="back" href="numbers.html">Back to Phone Numbers</a><div class="dbar"><h1>Number released<small class="num">${s.n} is no longer yours. Calls and texts to it stopped.</small></h1></div><div class="box" data-standout="released" data-component="animated-beam"><p>Past calls and messages on it stay in your account.</p><div class="acts" style="margin-top:18px"><a class="btn teal small" href="numbers.html">See my numbers</a><a class="btn line small" href="calls.html">See past calls</a></div></div>`;return}
  const r=mode===1?[]:RECENT[q]||(q==="new"?[]:RECENT["0142"]);
  b.innerHTML=`<a class="back" href="numbers.html">Back to Phone Numbers</a>
  ${mode===2?`<div class="tell bad" style="margin:6px 0 16px"><span>Phone service is not connected yet. You can choose who answers now, and it starts working once we connect it.</span><a class="btn line small" href="support.html">Ask support</a></div>`:""}
  <div class="top1"><h1 class="num">${s.n}</h1></div>
  <section class="route" data-standout="call-path" aria-live="polite"><div class="rh"><h2 id="ph"></h2><div class="tabs" role="group" aria-label="Show the call path for"><button data-when="open">Open hours</button><button data-when="closed">Closed, now</button></div></div><div id="path" data-component="animated-beam"></div></section>
  <div class="cols wide"><form class="box form" id="rf" novalidate>
   <fieldset><legend>This number</legend><div class="fg two-up"><label class="f">Name<input name="l" value="${esc(s.l)}" maxlength="40"><span class="err"></span></label><label class="f">Assigned to<input name="who" value="${esc(s.who)}" list="team" placeholder="A person or a team" maxlength="40"></label><datalist id="team"><option>Sam Rourke</option><option>Jo</option><option>Dispatch</option><option>Crew</option></datalist></div></fieldset>
   <fieldset><legend>During open hours</legend>${tri("open",s.open)}</fieldset>
   <fieldset><legend>When you are closed</legend>${tri("closed",s.closed)}</fieldset>
   <fieldset id="fw"><legend>The phone that rings</legend><div class="fg two-up"><label class="f">Phone number<input name="to" type="tel" inputmode="tel" value="${esc(s.to)}" list="phones" placeholder="(937) 555-0100"><span class="err"></span></label><datalist id="phones">${P.PHONES.map(p=>`<option value="${p[1]}">${p[0]}</option>`).join("")}</datalist>
    <label class="f">If nobody picks up<select name="miss"><option value="ai"${s.miss==="ai"?" selected":""}>Riley answers</option><option value="voicemail"${s.miss!=="ai"?" selected":""}>Voicemail</option></select></label></div></fieldset>
   <fieldset><legend>Voicemail greeting</legend><label class="f" style="font-weight:400;padding-top:4px"><span>Read aloud before the beep. Leave it empty to use the greeting in Business Settings.</span><textarea name="greet" maxlength="500" aria-label="Voicemail greeting">${esc(s.greet)}</textarea></label></fieldset></form>
  <div class="stack"><section class="box"><div class="bh"><h2>Open hours</h2><a href="settings.html">Change hours</a></div><div class="hrs num"><span>Monday to Friday</span><b style="font-weight:600">8 AM to 5 PM</b><span>Saturday, Sunday</span><b style="font-weight:600">Closed</b></div></section>
   <section class="box"><div class="bh"><h2>Recent calls</h2><a href="calls.html">All calls</a></div>${r.length?`<div class="mini-list">${r.map(([k,p,d,t])=>`<a href="calls.html?call=${p}">${P.mini(k)}<span><b class="num">${P.name(P.full(p))}</b><span>${d}</span></span><time class="num">${t}</time></a>`).join("")}</div>`:`<p style="margin-top:8px;color:var(--ink-2)">No calls on this number yet.</p>`}</section>
   <section class="box"><div class="bh"><h2>Riley on this number</h2><a href="riley.html">Open Riley</a></div><p>What Riley says and asks when answering this number.</p></section>
   <section class="box"><h2>Release this number</h2><p style="margin:8px 0 14px">You give it up for good. Someone else may get it.</p><button class="btn line small" data-release>Release number</button></section></div></div><div id="save"></div>`;
  sync();path()}
const KEYS=["l","who","open","closed","to","miss","greet"];
function sync(){const uses=s.open==="forward"||s.closed==="forward";$("#fw").hidden=!uses;const dirty=KEYS.some(k=>s[k]!==saved[k]),bar=$("#save");
  if(!dirty)bar.innerHTML="";else if(!bar.innerHTML)bar.innerHTML=`<div class="savebar"><b>Not saved yet</b><button class="btn line small" data-undo>Undo changes</button><button class="btn teal small" data-save>Save changes</button></div>`;
  bar.style.cssText=dirty?"position:sticky;bottom:16px;z-index:5":""}
document.addEventListener("input",e=>{const k=e.target.name;if(!KEYS.includes(k)||e.target.closest("dialog"))return;s[k]=e.target.value;if(k==="open"||k==="closed")when=k;if(k==="to")P.fail(e.target,"");sync();if(["open","closed","to","miss"].includes(k))path()});
document.addEventListener("submit",e=>{if(e.target.id==="rf"){e.preventDefault();save()}});
function save(){const f=$("#rf").elements,uses=s.open==="forward"||s.closed==="forward";
  if(!s.l.trim())return P.fail(f.l,"Give this number a name.");
  if(uses){const t=P.tel(s.to);if(P.fail(f.to,!t?"Enter the 10 digit phone to ring.":t===s.n?"A number cannot ring itself. Enter a different phone.":""))return;s.to=f.to.value=t}
  const was=saved;saved={...s};sync();path();kit.toast("Saved. The next call follows this path.",()=>{saved=was;s={...was};draw()})}
document.addEventListener("click",e=>{const b=e.target.closest("[data-when],[data-save],[data-undo],[data-release]");if(!b)return;const d=b.dataset;
  if(d.when){when=d.when;path()}else if("save" in d)save();else if("undo" in d&&b.closest(".savebar")){s={...saved};draw()}else if("release" in d){const last=s.n.slice(-4),g=P.sheet("release",`<h2>Release ${s.n}?</h2><p>This cannot be undone. Calls and texts to this number stop at once, and you may not be able to get it back.</p><form novalidate style="margin-top:18px"><label class="f">Type its last 4 digits, ${last}<input name="d" inputmode="numeric" maxlength="4" autocomplete="off"><span class="err"></span></label><div class="acts"><button class="btn danger">Release for good</button><button type="button" class="btn line" data-close>Keep it</button></div></form>`);
   $("form",g).onsubmit=x=>{x.preventDefault();const i=x.target.elements.d;if(P.fail(i,i.value.trim()===last?"":`Those do not match. The last 4 digits are ${last}.`))return;g.close();gone=true;draw();scrollTo(0,0)}}});
document.title=`${s.l}, Legacy Line`;
P.states(["Normal","No calls yet","Not connected"],i=>{mode=i;gone=false;s={...saved};draw()});
}
