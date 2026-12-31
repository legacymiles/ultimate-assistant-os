"use strict";
/* the line speaks what you type: email in ink, password in coral, then teal once you are through */
const em=$("#em"),pw=$("#pw"),st={mode:"idle",p:0,n1:0,n2:0},okMail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
const line=trace($("#wire"),{at:(u,w)=>{const small=w<761,a0=small?.05:.04,span=small?.42:.4,b0=a0+span+.02;
  if(st.mode==="in")return u<=st.p?{a:burst(u%.12,.012,.112)*.9,c:TEAL}:{a:0,c:INK};
  const one=(s,n,max)=>{const k=Math.min(1,n/max),a=u<s||u>s+span?0:burst(u,s+.01,s+.01+(span-.02)*Math.max(.02,k));return k?a:0};
  const e=one(a0,st.n1,26),p=one(b0,st.n2,18);
  if(st.mode==="bad"&&u>b0)return{a:0,c:CORAL};
  if(st.mode==="idle"&&!st.n1&&!st.n2)return{a:Math.max(burst(u,.06,.13),burst(u,.17,.24))*.5,q:true,c:u<.26&&u>.05?CORAL:INK};
  return p?{a:p,c:CORAL}:{a:e,c:INK}}});
const wake=()=>line.wake(1600);
const err=(id,m)=>{$("#"+id+"E").textContent=m;$("#"+id).toggleAttribute("aria-invalid",!!m);if(m)$("#"+id).setAttribute("aria-invalid","true")};
const type=()=>{st.mode="idle";st.n1=em.value.length;st.n2=pw.value.length;wake()};
em.oninput=()=>{err("em","");type()};pw.oninput=()=>{err("pw","");type()};em.onblur=()=>em.value&&!okMail(em.value)&&err("em","That email looks unfinished. It needs a name, an @ and a site.");
$("#show").onclick=e=>{const on=pw.type==="password";pw.type=on?"text":"password";e.target.textContent=on?"Hide":"Show";e.target.setAttribute("aria-pressed",on);e.target.setAttribute("aria-label",on?"Hide password":"Show password");pw.focus()};
function through(btn,words){btn.setAttribute("aria-busy","true");$("span",btn).textContent=words;$$("#sign button,#sign input").forEach(x=>x!==btn&&(x.disabled=true));st.mode="in";const t0=performance.now();
  const step=now=>{st.p=CALM?1:Math.min(1,(now-t0)/1100);wake();st.p<1?requestAnimationFrame(step):setTimeout(()=>location.href="overview.html",350)};step(t0)}
const wrong=()=>{st.mode="bad";err("pw","That email and password do not match. Try again, or reset the password.");pw.select();wake()};
$("#goog").onclick=e=>through(e.currentTarget,"Opening Google");
$("#sign").onsubmit=e=>{e.preventDefault();err("em","");err("pw","");
  if(!okMail(em.value)){err("em",em.value?"That email looks unfinished. It needs a name, an @ and a site.":"Type the email you signed up with.");return em.focus()}
  if(!pw.value){err("pw","Type your password.");return pw.focus()}
  pw.value.length<8?wrong():through($("#go"),"Signing you in")};
/* forgot password */
const dlg=$("#reset"),face=sent=>{$("#rf").hidden=sent;$("#rs").hidden=!sent};
const send=m=>{$("#rm").textContent=m;face(true);$("#rs h2").focus()};
$("#forgot").onclick=()=>{face(false);err("re","");$("#re").value=okMail(em.value)?em.value:"";dlg.showModal();$("#re").focus()};
$("#re").oninput=()=>err("re","");$("#other").onclick=()=>{face(false);$("#re").value="";$("#re").focus()};
$("#rf").onsubmit=e=>{e.preventDefault();const v=$("#re").value.trim();okMail(v)?send(v):(err("re","Type the email you signed up with."),$("#re").focus())};
$("[data-states]").onclick=e=>{const v=e.target.dataset.v;if(!v)return;$$("[data-states] button").forEach(b=>b.setAttribute("aria-pressed",b===e.target));
  err("pw","");$("#trouble").hidden=true;st.mode="idle";st.n1=em.value.length;st.n2=pw.value.length;wake();
  if(v==="wrong"){em.value=em.value||"sam@harborplumbing.example";st.n1=em.value.length;wrong();pw.focus();$("#sign").scrollIntoView({block:"center"})}
  if(v==="down"){$("#trouble").innerHTML=`<span>We can’t sign anyone in right now. Nothing is wrong with your account.</span><button type="button" class="btn line small">Try again</button>`;$("#trouble").hidden=false;$("#trouble button").onclick=()=>{$('[data-v="normal"]').click();kit.toast("Sign in is working again.")};$("#sign").scrollIntoView({block:"center"})}
  if(v==="sent"){dlg.showModal();send("sam@harborplumbing.example")}};
new IntersectionObserver(([e])=>e.isIntersecting&&line.wake(3000)).observe($("#wire"));
