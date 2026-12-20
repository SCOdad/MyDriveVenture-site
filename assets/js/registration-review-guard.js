(()=>{
  // BKLG-0287: required licensing registration review on authenticated entry.
  // Only the backend decides if a review is pending; local state never clears it.
  if(location.pathname.startsWith('/registration-review/'))return;
  const cfg=window.DV_APP_CONFIG||{};
  if(!window.supabase||!cfg.supabaseUrl||!cfg.publishableKey)return;
  const client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,
    {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const deferral=window.DVRegistrationReviewSession;
  let checkGeneration=0,checkingIdentity=null,redirected=false;
  const root=document.documentElement;
  const notice=document.getElementById('registration-review-reminder');
  const release=()=>root.removeAttribute('data-registration-review-check');
  function reminder(count){if(!notice)return;notice.hidden=!count;const label=notice.querySelector('[data-review-count]');if(label)label.textContent=String(count)+' driver'+(count===1?'':'s')+' awaiting registration review';}
  // Only the authenticated entry check is allowed to conceal the application.
  const timeout=window.dvRegistrationEntryWatchdog??setTimeout(release,15000);
  const clearWatchdog=()=>{clearTimeout(timeout);if(window.dvRegistrationEntryWatchdog!=null)clearTimeout(window.dvRegistrationEntryWatchdog);};
  async function check(session){
    if(redirected)return;
    if(!session?.access_token){++checkGeneration;checkingIdentity=null;reminder(0);clearWatchdog();release();return}
    const identity=deferral?.identity(session)||session.access_token;
    if(checkingIdentity===identity)return;
    checkingIdentity=identity;
    const generation=++checkGeneration;
    let redirecting=false;
    try{
      const response=await fetch(cfg.supabaseUrl+'/functions/v1/profile-api',{
        method:'POST',
        headers:{apikey:cfg.publishableKey,
          authorization:'Bearer '+session.access_token,
          'content-type':'application/json'},
        body:JSON.stringify({action:'registration_reviews'})
      });
      if(generation!==checkGeneration||!response.ok)return; // Basic state-neutral logging remains available on outage.
      const body=await response.json();
      if(generation!==checkGeneration)return;
      const pending=body?.pending_reviews;
      if(!Array.isArray(pending))return;
      if(!pending.length){deferral?.clear(session);reminder(0);return}
      const first=pending[0];
      // A deliberate deferral lasts for this authenticated browser session, not one URL.
      // Re-read server authority on each entry; driver-only access remains practice-only.
      const canComplete=pending.some(r=>r.can_complete===true);
      const practiceRoute=location.pathname==='/log/';
      const familyRoute=location.pathname==='/family/';
      if(deferral?.isDeferred(session)&&(practiceRoute||(canComplete&&familyRoute))){reminder(pending.length);return;}
      if(!/^[0-9a-f-]{36}$/i.test(String(first.review_id||'')))return;
      const current=location.pathname+location.search;
      const target='/registration-review/?return='+encodeURIComponent(current);
      root.setAttribute('data-registration-review-check','');
      redirecting=true;redirected=true;
      clearWatchdog();
      location.replace(target);
    }catch(error){
      redirecting=false;redirected=false;
      console.warn('Licensing registration check unavailable',error);
    }finally{if(generation===checkGeneration){checkingIdentity=null;if(!redirecting){clearWatchdog();release();}}}
  }
  void client.auth.getSession().then(({data})=>check(data?.session)).catch(release);
  client.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){++checkGeneration;checkingIdentity=null;redirected=false;deferral?.clear();reminder(0);clearWatchdog();release();return}
    if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')void check(session);
  });
})();