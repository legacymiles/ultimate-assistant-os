// Shared sample data and behaviour for the Kitchen Table screens. Everything here is made up; nothing leaves the page.
const RAW=`brandy-1|w1|kitchen laughing home|Mar 2026
brandy-2|w1|beach summer vacation|Jul 2026
brandy-3|w1|christmas holiday tree red jumper|Dec 2026
brandy-4|w1|city night friends out|Sep 2026
brandy-5|w1|sofa nap dog home|Nov 2026
brandy-6|w1|wedding party gold dress|Jun 2026
not-brandy|w1|office work glasses|Feb 2026
kid-1|k1|bike outside first ride|Apr 2026
kid-2|k1|birthday cake candles party|May 2026
kid-3|k1|halloween robot costume|Oct 2026
kid-4|k1|spaghetti dinner messy food|Jan 2026
kid-5|k1|rain puddle raincoat|Mar 2026
grandpa-1|o1|porch morning|Feb 2026
grandpa-2|o1|fishing lake summer|Jun 2026
grandpa-3|o1|dominoes park friends|Aug 2026
meme-dog|mm|meme funny dog sunglasses|Mar 2026
meme-dog-2|mm|meme funny dog blanket|Apr 2026
meme-cat|mm|meme funny cat laptop taxes|Sep 2026
cooking-1|ck|cooking gumbo shrimp food|Jan 2026
cooking-2|ck|cooking dough baking food|Sep 2026
christmas|xm|christmas holiday tree presents family|Dec 2026
thanksgiving|tg|thanksgiving holiday turkey dinner family|Nov 2026
lake|lk|birthday lake grandma cake party summer|Aug 2026
mama-1|ma|mama church hat laughing|Apr 2026
baby-1|bb|baby quilt grass laughing|May 2026
beach-1|bc|beach summer family sea|Jul 2026
wedding-1|wd|wedding dancing lights party|Jun 2026
cookout-1|bq|cookout food ribs grill family|Jul 2026
mv-1|nv|music video rooftop night nova|Nov 2026|0:42
mv-2|nv|music video car sunset nova|Aug 2026|1:18
mv-3|nv|music video dancers warehouse smoke nova|Oct 2026|2:05`;
const photos=RAW.split("\n").map(l=>{const[id,s,words,when,video]=l.split("|");return{id,s,words,when,video}});
const stacks=[["w1","Woman 1",214,1],["k1","Kid 1",186,1],["o1","Old man 1",97,1],["mm","Memes",206],["ck","Cooking",121],["xm","Christmas",88],["tg","Thanksgiving",41],["lk","Lake birthday",47],["nv","Nova",46],["ma","Mama",412,1,1],["bb","Baby Ray",233,1,1],["bc","Beach day",156,0,1],["wd","Keisha's wedding",287,0,1],["bq","Cookouts",98,0,1]].map(([id,name,n,face,old])=>({id,label:name,n,face:!!face,old:!!old,client:id=="nv"}));
const TALK=[["0:03","City's asleep but we're up on the roof"],["0:11","Ride out, ride out, windows down"],["0:17","Everybody jump when the lights come on"],["0:29","Mama called, said she's proud of the kid"],["0:36","Up on the roof till the sun comes up"]];
const KEY="kitchen-table-sample";const fresh=()=>({names:{},kept:[],out:[],notes:{},who:0,clean:64,phone:0,next:1,extra:0,night:"2 in the morning",face:true,kids:true,nova:false,ok:false,talk:[{t:12,x:30,by:"Nova",m:"Can the intro be shorter?",done:false},{t:31,x:74,by:"You",m:"New colour from here. Like it?",done:false}]});
let S;try{S={...fresh(),...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{S=fresh()}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}};
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const st=id=>stacks.find(s=>s.id===id),ph=id=>photos.find(p=>p.id===id),nm=id=>S.names[id]||st(id).label,named=s=>!s.face||s.old||!!S.names[s.id];
const inPile=id=>photos.filter(p=>p.s===id&&!S.out.includes(p.id)),count=s=>s.n-photos.filter(p=>p.s===s.id&&S.out.includes(p.id)).length;
const waiting=()=>stacks.filter(s=>!s.client&&!s.old&&!S.kept.includes(s.id)),keptS=()=>stacks.filter(s=>s.client||s.old||S.kept.includes(s.id)),sum=a=>a.reduce((t,s)=>t+count(s),0);
const drives=()=>[{n:"Family Drive",u:14.1,z:15},{n:"Studio Drive",u:412,z:2000},{n:"Spare Drive",u:0,z:15},...Array.from({length:S.extra},(_,i)=>({n:"New Drive "+(i+1),u:0,z:15}))];
const size=g=>g>=1000?g/1000+" TB":g+" GB",driveOf=p=>p.s=="nv"?"Studio Drive":"Family Drive",folderOf=p=>st(p.s).client?"Clients / Nova":st(p.s).face?"People / "+nm(p.s):nm(p.s);
const cap=p=>st(p.s).face||p.s=="nv"?`${nm(p.s)}, ${p.when}`:`${nm(p.s)}, ${p.when}`;
const img=(id,alt)=>`<img src="../photos/${id}.jpg" alt="${esc(alt??ph(id)?.words??"")}" draggable="false">`;
const print=(p,a=0,style="")=>`<a class="print" style="--a:${a}deg;${style}" href="photo.html#${p.id}">${img(p.id)}${p.video?`<b class="dur">▶ ${p.video}</b>`:""}<span>${esc(cap(p))}</span></a>`;
const tilt=i=>[-2,3,-3,1.5,-1.5,2.5][i%6];
function find(q){const w=q.toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(x=>x&&!/^(find|show|me|the|of|at|in|on|with|and|a|my|photos?|pictures?|pics|from|all|s|is|where)$/.test(x)).map(x=>x.length>4?x.replace(/s$/,""):x);
 return w.length?photos.filter(p=>!S.out.includes(p.id)&&w.every(x=>[nm(p.s),p.words,p.when,S.notes[p.id]||"",p.video?"video "+TALK.map(t=>t[1]).join(" "):""].join(" ").toLowerCase().includes(x))):[]}
