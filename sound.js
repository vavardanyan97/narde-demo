/* Sounds of the board: dice on wood, a checker put down, a checker hit, one taken off, a
   finished game. They are made here from short bursts of noise and a few low wooden tones,
   so there is nothing to download. On unless the player turns them off (the ⋯ menu or
   Profile). A browser stays silent until the first tap on the page; so do we. */
(function(){
  'use strict';
  var NB=window.NB; if(!NB) return;
  var AC=window.AudioContext||window.webkitAudioContext, cx=null, out=null, noise=null, lastPut=0;
  function on(){ try{ return localStorage.getItem('sound')!=='0'; }catch(e){ return true; } }
  function build(c){ var o=c.createGain(); o.gain.value=1.15; var k=c.createDynamicsCompressor(); o.connect(k); k.connect(c.destination);
    var b=c.createBuffer(1,Math.round(c.sampleRate*.4),c.sampleRate), d=b.getChannelData(0); for(var i=0;i<d.length;i++) d[i]=Math.random()*2-1; return {c:c,out:o,noise:b}; }
  function ready(){ if(!AC||!on()) return null; if(!cx){ try{ var s=build(new AC()); cx=s.c; out=s.out; noise=s.noise; }catch(e){ AC=null; return null; } }
    if(cx.state==='suspended'){ cx.resume().catch(function(){}); return null; } return cx.state==='running'?{c:cx,out:out,noise:noise}:null; }
  function wake(){ if(on()&&AC) ready(); }
  ['pointerdown','keydown','touchend'].forEach(function(e){ document.addEventListener(e,wake,{passive:true}); });
  /* one knock: a click of noise through a filter, and the wood answering with two tones */
  function knock(s,t,v,f,len,bright){ var c=s.c, n=c.createBufferSource(), fl=c.createBiquadFilter(), g=c.createGain(); n.buffer=s.noise; fl.type='bandpass'; fl.frequency.value=bright; fl.Q.value=.9;
    g.gain.setValueAtTime(v*.8,t); g.gain.exponentialRampToValueAtTime(.0008,t+.028); n.connect(fl); fl.connect(g); g.connect(s.out); n.start(t,Math.random()*.3,.05);
    [[f,1],[f*2.32,.42]].forEach(function(m){ var o=c.createOscillator(), a=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(m[0]*1.12,t); o.frequency.exponentialRampToValueAtTime(m[0],t+.02);
      a.gain.setValueAtTime(.0001,t); a.gain.exponentialRampToValueAtTime(v*m[1]*.7,t+.003); a.gain.exponentialRampToValueAtTime(.0006,t+len/(m[1]<1?1.8:1)); o.connect(a); a.connect(s.out); o.start(t); o.stop(t+len+.03); }); }
  function note(s,t,f,v,len){ var c=s.c, o=c.createOscillator(), a=c.createGain(); o.type='triangle'; o.frequency.value=f; a.gain.setValueAtTime(.0001,t); a.gain.exponentialRampToValueAtTime(v,t+.012); a.gain.exponentialRampToValueAtTime(.0006,t+len); o.connect(a); a.connect(s.out); o.start(t); o.stop(t+len+.03); }
  function r(a,b){ return a+Math.random()*(b-a); }
  var PLAY={
    put:function(s,t){ knock(s,t,.55,r(300,350),.09,r(1500,1900)); },
    hit:function(s,t){ knock(s,t,.85,r(230,260),.13,2400); knock(s,t+.055,.4,r(420,470),.07,2800); },
    off:function(s,t){ knock(s,t,.4,r(520,580),.07,2600); knock(s,t+.05,.25,r(620,680),.05,3000); },
    /* two dice over a wooden board: quick knocks that get slower and softer until they lie still */
    dice:function(s,t,ms){ var T=(ms||600)/1000, n=9; for(var i=0;i<n;i++){ var x=i/(n-1); knock(s,t+.03+T*.92*Math.pow(x,1.35)+r(0,.012),.5*(1-.6*x),r(640,900),.045,r(2600,3900)); } },
    win:function(s,t){ [523,659,784,1047].forEach(function(f,i){ note(s,t+i*.11,f,.2,i===3?.55:.26); }); },
    lose:function(s,t){ [392,330,262].forEach(function(f,i){ note(s,t+i*.16,f,.14,.34); }); } };
  function play(k,a){ var s=ready(); if(!s||document.visibilityState==='hidden') return; var now=s.c.currentTime;
    if(k==='put'){ if(now-lastPut<.035) return; lastPut=now; } PLAY[k](s,now+.004,a); }
  NB.sound={ play:play, on:on, kinds:Object.keys(PLAY), set:function(v){ try{ localStorage.setItem('sound',v?'1':'0'); }catch(e){} if(v){ ready(); setTimeout(function(){ play('put'); },60); } },
    /* the same sound into a buffer, for the tests: resolves with the samples */
    render:function(k,sec){ var O=window.OfflineAudioContext||window.webkitOfflineAudioContext, c=new O(1,Math.round(44100*sec),44100), s=build(c); PLAY[k](s,.004); return c.startRendering().then(function(b){ return b.getChannelData(0); }); } };
})();
