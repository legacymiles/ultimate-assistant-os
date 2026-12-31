/* phone-parts.js: pieces shared by numbers, number-detail, calls, messages and voicemail. Load after shell.js, before the page script. */
"use strict";
window.P=(()=>{
  const NUMS=[{id:"0142",n:"(937) 555-0142",l:"Main line"},{id:"0118",n:"(937) 555-0118",l:"New jobs"},{id:"0199",n:"(800) 555-0199",l:"Toll-free"}];
  const PHONES=[["Sam’s cell","(937) 555-0185"],["Jo’s cell","(937) 555-0186"],["Crew phone","(937) 555-0187"]];
  const WHO={"0163":"Dana Whitfield","0128":"Marcus Bell","0150":"Priya Nair","0134":"Owen Hart","0106":"Lena Ortiz","0112":"Ted Voss","0121":"Greta Lund","0145":"Valley Supply","0159":"Ruth Adler","0167":"Carl Reyes"};
  const full=id=>`(937) 555-${id}`,name=p=>WHO[p.slice(-4)]&&p.startsWith("(937)")?WHO[p.slice(-4)]:p;
  const STOPPED=new Set([full("0190")]);
  const tel=s=>{let d=String(s).replace(/\D/g,"");if(d.length===11&&d[0]==="1")d=d.slice(1);return /^[2-9]\d{2}[2-9]\d{6}$/.test(d)?`(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`:""};
  const len=s=>s?`${s/60|0?`${s/60|0} min `:""}${s%60} s`:"";
  const KC={riley:TEAL,miss:CORAL,vm:"#6b7352",in:"#6b7352",out:"#6b7352",msg:"#6b7352"};
  const mini=k=>`<svg class="mini" viewBox="0 0 34 20" aria-hidden="true"><path d="${k==="miss"?"M2 10h7l3-5 4 10 3-5h13":k==="msg"?"M4 3h26v11H14l-5 4v-4H4z":k==="vm"?"M9 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM25 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 15h16":"M1 10h4c2 0 2-7 4-7s2 14 4 14 2-11 4-11 2 8 4 8 2-4 4-4h8"}" fill="none" stroke="${KC[k]}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const SEEK='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zm4.500-1.500L18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const opts=(l,sel)=>l.map(([a,b])=>`<option value="${b}"${b===sel?" selected":""}>${a}, ${b}</option>`).join("");
  const fromOpts=sel=>opts(NUMS.map(x=>[x.l,x.n]),sel||NUMS[0].n);
  /* plain letters fit 160 to a text (153 when split); anything else, such as an emoji, 70 (67) */
  const parts=s=>{const plain=/^[\x20-\x7e\n’‘“”£¥èéùìòÇØøÅåÄÖÑÜäöñüà]*$/.test(s.replace(/[’‘“”]/g,"'")),n=s.length;return n?plain?(n<=160?1:Math.ceil(n/153)):(n<=70?1:Math.ceil(n/67)):0};
  const count=s=>{const n=parts(s);return s.length?`${s.length} characters, ${n===1?"sends as 1 text":`sends as ${n} texts`}`:"Nothing written yet"};
  document.head.insertAdjacentHTML("beforeend",`<style>.mini{width:34px;height:20px;flex:none}.how{display:grid;gap:0;margin:20px 0 4px;counter-reset:h}.how li{counter-increment:h;display:grid;grid-template-columns:30px 1fr;padding:9px 0;border-top:1px solid var(--rule);font-size:16.5px}.how li::before{content:counter(h);font-weight:600;color:var(--teal)}.sheet .btn[hidden]{display:none}[data-states]{align-items:center;margin-top:36px;padding-top:18px;border-top:1px solid var(--rule)}[data-states]>span{font-size:16px;color:var(--ink-2);margin-right:8px;flex:none}.f .err{min-height:0;margin-top:4px;color:var(--coral-ink);font-weight:500}.sheet .fg{margin-top:4px}
  .dbar h1 small{line-height:1.35}@media(max-width:760px){.sheet .acts .btn{flex:1 1 auto}}</style>`);
  const sheet=(id,html)=>{let d=document.getElementById(id);if(!d){d=document.createElement("dialog");d.id=id;d.className="sheet";document.body.append(d)}d.innerHTML=`<button class="x" data-close>Close</button>${html}`;const h=$("h2",d);h.id=id+"-h";d.setAttribute("aria-labelledby",h.id);d.showModal();return d};
  const fail=(el,words)=>{const e=$(".err",el.closest(".f,.pick"));el.setAttribute("aria-invalid",words?"true":"false");if(e)e.textContent=words||"";if(words)el.focus();return !!words};

  function callSheet(to="",from){
    const d=sheet("call-sheet",`<h2>${to?`Call ${esc(name(to))}`:"Make a call"}</h2><form novalidate><div class="fg">
      <label class="f">Who to call<input name="to" type="tel" inputmode="tel" value="${esc(to)}" placeholder="(937) 555-0100" list="people"><span class="err"></span></label><datalist id="people">${Object.entries(WHO).map(([p,n])=>`<option value="${full(p)}">${n}</option>`).join("")}</datalist>
      <label class="f">They see this number<select name="from">${fromOpts(from)}</select></label>
      <label class="f">Ring my phone at<select name="ring">${opts(PHONES)}<option value="">Another phone</option></select></label>
      <label class="f" hidden data-other>Your phone number<input name="other" type="tel" inputmode="tel"><span class="err"></span></label></div>
      <ol class="how"><li>We ring your phone first.</li><li>You pick up, and we connect the customer.</li><li><span>They see <b class="num" data-seen>${from||NUMS[0].n}</b>, not your own phone.</span></li></ol>
      <div class="acts"><button class="btn teal">Call now</button><button type="button" class="btn line" data-close>Not now</button></div></form>`);
    const f=$("form",d),e=f.elements;
    e.from.onchange=()=>$("[data-seen]",d).textContent=e.from.value;
    e.ring.onchange=()=>$("[data-other]",d).hidden=!!e.ring.value;
    f.onsubmit=x=>{x.preventDefault();const t=tel(e.to.value),mine=e.ring.value||tel(e.other.value);
      if(fail(e.to,t?NUMS.some(n=>n.n===t)?"That is one of your own numbers. Enter a customer’s number.":"":"Enter a 10 digit phone number.")|(!e.ring.value&&fail(e.other,mine?"":"Enter the phone we should ring, 10 digits.")))return;
      d.innerHTML=`<button class="x" data-close>Close</button><h2 id="call-sheet-h">Your phone is ringing</h2><p style="font-size:20px">Pick up <b class="num">${mine}</b> and we will connect you to <b>${esc(name(t))}</b>.</p><p class="note">They will see ${e.from.value}. If you do not pick up, we do not call them. The call shows in Calls when it ends.</p><div class="acts"><button class="btn fill" data-close>Done</button></div>`;
      document.dispatchEvent(new CustomEvent("ll:called",{detail:t}))}}

  function textSheet(to="",from){
    if(STOPPED.has(to)){sheet("text-sheet",`<h2>You cannot text ${esc(to)}</h2><p>They replied STOP on December 29, so texts to them are blocked. If they text START to your number, you can text them again. You can still call.</p><div class="acts"><button class="btn teal" data-callnow="${esc(to)}">Call them</button><button class="btn line" data-close>Close</button></div>`);return}
    const d=sheet("text-sheet",`<h2>${to?`Text ${esc(name(to))}`:"New message"}</h2><form novalidate><div class="fg">
      <label class="f">Send to<input name="to" type="tel" inputmode="tel" value="${esc(to)}" placeholder="(937) 555-0100"><span class="err"></span></label>
      <label class="f">Send from<select name="from">${fromOpts(from)}</select></label>
      <label class="f">Message<textarea name="body" maxlength="1000"></textarea><span class="num" data-count-text>Nothing written yet</span><span class="err"></span></label></div>
      <div class="acts"><button class="btn teal">Send text</button><button type="button" class="btn line" data-close>Not now</button></div></form>`);
    const f=$("form",d),e=f.elements;if(to)e.body.focus();
    e.body.oninput=()=>$("[data-count-text]",d).textContent=count(e.body.value);
    f.onsubmit=x=>{x.preventDefault();const t=tel(e.to.value);
      if(fail(e.to,!t?"Enter a 10 digit phone number.":STOPPED.has(t)?"This person replied STOP, so you cannot text them.":"")||fail(e.body,e.body.value.trim()?"":"Write a message first."))return;
      d.close();document.dispatchEvent(new CustomEvent("ll:texted",{detail:{to:t,from:e.from.value,body:e.body.value.trim()}}));if(document.body.dataset.page!=="messages")kit.toast(`Text sent to ${name(t)}`)}}
  document.addEventListener("click",e=>{const b=e.target.closest("[data-callnow],[data-textnow]");if(!b)return;e.preventDefault();b.closest("dialog")?.close();"callnow" in b.dataset?callSheet(b.dataset.callnow,b.dataset.from):textSheet(b.dataset.textnow,b.dataset.from)});

  function states(names,fn){
    const el=document.createElement("div");el.className="tabs";el.dataset.states="";el.setAttribute("role","group");el.setAttribute("aria-label","Mockup view");
    el.innerHTML=`<span>Mockup view</span>${names.map((n,i)=>`<button data-st="${i}" aria-pressed="false">${n}</button>`).join("")}`;$("main").append(el);
    const go=i=>{$$("[data-st]",el).forEach((b,j)=>b.setAttribute("aria-pressed",i===j));fn(i)};
    el.onclick=e=>{const b=e.target.closest("[data-st]");if(b){go(+b.dataset.st);scrollTo({top:0,behavior:CALM?"auto":"smooth"})}};
    go(Math.min(names.length-1,+(new URLSearchParams(location.search).get("view")||0)||0))}
  return{NUMS,PHONES,WHO,STOPPED,full,name,tel,len,mini,SEEK,opts,fromOpts,parts,count,sheet,fail,callSheet,textSheet,states}
})();
