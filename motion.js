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
    if(p){ var q=p.getBoundingClientRect(); return {x:q.left+q.width/2, y:q.top+q.height/2, s:k==='bar'?p.offsetWidth:0}; }
    return {x:r.left+r.width/2, y:k==='bar'?(el.classList.contains('top')?r.bottom-20:r.top+20):r.top+r.height/2, s:0}; }

  /* ---------- checkers ---------- */
  function rehide(){ for(var i=0;i<FLY.length;i++){ var f=FLY[i]; if(!f.cell) continue; var p=pieces(f.cell)[f.idx]; if(p) p.classList.add('nbhide'); } }
  function snd(k,a){ if(NB.sound) NB.sound.play(k,a); }
  function land(f){ if(f.done) return; f.done=true; if(!f.quiet) snd(f.hit?'hit':f.cell&&kindOf(f.cell)==='tray'?'off':'put'); var i=FLY.indexOf(f); if(i>=0) FLY.splice(i,1);
    if(f.anim){ f.anim.onfinish=null; f.anim.cancel(); } f.ghost.remove();
    if(f.cell){ var p=pieces(f.cell)[f.idx]; if(p) p.classList.remove('nbhide'); } if(f.onLand) f.onLand(); }
  function finish(){ while(FLY.length) land(FLY[0]); }
  function fast(){ return !!(NB.fast&&NB.fast()); }
  function wayMs(len,slow){ if(fast()) return Math.max(150,Math.min(260,130+len*.2)); return slow?Math.max(480,Math.min(800,420+len*.6)):Math.max(230,Math.min(430,190+len*.38)); }
  /* the way as points an equal distance apart, with rounded corners, so a checker that
     plays both dice passes its stop without halting */
  function way(pts){ if(pts.length===2) return {len:Math.hypot(pts[1].x-pts[0].x,pts[1].y-pts[0].y),at:pts};
    var fine=[], out=[], i, k, R=.34;
    function mix(a,b,t){ return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}; }
    for(i=0;i<pts.length-1;i++){ var a=i?mix(pts[i],pts[i+1],R):pts[i], b=i<pts.length-2?mix(pts[i+1],pts[i],R):pts[i+1];
      for(k=0;k<=10;k++) fine.push(mix(a,b,k/10));
      if(i<pts.length-2){ var c=pts[i+1], d=mix(pts[i+1],pts[i+2],R); for(k=1;k<10;k++){ var t=k/10; fine.push(mix(mix(b,c,t),mix(c,d,t),t)); } } }
    var L=[0]; for(i=1;i<fine.length;i++) L.push(L[i-1]+Math.hypot(fine[i].x-fine[i-1].x,fine[i].y-fine[i-1].y));
    var len=L[L.length-1]; for(k=0,i=0;k<=24;k++){ var w=len*k/24; while(i<L.length-2&&L[i+1]<w) i++; out.push(mix(fine[i],fine[i+1],(w-L[i])/((L[i+1]-L[i])||1))); }
    return {len:len,at:out}; }
  /* fly one checker along pts; returns when it lands (ms from now). Three layers move
     apart, each on one unbroken curve: the way, the lift, and the shadow under it. */
  function fly(cls,pts,delay,slow,cell,idx,onLand,how){ var size=0; pts.forEach(function(p){ size=Math.max(size,p.s); }); if(!size) size=22;
    var g=document.createElement('div'); g.className='flychk'; g.style.width=g.style.height=size+'px'; g.innerHTML='<b></b><i class="'+cls+'"></i>'; layer().appendChild(g);
    var A=pts[0], Z=pts[pts.length-1], w=way(pts), ms=Math.round(wayMs(w.len,slow)), t={duration:ms,delay:delay,fill:'both'}, end=function(p){ return p.lift||(p.s?p.s/size:.8); };
    var f={ghost:g,cell:cell,idx:idx,onLand:onLand,done:false,quiet:how==='quiet',hit:how==='hit'}; FLY.push(f);
    f.anim=g.animate(w.at.map(function(p){ return {transform:'translate3d('+(p.x-size/2)+'px,'+(p.y-size/2)+'px,0)'}; }),Object.assign({easing:'cubic-bezier(.45,.05,.25,1)'},t));
    g.lastChild.animate([{transform:'scale('+end(A)+')',easing:'cubic-bezier(.3,0,.5,1)'},{transform:'scale(1.15)',offset:.42,easing:'cubic-bezier(.5,0,.3,1)'},{transform:'scale('+end(Z)+')'}],t);
    g.firstChild.animate([{opacity:A.lift?1:0},{opacity:1,offset:.4},{opacity:0}],t);
    f.anim.onfinish=function(){ land(f); };
    return delay+ms; }
  /* play(moves, {slow, gap, drop, keep}) after the new position is on the board.
     moves: [{cls:'w'|'b', from:el, to:el, hitBar:el}] with el a point, a bar or a tray.
     The same checker moving twice in a row is one flight. keep lets checkers already in
     the air finish their way.
     Returns how long the whole thing takes, in ms (0 when nothing moves). */
  function play(moves,o){ o=o||{}; if(!o.keep) finish(); if(!moves.length||document.visibilityState==='hidden') return 0;
    if(still()){ snd(moves.some(function(m){ return m.hitBar; })?'hit':kindOf(moves[moves.length-1].to)==='tray'?'off':'put'); return 0; }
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
      var landAt=fly(r.cls,pts,start,o.slow,Z,iZ,function(){ bump(Z,iZ); },r.hits.length&&r.hits[0].at===r.path.length-1?'hit':'');
      r.hits.forEach(function(h){ var P=r.path[h.at], nB=pieces(h.bar).length, iB=Math.max(0,nB-1), a=spot(P,0,1), b=spot(h.bar,iB,nB);
        flash(P,landAt); last=Math.max(last,fly(r.cls==='w'?'b':'w',[a,b],landAt-30,true,h.bar,iB,null,'quiet')); });
      last=Math.max(last,landAt);
      /* the next checker lifts off before this one is down, unless it leaves from where this one lands */
      var nx=runs[ri+1]; start+=o.gap!=null?o.gap:(landAt-start)*(nx&&nx.path[0]===Z?1:.66); });
    rehide(); return last; }
  function bump(el,idx){ if(kindOf(el)==='tray'){ el.animate([{transform:'scale(1)'},{transform:'scale(1.04)'},{transform:'scale(1)'}],{duration:240,easing:'ease-in-out'}); return; }
    var p=pieces(el)[idx], l=p&&p.querySelector('.lab'); if(l) l.animate([{opacity:0},{opacity:1}],{duration:140}); }
  /* the computer plays at the pace of a person: it picks up the dice, looks at the board,
     then moves one checker after another, each put down before the next is lifted.
     groups(): the moves of one checker in a row belong together. */
  function groups(moves,joins){ var out=[]; moves.forEach(function(s){ var g=out[out.length-1]; if(g&&joins(g[g.length-1],s)) g.push(s); else out.push([s]); }); return out; }
  var PACE={ before:450,                                                     // your checker lands, the dice change hands
    think:function(){ return 550+Math.random()*350; },                       // a look at the board after the roll
    next:function(ms,n){ return ms?ms+(n>2?90:200):550; },                   // from one checker to the next, n of them in the turn
    after:function(ms){ return ms?ms+300:550; }, yours:350,                  // the turn is over; then your dice
    read:1700, partRead:1300 };                                              // "No moves" over the dice, before the turn passes
  /* Fast (the ⋯ menu or Profile): the same turn with the waiting taken out */
  var QUICK={ before:120, think:function(){ return 120; }, next:function(ms){ return ms?ms+20:180; }, after:function(ms){ return ms?ms+60:180; }, yours:80, read:900, partRead:700 }, PACE_NOW={};
  Object.keys(PACE).forEach(function(k){ Object.defineProperty(PACE_NOW,k,{ enumerable:true, get:function(){ return (fast()?QUICK:PACE)[k]; } }); });
  /* "No moves", just over the dice, when a roll (or what is left of it) can't be played. The dice
     stay in view and the turn passes by itself. me: whose dice (yours lie on the right) */
  function noMoves(board,me,ms){ var old=board.querySelector('.nomoves'); if(old) old.remove(); if(!ms) return;
    var f=board.querySelector('.field')||board, box=board.querySelector('.dicebox'), el=document.createElement('div'); el.className='nomoves '+(me?'right':'left'); el.setAttribute('role','status'); el.textContent='No moves';
    el.style.marginTop=-((box?box.offsetHeight/2:20)+9)+'px'; f.appendChild(el);
    if(!still()) el.animate([{opacity:0,transform:'translate(-50%,-80%)'},{opacity:1,transform:'translate(-50%,-100%)'}],{duration:160,easing:'ease-out'});
    setTimeout(function(){ el.remove(); },ms); }
  /* the dice of a roll that were left over after the moves, as a number, or 0 */
  function leftOver(dice,used){ var all=dice[0]===dice[1]?[dice[0],dice[0],dice[0],dice[0]]:dice.slice(); used.forEach(function(v){ var i=all.indexOf(v); if(i>=0) all.splice(i,1); }); return all.length?all[0]:0; }
  function flash(el,delay){ var tri=el.querySelector('.tri'); if(tri) tri.animate([{opacity:1},{opacity:.35},{opacity:1}],{duration:260,delay:Math.max(0,delay-20)}); }

  /* ---------- dice ---------- */
  var PIPS={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
  /* one drawing for a side of a die, used by the die that rolls and by the die that lies
     still, so nothing changes shape, size or shade when it stops */
  function face(el,v){ el.classList.add('nbface','v'+v); return el; }
  function flat(v,cls){ var d=document.createElement('div'); d.className='die '+(cls||'w'); for(var i=0;i<9;i++){ var s=document.createElement('span'); if(PIPS[v].indexOf(i)>=0) s.className='pip'; d.appendChild(s); } return face(d,v); }
  var REST={1:[0,0],6:[0,180],3:[0,-90],4:[0,90],2:[-90,0],5:[90,0]};   // turn of the cube that brings this face to the front
  function cube(v,cls,fromBelow,i,ms){ var w=document.createElement('div'); w.className='cubewrap'; var at=document.createElement('div'), c=document.createElement('div'); at.className='cubeat'; c.className='cube '+cls; at.appendChild(c); w.appendChild(at);
    for(var f=1;f<=6;f++){ var e=document.createElement('i'); e.className='f f'+f; c.appendChild(face(e,f)); }
    for(f=1;f<=3;f++){ e=document.createElement('i'); e.className='in in'+f; c.appendChild(e); }   // the solid inside, seen where the rounded corners meet
    var r=REST[v], s=fromBelow?1:-1, dx=(i?1:-1)*(22+Math.random()*16), dy=s*(104+Math.random()*16), rx=r[0]+s*(300+Math.random()*70), ry=r[1]+(i?-1:1)*(150+Math.random()*80);
    var rot=function(a,b){ return 'rotateX('+a+'deg) rotateY('+b+'deg)'; }, t={duration:ms-i*40,delay:i*40,fill:'backwards',easing:'cubic-bezier(.16,.72,.24,1)'};   // one curve: rolls out and comes to rest
    c.style.transform=rot(r[0],r[1]);
    w.animate([{transform:'translate3d('+dx+'px,'+dy+'px,0)'},{transform:'translate3d(0,0,0)'}],t);
    w.animate([{opacity:0},{opacity:1,offset:.2},{opacity:1}],{duration:t.duration,delay:t.delay,fill:'backwards'});   // on the wrapper: fading the cube itself would flatten it
    c.animate([{transform:rot(rx,ry)},{transform:rot(r[0],r[1])}],t);
    // the sides are gone by the time they stand edge-on, so no thin line shows beside the rounded corners
    for(f=0;f<c.children.length;f++){ var side=c.children[f], q=side.classList.contains('in')?[.34,.42]:[.44,.6]; if(!side.classList.contains('v'+v)) side.animate([{opacity:1},{opacity:1,offset:q[0]},{opacity:0,offset:q[1]},{opacity:0}],{duration:t.duration,delay:t.delay,fill:'both'}); }
    return w; }
  var ROLL_MS=600, OPP_ROLL_MS=720;
  /* roll(box, [a,b], {cls, opp}, done): the dice come from the side of the player who rolls */
  function roll(box,vals,o,done){ if(!box){ if(done) done(); return; } box.innerHTML=''; place(box,o);
    if(still()){ snd('dice',300); vals.forEach(function(v){ box.appendChild(flat(v,o.cls)); }); setTimeout(done,90); return; }
    var ms=fast()?380:(o.opp?OPP_ROLL_MS:ROLL_MS); snd('dice',ms); vals.slice(0,2).forEach(function(v,i){ box.appendChild(cube(v,o.cls,!o.opp,i,ms)); }); var dbl=vals[0]===vals[1]; box.classList.toggle('four',dbl);
    if(dbl){ for(var k=0;k<2;k++){ var h=flat(vals[0],o.cls); h.style.visibility='hidden'; box.appendChild(h); } box._dbl=1; }   // the other two of a double join when these stop
    snap(box);
    setTimeout(function(){ if(box._dbl){ box._dbl=0; box._two=performance.now(); } done(); },ms+10); }
  function place(box,o){ var l=box.parentNode; if(l) l.classList.toggle('opp',!!o.opp); }
  /* put the dice on whole pixels: a turning die may stand between two, a still one may not */
  function snap(box){ var l=box.parentNode, d=window.devicePixelRatio||1; if(!l||!l.style) return; l.style.marginLeft=l.style.marginTop='0px'; var r=box.getBoundingClientRect();
    l.style.marginLeft=(Math.round(r.left*d)/d-r.left+.04)+'px'; l.style.marginTop=(Math.round(r.top*d)/d-r.top+.04)+'px'; }   // a hair past the edge, so it always rounds the same way
  /* dress(box, {cls, opp}): colour and place the dice a page has just drawn */
  function dress(box,o){ if(!box) return; place(box,o); var k=box.children; for(var i=0;i<k.length;i++){ k[i].classList.add(o.cls); face(k[i],k[i].querySelectorAll('.pip').length); }
    var age=performance.now()-(box._two||-1e9); if(k.length===4&&age<220&&!still()) for(i=2;i<4;i++) k[i].animate([{opacity:0,transform:'scale(.7)'},{opacity:1,transform:'none'}],{duration:220,easing:'ease-out'}).currentTime=age;
    box.classList.toggle('four',k.length>2); snap(box); }

  /* ---------- the other side's last move ---------- */
  /* last(board, {moves, key}) while you think: the points a checker left and reached are
     lit, a dashed ring shows where it stood and a bright ring where it stands now.
     last(board, null) once you start your own move. Drawn once for each position (key). */
  var LAST=null, NS='http://www.w3.org/2000/svg';
  function last(board,o){ if(!board) return; var old=board.querySelector('.lastmove');
    var key=o&&o.key+'|'+board.clientWidth+'x'+board.clientHeight; if(o&&LAST&&LAST.key===key&&old) return;
    if(old) old.remove(); var lit=board.querySelectorAll('.lastto,.lastfrom,.lastoff'); for(var i=0;i<lit.length;i++) lit[i].classList.remove('lastto','lastfrom','lastoff');
    if(!o||!o.moves.length){ LAST=null; return; } LAST={key:key,board:board,o:o};
    var sv=document.createElementNS(NS,'svg'); sv.setAttribute('class','lastmove'); sv.setAttribute('aria-hidden','true'); board.appendChild(sv);
    var B=sv.getBoundingClientRect(), r=(parseFloat(board.style.getPropertyValue('--chk'))||22)/2, runs=[], left=new Map(), came=new Map();
    // a checker that played both dice: where it started and where it ended, not the stop between
    o.moves.forEach(function(q){ for(var k=runs.length-1;k>=0;k--) if(runs[k].to===q.from&&kindOf(q.from)==='pt'){ runs[k].to=q.to; return; } runs.push({from:q.from,to:q.to}); });
    function ring(p,cls,rad){ var e=document.createElementNS(NS,'circle'); e.setAttribute('cx',p.x-B.left); e.setAttribute('cy',p.y-B.top); e.setAttribute('r',rad); e.setAttribute('class',cls); sv.appendChild(e); }
    runs.forEach(function(q){ var n=left.get(q.from)||0; left.set(q.from,n+1); if(kindOf(q.from)==='pt'){ var nF=pieces(q.from).length; q.from.classList.add('lastfrom'); ring(spot(q.from,nF+n,Math.max(2,nF)),'lm-from',r-1); } });
    runs.forEach(function(q){ if(kindOf(q.to)!=='pt'){ q.to.classList.add('lastoff'); return; } var n=came.get(q.to)||0, nT=pieces(q.to).length; came.set(q.to,n+1);
      q.to.classList.remove('lastfrom'); q.to.classList.add('lastto'); var at=spot(q.to,Math.max(0,nT-1-n),nT); ring(at,'lm-glow',r+3.5); ring(at,'lm-to',r+.6); });
    if(!still()) sv.animate([{opacity:0},{opacity:1}],{duration:260,fill:'backwards'}); }
  window.addEventListener('resize',function(){ if(LAST){ var l=LAST; requestAnimationFrame(function(){ requestAnimationFrame(function(){ if(LAST===l) last(l.board,l.o); }); }); } });

  /* opening roll, on the board itself: one die each, the higher one starts */
  function opening(field,o,done){ var old=field.querySelector('.openroll'); if(old) old.remove();
    var el=document.createElement('div'); el.className='openroll'; el.innerHTML='<div class="os opp"><div class="od"></div><b></b></div><div class="os me"><div class="od"></div><b></b></div>'; field.appendChild(el);
    var me=el.querySelector('.me'), op=el.querySelector('.opp'); me.querySelector('b').textContent=o.meName||'You'; op.querySelector('b').textContent=o.oppName;
    var a=me.querySelector('.od'), b=op.querySelector('.od'), mc=o.meCls, oc=mc==='w'?'b':'w';
    function rest(){ a.innerHTML=''; b.innerHTML=''; a.appendChild(flat(o.me,mc)); b.appendChild(flat(o.opp,oc)); (o.me>o.opp?me:op).classList.add('win'); (o.me>o.opp?op:me).classList.add('lose'); }
    snd('dice',ROLL_MS); if(still()) rest(); else { a.appendChild(cube(o.me,mc,true,0,ROLL_MS)); b.appendChild(cube(o.opp,oc,false,0,ROLL_MS)); setTimeout(rest,ROLL_MS+10); }
    if(!NB.held()) NB.say(o.me>o.opp?'You start':o.oppName==='They'?'They start':o.oppName+' starts',ROLL_MS+950,true);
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
  function win(){ snd('win'); if(still()) return; var c=document.createElement('canvas'), dpr=Math.min(2,window.devicePixelRatio||1), W=innerWidth, H=innerHeight; c.className='nbwin'; c.width=W*dpr; c.height=H*dpr; document.body.appendChild(c);
    var x=c.getContext&&c.getContext('2d'); if(!x){ c.remove(); return; } x.scale(dpr,dpr); var cs=getComputedStyle(document.documentElement), col=[cs.getPropertyValue('--c-w-a')||'#fbf4e4','#54bd87','#ffd27a',cs.getPropertyValue('--b-pt-a')||'#c99a5e'], P=[];
    for(var i=0;i<54;i++){ var s=i%2?1:-1; P.push({x:W/2+s*W*.32,y:H*.42,vx:-s*(40+Math.random()*190),vy:-(240+Math.random()*320),r:3+Math.random()*4,c:col[i%4],t:Math.random()*6,w:5+Math.random()*7}); }
    var t0=null, prev=0; requestAnimationFrame(function f(t){ if(t0===null){ t0=t; prev=t; } var dt=Math.min(.04,(t-prev)/1000), age=(t-t0)/1500; prev=t; x.clearRect(0,0,W,H);
      if(age>=1){ c.remove(); return; } x.globalAlpha=age>.65?(1-age)/.35:1;
      P.forEach(function(p){ p.vy+=620*dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.t+=p.w*dt; x.fillStyle=p.c; x.beginPath(); x.ellipse(p.x,p.y,p.r,p.r*Math.max(.25,Math.abs(Math.cos(p.t))),.4,0,6.3); x.fill(); });
      requestAnimationFrame(f); }); }

  NB.fx={ still:still, play:play, groups:groups, pace:PACE_NOW, noMoves:noMoves, leftOver:leftOver, last:last, finish:finish, rehide:rehide, roll:roll, dress:dress, opening:opening, lose:function(){ snd('lose'); }, grab:grab, nearest:nearest, back:back, win:win, rollMs:ROLL_MS };
})();
