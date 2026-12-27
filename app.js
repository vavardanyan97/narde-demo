/* Loaded first on every page.
   account(session): the session of a player with an account, or null. A guest who plays a friend
   has a session too (Supabase anonymous sign-in), but no name, rating or history to show.
   Errors: something that breaks on a player's screen is reported (what broke and on which page,
   never who), so we hear about it. The owner sees the list on stats.html. */
(function(){
  'use strict';
  window.account=function(s){ return s&&s.user&&!s.user.is_anonymous?s:null; };
  var VERSION='2', URL_='https://seisnfpeyptawraxagvb.supabase.co/rest/v1/rpc/report_error', KEY='sb_publishable_WAmKFRa_cGn-Jl-5dHed5w_b_7ll990', seen={}, n=0;
  var page=(location.pathname.split('/').pop()||'index').replace(/\.html$/,'')||'index';
  function skip(){ try{ return navigator.webdriver&&localStorage.getItem('track_test')!=='1'; }catch(e){ return true; } }
  function clean(t){ return String(t==null?'':t).replace(/https?:\/\/[^\s)]*\/([^\/\s)?#]*)[^\s):]*/g,'$1').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'(email)').replace(/eyJ[\w.-]+/g,'(token)'); }
  function browser(){ var u=navigator.userAgent, m=/(CriOS|FxiOS|SamsungBrowser|YaBrowser|OPR|Edg|Firefox|Chrome|Version)\/(\d+)/.exec(u), o=/iPhone|iPad/.exec(u)||/Android \d+/.exec(u)||/Windows|Mac OS|Linux/.exec(u); return (m?m[1].replace('Version','Safari').replace('CriOS','Chrome')+' '+m[2]:'?')+' · '+(o?o[0]:'?'); }
  // a lost connection, a browser extension or a blocked cross-site script is not a fault of the site
  var NOT_OURS=/^Script error|ResizeObserver|Failed to fetch|Load failed|NetworkError|network error|Importing a module|AbortError|Transition was (aborted|skipped)|The operation was aborted|play\(\) request|extension/i;
  function report(message,place){ try{ message=clean(message).slice(0,300); place=clean(place).slice(0,120); if(!message||NOT_OURS.test(message)||/extension:/.test(place)||skip()) return; var k=message+place; if(seen[k]||n>=5) return; seen[k]=1; n++;
    fetch(URL_,{ method:'POST', keepalive:true, headers:{ 'content-type':'application/json', apikey:KEY }, body:JSON.stringify({ p:{ message:message, place:place, page:page, version:VERSION, browser:browser(), lang:document.documentElement.lang } }) }).catch(function(){}); }catch(e){} }
  function where(e,f,l){ var s=e&&e.stack&&String(e.stack).split('\n').filter(function(x){ return /\.(js|html)|:\d+:\d+/.test(x); })[0]; return s?s.trim().replace(/^at /,''):(f?f+':'+l:''); }
  window.addEventListener('error',function(e){ if(e.message){ if(/extension:/.test(e.filename||'')) return; report(e.message,where(e.error,e.filename,e.lineno)); }
    else if(e.target&&e.target.src&&e.target.tagName==='SCRIPT'&&e.target.src.indexOf(location.origin)===0&&navigator.onLine!==false) report('A file did not load',e.target.src); },true);
  window.addEventListener('unhandledrejection',function(e){ var r=e.reason; report(r&&r.message||r,where(r)); });
  window.reportError_=report;
})();
