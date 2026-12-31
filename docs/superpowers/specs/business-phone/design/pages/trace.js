/* trace.js: a voice line whose shape the page decides. Used by pricing, login, start and legal.
   trace(el,{at:(u,w)=>({a:0..1,c:colour,q?:ringing}),over:(g,w,h,t)=>{},tall:true}) -> {wake(ms)}. Uses shell.js syll/osc/CALM. */
"use strict";
function trace(el,o){
  const cv=el.appendChild(document.createElement("canvas"));cv.setAttribute("aria-hidden","true");
  let raf=0,time=0,last=0,awake=0;const kick=()=>{raf||=requestAnimationFrame(paint)};
  function paint(now){raf=0;const W=el.clientWidth,H=el.clientHeight,d=Math.min(devicePixelRatio||1,1.5);if(!W||!H)return;
    if(cv.width!==Math.round(W*d)||cv.height!==Math.round(H*d)){cv.width=Math.round(W*d);cv.height=Math.round(H*d)}
    const dt=last?Math.min(.05,(now-last)/1e3):0;last=now;if(!CALM)time+=dt;
    const w=o.tall?H:W,h=o.tall?W:H,g=cv.getContext("2d"),k=o.k||(W<761?.24:.165);g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,W,H);g.lineCap=g.lineJoin="round";
    for(const[lag,sc,lw,al]of[[17,.72,2,.28],[0,1,o.lw||(W<761?3:4),1]]){g.lineWidth=lw;g.globalAlpha=al;let col="";
      for(let x=0;x<=w;x+=2){const s=o.at(x/w,w),y=h/2+(s.a?h*.43*s.a*(s.q?.62:syll(x*1.9))*sc*osc(x-lag,time,s.q?k*2.6:k):0),px=o.tall?y:x,py=o.tall?x:y;
        if(s.c!==col){if(col){g.lineTo(px,py);g.stroke()}g.beginPath();g.moveTo(px,py);g.strokeStyle=col=s.c}else g.lineTo(px,py)}
      if(col)g.stroke()}
    g.globalAlpha=1;o.over&&o.over(g,w,h,time);
    if(!CALM&&!document.hidden&&now<awake)kick();else last=0}
  new ResizeObserver(kick).observe(el);
  return{wake(ms=1800){awake=Math.max(awake,performance.now()+ms);kick()}}}
/* a word-shaped burst between a and b */
const burst=(u,a,b)=>u<a||u>b?0:ends((u-a)/(b-a));
