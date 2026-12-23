/* Shared bits for the tab pages: the bottom tab bar, icons, guest mode, and
   the summary of a game in progress (saved by game.html / bg_game.html). */
(function(){
  'use strict';
  var I={
    home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    play:'<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/>',
    learn:'<path d="M3 6.5c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z"/><path d="M12 7v12.5"/>',
    profile:'<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" stroke-linecap="round"/>',
    cpu:'<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9 2.5v3.5M15 2.5v3.5M9 18v3.5M15 18v3.5M2.5 9h3.5M2.5 15h3.5M18 9h3.5M18 15h3.5" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2"/>',
    globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9S14.6 18.4 12 21c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
    friend:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.9-3.4 3.4-5.2 6.5-5.2s5.6 1.8 6.5 5.2" stroke-linecap="round"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.9c1.6.7 2.6 2.4 3 5.1" stroke-linecap="round"/>',
    resume:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z" fill="currentColor"/>',
    review:'<path d="M4 19V5M4 19h16" stroke-linecap="round"/><path d="M7 15l4-5 3 3 5-6" stroke-linecap="round" stroke-linejoin="round"/>',
    chev:'<path d="M9 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round"/>',
    star:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" stroke-linejoin="round"/>',
    lock:'<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    puzzle:'<path d="M9 3.5h6v3a2 2 0 1 0 4 0v-.5h1.5V12h-3a2 2 0 1 0 0 4h3v4.5H15v-3a2 2 0 1 0-4 0v3H3.5V15h3a2 2 0 1 0 0-4h-3V3.5H9z" stroke-linejoin="round"/>',
    code:'<rect x="3" y="7" width="18" height="10" rx="2.5"/><path d="M7 12h.01M11 12h.01M15 12h.01" stroke-width="3" stroke-linecap="round"/>'
  };
  function icon(n,cls){ return '<svg'+(cls?' class="'+cls+'"':'')+' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">'+(I[n]||'')+'</svg>'; }
  function nav(on){
    var tabs=[['home','Home','home.html'],['play','Play','play.html'],['learn','Learn','learn.html'],['profile','Profile','profile.html']];
    var el=document.createElement('nav'); el.className='nav'; el.setAttribute('aria-label','Main');
    el.innerHTML=tabs.map(function(t){ return '<a href="'+t[2]+'"'+(t[0]===on?' class="on" aria-current="page"':'')+'>'+icon(t[0])+t[1]+'</a>'; }).join('');
    document.body.appendChild(el); return el;
  }
  function guest(){ var q=new URLSearchParams(location.search).get('guest')==='1';
    try{ if(q) sessionStorage.setItem('narde_guest','1'); return q||sessionStorage.getItem('narde_guest')==='1'; }catch(e){ return q; } }
  function saved(kind){ try{ var s=JSON.parse(localStorage.getItem(kind==='bg'?'bg_saved':'narde_saved')||'null');
      if(!s||!s.log||!s.log.length) return null; if(Date.now()-(s.at||0)>14*86400000) return null; return s; }catch(e){ return null; } }
  function lvlName(l){ return l==='easy'?'Easy':(l==='hard'?'Hard':'Medium'); }
  function ago(t){ var m=Math.round((Date.now()-t)/60000); if(m<1) return 'just now'; if(m<60) return m+' min ago'; var h=Math.round(m/60); if(h<24) return h+' h ago'; var d=Math.round(h/24); return d===1?'yesterday':d+' days ago'; }
  function describe(s){ return 'vs '+lvlName(s.lvl)+' engine · '+(s.to>1?('you '+s.sy+', engine '+s.se+' · first to '+s.to):'single game')+' · '+ago(s.at); }
  function resumeUrl(kind,s){ return (kind==='bg'?'bg_game.html':'game.html')+'?resume=1&lvl='+encodeURIComponent(s.lvl)+'&to='+encodeURIComponent(s.to); }
  function learnDone(kind){ try{ return JSON.parse(localStorage.getItem('learn_done_'+kind)||'[]').length; }catch(e){ return 0; } }
  /* a small picture of a Long Narde position (same orientation as the game: your head top right) */
  function miniBoard(pts,W,H){ W=W||132; H=H||88; var pw=(W-14)/12, half=(H-6)/2, o='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" aria-hidden="true">';
    o+='<rect width="'+W+'" height="'+H+'" rx="8" fill="#3a2716"/><rect x="'+(3+pw*6)+'" y="3" width="8" height="'+(H-6)+'" fill="#21160d"/>';
    function px(i){ return 3+i*pw+(i>=6?8:0); }
    for(var i=0;i<12;i++){ var x=px(i), c1=i%2?'#6e4124':'#c99a5e', c2=i%2?'#c99a5e':'#6e4124';
      o+='<path d="M'+x+' 3 L'+(x+pw)+' 3 L'+(x+pw/2)+' '+(3+half*.8)+'Z" fill="'+c1+'"/>';
      o+='<path d="M'+x+' '+(H-3)+' L'+(x+pw)+' '+(H-3)+' L'+(x+pw/2)+' '+(H-3-half*.8)+'Z" fill="'+c2+'"/>'; }
    var r=Math.min(pw*0.42,4.6);
    for(var p=0;p<24;p++){ var v=pts[p]; if(!v) continue; var n=Math.abs(v), top=p>=12, col=top?(p-12):(11-p), cx=px(col)+pw/2, fill=v>0?'#f3ead6':'#1d1e22', st=v>0?'#b9a377':'#000';
      for(var k=0;k<Math.min(n,5);k++){ var cy=top?(3+r+k*r*1.9):(H-3-r-k*r*1.9); o+='<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+fill+'" stroke="'+st+'" stroke-width=".6"/>'; }
      if(n>5){ var ty=top?(3+r+4*r*1.9):(H-3-r-4*r*1.9); o+='<text x="'+cx+'" y="'+(ty+2.6)+'" font-size="6.5" font-weight="800" text-anchor="middle" fill="'+(v>0?'#2a251d':'#ece8df')+'" font-family="Manrope,sans-serif">'+n+'</text>'; } }
    return o+'</svg>'; }
  function today(){ var d=new Date(); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); }
  function dailyIndex(n){ var d=new Date(); return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000)%n; }
  window.UI={ miniBoard:miniBoard, today:today, dailyIndex:dailyIndex, icon:icon, nav:nav, guest:guest, saved:saved, describe:describe, resumeUrl:resumeUrl, lvlName:lvlName, learnDone:learnDone };
})();
