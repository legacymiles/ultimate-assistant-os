// ---------------------------------------------------------------------------
// The popup: "out of video credits — add another Google account".
//
// Served by video-serve.mjs at /popup and opened as a small app window
// (video-notify.mjs openPopup) the moment every account runs dry, or from the
// Windows notification's button. One job: get the owner from "out of credits"
// to "carrying on" in one press.
//
//   - every account, its credits as a bar, how many clips that is, when it
//     comes back, and a "Sign in again" on any that Google signed out
//   - ONE big button: Add another Google account → Google's real sign-in opens
//     in a fresh profile, this card shows it live, and notices by itself
//   - says plainly that pictures are not affected
//
// No framework, no build: it is a page a Node helper serves on loopback.
// Every failure has a button (retry), nothing fails silently.
// ---------------------------------------------------------------------------

export function popupHtml() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>gflow video — accounts</title>
<style>
:root{--ink:#14161c;--soft:#5b6170;--line:rgba(20,22,28,.08);--glass:rgba(255,255,255,.72);
--acc:#ff5a36;--acc2:#ff9a3d;--ok:#13a36b;--warn:#d9480f;--wait:#3b6cff;--r:22px}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0;height:100%}
body{font:16px/1.5 "Segoe UI Variable Text","Segoe UI",ui-sans-serif,system-ui,sans-serif;color:var(--ink);
background:radial-gradient(120% 80% at 0% 0%,#ffe3d3 0%,transparent 55%),radial-gradient(90% 70% at 100% 10%,#dfe7ff 0%,transparent 60%),
radial-gradient(80% 60% at 50% 110%,#ffd7ec 0%,transparent 60%),#f6f4f1;min-height:100vh;padding:22px}
.card{max-width:520px;margin:0 auto;background:var(--glass);backdrop-filter:blur(22px) saturate(1.4);
border:1px solid rgba(255,255,255,.9);border-radius:var(--r);box-shadow:0 30px 80px -30px rgba(40,30,60,.35),0 2px 0 rgba(255,255,255,.8) inset;padding:26px 26px 22px}
.brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:14px;letter-spacing:.02em;color:var(--soft)}
.reel{width:30px;height:30px;border-radius:9px;background:conic-gradient(from 200deg,var(--acc),var(--acc2),#ffd36b,var(--acc));
display:grid;place-items:center;box-shadow:0 6px 16px -6px var(--acc)}
.reel i{width:0;height:0;border-left:9px solid #fff;border-top:6px solid transparent;border-bottom:6px solid transparent;margin-left:2px}
h1{font-size:30px;line-height:1.12;margin:16px 0 8px;letter-spacing:-.02em;font-weight:700}
.sub{color:var(--soft);margin:0 0 18px;font-size:16px}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;padding:5px 11px;border-radius:999px;background:#fff;border:1px solid var(--line)}
.pill b{width:8px;height:8px;border-radius:50%;background:var(--soft)}
.pill.ok b{background:var(--ok)}.pill.warn b{background:var(--warn)}.pill.wait b{background:var(--wait);animation:pulse 1.2s infinite}
@keyframes pulse{50%{opacity:.25}}
.list{display:flex;flex-direction:column;gap:10px;margin:4px 0 20px}
.row{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:grid;grid-template-columns:1fr auto;gap:6px 12px;align-items:center;
transition:transform .18s ease,box-shadow .18s ease}
.row:hover{transform:translateY(-1px);box-shadow:0 10px 24px -16px rgba(0,0,0,.3)}
.name{font-weight:600;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meta{grid-column:1/-1;color:var(--soft);font-size:14px}
.bar{grid-column:1/-1;height:8px;border-radius:99px;background:#eee9e4;overflow:hidden}
.bar span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--acc),var(--acc2));transition:width .6s cubic-bezier(.2,.8,.2,1)}
.row.out .bar span{background:#c9c4be}
button{font:inherit;cursor:pointer;border:0;border-radius:14px;transition:transform .12s ease,box-shadow .2s ease,background .2s}
button:active{transform:scale(.98)}
button:focus-visible{outline:3px solid var(--wait);outline-offset:2px}
.big{width:100%;padding:18px 20px;font-size:18px;font-weight:700;color:#fff;background:linear-gradient(100deg,var(--acc),var(--acc2));
box-shadow:0 16px 30px -14px var(--acc)}
.big:hover{box-shadow:0 20px 36px -12px var(--acc)}
.big[disabled]{opacity:.6;cursor:default}
.small{padding:9px 14px;font-size:14px;font-weight:600;background:#fff;border:1px solid var(--line);color:var(--ink)}
.small:hover{background:#fff6f1}
.note{font-size:13.5px;color:var(--soft);margin:14px 2px 0}
.live{margin:16px 0 0;border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#fff}
.live img{display:block;width:100%}
.live p{margin:0;padding:12px 14px;font-size:14px;color:var(--soft)}
.err{margin-top:14px;padding:12px 14px;border-radius:14px;background:#fff1ec;color:#8a2c0d;font-size:14px;display:flex;gap:10px;align-items:center;justify-content:space-between}
.empty{background:#fff;border:1px dashed rgba(20,22,28,.18);border-radius:16px;padding:18px;color:var(--soft);font-size:15px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head>
<body>
<main class="card" data-standout>
  <div class="brand"><span class="reel"><i></i></span>gflow video <span id="pill" class="pill" style="margin-left:auto"><b></b><span>Checking…</span></span></div>
  <h1 id="head">Checking your video accounts…</h1>
  <p class="sub" id="sub">Pictures aren't affected — gflow image has its own daily limit.</p>
  <div class="list" id="list"></div>
  <button class="big" id="add">Add another Google account</button>
  <div id="live" class="live" hidden><img id="shot" alt="The Google sign-in window, live"><p id="liveText">Opening Google's sign-in window…</p></div>
  <div id="err" class="err" hidden><span id="errText"></span><button class="small" id="retry">Try again</button></div>
  <p class="note">Use a <b>separate</b> Gmail, never your main account. Each Google account gets 50 free video credits a day — about five clips.</p>
</main>
<script>
var signing = null, healthErr = false, lastTry = null;
function el(id){return document.getElementById(id)}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}
function when(t){if(!t)return "";var d=new Date(t);return d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+(d.toDateString()===new Date().toDateString()?"":" tomorrow")}
function showErr(msg){el("errText").textContent=msg;el("err").hidden=!msg}
function pill(tone,text){var p=el("pill");p.className="pill "+tone;p.lastChild.textContent=text}
async function j(url,opt){var r=await fetch(url,Object.assign({cache:"no-store"},opt||{}));var b=await r.json().catch(function(){return {ok:false,error:"The helper answered with something that was not JSON."}});if(!r.ok||b.ok===false)throw new Error(b.error||("The helper answered "+r.status));return b}
function render(h){
  var acc=h.accounts||[], left=h.clipsLeft||0, list=el("list");
  if(!acc.length){list.innerHTML='<div class="empty">No video account yet. Add one to start making videos.</div>'}
  else list.innerHTML=acc.map(function(a){
    var pct=Math.max(0,Math.min(100,Math.round(100*a.left/50)));
    var out=a.state==="out"||a.state==="new";
    var meta=a.state==="new"?"Not signed in yet — finish signing in to use its 50 daily credits":out?"Signed out — its credits are skipped until it is signed in again":(a.clips+" clip"+(a.clips===1?"":"s")+" left · "+a.left+" credits"+(a.resetsAt?" · refills "+when(a.resetsAt):""));
    return '<div class="row'+(out?" out":"")+'"><div class="name">'+esc(a.name)+'</div>'+
      (out?'<button class="small" data-signin="'+esc(a.id)+'">'+(a.state==="new"?"Finish signing in":"Sign in again")+'</button>':'<span class="pill '+(a.clips>0?"ok":"warn")+'"><b></b>'+(a.clips>0?"Ready":"Used up")+'</span>')+
      '<div class="bar"><span style="width:'+pct+'%"></span></div><div class="meta">'+esc(meta)+'</div></div>'}).join("");
  if(signing){pill("wait","Signing in…")}
  else if(!acc.length){el("head").textContent="Add a Google account to make videos";pill("warn","No account");}
  else if(left===0){el("head").textContent=h.needAccount&&h.needAccount.waiting?"Out of video credits — your videos are waiting":"Out of video credits on every account";pill("warn","Used up");}
  else {el("head").textContent=left+" video clip"+(left===1?"":"s")+" left today";pill("ok","Ready");}
  el("sub").textContent=(left===0&&acc.length?"Add another Google account and the videos carry on by themselves. ":"")+"Pictures aren't affected — gflow image has its own daily limit.";
}
async function tick(){
  // Only clear an error THIS check raised. Clearing every error on every tick
  // wiped "Couldn't open Google's sign-in window" three seconds after it
  // appeared — found by pressing the button on a machine with no browser.
  try{var h=await j("/health");render(h);if(healthErr){showErr("");healthErr=false}}
  catch(e){healthErr=true;showErr("The gflow video helper isn't answering. "+e.message)}
  if(signing){
    try{var s=await j("/accounts/status?id="+encodeURIComponent(signing));
      el("live").hidden=false;if(s.image)el("shot").src=s.image;
      if(s.signedIn){el("liveText").innerHTML="<b>Signed in"+(s.email?" as "+esc(s.email):"")+".</b> Your videos carry on by themselves — you can close this.";signing=null;el("add").disabled=false;el("add").textContent="Add another Google account";}
      else el("liveText").textContent="Sign in with a different Gmail in the window that just opened. This card notices by itself.";
    }catch(e){showErr("Could not check the sign-in window. "+e.message)}
  }
}
async function startSignin(id){
  lastTry=function(){startSignin(id)};showErr("");el("add").disabled=true;el("add").textContent="Opening Google's sign-in…";
  try{var r=id?await j("/accounts/"+encodeURIComponent(id)+"/signin",{method:"POST"}):await j("/accounts/add",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    signing=r.id;el("live").hidden=false;el("liveText").textContent="Google's sign-in window is open on your screen.";el("add").textContent="Waiting for the sign-in…";tick();}
  catch(e){el("add").disabled=false;el("add").textContent="Add another Google account";showErr("Couldn't open Google's sign-in window. "+e.message)}
}
el("add").addEventListener("click",function(){startSignin(null)});
el("list").addEventListener("click",function(e){var b=e.target.closest("[data-signin]");if(b)startSignin(b.getAttribute("data-signin"))});
// "Try again" retries what failed — the sign-in window, not just a refresh.
el("retry").addEventListener("click",function(){showErr("");if(lastTry&&!healthErr){var f=lastTry;lastTry=null;f()}else tick()});
tick();setInterval(tick,3000);
</script>
</body></html>`;
}
