/* A friend who asks for another game is heard after you left the result screen: a card on Home,
   Play and Profile, for as long as the request is fresh. Also tells whoever asked, and then went
   Home, that the new game has started. Looks only when a friend game ended in the last minutes. */
(function(){
  'use strict';
  var FRESH=5*60000, WATCH=12*60000;
  window.AGAIN=function(sb){ if(!sb) return; var uid=null, known=null, ch=null, box=null, shown='', off={}, until=0;
    try{ off=JSON.parse(sessionStorage.getItem('again_off')||'{}'); }catch(e){}
    function hide(){ if(box){ box.remove(); box=null; } shown=''; }
    function card(key,name,text,href){ if(shown===key) return; hide(); if(off[key]) return; shown=key;
      box=document.createElement('div'); box.className='againcard'; box.setAttribute('role','status');
      box.innerHTML='<div class="t"><b data-raw></b><span></span></div><a class="go"></a><button type="button" class="x" aria-label="Close">×</button>';
      var b=box.querySelector('b'); if(name) b.textContent=name; else b.remove();
      box.querySelector('span').textContent=text; var a=box.querySelector('a'); a.textContent='Play'; a.href=href;
      box.querySelector('.x').addEventListener('click',function(){ off[key]=1; try{ sessionStorage.setItem('again_off',JSON.stringify(off)); }catch(e){} hide(); });
      document.body.appendChild(box); }
    async function look(){ if(!uid) return; var now=Date.now();
      try{ var r=await sb.from('matches').select('id,status,white_id,black_id,rematch_by,next_match,updated_at').eq('is_rated',false).in('status',['active','finished','aborted'])
          .gt('updated_at',new Date(now-WATCH).toISOString()).or('white_id.eq.'+uid+',black_id.eq.'+uid).order('updated_at',{ascending:false}).limit(5);
        if(r.error) return; var rows=r.data||[], live=rows.filter(function(m){ return m.status==='active'; });
        if(!known){ known={}; live.forEach(function(m){ known[m.id]=1; }); }   // a game already going has its own card on Home
        if(live.length){ if(known[live[0].id]) hide(); else card('g'+live[0].id,'','Your friend joined','online.html'); }
        else { var ask=rows.filter(function(m){ return m.status!=='active'&&m.rematch_by&&m.rematch_by!==uid&&!m.next_match&&now-Date.parse(m.updated_at)<FRESH; })[0];
          if(!ask) hide(); else { var name=''; if(shown!=='a'+ask.id){ try{ var p=await sb.from('profiles').select('username').eq('id',ask.rematch_by).single(); name=(p.data&&p.data.username)||''; }catch(e){} }
            card('a'+ask.id,name,'Your friend wants to play again','online.html?again='+ask.id); } }
        if(rows.length) watch(); }catch(e){} }
    function watch(){ until=Date.now()+WATCH; if(ch) return;
      ch=sb.channel('again-'+uid); ['white_id','black_id'].forEach(function(c){ ch.on('postgres_changes',{event:'*',schema:'public',table:'matches',filter:c+'=eq.'+uid},look); });
      ch.subscribe(function(s){ if(s==='SUBSCRIBED') look(); });
      var t=setInterval(function(){ if(Date.now()>until){ clearInterval(t); sb.removeChannel(ch); ch=null; hide(); } else if(document.visibilityState==='visible'&&(shown||ch.state!=='joined')) look(); },20000); }
    sb.auth.getSession().then(function(r){ var s=r.data&&r.data.session; if(!s) return; uid=s.user.id; try{ sb.realtime.setAuth(s.access_token); }catch(e){} look(); }).catch(function(){});
    document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible') look(); });
    window.addEventListener('pageshow',function(e){ if(e.persisted) look(); });
  };
  var st=document.createElement('style'); st.textContent='.againcard{position:fixed;z-index:60;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translateX(-50%);width:min(440px,calc(100vw - 24px));box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:12px 8px 12px 14px;border-radius:18px;background:#1c3a2c;border:1px solid #46ac79;color:#f3f4f1;box-shadow:0 12px 34px rgba(0,0,0,.55);animation:againin .3s ease-out}'
    +'.againcard .t{flex:1;min-width:0;display:flex;flex-direction:column;font-size:14px;line-height:1.35}.againcard b{font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    +'.againcard .go{height:44px;padding:0 18px;border-radius:12px;background:#46ac79;color:#0e1411;font-weight:800;font-size:15px;display:flex;align-items:center;text-decoration:none;flex:none}'
    +'.againcard .x{width:40px;height:44px;border:0;background:none;color:#c9d3cc;font-size:22px;line-height:1;cursor:pointer;flex:none}@keyframes againin{from{opacity:0;transform:translate(-50%,-14px)}}@media (prefers-reduced-motion:reduce){.againcard{animation:none}}';
  document.head.appendChild(st);
})();
