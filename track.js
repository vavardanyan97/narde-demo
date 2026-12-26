/* Counts how far people get, so we can see where they stop: pages opened, games started, left and
   finished, lessons, online searches. A random number stands for the browser; no name, email, moves
   or address is sent. Off when the browser asks not to be tracked, in tests, and on a device where
   the owner switched it off (stats.html). */
(function(){
  'use strict';
  var URL_='https://seisnfpeyptawraxagvb.supabase.co/rest/v1/rpc/track', KEY='sb_publishable_WAmKFRa_cGn-Jl-5dHed5w_b_7ll990';
  function get(s,k){ try{ return s.getItem(k); }catch(e){ return null; } } function put(s,k,v){ try{ s.setItem(k,v); }catch(e){} }
  var L=null, S=null; try{ L=window.localStorage; S=window.sessionStorage; }catch(e){}
  function uuid(){ if(window.crypto&&crypto.randomUUID) return crypto.randomUUID(); var b=crypto.getRandomValues(new Uint8Array(16)); b[6]=b[6]&15|64; b[8]=b[8]&63|128; var h=[].map.call(b,function(x){ return (x<16?'0':'')+x.toString(16); }).join(''); return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20); }
  function off(){ return !L||!S||get(L,'no_track')==='1'||navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true||(navigator.webdriver&&get(L,'track_test')!=='1'); }
  function id(s,k){ var v=get(s,k); if(!v){ v=uuid(); put(s,k,v); } return v; }
  var page=(location.pathname.split('/').pop()||'index').replace(/\.html$/,'')||'index';
  function ev(name,d){ try{ if(off()) return; d=d||{}; var p={ vid:id(L,'visitor'), sid:id(S,'visit'), name:name, page:page, game:d.game, level:d.level, gid:d.gid, n:d.n, secs:d.secs, detail:d.detail,
      lang:window.L10N?L10N.lang:null, phone:Math.min(screen.width,screen.height)<600, signed:!!get(L,'sb-seisnfpeyptawraxagvb-auth-token') };
    fetch(URL_,{ method:'POST', keepalive:true, headers:{ 'content-type':'application/json', apikey:KEY }, body:JSON.stringify({ p:p }) }).catch(function(){}); }catch(e){} }
  /* one game, from the first look to the end. `count` says how many turns you have played */
  var g=null;
  function begin(game,level,count,gid,resumed){ var k='track_'+game; if(!gid) gid=((resumed||(g&&g.game===game&&!g.count()))&&get(L,k))||uuid(); if(g&&g.gid===gid&&!resumed){ g.count=count; return; } put(L,k,gid); g={ game:game, level:level, gid:gid, count:count, sent:resumed?count():0, t:Date.now() }; if(!resumed) send('open'); }
  function send(detail){ if(!g) return; var n=0; try{ n=g.count()|0; }catch(e){} g.sent=n; ev('game',{ game:g.game, level:g.level, gid:g.gid, n:n, secs:Math.round((Date.now()-g.t)/1000), detail:detail }); }
  function end(detail){ send(detail); g=null; }
  setInterval(function(){ if(!g) return; var n=0; try{ n=g.count()|0; }catch(e){} if((g.sent<1&&n>=1)||Math.floor(n/10)>Math.floor(g.sent/10)) send('play'); },3000);
  var waiting=null;
  function wait(kind){ waiting={ kind:kind, t:Date.now() }; ev(kind,{ detail:'start' }); }
  function waited(detail){ if(!waiting) return; ev(waiting.kind,{ detail:detail, secs:Math.round((Date.now()-waiting.t)/1000) }); if(detail!=='away') waiting=null; }
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState!=='hidden') return; var n=0; if(g){ try{ n=g.count()|0; }catch(e){} if(n!==g.sent||!g.left){ g.left=true; send('leave'); } } waited('away'); });
  window.TR={ ev:ev, game:begin, end:end, wait:wait, waited:waited };
  ev('page');
})();
