(()=>{
  // BKLG-0287: required licensing registration review on authenticated entry.
  // Only the backend decides if a review is pending; local state never clears it.
  if(location.pathname.startsWith('/registration-review/'))return;
  const cfg=window.DV_APP_CONFIG||{};
  if(!window.supabase||!cfg.supabaseUrl||!cfg.publishableKey)return;
  const client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,
    {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  let checking=false;
  const root=document.documentElement;
  const notice=document.getElementById('registration-review-reminder');
  const release=()=>root.removeAttribute('data-registration-review-check');
  function reminder(count){if(!notice)return;notice.hidden=!count;const label=notice.querySelector('[data-review-count]');if(label)label.textContent=String(count)+' driver'+(count===1?'':'s')+' awaiting registration review';}
  // Only the authenticated entry check is allowed to conceal the application.
  const timeout=window.dvRegistrationEntryWatchdog??setTimeout(release,15000);
  const clearWatchdog=()=>{clearTimeout(timeout);if(window.dvRegistrationEntryWatchdog!=null)clearTimeout(window.dvRegistrationEntryWatchdog);};
  async function check(session){
    if(checking)return;
    if(!session?.access_token){reminder(0);clearWatchdog();release();return}
    checking=true;
    let redirecting=false;
    try{
      const response=await fetch(cfg.supabaseUrl+'/functions/v1/profile-api',{
        method:'POST',
        headers:{apikey:cfg.publishableKey,
          authorization:'Bearer '+session.access_token,
          'content-type':'application/json'},
        body:JSON.stringify({action:'registration_reviews'})
      });
      if(!response.ok)return; // Basic state-neutral logging remains available on outage.
      const body=await response.json();
      const pending=body?.pending_reviews;
      if(!Array.isArray(pending)||pending.length===0){reminder(0);return}
      const first=pending[0];
      const params=new URLSearchParams(location.search);
      // Deferring navigation does not complete any review or change licensing authority.
      if(pending.some(r=>r.can_complete===true)&&params.get('registration_review_later')==='1'&&(location.pathname.startsWith('/log/')||location.pathname.startsWith('/family/'))){reminder(pending.length);return;}
      // Driver-only temporary practice entry is permitted; no licensing confirmation bypass.
      if(!pending.some(r=>r.can_complete===true) && location.pathname.startsWith('/log/')
        && new URLSearchParams(location.search).get('continue_practice')==='1')return;
      if(!/^[0-9a-f-]{36}$/i.test(String(first.review_id||'')))return;
      const current=location.pathname+location.search;
      const target='/registration-review/?return='+encodeURIComponent(current);
      root.setAttribute('data-registration-review-check','');
      redirecting=true;
      clearWatchdog();
      location.replace(target);
    }catch(error){
      redirecting=false;
      console.warn('Licensing registration check unavailable',error);
    }finally{checking=false;if(!redirecting){clearWatchdog();release();}}
  }
  void client.auth.getSession().then(({data})=>check(data?.session)).catch(release);
  client.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')void check(session);
  });
})();