let undo=null,timer,P;const say=document.createElement("div"),dlg=document.createElement("dialog");say.id="say";say.setAttribute("role","status");dlg.id="dlg";
function toast(t,u){undo=u;say.innerHTML=`<span>${esc(t)}</span>${u?'<button data-undo>Undo</button>':""}`;say.classList.add("on");clearTimeout(timer);timer=setTimeout(()=>say.classList.remove("on"),6000)}
const change=(f,msg)=>{const b=JSON.stringify(S);f();save();go();if(msg)toast(msg,()=>{S=JSON.parse(b);save();go()})};
function sure(title,text,yes,fn){dlg.innerHTML=`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn" data-yes>${yes}</button><button class="btn line" data-no>Never mind</button></div>`;dlg.showModal();$("[data-yes]",dlg).onclick=()=>{dlg.close();fn()};$("[data-no]",dlg).onclick=()=>dlg.close()}
function rename(id,v){v=v.trim();if(!v)return toast("Type a name first.");change(()=>S.names[id]=v,`${count(st(id))} photos now say ${v}. Next time it will know.`)}
function keep(id){const s=st(id);if(!named(s)){toast("Give this face a name first, then keep the pile.");const i=$(`[data-name="${id}"] input`);i&&i.focus();return false}change(()=>S.kept.push(id),`${nm(id)} is in the drawer. ${count(s)} photos are on their way to Drive.`);return true}
const TABS=[["table","Sort"],["find","Find"],["drawer","Drawer"],["clients","Clients"],["storage","Storage"]],OWN={pile:"table",who:"table",cleanup:"storage",phone:"storage",album:"drawer",photo:"drawer",room:"clients",upload:"clients",add:"table"};
const head=(h,p,x="")=>`<div class="head"><div>${x}<h1>${h}</h1></div><p class="lead">${p}</p></div>`;
const rail=a=>`<nav class="rail" data-rail="${P.id}" aria-label="What you can do here">${a.map(([b,l,to])=>to[0]=="!"?`<button data-a="${to.slice(1)}"><b>${b}</b>${l}</button>`:`<a href="${to}"><b>${b}</b>${l}</a>`).join("")}</nav>`;
function player(p,pins=[]){return `<div class="player" id="pl"><div class="screen">${img(p.id)}</div><div class="pbar"><button class="btn" data-a="play">Play</button><div class="track" id="tr">${pins.map((c,i)=>`<button class="pin" style="--x:${c.x}%" data-a="jump" data-x="${c.x}" aria-label="Go to comment ${i+1}">${i+1}</button>`).join("")}</div><span id="clk">0:00</span></div></div>`}
let pt=0,pi;const secs=()=>{const[m,s]=(P.len||"0:42").split(":");return m*60+ +s},tick=()=>{const t=Math.round(pt/100*secs());if($("#tr"))$("#tr").style.setProperty("--t",pt+"%"),$("#clk").textContent=`${t/60|0}:${String(t%60).padStart(2,"0")}`};
const stop=()=>{clearInterval(pi);pi=0;$("#pl")?.classList.remove("on");const b=$('[data-a="play"]');b&&(b.textContent="Play")};
const base={play(b){if(pi)return stop();b.textContent="Pause";$("#pl").classList.add("on");pi=setInterval(()=>{pt+=.6;if(pt>=100){pt=0;stop()}tick()},150)},jump(b){pt=+b.dataset.x;tick();toast(`Jumped to ${$("#clk").textContent}.`)},keep(b){keep(b.dataset.id)},say(b){toast(b.dataset.m)}};
function go(){const m=$("main");m.innerHTML=P.draw();P.after&&P.after();tick()}
function page(p){P={id:location.pathname.split("/").pop().replace(".html",""),...p};document.body.className=p.cloth||"gingham";
 const cur=OWN[P.id]||P.id,bare=p.bare;document.body.innerHTML=`<header class="top"><a class="logo" href="${bare?P.id:"table"}.html">Shoebox</a>${bare?"":`<nav class="tabs" aria-label="Main">${TABS.map(([i,t])=>`<a href="${i}.html" ${i==cur?'aria-current="page"':""}>${t}</a>`).join("")}</nav><a class="set" href="settings.html">Settings</a>`}</header><main></main>`;document.body.append(dlg,say);go();if(parent!==window)parent.postMessage({page:P.id},"*");
 addEventListener("hashchange",()=>{stop();pt=0;go();scrollTo(0,0)});
 document.addEventListener("click",e=>{const t=e.target.closest("[data-a],[data-undo]");if(!t)return;if("undo"in t.dataset){undo&&undo();say.classList.remove("on");return}const f=(P.act||{})[t.dataset.a]||base[t.dataset.a];f&&f(t,e)});
 document.addEventListener("submit",e=>{e.preventDefault();const f=e.target,v=$("input,textarea",f)?.value||"";if(f.dataset.name)rename(f.dataset.name,v);else P.submit&&P.submit(f,v)})}
