(function(){
  if(!('serviceWorker' in navigator))return;
  if(typeof window.__SAIDI_MATCH_BUSY==='undefined')window.__SAIDI_MATCH_BUSY=false;
  window.__saidiUpdateHook=true;

  /* AM329: الهوك مبقاش بيعمل reload خالص. بيسأل بس، ولو فيه تحديث مستني
     وهو مش في ماتش، يبعت إشعار للصفحة (الشريط بيعرضه واللاعب هو اللي يقرر). */
  var H = window.__SAIDI_UPDATE_HOOK = window.__SAIDI_UPDATE_HOOK || {v:2, waiting:false, notices:0, blockedInMatch:0, last:null};
  var pending = false, notifying = false;

  function busy(){
    try{
      if(window.__SAIDI_MATCH_BUSY===true||window.__SAIDI_PANEL_OPEN===true) return true;
      if(window.__smMatch && !window.__smMatch.finished) return true;
      if(window.__saidiMatchStopped===1) return true;
      if(document.querySelector('.sa-live-layer')) return true;
      if(document.querySelector('[data-full="1"]')) return true;
      if(document.querySelector('.sa-ctl-strip')) return true;
      if(document.body && document.body.classList && document.body.classList.contains('saidi-in-match')) return true;
    }catch(e){}
    return false;
  }

  function notify(){
    if(notifying) return;
    notifying = true;
    try{
      var ev = new MessageEvent('message', {data:{type:'SAIDI_SW_UPDATED', fromHook:true}});
      navigator.serviceWorker.dispatchEvent(ev);
      H.notices++; H.last = {at:Date.now()};
    }catch(e){}
    setTimeout(function(){ notifying = false; }, 5000);
  }

  function check(){
    if(busy()){ H.blockedInMatch++; return; }
    try{
      navigator.serviceWorker.getRegistration().then(function(r){
        if(!r || !r.waiting){ H.waiting = false; return; }
        H.waiting = true;
        notify();
      }).catch(function(){});
    }catch(e){}
  }

  navigator.serviceWorker.addEventListener('message',function(e){
    if(e.data && e.data.type==='SAIDI_SW_UPDATED'){ pending = true; check(); }
  });
  document.addEventListener('visibilitychange', check);
  window.addEventListener('saidi:idle', check);
  window.addEventListener('load', function(){ setTimeout(check, 3000); });
  setInterval(check, 20000);

  window.__saidiUpdatePending=function(){return pending;};
})();
