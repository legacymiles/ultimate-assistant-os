"use strict";
/* The index is built from the page, and the line beside it speaks at the part you are reading. */
const docs=$$(".doc").map(d=>({el:d,id:d.id,n:$("h2",d).textContent,s:$$(".s",d).map(x=>({el:x,id:x.id,n:$("h3",x).textContent.replace(/\.$/,"")}))}));
const flat=docs.flatMap(d=>[{el:d.el,id:d.id,n:d.n,d},...d.s.map(s=>({...s,d}))]);
const tree=docs.map(d=>`<li data-d="${d.id}"><a class="d" href="#${d.id}">${d.n}</a><ul>${d.s.map(s=>`<li><a href="#${s.id}">${s.n}</a></li>`).join("")}</ul></li>`).join("");
$("#idx").innerHTML=`<ul style="display:block">${tree}</ul>`;$("#toc").innerHTML=`<ul>${tree}</ul>`;
let done=0,pos=.05,want=.05,cur=null,raf=0;
/* tall line: read part teal, unread part faint, a burst of voice where you are */
const shape=u=>({a:burst(u,pos-.085,pos+.085),c:u<=pos?TEAL:Math.abs(u-pos)<.085?CORAL:"#15180e40"});
const spine=trace($("#spine"),{tall:true,k:.24,lw:3.5,at:shape});
const wire=trace($("#lwire"),{lw:2.5,at:u=>({a:burst(u,done-.1,done+.1),c:u<=done?TEAL:Math.abs(u-done)<.1?CORAL:"#15180e40"})});
const glide=()=>{raf=0;const d=want-pos;pos+=CALM?d:d*.16;spine.wake(500);if(Math.abs(d)>.002&&!CALM)raf=requestAnimationFrame(glide)};
function track(){
  const y=Math.min(innerHeight*.4,320),end=scrollY+innerHeight>=$(".read").offsetTop+$(".read").offsetHeight+40;
  const now=end&&cur?.d===docs.at(-1)?flat.at(-1):flat.filter(f=>f.el.getBoundingClientRect().top<=y).at(-1)||flat[0];
  const r=$(".read").getBoundingClientRect();done=Math.max(.06,Math.min(.94,(y-r.top)/r.height));wire.wake(500);
  if(now!==cur){cur=now;$$("#idx [data-d]").forEach(l=>l.classList.toggle("on",l.dataset.d===now.d.id));
    $$("#idx a,#toc a").forEach(a=>{const on=a.hash==="#"+now.id;on?a.setAttribute("aria-current","location"):a.removeAttribute("aria-current")});
    $("#where").textContent=now.d.n+(now.id===now.d.id?"":": "+now.n)}
  const a=$("#idx [aria-current]"),b=$("#spine").getBoundingClientRect();if(a&&b.height){const q=a.getBoundingClientRect();want=Math.max(.04,Math.min(.96,(q.top+q.height/2-b.top)/b.height));raf||=requestAnimationFrame(glide)}}
addEventListener("scroll",track,{passive:true});addEventListener("resize",track);document.fonts.ready.then(track);track();
$("#toc").onclick=e=>e.target.closest("a")&&$("#tocd").close();
$("#print").onclick=()=>print();
$("#copy").onclick=async()=>{const t=$("#sample").textContent;try{await navigator.clipboard.writeText(t);kit.toast("Copied. Put your own business name in.")}catch{getSelection().selectAllChildren($("#sample"));kit.toast("The words are selected. Press Ctrl and C to copy them.")}};
if(location.hash)document.fonts.ready.then(()=>$(location.hash)?.scrollIntoView({behavior:"instant"}));
