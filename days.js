/* Days in a row: a day counts once you finish a game or the daily position. One missed day in any
   seven is forgiven, so a busy evening doesn't wipe out a month. Kept on this device; for a signed-in
   player the days are also kept with the account, so a new phone has them too. */
(function(){
  'use strict';
  var K='play_days', DAY=86400000;
  function p2(n){ return (n<10?'0':'')+n; }
  function iso(d){ return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()); }
  function num(s){ var a=s.split('-'); return Math.round(Date.UTC(+a[0],a[1]-1,+a[2])/DAY); }
  function list(){ try{ var a=JSON.parse(localStorage.getItem(K)||'[]'); return Array.isArray(a)?a.filter(function(s){ return /^\d{4}-\d\d-\d\d$/.test(s); }):[]; }catch(e){ return []; } }
  function save(a){ var u={}; a.forEach(function(s){ u[s]=1; }); try{ localStorage.setItem(K,JSON.stringify(Object.keys(u).sort().slice(-400))); }catch(e){} }
  /* active days in the run that ends on day `end` */
  function run(has,end){ var n=0, miss=-99; for(var i=0;i<4000;i++){ if(has[end-i]) n++; else { if(i-miss<7) break; miss=i; } } return n; }
  function state(){ var a=list(), has={}, t=num(iso(new Date())), best=0; a.forEach(function(s){ has[num(s)]=1; });
    a.forEach(function(s){ best=Math.max(best,run(has,num(s))); }); var today=!!has[t], n=run(has,today?t:t-1), week=[]; if(!has[t]&&!has[t-1]&&!has[t-2]) n=0;
    for(var i=6;i>=0;i--) week.push({ on:!!has[t-i], day:new Date((t-i)*DAY) }); return { n:n, best:best, today:today, week:week, any:a.length>0 }; }
  /* today counts; true the first time today */
  function mark(){ var a=list(), d=iso(new Date()); if(a.indexOf(d)>=0) return false; a.push(d); save(a); return true; }
  /* on a result: the first finished game of the day shows the run */
  function onResult(box){ var old=document.getElementById('dayChip'); if(old) old.remove(); if(!mark()||!box) return; var c=document.createElement('p'); c.id='dayChip'; c.innerHTML=flame()+'<span></span>'; c.lastChild.textContent='Days in a row: '+state().n; box.parentNode.insertBefore(c,box); }
  function flame(){ return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#e9a13b" d="M12.6 2.2c.5 3.4-1 5.2-2.7 7C8.200 11 6 12.9 6 16a6 6 0 0 0 12 0c0-2.600-1.200-4.300-2-5.500-.4 1.300-1 2-2 2.500.6-3.600-.2-8-1.400-10.800z"/><path fill="#ffd98a" d="M12 21a3 3 0 0 1-3-3c0-1.800 1.500-2.600 2.600-4.300 1.500 1 3.400 2.500 3.400 4.300a3 3 0 0 1-3 3z"/></svg>'; }
  /* the account's days and this device's days, put together */
  function sync(sb){ if(!sb) return Promise.resolve(false); var mine=list(); return Promise.resolve(sb.rpc('sync_days',{ p_days:mine.slice(-60) })).then(function(r){ if(!r||r.error||!Array.isArray(r.data)) return false; var all=mine.concat(r.data); save(all); return list().length!==mine.length; }).catch(function(){ return false; }); }
  /* short weekday names; some browsers don't know these languages */
  var WD={ hy:'Կիր Երկ Երք Չրք Հնգ Ուր Շբթ', ka:'კვი ორშ სამ ოთხ ხუთ პარ შაბ', az:'B. B.e. Ç.a. Ç. C.a. C. Ş.', kk:'Жс Дс Сс Ср Бс Жм Сб', uz:'Yak Dush Sesh Chor Pay Jum Shan' };
  function weekday(d,lang){ return WD[lang]?WD[lang].split(' ')[d.getUTCDay()]:d.toLocaleDateString(lang,{ weekday:'short', timeZone:'UTC' }); }
  window.DAYS={ weekday:weekday, state:state, mark:mark, onResult:onResult, sync:sync, flame:flame, iso:iso, run:run };
})();
