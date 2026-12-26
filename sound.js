/* Sounds of the board: dice thrown on wood, a checker put down, a checker hit, one taken off, a
   finished game. They are real recordings (sounds/CREDITS.txt), a few takes of each so that no two
   moves in a row sound the same. On unless the player turns them off (the ⋯ menu or Profile).
   A browser stays silent until the first tap on the page; so do we. */
(function(){
  'use strict';
  var NB=window.NB; if(!NB) return;
  var AC=window.AudioContext||window.webkitAudioContext, cx=null, out=null, lastPut=0, V='1';
  var DIR=((document.currentScript&&document.currentScript.src)||'sound.js').replace(/sound\.js.*$/,'sounds/');
  /* takes of each sound; for a throw, the moment (ms) its last knock is heard */
  var TAKES={ put:['put1.wav','put2.wav','put3.wav','put4.wav'], hit:['hit1.wav','hit2.wav'], off:['off1.wav','off2.wav'], dice:['dice1.mp3','dice2.mp3','dice3.mp3','dice4.mp3'], rattle:['rattle.mp3'], win:['win.mp3'], lose:['lose.mp3'] };
  var LAST={ 'dice1.mp3':315, 'dice2.mp3':211, 'dice3.mp3':282, 'dice4.mp3':280 }, raw={}, buf={}, prev={};
  function on(){ try{ return localStorage.getItem('sound')!=='0'; }catch(e){ return true; } }
  function each(f){ Object.keys(TAKES).forEach(function(k){ TAKES[k].forEach(f); }); }
  function load(){ if(AC&&window.fetch) each(function(n){ if(!raw[n]) raw[n]=fetch(DIR+n+'?v='+V).then(function(r){ if(!r.ok) throw 0; return r.arrayBuffer(); }).catch(function(){ delete raw[n]; return null; }); }); }
  function decode(c,n){ if(buf[n]) return Promise.resolve(buf[n]); if(!raw[n]) return Promise.resolve(null);
    return raw[n].then(function(a){ return a&&new Promise(function(ok){ c.decodeAudioData(a.slice(0),function(b){ buf[n]=b; ok(b); },function(){ ok(null); }); }); }); }
  function build(c){ var o=c.createGain(); o.gain.value=.9; o.connect(c.destination); return {c:c,out:o}; }
  function ready(){ if(!AC||!on()) return null; if(!cx){ try{ var s=build(new AC()); cx=s.c; out=s.out; load(); each(function(n){ decode(cx,n); }); }catch(e){ AC=null; return null; } }
    if(cx.state!=='running'){ cx.resume().catch(function(){}); return null; } return {c:cx,out:out}; }
  function wake(){ if(on()&&AC) ready(); }
  ['pointerdown','keydown','touchend'].forEach(function(e){ document.addEventListener(e,wake,{passive:true}); });
  if(on()){ if(document.readyState==='complete') load(); else addEventListener('load',load); }
  function r(a,b){ return a+Math.random()*(b-a); }
  function pick(k){ var L=TAKES[k], i=Math.floor(Math.random()*L.length); if(L.length>1&&i===prev[k]) i=(i+1)%L.length; prev[k]=i; return L[i]; }
  function take(s,n,t,v,rate,len){ var b=buf[n]; if(!b) return; var q=s.c.createBufferSource(), g=s.c.createGain(); q.buffer=b; q.playbackRate.value=rate; g.gain.setValueAtTime(v,t);
    if(len){ g.gain.setValueAtTime(v,t+len*.6); g.gain.linearRampToValueAtTime(.0001,t+len); } q.connect(g); g.connect(s.out); q.start(t); if(len) q.stop(t+len+.01); }
  var PLAY={
    put:function(s,t){ take(s,pick('put'),t,r(.75,1),r(.95,1.06)); },
    hit:function(s,t){ take(s,pick('hit'),t,1,r(.97,1.04)); },
    off:function(s,t){ take(s,pick('off'),t,r(.85,1),r(.97,1.05)); },
    /* the dice rattle in the hand, then land on the wood and lie still as the picture does */
    dice:function(s,t,ms){ ms=ms||600; var n=pick('dice'), k=ms<450?1.2:r(.97,1.05), wait=Math.max(0,ms*.92-LAST[n]/k)/1000; if(wait>.08) take(s,'rattle.mp3',t,.9,1,Math.min(.32,wait+.03)); take(s,n,t+wait,1,k); },
    win:function(s,t){ take(s,'win.mp3',t,1,1); }, lose:function(s,t){ take(s,'lose.mp3',t,1,1); } };
  function play(k,a){ var s=ready(); if(!s||document.visibilityState==='hidden') return; var now=s.c.currentTime;
    if(k==='put'){ if(now-lastPut<.035) return; lastPut=now; } PLAY[k](s,now+.004,a); }
  NB.sound={ play:play, on:on, kinds:Object.keys(PLAY), set:function(v){ try{ localStorage.setItem('sound',v?'1':'0'); }catch(e){} if(v){ ready(); setTimeout(function(){ play('put'); },250); } },
    /* the same sound into a buffer, for the tests: resolves with the samples */
    render:function(k,sec,a){ var O=window.OfflineAudioContext||window.webkitOfflineAudioContext, c=new O(1,Math.round(44100*sec),44100), s=build(c), all=[]; load(); each(function(n){ all.push(decode(c,n)); });
      return Promise.all(all).then(function(){ PLAY[k](s,.004,a); return c.startRendering(); }).then(function(b){ return b.getChannelData(0); }); } };
})();
