(()=>{
  // Navigation convenience only; never changes the server's pending review or licensing authority.
  // localStorage shares the dismissal across tabs; a new JWT session ID never matches.
  const key='dv.registration-review.session.v1';
  function identity(session){
    try{
      const part=String(session?.access_token||'').split('.')[1];
      const user=String(session?.user?.id||'');
      if(!part||!user)return '';
      const normalized=part.replace(/-/g,'+').replace(/_/g,'/');
      const claims=JSON.parse(window.atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,'=')));
      return claims.sub===user&&typeof claims.session_id==='string'&&claims.session_id
        ?JSON.stringify([user,claims.session_id]):'';
    }catch(_){return ''}
  }
  function isDeferred(session){
    const id=identity(session);
    try{return Boolean(id&&window.localStorage.getItem(key)===id)}catch(_){return false}
  }
  function defer(session){
    const id=identity(session);
    if(!id)return false;
    try{window.localStorage.setItem(key,id);return isDeferred(session)}catch(_){return false}
  }
  function clear(session){
    try{if(!session||isDeferred(session))window.localStorage.removeItem(key)}catch(_){}
  }
  function destination(raw,fallback='/family/'){
    try{
      const url=new URL(raw||fallback,window.location.origin);
      if(url.origin!==window.location.origin||!['/log/','/family/'].includes(url.pathname))return fallback;
      // Never carry the old, URL-only deferral or nested auth redirects forward.
      for(const param of ['registration_review_later','continue_practice','return','code','email','access_token','refresh_token'])url.searchParams.delete(param);
      return url.pathname+url.search;
    }catch(_){return fallback}
  }
  window.DVRegistrationReviewSession=Object.freeze({identity,isDeferred,defer,clear,destination});
})();
