(()=>{
  const cfg=window.DV_APP_CONFIG||{};
  const loading=document.getElementById('review-loading');
  const grownup=document.getElementById('review-grownup');
  const driver=document.getElementById('review-driver');
  const complete=document.getElementById('review-complete');
  const status=document.getElementById('review-status');
  const name=document.getElementById('review-driver-name');
  const form=document.getElementById('review-form');
  const submit=document.getElementById('review-submit');
  const query=new URLSearchParams(location.search);
  const deferral=window.DVRegistrationReviewSession;
  const deferActions=document.getElementById('review-defer-actions');
  const deferButton=document.getElementById('review-defer');
  const exits=[...document.querySelectorAll('[data-review-exit]')];
  const familyNav=document.getElementById('review-nav-family');
  let activeReview=null;
  let rows=[],savedReview=null,reviewLoaded=false,reviewSessionId='';
  function syncExits(){
    const canComplete=rows.some(r=>r.can_complete===true);
    deferActions.hidden=!reviewLoaded||!canComplete;
    familyNav.hidden=reviewLoaded&&rows.length>0&&!canComplete;
  }
  const picker=document.getElementById('review-picker');
  const selection=document.getElementById('review-selection');
  const notice=document.getElementById('review-form-notice');
  const title=document.getElementById('review-title');
  const description=document.getElementById('review-description');
  const stageInput=document.getElementById('review-license-stage');
  const dateInput=document.getElementById('review-issue-date');
  const consent=document.getElementById('review-confirm');
  const success=document.getElementById('review-success');
  const more=document.getElementById('review-more');
  const goDriver=document.getElementById('review-go-driver');
  const states={OH:{name:'Ohio',notice:'Existing drives remain in history. Drive Venture supplies a supplemental record, not the official notarized Ohio BMV 5791 revision 9/25 affidavit and Supervised Driving Log.',stages:[['TIPIC','Temporary instruction permit (TIPIC)'],['PROBATIONARY','Probationary driver license'],['FULL','Driver license (adult pathway)']]},FL:{name:'Florida',notice:"Your existing logged drives remain in your history. Drive Venture's supplemental driving record does not replace Florida's official certification requirements or forms.",stages:[['LEARNER','Learner license'],['INTERMEDIATE','Intermediate driver license'],['FULL','Full driver license']]}};
  function jurisdictionTitle(list){const names=[...new Set(list.map(r=>states[r.jurisdiction]?.name).filter(Boolean))];return names.length===1?names[0]+' requirements are now supported':'Driver registration updates are available'}
  function selectReview(row){
    activeReview=row||null;stageInput.value='';dateInput.value='';consent.checked=false;status.textContent='';
    name.hidden=!row;notice.hidden=!row;
    if(!row){show(null);title.textContent=jurisdictionTitle(rows);return}
    const state=states[row.jurisdiction];
    name.textContent='Configuring: '+String(row.driver_name||'Driver');
    if(!state){show(null);notice.hidden=true;status.textContent='This jurisdiction is not available for registration confirmation.';return}
    title.textContent=state.name+' requirements are now supported';
    description.textContent="Drive Venture has added "+state.name+"-specific licensing information. Before we show state licensing progress, a linked grown-up needs to confirm the driver's current license and its issue date.";
    notice.textContent=state.notice;
    document.getElementById('review-license-stage-label').textContent='Current '+state.name+' license stage';
    document.getElementById('review-confirm-text').textContent="I am the linked grown-up, and I confirm these details reflect the driver's actual current "+state.name+" license.";
    stageInput.replaceChildren(new Option('Select the current stage',''),...state.stages.map(([value,label])=>new Option(label,value)));
    show(row.can_complete===true?grownup:driver);
  }
  function present(list){
    rows=list; savedReview=null; reviewLoaded=true;syncExits();selection.hidden=list.length<2;
    title.textContent=jurisdictionTitle(list);
    description.textContent='Confirm the current license stage and original issue date for each affected driver.';
    description.hidden=!list.length;
    picker.replaceChildren(new Option('Choose a driver',''),...list.map(r=>new Option(String(r.driver_name||'Driver')+' — '+(states[r.jurisdiction]?.name||r.jurisdiction),r.review_id)));
    picker.value=''; name.hidden=true;notice.hidden=true;
    document.getElementById('review-count').textContent=list.length+' drivers require registration updates';
    if(!list.length){title.textContent='Registration review complete';show(complete);return}
    selectReview(list.length===1?list[0]:null);
  }
  picker.addEventListener('change',()=>selectReview(rows.find(r=>r.review_id===picker.value)));
  more.addEventListener('click',()=>present(rows));
  function displaySuccess(row,list){
    savedReview=row; rows=list;reviewLoaded=true;syncExits();deferActions.hidden=true;activeReview=null;selection.hidden=true;name.hidden=true;notice.hidden=true;description.hidden=true;
    title.textContent='Registration updated';
    document.getElementById('review-success-name').textContent=String(row.driver_name||'Driver')+' — registration information saved.';
    more.hidden=!list.length;more.textContent='Set up other drivers ('+list.length+' remaining)';
    goDriver.textContent='Go to '+String(row.driver_name||'Driver');
    goDriver.href='/log/?driver='+encodeURIComponent(row.driver_id);
    show(success);
  }
  const show=(target)=>{
    for(const el of [grownup,driver,complete,success])el.hidden=el!==target;
    loading.hidden=true;
  };
  if(!window.supabase||!cfg.supabaseUrl||!cfg.publishableKey){
    loading.textContent='Registration review is unavailable. Please try again later.';
    return;
  }
  const client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,
    {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  async function leave(raw){
    const target=deferral?.destination(raw)||'/log/';
    if(!reviewLoaded)return;
    if(!rows.length){location.assign(target);return}
    const canComplete=rows.some(r=>r.can_complete===true);
    if(!canComplete&&!target.startsWith('/log/')){
      status.textContent='A linked grown-up must confirm registration. You can continue practice tracking.';
      return;
    }
    try{
      const {data,error}=await client.auth.getSession();
      if(error||!reviewSessionId||deferral?.identity(data?.session)!==reviewSessionId||!deferral?.defer(data?.session))throw new Error('Unable to remember your choice for this sign-in. Please sign in again or enable browser session storage.');
      location.assign(target);
    }catch(error){status.textContent=error.message||'Unable to continue. Please try again.'}
  }
  deferButton.addEventListener('click',()=>void leave(deferral?.destination(query.get('return'))||'/family/'));
  for(const link of exits)link.addEventListener('click',event=>{
    if(!reviewLoaded)return;
    event.preventDefault();void leave(link.getAttribute('href'));
  });
  async function request(action,data={}){
    const {data:auth,error:authError}=await client.auth.getSession();
    if(authError||!auth?.session?.access_token)throw new Error('Sign in to Drive Venture to review registration.');
    const currentIdentity=deferral?.identity(auth.session)||'';
    if(action==='complete_registration_review'&&reviewSessionId&&currentIdentity!==reviewSessionId)throw new Error('Your sign-in changed. Reload the review before confirming.');
    const response=await fetch(cfg.supabaseUrl+'/functions/v1/profile-api',{
      method:'POST',
      headers:{apikey:cfg.publishableKey,
        authorization:'Bearer '+auth.session.access_token,
        'content-type':'application/json'},
      body:JSON.stringify({action,...data})
    });
    const body=await response.json().catch(()=>({}));
    if(!response.ok||body.ok!==true)throw new Error(body.error||'Unable to load registration review.');
    if(action==='registration_reviews')reviewSessionId=currentIdentity;
    return body;
  }
  async function load(){
    try{
      const body=await request('registration_reviews');
      const rows=Array.isArray(body.pending_reviews)?body.pending_reviews:[];
      present(rows);
    }catch(error){
      loading.textContent=error.message||'Unable to load registration details.';
      status.textContent='You can sign in from Family & Profiles and return here.';
    }
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!activeReview||activeReview.can_complete!==true)return;
    const stage=document.getElementById('review-license-stage').value;
    const issueDate=document.getElementById('review-issue-date').value;
    const allowed=(states[activeReview.jurisdiction]?.stages||[]).map(([value])=>value);
    if(!allowed.includes(stage)||
      !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)||
      !document.getElementById('review-confirm').checked){
      status.textContent='Choose the actual license stage and issue date, then confirm the details.';
      return;
    }
    const submitted=activeReview;
    submit.disabled=true;picker.disabled=true;status.textContent='Saving verified registration…';
    try{
      const body=await request('complete_registration_review',{
        review_id:activeReview.review_id,
        requirement_version:activeReview.requirement_version,
        license_stage:stage,effective_date:issueDate
      });
      if(body.result?.ok!==true)throw new Error('Registration confirmation was not recorded.');
      let remaining=rows.filter(r=>r.review_id!==submitted.review_id);
      try{const next=await request('registration_reviews');if(Array.isArray(next.pending_reviews))remaining=next.pending_reviews}catch(_){}
      displaySuccess(submitted,remaining);status.textContent='';
    }catch(error){
      status.textContent=error.message||'Could not save the registration update.';
    }finally{submit.disabled=false;picker.disabled=false;}
  });
  void load();
})();