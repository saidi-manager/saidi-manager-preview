(function(){
  if(!('serviceWorker' in navigator))return;
  if(typeof window.__SAIDI_MATCH_BUSY==='undefined')window.__SAIDI_MATCH_BUSY=false;
  window.__saidiUpdateHook=true;
  var pending=false,reloading=false;
  function busy(){return window.__SAIDI_MATCH_BUSY===true||window.__SAIDI_PANEL_OPEN===true;}
  function tryReload(){
    if(!pending||reloading)return;
    if(document.visibilityState!=='visible')return;
    if(busy())return;
    reloading=true;pending=false;
    try{navigator.serviceWorker.controller&&navigator.serviceWorker.controller.postMessage({type:'SAIDI_RELOAD_NOW'});}catch(e){}
    location.reload();
  }
  navigator.serviceWorker.addEventListener('message',function(e){
    if(e.data&&e.data.type==='SAIDI_SW_UPDATED'){pending=true;tryReload();}
  });
  document.addEventListener('visibilitychange',tryReload);
  window.addEventListener('saidi:idle',tryReload);
  window.__saidiUpdatePending=function(){return pending;};
})();
