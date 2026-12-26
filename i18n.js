/* Languages. The pages are written in English; this file puts the other languages over
   them, so a page never needs to know which one is on.
   - Which language: the player's own pick, else the region. The region comes from the
     device's time zone (nothing is looked up or sent). Where people use more than one
     language, the phone's language chooses among that region's languages.
   - How: every text node and label is looked up in i18n/<code>.js as it is put on the page
     (before it is painted). {0} {1} stand for numbers or moves, {s} for any text, which is
     itself translated when known. Text joined with " · " or made of several sentences is
     looked up piece by piece. Anything unknown stays English.
   - data-raw on an element: what a person typed (names, codes), never translated. */
(function(){
  'use strict';
  var V='1', NAMES={ en:'English', hy:'Հայերեն', ru:'Русский', ka:'ქართული', az:'Azərbaycanca', uk:'Українська', kk:'Қазақша', uz:'Oʻzbekcha', tr:'Türkçe', fa:'فارسی', el:'Ελληνικά', ar:'العربية' };
  var RTL={ fa:1, ar:1 };
  /* time zone -> the languages of that region, the default first */
  var Z={ 'Asia/Yerevan':'hy ru', 'Asia/Tbilisi':'ka ru', 'Asia/Baku':'az ru',
    'Europe/Kiev':'uk ru', 'Europe/Kyiv':'uk ru', 'Europe/Uzhgorod':'uk ru', 'Europe/Zaporozhye':'uk ru',
    'Asia/Almaty':'kk ru', 'Asia/Qyzylorda':'kk ru', 'Asia/Qostanay':'kk ru', 'Asia/Aqtobe':'kk ru', 'Asia/Aqtau':'kk ru', 'Asia/Atyrau':'kk ru', 'Asia/Oral':'kk ru',
    'Asia/Tashkent':'uz ru', 'Asia/Samarkand':'uz ru',
    'Europe/Minsk':'ru', 'Asia/Bishkek':'ru uz', 'Asia/Dushanbe':'ru fa uz', 'Asia/Ashgabat':'ru', 'Europe/Chisinau':'ru', 'Europe/Tiraspol':'ru',
    'Europe/Istanbul':'tr', 'Asia/Istanbul':'tr', 'Turkey':'tr', 'Asia/Tehran':'fa', 'Iran':'fa', 'Asia/Kabul':'fa', 'Europe/Athens':'el', 'Asia/Nicosia':'el tr', 'Europe/Nicosia':'el tr', 'Asia/Famagusta':'tr el',
    'Asia/Beirut':'ar', 'Asia/Damascus':'ar', 'Asia/Amman':'ar', 'Asia/Baghdad':'ar', 'Asia/Riyadh':'ar', 'Asia/Kuwait':'ar', 'Asia/Qatar':'ar', 'Asia/Bahrain':'ar', 'Asia/Dubai':'ar en', 'Asia/Muscat':'ar', 'Asia/Aden':'ar',
    'Asia/Gaza':'ar', 'Asia/Hebron':'ar', 'Africa/Cairo':'ar', 'Africa/Tripoli':'ar', 'Africa/Tunis':'ar', 'Africa/Algiers':'ar', 'Africa/Casablanca':'ar', 'Africa/Khartoum':'ar' };
  'Moscow Kaliningrad Samara Volgograd Saratov Astrakhan Ulyanovsk Kirov Simferopol'.split(' ').forEach(function(c){ Z['Europe/'+c]=c==='Simferopol'?'ru uk':'ru'; });
  'Yekaterinburg Omsk Novosibirsk Barnaul Tomsk Novokuznetsk Krasnoyarsk Irkutsk Chita Yakutsk Khandyga Vladivostok Ust-Nera Magadan Sakhalin Srednekolymsk Kamchatka Anadyr'.split(' ').forEach(function(c){ Z['Asia/'+c]='ru'; });
  function known(c){ return Object.prototype.hasOwnProperty.call(NAMES,c); }
  /* pure, so the tests can check every region */
  function choose(saved,zone,langs){ if(saved&&known(saved)) return saved;
    var phone=(langs||[]).map(function(l){ return String(l).toLowerCase().split('-')[0]; }), here=Z[zone]?Z[zone].split(' '):null;
    if(here){ for(var i=0;i<phone.length;i++) if(phone[i]!=='en'&&here.indexOf(phone[i])>=0) return phone[i]; return here[0]; }
    return known(phone[0])?phone[0]:'en'; }
  var saved=null, zone=''; try{ saved=localStorage.getItem('lang'); }catch(e){}
  try{ zone=Intl.DateTimeFormat().resolvedOptions().timeZone||''; }catch(e){}
  var LANG=choose(saved,zone,navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||'en']);
  var H=document.documentElement; H.lang=LANG; if(RTL[LANG]) H.dir='rtl';

  var EXACT=null, PAT=[], MISS={};
  function esc(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
  function norm(s){ return s.replace(/[’‘]/g,"'"); }
  /* in right-to-left text a roll or a score (5-2, 24/18) must keep its order */
  function ltr(v){ return RTL[LANG]&&/\d.*\D.*\d/.test(v)?'\u2066'+v+'\u2069':v; }
  function dict(o){ EXACT={}; PAT=[]; var d={}; Object.keys(o).forEach(function(k){ d[k]=RTL[LANG]?o[k].replace(/\d+(?:[-\/]\d+)+/g,ltr):o[k]; }); Object.keys(d).forEach(function(k){ if(!d[k]) return; var n=norm(k);
      if(!/\{(\d|s)\}/.test(n)) { EXACT[n]=d[k]; return; }
      var ord=[], re='^'+n.split(/(\{(?:\d|s)\})/).map(function(p){ var m=/^\{(\d|s)\}$/.exec(p); if(!m) return esc(p); ord.push(m[1]); return m[1]==='s'?'(.+)':'([\\d:.,+\\-−–—/%]+)'; }).join('')+'$';
      PAT.push({re:new RegExp(re), ord:ord, to:d[k], len:n.length}); });
    PAT.sort(function(a,b){ return b.len-a.len; }); }
  function one(s){ var n=norm(s); if(Object.prototype.hasOwnProperty.call(EXACT,n)) return EXACT[n];
    for(var i=0;i<PAT.length;i++){ var p=PAT[i], m=p.re.exec(n); if(!m) continue;
      return p.to.replace(/\{(\d|s)\}/g,function(_,k){ var v=m[p.ord.indexOf(k)+1]; if(v===undefined) return ''; return k==='s'?(tr(v)||v):ltr(v); }); }
    return null; }
  /* the translation of a whole text, or null when some part of it is unknown */
  function tr(s){ if(!EXACT) return null; var r=one(s); if(r!==null) return r;
    if(s.indexOf('·')>=0){ var ok=false, out=s.split(/(\s*·\s*)/).map(function(p,i){ if(i%2||!p) return p; var q=tr(p); if(q===null) return p; ok=true; return q; }); return ok?out.join(''):null; }
    var num=/^(\d+\. )(.+)$/.exec(s); if(num){ r=tr(num[2]); return r===null?null:num[1]+r; }
    var sen=s.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?]+[^\s]*|$)+\s*/g); if(sen&&sen.length>1&&sen.join('')===s){ var all=true, o=sen.map(function(p){ var t=p.trim(), q=one(t); if(q===null){ all=false; return p; } return q; }); if(all) return o.join(' '); }
    return null; }
  function text(s){ if(!EXACT||!s) return s; var m=/^(\s*)([\s\S]*?)(\s*)$/.exec(s), t=m[2].replace(/\s+/g,' '); if(!/[A-Za-z]/.test(t)) return s; var r=tr(t);
    if(r===null){ if(t.length>1) MISS[t]=1; return s; } return m[1]+r+m[3]; }
  var ATTR=['placeholder','aria-label','title'], SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,OPTION:1};
  function raw(el){ return !!(el&&el.closest&&el.closest('[data-raw]')); }
  var DONE=typeof WeakMap==='function'?new WeakMap():null;   // text node -> what we wrote, so our own change isn't looked up again
  function node(n){ if(!n.parentNode||SKIP[n.parentNode.nodeName]||raw(n.parentNode)) return; var v=n.nodeValue; if(!v||(DONE&&DONE.get(n)===v)) return; var r=text(v); if(r!==v){ if(DONE) DONE.set(n,r); n.nodeValue=r; } }
  function attrs(el){ for(var i=0;i<ATTR.length;i++){ var v=el.getAttribute(ATTR[i]); if(v&&el['_t'+i]!==v){ var r=text(v); el['_t'+i]=r; if(r!==v) el.setAttribute(ATTR[i],r); } } }
  function walk(n){ if(n.nodeType===3) return node(n); if(n.nodeType!==1||SKIP[n.nodeName]||n.hasAttribute('data-raw')) return;
    var c=n.classList; if(c&&(c.contains('chk')||c.contains('die')||c.contains('marker')||c.contains('slab'))) return;
    attrs(n); for(var k=n.firstChild;k;k=k.nextSibling) walk(k); }
  var on=false;
  function start(){ if(on||!EXACT) return; on=true; walk(H);
    new MutationObserver(function(L){ for(var i=0;i<L.length;i++){ var m=L[i]; if(m.type==='characterData') node(m.target); else if(m.type==='attributes'){ if(!raw(m.target)) attrs(m.target); } else { if(raw(m.target)||SKIP[m.target.nodeName]) continue; for(var j=0;j<m.addedNodes.length;j++) walk(m.addedNodes[j]); } } })
      .observe(H,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTR}); }
  window.L10N={ lang:LANG, names:NAMES, rtl:!!RTL[LANG], choose:choose, t:function(s){ var r=EXACT?tr(s):null; return r===null?s:r; }, missing:function(){ return Object.keys(MISS); },
    add:function(code,d){ if(code!==LANG) return; dict(d); start(); },
    set:function(code){ if(!known(code)) return; try{ localStorage.setItem('lang',code); }catch(e){} location.reload(); },
    /* the language button: a globe and the language's own name, with the phone's own list behind it */
    picker:function(cls){ var w=document.createElement('label'); w.className='langpick '+(cls||''); w.setAttribute('data-raw','');
      w.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9S14.6 18.4 12 21c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg><span></span><select aria-label="Language"></select>';
      w.querySelector('span').textContent=NAMES[LANG]; var s=w.querySelector('select');
      Object.keys(NAMES).forEach(function(c){ var o=document.createElement('option'); o.value=c; o.textContent=NAMES[c]; o.lang=c; if(c===LANG) o.selected=true; s.appendChild(o); });
      s.addEventListener('change',function(){ window.L10N.set(s.value); }); return w; } };
  if(LANG!=='en') document.write('<script src="i18n/'+LANG+'.js?v='+V+'"><\/script>');
})();
