/* Motion for every page that draws a board: checkers that travel, dice that
   tumble, hits, bearing off, the opening roll, dragging and a won game.
   Rules of the house:
   - The game never waits for a picture. Pages change their state and draw the
     final position first; this only covers it with a moving checker, so a player
     can tap the next checker while the last one is still landing.
   - Only transform and opacity move, so it stays smooth on a slow phone.
   - With "reduce motion" on in the phone's settings nothing travels: the final
     position simply shows. */
(function(){
  'use strict';
  var NB=window.NB; if(!NB) return;
  var RM=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  function still(){ return RM.matches || !Element.prototype.animate; }
  var layerEl=null, FLY=[];          // checkers in the air: {ghost, anim, cell, idx, kind}
  function layer(){ if(!layerEl||!layerEl.isConnected){ layerEl=document.createElement('div'); layerEl.className='nbfx'; layerEl.setAttribute('aria-hidden','true'); document.body.appendChild(layerEl); } return layerEl; }

  /* ---------- where things are ---------- */
  function kindOf(el){ return el.classList.contains('pt')?'pt':(el.classList.contains('bar')||el.classList.contains('mid')?'bar':'tray'); }
  function pieces(el){ var k=kindOf(el); return el.querySelectorAll(k==='pt'?'.chk':(k==='bar'?'.barchk':'.slab')); }
  /* centre of the idx-th checker of a stack of n on a point, on the bar, or in the tray */
  function spot(el,idx,n){ var r=el.getBoundingClientRect(), k=kindOf(el), top;
    if(k==='pt'){ top=el.classList.contains('top'); var g=NB.geom(r.width,r.height,Math.max(1,n));
      return {x:r.left+r.width/2, y:top?r.top+idx*g.step+g.size/2:r.bottom-idx*g.step-g.size/2, s:g.size}; }
    var ps=pieces(el), p=ps[Math.min(idx,ps.length-1)];
    if(p){ var q=p.getBoundingClientRect(); return {x:q.left+q.width/2, y:q.top+q.height/2, s:0}; }
    return {x:r.left+r.width/2, y:k==='bar'?(el.classList.contains('top')?r.top+14:r.bottom-14):r.top+r.height/2, s:0}; }

  /* ---------- checkers ---------- */
  function rehide(){ for(var i=0;i<FLY.length;i++){ var f=FLY[i]; if(!f.cell) continue; var p=pieces(f.cell)[f.idx]; if(p) p.classList.add('nbhide'); } }
  function land(f){ if(f.done) return; f.done=true; var i=FLY.indexOf(f); if(i>=0) FLY.splice(i,1);
    if(f.anim){ f.anim.onfinish=null; f.anim.cancel(); } f.ghost.remove();
    if(f.cell){ var p=pieces(f.cell)[f.idx]; if(p) p.classList.remove('nbhide'); } if(f.onLand) f.onLand(); }
  function finish(){ while(FLY.length) land(FLY[0]); }
  function legMs(a,b,slow){ var d=Math.hypot(a.x-b.x,a.y-b.y); return slow?Math.min(400,230+d*.4):Math.min(210,120+d*.2); }
  /* fly one checker along pts; returns when it lands (ms from now) */
  function fly(cls,pts,delay,slow,cell,idx,onLand){ var size=0; pts.forEach(function(p){ size=Math.max(size,p.s); }); if(!size) size=22;
    var g=document.createElement('div'); g.className='flychk '+cls; g.style.width=g.style.height=size+'px'; layer().appendChild(g);
    var ms=[], total=0; for(var i=1;i<pts.length;i++){ var m=legMs(pts[i-1],pts[i],slow); ms.push(m); total+=m; } total=Math.max(total,90);
    function at(p,sc){ return 'translate3d('+(p.x-size/2)+'px,'+(p.y-size/2)+'px,0) scale('+sc+')'; }
    var end=function(p){ return p.s?p.s/size:.8; }, kf=[{transform:at(pts[0],pts[0].lift||end(pts[0])),offset:0,easing:'cubic-bezier(.35,.05,.3,1)'}], t=0;
    for(i=1;i<pts.length;i++){ var a=pts[i-1], b=pts[i], mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      if(pts.length===2) kf.push({transform:at(mid,1.14),offset:.5,easing:'cubic-bezier(.3,0,.25,1)'});
      t+=ms[i-1]; kf.push({transform:at(b,end(b)*(i<pts.length-1?1.08:1)),offset:Math.min(1,t/total),easing:'cubic-bezier(.35,.05,.3,1)'}); }
    kf[kf.length-1].offset=1;
    if(pts.length===2){ kf[0].easing='ease-in'; kf[1].easing='ease-out'; }
    var f={ghost:g,cell:cell,idx:idx,onLand:onLand,done:false}; FLY.push(f);
    f.anim=g.animate(kf,{duration:total,delay:delay,fill:'both'}); f.anim.onfinish=function(){ land(f); };
    return delay+total; }
  /* play(moves, {slow, gap, drop}) after the new position is on the board.
     moves: [{cls:'w'|'b', from:el, to:el, hitBar:el}] with el a point, a bar or a tray.
     The same checker moving twice in a row is one flight with a stop.
     Returns how long the whole thing takes, in ms (0 when nothing moves). */
  function play(moves,o){ o=o||{}; finish(); if(still()||!moves.length||document.visibilityState==='hidden') return 0;
    var runs=[]; moves.forEach(function(m){ var l=runs[runs.length-1];
      if(l && l.cls===m.cls && l.path[l.path.length-1]===m.from && !l.hits.length && kindOf(m.from)==='pt'){ l.path.push(m.to); if(m.hitBar) l.hits.push({at:l.path.length-1,bar:m.hitBar}); }
      else runs.push({cls:m.cls,path:[m.from,m.to],hits:m.hitBar?[{at:1,bar:m.hitBar}]:[]}); });
    var into=new Map(), outof=new Map(); function inc(map,k){ map.set(k,(map.get(k)||0)+1); }
    runs.forEach(function(r){ inc(outof,r.path[0]); inc(into,r.path[r.path.length-1]); r.hits.forEach(function(h){ inc(into,h.bar); }); });
    var usedIn=new Map(), usedOut=new Map(), start=0, last=0;
    runs.forEach(function(r,ri){ var A=r.path[0], Z=r.path[r.path.length-1], nA=pieces(A).length, nZ=pieces(Z).length;
      var goneLater=(outof.get(A)||0)-(usedOut.get(A)||0)-1; inc(usedOut,A);
      var baseA=nA-(into.get(A)||0), iA=Math.max(0,baseA+goneLater), pts=[ri===0&&o.drop?o.drop:spot(A,iA,iA+1)];
      for(var i=1;i<r.path.length-1;i++){ var c=pieces(r.path[i]).length; pts.push(spot(r.path[i],c,c+1)); }
      var iZ=Math.max(0,nZ-(into.get(Z)||0)+(usedIn.get(Z)||0)); inc(usedIn,Z); pts.push(spot(Z,iZ,nZ));
      var landAt=fly(r.cls,pts,start,o.slow,Z,iZ,function(){ bump(Z,iZ); });
      r.hits.forEach(function(h){ var P=r.path[h.at], nB=pieces(h.bar).length, iB=Math.max(0,nB-1), a=spot(P,0,1), b=spot(h.bar,iB,nB);
        flash(P,landAt); last=Math.max(last,fly(r.cls==='w'?'b':'w',[a,b],landAt-30,true,h.bar,iB)); });
      last=Math.max(last,landAt); start+=o.gap!=null?o.gap:(landAt-start); });
    rehide(); return last; }
  function bump(el,idx){ if(kindOf(el)==='tray'){ el.animate([{transform:'scale(1)'},{transform:'scale(1.05)'},{transform:'scale(1)'}],{duration:180}); return; } }
  function flash(el,delay){ var tri=el.querySelector('.tri'); if(tri) tri.animate([{opacity:1},{opacity:.35},{opacity:1}],{duration:260,delay:Math.max(0,delay-20)}); }

  /* ---------- dice ---------- */
  var PIPS={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
  function flat(v,cls){ var d=document.createElement('div'); d.className='die '+(cls||'w'); for(var i=0;i<9;i++){ var s=document.createElement('span'); if(PIPS[v].indexOf(i)>=0) s.className='pip'; d.appendChild(s); } return d; }
  var REST={1:[0,0],6:[0,180],3:[0,-90],4:[0,90],2:[-90,0],5:[90,0]};   // turn of the cube that brings this face to the front
  function cube(v,cls,fromBelow,i,ms){ var w=document.createElement('div'); w.className='cubewrap'; var c=document.createElement('div'); c.className='cube '+cls; w.appendChild(c);
    for(var f=1;f<=6;f++){ var e=document.createElement('i'); e.className='f f'+f; c.appendChild(e); }
    var r=REST[v], s=fromBelow?1:-1, dx=(i?1:-1)*(10+Math.random()*16), dy=s*(90+Math.random()*20), rx=r[0]+s*(420+Math.random()*120), ry=r[1]+(i?-1:1)*(240+Math.random()*120);
    var tr=function(x,y,a,b){ return 'translate3d('+x+'px,'+y+'px,0) translateZ(calc(var(--die)/-2)) rotateX('+a+'deg) rotateY('+b+'deg)'; };
    c.style.transform=tr(0,0,r[0],r[1]);
    w.animate([{opacity:0},{opacity:1}],{duration:70,delay:i*30,fill:'backwards'});   // on the wrapper: fading the cube itself would flatten it
    c.animate([{transform:tr(dx,dy,rx,ry),easing:'cubic-bezier(.2,.6,.4,1)'},
      {transform:tr(dx*.15,-s*7,r[0]+(rx-r[0])*.13,r[1]+(ry-r[1])*.13),offset:.72,easing:'ease-in-out'},{transform:tr(0,0,r[0],r[1])}],{duration:ms-i*30,delay:i*30,fill:'backwards'});
    return w; }
  var ROLL_MS=440;
  /* roll(box, [a,b], {cls, opp}, done): the dice come from the side of the player who rolls */
  function roll(box,vals,o,done){ if(!box){ if(done) done(); return; } box.innerHTML=''; place(box,o);
    if(still()){ vals.forEach(function(v){ box.appendChild(flat(v,o.cls)); }); setTimeout(done,90); return; }
    vals.slice(0,2).forEach(function(v,i){ box.appendChild(cube(v,o.cls,!o.opp,i,ROLL_MS)); }); box.classList.remove('four'); setTimeout(done,ROLL_MS+10); }
  function place(box,o){ var l=box.parentNode; if(l) l.classList.toggle('opp',!!o.opp); }
  /* dress(box, {cls, opp}): colour and place the dice a page has just drawn */
  function dress(box,o){ if(!box) return; place(box,o); var k=box.children; for(var i=0;i<k.length;i++){ k[i].classList.add(o.cls); } box.classList.toggle('four',k.length>2); }

  /* opening roll, on the board itself: one die each, the higher one starts */
  function opening(field,o,done){ var old=field.querySelector('.openroll'); if(old) old.remove();
    var el=document.createElement('div'); el.className='openroll'; el.innerHTML='<div class="os opp"><div class="od"></div><b></b></div><div class="os me"><div class="od"></div><b></b></div>'; field.appendChild(el);
    var me=el.querySelector('.me'), op=el.querySelector('.opp'); me.querySelector('b').textContent=o.meName||'You'; op.querySelector('b').textContent=o.oppName;
    var a=me.querySelector('.od'), b=op.querySelector('.od'), mc=o.meCls, oc=mc==='w'?'b':'w';
    function rest(){ a.innerHTML=''; b.innerHTML=''; a.appendChild(flat(o.me,mc)); b.appendChild(flat(o.opp,oc)); (o.me>o.opp?me:op).classList.add('win'); (o.me>o.opp?op:me).classList.add('lose'); }
    if(still()) rest(); else { a.appendChild(cube(o.me,mc,true,0,ROLL_MS)); b.appendChild(cube(o.opp,oc,false,0,ROLL_MS)); setTimeout(rest,ROLL_MS+10); }
    NB.say(o.me>o.opp?'You start':o.oppName+' starts',ROLL_MS+950);
    setTimeout(function(){ el.classList.add('out'); setTimeout(function(){ el.remove(); },160); if(done) done(); },ROLL_MS+950); return el; }

  /* ---------- dragging ---------- */
  /* on a touch screen the checker rides just above the finger, so you can see it */
  function grab(cls,size,ev){ var g=document.createElement('div'); g.className='dragchk '+cls; size=Math.round((size||24)*1.2); g.style.width=g.style.height=size+'px'; document.body.appendChild(g);
    var up=ev&&ev.pointerType==='touch'?size*.9:0, x=0, y=0;
    return { move:function(e){ x=e.clientX; y=e.clientY-up; g.style.transform='translate3d('+(x-size/2)+'px,'+(y-size/2)+'px,0)'; }, end:function(){ g.remove(); return {x:x,y:y,s:size/1.2,lift:1.2}; }, remove:function(){ g.remove(); } }; }
  /* the legal target nearest to where the checker was let go, if it is close enough to be meant */
  function nearest(p,els){ var best=null, bd=1e9; els.forEach(function(el){ var r=el.getBoundingClientRect(), pad=kindOf(el)==='tray'?22:Math.max(16,r.width*.9);
    if(p.x<r.left-pad||p.x>r.right+pad||p.y<r.top-26||p.y>r.bottom+26) return; var d=Math.abs(p.x-(r.left+r.width/2)); if(d<bd){ bd=d; best=el; } }); return best; }
  /* a checker let go nowhere goes back to its point */
  function back(cls,p,cell){ if(still()||!cell) return; finish(); var n=pieces(cell).length; if(!n) return; fly(cls,[p,spot(cell,n-1,n)],0,false,cell,n-1); rehide(); }

  /* ---------- a won game ---------- */
  function win(){ if(still()) return; var c=document.createElement('canvas'), dpr=Math.min(2,window.devicePixelRatio||1), W=innerWidth, H=innerHeight; c.className='nbwin'; c.width=W*dpr; c.height=H*dpr; document.body.appendChild(c);
    var x=c.getContext&&c.getContext('2d'); if(!x){ c.remove(); return; } x.scale(dpr,dpr); var cs=getComputedStyle(document.documentElement), col=[cs.getPropertyValue('--c-w-a')||'#fbf4e4','#54bd87','#ffd27a',cs.getPropertyValue('--b-pt-a')||'#c99a5e'], P=[];
    for(var i=0;i<54;i++){ var s=i%2?1:-1; P.push({x:W/2+s*W*.32,y:H*.42,vx:-s*(40+Math.random()*190),vy:-(240+Math.random()*320),r:3+Math.random()*4,c:col[i%4],t:Math.random()*6,w:5+Math.random()*7}); }
    var t0=null, prev=0; requestAnimationFrame(function f(t){ if(t0===null){ t0=t; prev=t; } var dt=Math.min(.04,(t-prev)/1000), age=(t-t0)/1500; prev=t; x.clearRect(0,0,W,H);
      if(age>=1){ c.remove(); return; } x.globalAlpha=age>.65?(1-age)/.35:1;
      P.forEach(function(p){ p.vy+=620*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.t+=p.w*dt; x.fillStyle=p.c; x.beginPath(); x.ellipse(p.x,p.y,p.r,p.r*Math.max(.25,Math.abs(Math.cos(p.t))),.4,0,6.3); x.fill(); });
      requestAnimationFrame(f); }); }

  NB.fx={ still:still, play:play, finish:finish, rehide:rehide, roll:roll, dress:dress, opening:opening, grab:grab, nearest:nearest, back:back, win:win, rollMs:ROLL_MS };
})();
