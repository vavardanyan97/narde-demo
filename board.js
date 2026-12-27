/* Shared board helpers for every page that draws a board.
   - Board style (six boards, Walnut unless the player picks another) and point numbers,
     kept on this device.
   - Checker size and stacking from the real size of each point, so checkers are
     as big as the board allows on a phone and on a computer. Pages keep drawing
     their checkers as before; this re-lays them out right after each change.
   - NB.menu(...) builds the in-game ⋯ menu. */
(function(){
  'use strict';
  var KEY_T='board_theme', KEY_N='board_numbers', THEMES=['walnut','ararat','club','wood','felt','night'], NEW=/^(walnut|ararat|club)$/;
  function get(k,d){ try{ var v=localStorage.getItem(k); return v===null?d:v; }catch(e){ return d; } }
  function set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
  function theme(){ var t=get(KEY_T,'walnut'); return THEMES.indexOf(t)>=0?t:'walnut'; }
  function applyTheme(){ var t=theme(); if(t==='wood') document.documentElement.removeAttribute('data-board'); else document.documentElement.setAttribute('data-board',t); document.documentElement.classList.toggle('b3',NEW.test(t)); }
  applyTheme();

  /* Checker size and the gap between stacked checkers for a point w x h with n checkers.
     A stack stops short of the middle of the board, so the dice never cover a checker. */
  function geom(w,h,n){
    var size=Math.max(10,Math.floor(Math.min(w*(document.documentElement.classList.contains('b3')?1:0.97), h/4.6, 58)));
    var step=n>1?Math.min(size*0.98, Math.max(2,(h*0.8-size)/(n-1))):0;
    return {size:size, step:step};
  }
  var QUAD={ topLeft:[13,1], topRight:[19,1], botLeft:[12,-1], botRight:[6,-1] }, MO=null;
  /* sizes are all read first and written after, so the browser lays the board out once */
  function fit(root){
    var boards=(root||document).querySelectorAll('.board');
    for(var b=0;b<boards.length;b++){ var board=boards[b], pts=board.querySelectorAll('.pt'), maxSize=0, jobs=[], picking=false;
      for(var i=0;i<pts.length;i++){ var w=pts[i].clientWidth, h=pts[i].clientHeight; if(w&&h) jobs.push([pts[i],w,h]); }
      jobs.forEach(function(q){ var pt=q[0], top=pt.classList.contains('top'), chks=[], kids=pt.children, marker=null;
        for(var k=0;k<kids.length;k++){ var c=kids[k]; if(c.classList.contains('chk')){ chks.push(c); if(c.classList.contains('sel')) picking=true; } else if(c.classList.contains('marker')) marker=c; }
        var g=geom(q[1],q[2],chks.length); if(g.size>maxSize) maxSize=g.size;
        for(var j=0;j<chks.length;j++){ var s=chks[j].style; s.width=g.size+'px'; s.height=g.size+'px'; s[top?'top':'bottom']=(j*g.step)+'px'; s[top?'bottom':'top']='';
          chks[j].classList.toggle('nbtip', j===chks.length-1); }
        if(marker){ var ms=marker.style; ms.width=g.size+'px'; ms[top?'top':'bottom']=(chks.length?(chks.length-1)*g.step+g.size+3:0)+'px'; }
        pt.classList.toggle('dest',!!marker); if(marker) picking=true;
        if(document.body && document.body.hasAttribute('data-nums')) numbers(pt);
      });
      board.classList.toggle('picking',picking);
      if(maxSize) board.style.setProperty('--chk',maxSize+'px');
      board.querySelectorAll('.traycell').forEach(tray);
    }
    if(window.NB && NB.fx) NB.fx.rehide();
    if(MO) MO.takeRecords();
  }
  /* checkers borne off lie on their side in the tray, like in a real box */
  function tray(t){ var l=t.querySelector('.traylab'), n=l?parseInt(l.textContent,10)||0:0, box=t.querySelector('.slabs'), d=t.querySelector('.disc,.bdisc');
    if(!box){ box=document.createElement('div'); box.className='slabs '+(d&&d.classList.contains('b')?'b':'w'); t.insertBefore(box,t.firstChild); }
    else if(d){ box.classList.toggle('b',d.classList.contains('b')); box.classList.toggle('w',!d.classList.contains('b')); }
    while(box.children.length>n) box.lastChild.remove();
    while(box.children.length<n){ var s=document.createElement('i'); s.className='slab'; box.appendChild(s); }
    t.classList.toggle('has',n>0); }
  function numbers(pt){ var on=get(KEY_N,'0')==='1', el=pt.querySelector('.nbnum');
    if(!on){ if(el) el.remove(); return; }
    if(!el){ var q=pt.parentNode, m=q&&QUAD[q.id]; if(!m) return; var idx=Array.prototype.indexOf.call(q.children,pt);
      el=document.createElement('div'); el.className='nbnum'; el.textContent=m[0]+m[1]*idx; pt.appendChild(el); } }
  var queued=false;
  function schedule(){ if(queued) return; queued=true; (window.requestAnimationFrame||setTimeout)(function(){ queued=false; fit(); }); }
  function watch(){ var boards=document.querySelectorAll('.board'); if(!boards.length) return;
    if(document.body && !document.body.hasAttribute('data-noplay') && document.querySelector('.app .board')) document.body.classList.add('nb-play');
    var mo=MO=new MutationObserver(function(list){ for(var i=0;i<list.length;i++){ var t=list[i].target; if(t.classList&&t.classList.contains('nbnum')) continue; schedule(); return; } });
    for(var b=0;b<boards.length;b++) mo.observe(boards[b],{childList:true,subtree:true});
    window.addEventListener('resize',schedule); fit(); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',watch); else watch();

  /* ---------- in-game menu ---------- */
  var ICON={
    neu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/></svg>',
    flag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>',
    bug:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16h.01"/></svg>',
    book:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6.5c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z"/><path d="M12 7v12.5"/></svg>',
    home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>'
  };
  /* name, then the colours of its small picture: frame, field, points a and b, bar, white and black checkers */
  var SW={ walnut:['Walnut','#3d2314','#99683f','#ddb87f','#6b3822','#4a2a18','#f6ecd4','#1c1d21'],
           ararat:['Ararat','#3a1d12','#c99762','#efd9a8','#97291f','#4b2416','#f8efdb','#1c1d21'],
           club:['Club','#23303f','#e4dac5','#3f6386','#cf7f55','#2a3a4b','#ffffff','#1c1d21'],
           wood:['Wood','#21160d','#3a2716','#c99a5e','#6e4124','#5b4026','#efe3c6','#24252a'],
           felt:['Felt','#0f241b','#1d4634','#d8c59c','#11301f','#2f5a45','#efe3c6','#24252a'],
           night:['Night','#0f1116','#1c2029','#5d6a80','#323a49','#3c4558','#efe3c6','#9c303c'] };
  /* a small picture of a board, drawn from its colours */
  function thumb(t){ var c=SW[t], s='', W=6.5, L=6, R=51, i, x;
    for(i=0;i<12;i++){ x=(i<6?L:R)+(i%6)*W; s+='<path fill="'+c[i%2?4:3]+'" d="M'+x+' 6h'+W+'l-'+W/2+' 22z"/><path fill="'+c[i%2?3:4]+'" d="M'+x+' 62h'+W+'l-'+W/2+' -22z"/>'; }
    if(t==='ararat') s+='<g fill="none" stroke="#7a4a26" stroke-width=".9"><circle cx="25.5" cy="34" r="6"/><circle cx="70.5" cy="34" r="6"/><path d="M25.5 28q4 3 0 6t0 6M19.5 34q3-4 6 0t6 0M70.5 28q4 3 0 6t0 6M64.5 34q3-4 6 0t6 0"/></g>';
    s+='<rect x="45" y="6" width="6" height="56" fill="'+c[5]+'"/>'; if(t==='walnut') s+='<path fill="#d9b25a" d="M46.6 18h2.8v6h-2.8zM46.6 44h2.8v6h-2.8z"/>';
    function men(x,y,d,n,k){ for(var q=0;q<n;q++) s+='<circle cx="'+x+'" cy="'+(y+d*q*6)+'" r="3.1" fill="'+c[k]+'" stroke="'+(k===6?'#5b4a30':'#d9ccb4')+'" stroke-width=".6"/>'; }
    men(L+W/2,9.4,1,4,6); men(L+W/2,58.6,-1,4,7); men(L+4.5*W,9.4,1,2,7); men(L+4.5*W,58.6,-1,2,6); men(R+W/2,9.4,1,3,7); men(R+W/2,58.6,-1,3,6);
    return '<svg viewBox="0 0 96 68" aria-hidden="true"><rect width="96" height="68" rx="6" fill="'+c[1]+'"/><rect x="6" y="6" width="84" height="56" fill="'+c[2]+'"/>'+s+'</svg>'; }
  /* items: [{icon,label,onClick,danger,href}] ; adds board style and point numbers at the end */
  function menu(button, items){
    var wrap=document.createElement('div'); wrap.className='nbmenu'; wrap.setAttribute('role','dialog'); wrap.setAttribute('aria-label','Game menu');
    var sheet=document.createElement('div'); sheet.className='sheet'; wrap.appendChild(sheet);
    function close(){ wrap.classList.remove('show'); button.setAttribute('aria-expanded','false'); }
    items.forEach(function(it){ if(it==='-'){ var s=document.createElement('div'); s.className='sep'; sheet.appendChild(s); return; }
      var el=document.createElement(it.href?'a':'button'); el.className='mi'+(it.danger?' danger':''); if(it.href) el.href=it.href;
      el.innerHTML=(ICON[it.icon]||'')+'<span></span>'; el.querySelector('span').textContent=it.label;
      if(it.onClick) el.addEventListener('click',function(){ close(); it.onClick(); });
      if(it.id) el.id=it.id; sheet.appendChild(el); });
    var sep=document.createElement('div'); sep.className='sep'; sheet.appendChild(sep);
    sheet.appendChild(settings());
    var lbl=document.createElement('div'); lbl.className='lbl'; lbl.textContent='Board'; sheet.appendChild(lbl);
    sheet.appendChild(styleSwatches());
    wrap.addEventListener('click',function(e){ if(e.target===wrap) close(); });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape') close(); });
    document.body.appendChild(wrap);
    button.setAttribute('aria-haspopup','dialog'); button.setAttribute('aria-expanded','false');
    button.addEventListener('click',function(){ wrap.classList.add('show'); button.setAttribute('aria-expanded','true'); });
    return { close:close, el:wrap };
  }
  function styleSwatches(){ var box=document.createElement('div'); box.className='nbswatches'; box.setAttribute('role','radiogroup'); box.setAttribute('aria-label','Board');
    THEMES.forEach(function(t){ var b=document.createElement('button'); b.className='nbsw'+(theme()===t?' on':''); b.type='button';
      b.setAttribute('data-board-pick',t); b.setAttribute('role','radio'); b.setAttribute('aria-checked',theme()===t?'true':'false');
      b.innerHTML=thumb(t)+'<span></span>'; b.querySelector('span').textContent=SW[t][0];
      b.addEventListener('click',function(){ set(KEY_T,t); applyTheme(); fit(); box.querySelectorAll('.nbsw').forEach(function(x){ x.classList.toggle('on',x===b); x.setAttribute('aria-checked',x===b?'true':'false'); }); });
      box.appendChild(b); }); return box; }
  /* the switches of the ⋯ menu and Profile: point numbers, sound, speed, language */
  function toggle(label,isOn,flip){ var b=document.createElement('button'); b.type='button'; b.className='nbtoggle'; b.innerHTML='<span></span><span class="sw"></span>'; b.firstChild.textContent=label; b.setAttribute('role','switch');
    function draw(){ var v=!!isOn(); b.classList.toggle('on',v); b.setAttribute('aria-checked',v?'true':'false'); } draw();
    b.addEventListener('click',function(){ flip(!isOn()); draw(); }); return b; }
  function fast(){ return get('game_speed','normal')==='fast'; }
  /* Ending the turn: by itself once the roll is played (a moment later, so the last checker lands and a
     mis-tap can still be taken back), or with a Done button for players who switch it on. */
  function doneOn(){ return get('done_button','0')==='1'; }
  var endT=null;
  function autoEnd(commit,partOnly){ clearTimeout(endT); if(doneOn()) return; endT=setTimeout(commit, partOnly?NB.fx.pace.partRead:fast()?300:600); }
  function settings(){ var d=document.createElement('div'); d.className='nbsettings'; d.appendChild(numbersToggle());
    if(NB.sound){ var s=toggle('Sound',NB.sound.on,NB.sound.set); s.setAttribute('data-set','sound'); d.appendChild(s); }
    var f=toggle('Fast game',fast,function(v){ set('game_speed',v?'fast':'normal'); }); f.setAttribute('data-set','fast'); d.appendChild(f);
    var e=toggle('Done button',doneOn,function(v){ set('done_button',v?'1':'0'); if(!v&&typeof window.commitTurn==='function') window.commitTurn(); }); e.setAttribute('data-set','done'); d.appendChild(e);
    if(window.L10N){ var l=document.createElement('div'); l.className='nbtoggle nblang'; l.innerHTML='<span>Language</span>'; l.appendChild(L10N.picker()); d.appendChild(l); }
    return d; }
  /* the points on the result: what you gained, or (red) what the loss cost */
  function points(won,n){ var e=document.getElementById('ptsBadge'); if(!e) return; e.textContent=(won?'+':'−')+n; e.style.borderColor=won?'':'#d6584f'; e.style.color=won?'':'#e08079'; }
  /* after a player's first games, until they have tried the switch: would they like a quicker computer? */
  function offerFast(box){ var old=document.getElementById('fastOffer'); if(old) old.remove(); if(!box||get('game_speed','')) return; var n=+get('fast_offered','0')||0; if(n>=3) return; set('fast_offered',String(n+1));
    var d=document.createElement('div'); d.id='fastOffer'; d.innerHTML='<p>Is the computer too slow?</p>'; var f=toggle('Fast game',fast,function(v){ set('game_speed',v?'fast':'normal'); }); d.appendChild(f); box.parentNode.insertBefore(d,box); }
  /* said once a turn: only the bigger die can be played */
  function higherDie(G,n){ if(!n||G.saidFor===G.turnStart) return; G.saidFor=G.turnStart; say('Only one die fits: play the '+n,3500); }
  function numbersToggle(){ var b=document.createElement('button'); b.type='button'; b.className='nbtoggle'+(get(KEY_N,'0')==='1'?' on':'');
    b.innerHTML='<span>Point numbers</span><span class="sw"></span>'; b.setAttribute('role','switch'); b.setAttribute('aria-checked',get(KEY_N,'0')==='1'?'true':'false');
    b.addEventListener('click',function(){ var on=get(KEY_N,'0')!=='1'; set(KEY_N,on?'1':'0'); b.classList.toggle('on',on); b.setAttribute('aria-checked',on?'true':'false'); fit(); });
    return b; }

  /* a confirm sheet in the app's own style, in place of the browser's grey dialog */
  function confirmBox(title, text, okLabel, danger){
    return new Promise(function(resolve){
      var w=document.createElement('div'); w.className='nbmenu show nbconfirm';
      w.innerHTML='<div class="sheet" role="alertdialog" aria-modal="true"><div class="ct"></div><div class="cx"></div><div class="cb"><button class="mi cancel" type="button">Cancel</button><button class="mi ok" type="button"></button></div></div>';
      w.querySelector('.ct').textContent=title; w.querySelector('.cx').textContent=text||''; var ok=w.querySelector('.ok'); ok.textContent=okLabel||'OK'; if(danger) ok.classList.add('danger');
      function done(v){ w.remove(); document.removeEventListener('keydown',key); resolve(v); }
      function key(e){ if(e.key==='Escape') done(false); }
      w.addEventListener('click',function(e){ if(e.target===w) done(false); });
      w.querySelector('.cancel').addEventListener('click',function(){ done(false); }); ok.addEventListener('click',function(){ done(true); });
      document.addEventListener('keydown',key); document.body.appendChild(w); ok.focus();
    });
  }
  /* a sheet with a few named choices; resolves with the chosen value, or null if closed */
  function choose(title, text, choices){
    return new Promise(function(resolve){
      var w=document.createElement('div'); w.className='nbmenu show nbconfirm nbchoose';
      w.innerHTML='<div class="sheet" role="alertdialog" aria-modal="true"><div class="ct"></div><div class="cx"></div><div class="cb"></div></div>';
      w.querySelector('.ct').textContent=title; w.querySelector('.cx').textContent=text||'';
      var cb=w.querySelector('.cb'), first=null;
      function done(v){ w.remove(); document.removeEventListener('keydown',key); resolve(v); }
      function key(e){ if(e.key==='Escape') done(null); }
      (choices||[]).forEach(function(c){ var b=document.createElement('button'); b.type='button'; b.className='mi '+(c.primary?'ok':'cancel')+(c.danger?' danger':'');
        b.textContent=c.label; b.setAttribute('data-v',c.value); b.addEventListener('click',function(){ done(c.value); }); cb.appendChild(b); if(c.primary) first=b; });
      w.addEventListener('click',function(e){ if(e.target===w) done(null); });
      document.addEventListener('keydown',key); document.body.appendChild(w); if(first) first.focus();
    });
  }
  /* The clock for games against the computer, picked on Play: no limit (the default),
     relaxed (30 s a move + 5 min spare, like friend games) or standard (12 s a move +
     2 min spare, like ranked games and the sport rules). Only your clock runs, only on
     your turn and only while the page is in view; time over the move allowance comes
     out of the spare time. Running out counts as a practice loss, scored like resigning. */
  var CLOCKS={ none:null, relaxed:{move:30000,bank:300000,label:'30 s a move'}, standard:{move:12000,bank:120000,label:'12 s a move'} };
  function clockMode(){ try{ var u=new URLSearchParams(location.search).get('clk'); if(u && u in CLOCKS) return u;
      var s=localStorage.getItem('engine_clock'); return (s && s in CLOCKS)?s:'none'; }catch(e){ return 'none'; } }
  function fmtClock(ms){ var t=Math.max(0,Math.ceil(ms/1000)), m=Math.floor(t/60), x=t%60; return m+':'+(x<10?'0':'')+x; }
  /* one look for every clock: a bar for what is left of this move, amber once spare
     time is being used, red and beating when the last 15 seconds run */
  function clockLook(el,active,move,moveMax,total){ if(!el) return;
    el.classList.toggle('low',!!active&&total<15000); el.classList.toggle('spare',!!active&&move<=0&&total>=15000);
    el.style.setProperty('--left',active&&moveMax?Math.max(0,Math.min(1,move/moveMax)).toFixed(3):0); }
  function engineClock(el, onTimeout){
    var cfg=null, bank=0, used=0, t0=null, active=false, iv=null;
    function spent(){ return used+(t0!==null?Date.now()-t0:0); }
    function left(){ var ml=cfg.move-spent(); return ml>0?{move:ml,bank:bank,total:ml+bank}:{move:0,bank:Math.max(0,bank+ml),total:Math.max(0,bank+ml)}; }
    function draw(){ if(!el) return; if(!cfg){ el.hidden=true; return; } el.hidden=false;
      if(active){ var l=left(); el.innerHTML=l.move>0?fmtClock(l.move)+'<small>+'+fmtClock(l.bank)+'</small>':fmtClock(l.bank)+'<small>spare</small>'; clockLook(el,true,l.move,cfg.move,l.total); }
      else { el.innerHTML=fmtClock(bank)+'<small>spare</small>'; clockLook(el,false); }
      el.classList.toggle('on',active); }
    function tick(){ draw(); if(cfg && active && t0!==null && left().total<=0){ bank=0; stop(); if(onTimeout) onTimeout(); } }
    function stop(){ active=false; t0=null; used=0; if(iv){ clearInterval(iv); iv=null; } draw(); }
    document.addEventListener('visibilitychange',function(){ if(!active) return;
      if(document.visibilityState==='hidden'){ if(t0!==null){ used+=Date.now()-t0; t0=null; } } else if(t0===null) t0=Date.now(); });
    return {
      mode:function(){ return cfg?Object.keys(CLOCKS).filter(function(k){ return CLOCKS[k]===cfg; })[0]:'none'; },
      set:function(m,savedBank){ stop(); cfg=CLOCKS[m]||null; bank=cfg?(savedBank!=null?Math.max(0,savedBank):cfg.bank):0; draw(); },
      start:function(){ if(!cfg) return; stop(); active=true; t0=document.visibilityState==='hidden'?null:Date.now(); iv=setInterval(tick,250); draw(); },
      finishTurn:function(){ if(!cfg||!active) return; bank=left().bank; stop(); },
      stop:stop,
      bank:function(){ return cfg?(active?left().bank:bank):null; },
    };
  }
  /* A short message in the turn line that stays put through re-renders for a few
     seconds (a pass, a resumed game, a report), then the normal turn text comes back.
     Pages call NB.held() at the top of their updatePill(). */
  var SAY={t:'',until:0}, sayT=null;
  /* The line above the board is not shown: the glowing checkers, the green side and Done say it all.
     A message (an error, or a rule that needs a word) floats there for a moment. `quiet` ones are
     only for screen readers, which also read the turn from the same hidden line. */
  function say(text, ms, quiet){ SAY={t:text, until:Date.now()+(ms||2600)}; var l=document.getElementById('tlabel'); if(l){ l.textContent=text; l.parentNode.classList.toggle('say',!quiet); }
    if(sayT) clearTimeout(sayT); sayT=setTimeout(function(){ SAY.until=0; if(l) l.parentNode.classList.remove('say'); if(typeof window.updatePill==='function') window.updatePill(); }, (ms||2600)+30); }
  function held(){ return Date.now()<SAY.until?SAY.t:''; }
  window.NB={ clockLook:clockLook, say:say, held:held, clockMode:clockMode, clocks:CLOCKS, engineClock:engineClock, confirm:confirmBox, choose:choose, geom:geom, fit:fit, menu:menu, styleSwatches:styleSwatches, numbersToggle:numbersToggle, settings:settings, doneOn:doneOn, autoEnd:autoEnd, higherDie:higherDie, points:points, offerFast:offerFast, fast:fast, theme:theme };
})();
