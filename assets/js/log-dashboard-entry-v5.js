(() => {
  const cfg = window.DV_APP_CONFIG || {};
  const loginCard = document.getElementById('app-login');
  const appMain = document.getElementById('app-main');
  const loginForm = document.getElementById('login-form');
  const loginEmail = document.getElementById('login-email');
  const loginStatus = document.getElementById('login-status');
  const signOut = document.getElementById('sign-out');
  const navLogDrive = document.getElementById('nav-log-drive');
  const driverSelect = document.getElementById('driver-select');
  const driverSwitcher = document.getElementById('driver-switcher');

  function status(el,text,kind=''){if(!el)return;el.textContent=text||'';el.className=`app-status${kind?` ${kind}`:''}`}
  function syncAuthUi(signedIn){if(navLogDrive)navLogDrive.hidden=false;if(signOut)signOut.hidden=true;document.documentElement.toggleAttribute('data-dv-authenticated',!!signedIn)}
  function joinPrompt(){if(!loginStatus)return;loginStatus.className='app-status';loginStatus.innerHTML='<div class="login-join-prompt"><strong>New to Drive Venture?</strong><p>That sign-in link could not be sent. If you have not joined the pilot yet, start here.</p><a class="button primary button-small" href="/join/">Join the pilot</a><p class="meta">Already joined? Double-check the email you used during onboarding and try again.</p></div>'}
  function isUnregisteredOtpError(error){const message=String(error?.message||'').toLowerCase();const code=String(error?.code||'').toLowerCase();return code==='otp_disabled'||message.includes('signups not allowed for otp')||message.includes('signup')&&message.includes('otp')}

  if(!window.supabase||!cfg.supabaseUrl||!cfg.publishableKey){status(loginStatus,'The web pilot login is not activated yet.','error');loginForm?.querySelector('button')?.setAttribute('disabled','disabled');return}

  const client=window.DV_SUPABASE_CLIENT||window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  window.DV_SUPABASE_CLIENT=client;

  let model={drivers:[],vehicles:[],progress:[],recent_drives:[],quest_awards:[],license_requirements:[],license_statuses:[]};
  let currentDriverId='';
  let accessInFlight=null;
  let accessReady=false;
  let renderGeneration=0;
  let modelEpoch=0;
  const licenseStatusCache=new Map();
  const licenseStatusInFlight=new Map();
  const overlapSummaryCache=new Map();
  const overlapSummaryInFlight=new Map();
  const floridaCreditCache=new Map();
  const floridaCreditInFlight=new Map();
  const qualifyingProgressCache=new Map();
  const qualifyingProgressInFlight=new Map();

  const esc=v=>String(v??'').replace(/[&<>'\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const hours=m=>m==null?'—':(Number(m)/60).toFixed(1);
  const practiceHours=m=>m==null?'—':(Number(m)/60).toFixed(1);
  const STATE_NEUTRAL_PRACTICE_GOAL_HOURS=50;
  const STATE_NEUTRAL_NIGHT_GOAL_HOURS=10;
  const currentDriver=()=>model.drivers.find(d=>d.id===currentDriverId)||model.drivers[0]||null;
  const currentProgress=()=>model.progress.find(p=>p.driver_id===currentDriverId)||{};
  // Licensing gauges use the same server-evaluated requirement figures as Family Hub/Profile.
  // driver_progress remains recorded practice for history, XP and state-neutral goals.
  const currentDisplayProgress=(driver=currentDriver())=>{
    const raw=currentProgress();
    if(isStateNeutral(driver))return raw;
    // Ohio licensing must use the authenticated V2 revision-scoped credit
    // projection, never driver_progress or the secondary profile estimate.
    if(String(driver?.home_state||'').toUpperCase()==='OH'
      && ['TIPIC','PROBATIONARY'].includes(String(driver?.license_stage||'').toUpperCase())){
      const credit=model.ohio_credit_by_driver?.[driver.id]??null;
      return {...raw,total_minutes:credit?.contract_version==='DV_CREDITED_DRIVE_TOTALS_V2'
        ?Number(credit.credited_total_minutes||0):null,
        night_minutes:credit?.contract_version==='DV_CREDITED_DRIVE_TOTALS_V2'
        ?Number(credit.credited_night_minutes||0):null};
    }
    const qualified=qualifyingProgressCache.get(currentDriverId);
    return {...raw,total_minutes:qualified?.total_minutes??null,night_minutes:qualified?.night_minutes??null};
  };
  const activeVehicles=()=>model.vehicles.filter(v=>v.driver_id===currentDriverId&&v.status!=='ARCHIVED');
  const currentDrives=()=>model.recent_drives.filter(d=>d.driver_id===currentDriverId);
  const currentAwards=()=>model.quest_awards.filter(q=>q.driver_id===currentDriverId);
  const getAccessMode=driverId=>(model.driver_access||[]).find(a=>a.driver_id===driverId)?.mode||(model.is_operator===true?'VIEW':'MANAGE');
  const currentLicenseStatus=()=>licenseStatusCache.get(currentDriverId)??model.license_statuses?.find(s=>s.driver_id===currentDriverId)?.status??null;

  function hasSupportedRuleset(driver=currentDriver()){const state=String(driver?.home_state||'').trim().toUpperCase();return !!state&&(model.license_requirements||[]).some(r=>String(r.jurisdiction||'').trim().toUpperCase()===state)}
  function isStateNeutral(driver=currentDriver()){return !!driver&&(String(driver.license_stage||'').toUpperCase()==='STATE_NEUTRAL'||!hasSupportedRuleset(driver))}
  function requirement(type,fallback){if(isStateNeutral())return fallback;const s=currentLicenseStatus(),row=(s?.requirements||[]).find(r=>r.requirement_type===type);const n=Number(row?.value_text);return Number.isFinite(n)?n:fallback}
  function setCockpitMode(driver,license,progress,practiceTarget,nightTarget){
    const neutral=isStateNeutral(driver),set=(id,value)=>{const el=document.getElementById(id);if(el)el.innerHTML=value};
    set('hours-sign-label',neutral?'PRACTICE GOAL':'NEXT LICENSE MILESTONE');
    set('license-stage-label',neutral?'RULESET':'LICENSE STAGE');
    set('license-date-label',neutral?'TRACKING':'STAGE SINCE');
    set('age-gate-label',neutral?'GUIDANCE':'NEXT TIME<br>MILESTONE');
    set('night-goal-label',neutral?'DV NIGHT GOAL':'NIGHT GOAL');
    if(!neutral)return false;
    const stage=document.getElementById('license-stage');if(stage)stage.textContent='State-neutral';
    const stageDate=document.getElementById('license-date');if(stageDate)stageDate.textContent='Practice only';
    const ageGate=document.getElementById('age-gate');if(ageGate)ageGate.textContent='Check your state rules';
    const lh=document.getElementById('license-hours');if(lh)lh.textContent=`${practiceHours(progress.total_minutes)} / ${practiceTarget.toFixed(1)} h`;
    const lnh=document.getElementById('license-night-hours');if(lnh)lnh.textContent=`${practiceHours(progress.night_minutes)} / ${nightTarget.toFixed(1)} h`;
    const sign=document.getElementById('hours-sign');if(sign)sign.textContent=`${Math.max(0,practiceTarget-Number(progress.total_minutes)/60).toFixed(1)} HOURS TO PRACTICE GOAL`;
    return true
  }
  // Dashboard-only safety net for the Florida LEARNER 10 PM–6 AM rule.
  // Canonical revision-matched credit is authoritative when available; the
  // clock fallback prevents a restricted drive looking unrestricted while the
  // secondary evaluation request is unavailable.
  function floridaDashboardRestrictedMinutes(d,driver){
    if(String(driver?.home_state||'').toUpperCase()!=='FL')return 0;
    const credited=d?.florida_credit;
    if(credited){
      if(!['LEARNER','INTERMEDIATE'].includes(String(credited.license_stage||'').toUpperCase()))return 0;
      return Math.max(0,Number(credited.prohibited_minutes)||0);
    }
    if(String(driver?.license_stage||'').toUpperCase()!=='LEARNER')return 0;
    const parts=/^(\d{1,2}):(\d{2})/.exec(String(d?.start_time||''));
    const duration=Number(d?.duration_minutes);
    if(!parts||!Number.isInteger(duration)||duration<=0||duration>1440)return 0;
    const startHour=Number(parts[1]),startMinute=Number(parts[2]);
    if(startHour>23||startMinute>59)return 0;
    const start=startHour*60+startMinute;
    let restricted=0;
    for(let i=0;i<duration;i++){
      const minute=(start+i)%1440;
      if(minute<360||minute>=1320)restricted++;
    }
    return restricted;
  }
  function floridaCreditMarkup(d){
    const credit=d?.florida_credit;
    const excluded=floridaDashboardRestrictedMinutes(d,currentDriver());
    const pending=credit?Math.max(0,Number(credit.pending_minutes)||0):0;
    const notice=[];
    if(excluded>0){
      notice.push(`<div class="drive-fl-restricted-eyebrow" role="status">FLORIDA RESTRICTION · ${excluded} MIN DO NOT COUNT</div><p class="drive-fl-credit-warning">${excluded} min fall outside permitted Florida learner hours. The complete drive remains recorded.</p>`);
    }
    if(!credit&&d?.fl_credit_missing===true)
      notice.push('<div class="drive-fl-credit-pending" role="status">Florida qualifying-credit evaluation is pending. The recorded drive remains available.</div>');
    else if(pending>0)
      notice.push(`<div class="drive-fl-credit-pending" role="status">Florida credit review pending for ${pending} min. Logged time is preserved.</div>`);
    return notice.join('');
  }
  // Ohio consumes only the authorized revision-scoped server projection.
  // Do not infer a prohibited interval from clock time alone: statutory exceptions may apply.
  function ohioDashboardRestrictedMinutes(d,driver){
    if(String(driver?.home_state||'').toUpperCase()!=='OH'
      ||!['TIPIC','PROBATIONARY'].includes(String(driver?.license_stage||'').toUpperCase())
      ||d?.ohio_credit?.license_stage!==driver.license_stage)return 0;
    return Math.max(0,Number(d.ohio_credit.prohibited_minutes)||0);
  }
  function ohioCreditMarkup(d,driver){
    const excluded=ohioDashboardRestrictedMinutes(d,driver);
    if(String(driver?.home_state||'').toUpperCase()!=='OH'||!['TIPIC','PROBATIONARY'].includes(String(driver?.license_stage||'').toUpperCase()))return '';
    const credit=d?.ohio_credit;
    const pending=credit?.license_stage===driver.license_stage?Math.max(0,Number(credit.pending_minutes)||0):0;
    const notice=[];
    if(excluded>0)notice.push(`<div class="drive-fl-restricted-eyebrow" role="status">OHIO RESTRICTION · ${excluded} MIN DO NOT COUNT</div><p class="drive-fl-credit-warning">${excluded} min do not count toward licensing requirements. The complete drive remains recorded.</p>`);
    if(pending>0)notice.push(`<div class="drive-fl-credit-pending" role="status">Review needed for ${pending} min of this drive. Logged time is preserved.</div>`);
    else if(d?.ohio_credit===null)notice.push('<div class="drive-fl-credit-pending" role="status">Drive eligibility could not be confirmed. Logged time is preserved.</div>');
    return notice.join('');
  }
  function floridaWorkCommuteMarkup(d){
    if(d?.fl_can_confirm_work!==true||(d?.florida_credit&&Number(d.florida_credit.pending_minutes||0)<=0))return '';
    return `<details class="fl-supervision-details">
      <summary>Confirm direct travel to or from work</summary>
      <form class="fl-work-form" data-fl-work-drive="${esc(d.id)}" data-fl-work-revision="${Number(d.drive_revision)}">
        <p>A linked grown-up can declare that this particular drive was directly to or from the driver's employment. Do not select this for errands or unrelated stops.</p>
        <label><input type="checkbox" name="direct_to_from_work" required> This drive was directly to or from the driver's work.</label>
        <label><input type="checkbox" name="adult_confirms_facts" required> I personally confirm this description is accurate to the best of my knowledge.</label>
        <button type="submit" class="button secondary button-small">Record work declaration</button>
        <div class="fl-attest-status" role="status" aria-live="polite"></div>
      </form>
    </details>`;
  }
  function vehicleMarkup(v){return `<li class="vehicle-item"><div><strong>${esc(v.name)}</strong><br><small>${esc(v.vehicle_class)}${v.color?` · ${esc(v.color)}`:''}${v.is_primary?' · Primary':''}</small></div><button class="button subtle-button button-small" type="button" data-archive-vehicle="${esc(v.id)}">Archive</button></li>`}
  function orderedDrivers(){return [...(model.drivers||[])].sort((a,b)=>{const av=getAccessMode(a.id)==='VIEW'?1:0,bv=getAccessMode(b.id)==='VIEW'?1:0;if(av!==bv)return av-bv;return String(a.display_name||'Driver').localeCompare(String(b.display_name||'Driver'),undefined,{sensitivity:'base'})})}

  function resetDriverPresentation(){
    const text={
      'driver-heading':'Drive Venture','kpi-hours':'0.0 h','kpi-night':'0.0 h','kpi-drives':'0','kpi-xp':'0','dash-xp':'0',
      'license-stage':'—','license-date':'—','age-gate':'—','license-hours':'0.0 / 50.0 h','license-night-hours':'0.0 / 10.0 h',
      'hours-sign':'Loading…','dash-clock':'--:--'
    };
    Object.entries(text).forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=value});
    const dash=document.querySelector('.dashboard-console');if(dash){dash.style.setProperty('--practice-p','0');dash.style.setProperty('--night-p','0')}
    const vehicleList=document.getElementById('vehicle-list');if(vehicleList)vehicleList.innerHTML='<li class="empty-state">No active vehicles yet.</li>';
    const driveList=document.getElementById('drive-list');if(driveList)driveList.innerHTML='<li class="empty-state">No drives logged yet.</li>';
    const questList=document.getElementById('quest-list');if(questList)questList.innerHTML='<li class="empty-state">Quest awards will appear here as drives earn them.</li>';
    const driveVehicle=document.getElementById('drive-vehicle');if(driveVehicle){driveVehicle.innerHTML='<option value="">Choose a vehicle</option>';driveVehicle.value=''}
    document.querySelectorAll('[data-dv-weather-summary]').forEach(el=>el.textContent='Loading…');
    document.querySelectorAll('[data-dv-road]').forEach(el=>el.textContent='Checking…');
  }

  function render(generation=renderGeneration){
    const driver=currentDriver();if(!driver||generation!==renderGeneration)return;
    const progress=currentDisplayProgress(driver),license=currentLicenseStatus(),practiceTarget=requirement('MinimumPracticeHours',STATE_NEUTRAL_PRACTICE_GOAL_HOURS),nightTarget=requirement('MinimumNightHours',STATE_NEUTRAL_NIGHT_GOAL_HOURS);
    const neutral=setCockpitMode(driver,license,progress,practiceTarget,nightTarget);
    
    const journeyCaption=document.querySelector('.journey-gauge .gauge-core span');
    if(journeyCaption)journeyCaption.textContent='JOURNEY';
    const nightCaption=document.querySelector('.night-gauge .gauge-core span');
    if(nightCaption)nightCaption.textContent='NIGHT';
    const heading=document.getElementById('driver-heading');if(heading)heading.textContent=driver.display_name||'Drive Venture';
    const kh=document.getElementById('kpi-hours');if(kh)kh.textContent=`${(neutral?practiceHours:hours)(progress.total_minutes)} h`;
    const kn=document.getElementById('kpi-night');if(kn)kn.textContent=`${(neutral?practiceHours:hours)(progress.night_minutes)} h`;
    const kd=document.getElementById('kpi-drives');if(kd)kd.textContent=String(progress.total_drives||0);
    const xp=document.getElementById('kpi-xp');if(xp)xp.textContent=String(progress.xp||0);
    const dashXp=document.getElementById('dash-xp');if(dashXp)dashXp.textContent=String(progress.xp||0);
    const stage=document.getElementById('license-stage');if(stage&&!neutral)stage.textContent=license?.current_stage_display||driver.license_stage||'—';
    const stageDate=document.getElementById('license-date');if(stageDate&&!neutral)stageDate.textContent=license?.stage_start_date||driver.level1_license_date||'—';
    const ageGate=document.getElementById('age-gate');if(ageGate&&!neutral)ageGate.textContent=license?(license.next_stage_display?`${license.next_stage_display}${license.next_milestone_date?` · ${license.next_milestone_date}`:''}`:'All time milestones reached'):'Loading…';
    const lh=document.getElementById('license-hours');if(lh)lh.textContent=`${(neutral?practiceHours:hours)(progress.total_minutes)} / ${practiceTarget.toFixed(1)} h`;
    const lnh=document.getElementById('license-night-hours');if(lnh)lnh.textContent=nightTarget>0?`${(neutral?practiceHours:hours)(progress.night_minutes)} / ${nightTarget.toFixed(1)} h`:'Not required for next stage';

    const dash=document.querySelector('.dashboard-console');
    if(dash){const p=progress.total_minutes!=null&&practiceTarget>0?Math.min(100,Math.max(0,Number(progress.total_minutes)/(practiceTarget*60)*100)):0,n=progress.night_minutes!=null&&nightTarget>0?Math.min(100,Math.max(0,Number(progress.night_minutes)/(nightTarget*60)*100)):0;dash.style.setProperty('--practice-p',String(p));dash.style.setProperty('--night-p',String(n));const sign=document.getElementById('hours-sign');if(sign&&!neutral)sign.textContent=progress.total_minutes==null?'QUALIFYING CREDIT PENDING':license?(license.next_stage_display?`${Math.max(0,practiceTarget-Number(progress.total_minutes)/60).toFixed(1)} HOURS TO ${String(license.next_stage_display).toUpperCase()}`:'LICENSE MILESTONES COMPLETE'):'Loading…'}

    const vehicles=activeVehicles(),vehicleList=document.getElementById('vehicle-list');
    if(vehicleList)vehicleList.innerHTML=vehicles.length?vehicles.map(vehicleMarkup).join(''):'<li class="empty-state">No active vehicles yet.</li>';
    const driveVehicle=document.getElementById('drive-vehicle');
    if(driveVehicle){const prior=driveVehicle.value;driveVehicle.innerHTML='<option value="">Choose a vehicle</option>'+vehicles.map(v=>`<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('');if(vehicles.some(v=>v.id===prior))driveVehicle.value=prior;else{const primary=vehicles.find(v=>v.is_primary)||vehicles[0];if(primary)driveVehicle.value=primary.id}}

    const drives=currentDrives(),driveList=document.getElementById('drive-list');
    if(driveList)driveList.innerHTML=drives.length?drives.map(d=>{const vehicleName=d.vehicle_name||'Vehicle',overlap=d.overlap||null,warning=overlap?.conflict_count?`<div class="drive-overlap-eyebrow" role="status">⚠ Potential time conflict · Overlaps ${Number(overlap.conflict_count)} other drive${Number(overlap.conflict_count)===1?'':'s'}</div>`:'';return `<li data-drive-id="${esc(d.id)}" class="drive-item${warning?' drive-item-overlap':''}${(floridaDashboardRestrictedMinutes(d,driver)>0||ohioDashboardRestrictedMinutes(d,driver)>0)?' drive-item-fl-restricted':''}">${warning}${floridaCreditMarkup(d)}${ohioCreditMarkup(d,driver)}${floridaWorkCommuteMarkup(d)}<div class="drive-item-summary"><span><strong>${esc(d.drive_date)} · ${esc(d.start_time).slice(0,5)}–${esc(d.end_time).slice(0,5)}</strong><br><small>${esc(vehicleName)} · ${Math.round(Number(d.duration_minutes||0))} min${d.destination?` · ${esc(d.destination)}`:''}</small>${d.notes?`<br><small class="drive-notes-summary">Road notes: ${esc(d.notes)}</small>`:''}</span><span class="pill">${esc(d.source)}</span></div><a class="drive-detail-trigger" href="#drive-detail" data-drive-detail-id="${esc(d.id)}">View details →</a></li>`}).join(''):'<li class="empty-state">No drives logged yet.</li>';

    const awards=currentAwards(),questList=document.getElementById('quest-list');
    if(questList)questList.innerHTML=awards.length?awards.map(q=>`<li class="quest-item" data-quest-help="${esc(q.quest?.description||'')}"><div><strong class="quest-help-target" tabindex="0">${esc(q.quest?.name||q.quest_key)}</strong><br><small>${new Date(q.awarded_at).toLocaleDateString()}</small></div><span class="pill">+${Number(q.xp_awarded||0)} XP</span></li>`).join(''):'<li class="empty-state">Quest awards will appear here as drives earn them.</li>';

    syncFloridaRecentWarnings();
    window.dispatchEvent(new CustomEvent('dv:dashboard-rendered',{detail:{model,driverId:currentDriverId,driver,progress,license,generation}}));
  }

  function renderLicenseOnly(generation=renderGeneration){
    if(generation!==renderGeneration)return;
    const driver=currentDriver();if(!driver)return;
    const progress=currentDisplayProgress(driver),license=currentLicenseStatus();if(isStateNeutral(driver)){setCockpitMode(driver,null,progress,STATE_NEUTRAL_PRACTICE_GOAL_HOURS,STATE_NEUTRAL_NIGHT_GOAL_HOURS);return}if(!license)return;
    const practiceTarget=requirement('MinimumPracticeHours',STATE_NEUTRAL_PRACTICE_GOAL_HOURS),nightTarget=requirement('MinimumNightHours',STATE_NEUTRAL_NIGHT_GOAL_HOURS);
    const stage=document.getElementById('license-stage');if(stage)stage.textContent=license.current_stage_display||driver.license_stage||'—';
    const stageDate=document.getElementById('license-date');if(stageDate)stageDate.textContent=license.stage_start_date||driver.level1_license_date||'—';
    const ageGate=document.getElementById('age-gate');
    if(ageGate){
      if(document.querySelector('.dashboard-console')&&license.days_until_age_eligible!=null)ageGate.textContent=license.days_until_age_eligible===0?'AGE ELIGIBLE':`${license.days_until_age_eligible} DAYS`;
      else ageGate.textContent=license.next_stage_display?`${license.next_stage_display}${license.next_milestone_date?` · ${license.next_milestone_date}`:''}`:'All time milestones reached';
    }
    const lh=document.getElementById('license-hours');if(lh)lh.textContent=`${hours(progress.total_minutes)} / ${practiceTarget.toFixed(1)} h`;
    const lnh=document.getElementById('license-night-hours');if(lnh)lnh.textContent=nightTarget>0?`${hours(progress.night_minutes)} / ${nightTarget.toFixed(1)} h`:'Not required for next stage';
    const sign=document.getElementById('hours-sign');if(sign)sign.textContent=progress.total_minutes==null?'QUALIFYING CREDIT PENDING':license.next_stage_display?`${Math.max(0,practiceTarget-Number(progress.total_minutes)/60).toFixed(1)} HOURS TO ${String(license.next_stage_display).toUpperCase()}`:'LICENSE MILESTONES COMPLETE';
    window.dispatchEvent(new CustomEvent('dv:license-status-updated',{detail:{model,driverId:currentDriverId,driver,progress,license,generation}}));
  }

  async function ensureLicenseStatus(driverId){
    if(licenseStatusCache.has(driverId))return licenseStatusCache.get(driverId);
    const existing=model.license_statuses?.find(s=>s.driver_id===driverId)?.status;
    if(existing){licenseStatusCache.set(driverId,existing);return existing}
    if(licenseStatusInFlight.has(driverId))return licenseStatusInFlight.get(driverId);
    const epoch=modelEpoch;
    const request=(async()=>{
      let data=null,error=null;
      try{
        const result=await Promise.race([
          client.rpc('get_authenticated_driver_status_v1',{p_driver_id:driverId}),
          new Promise(resolve=>setTimeout(()=>resolve({data:null,error:{message:'Driver status timed out'}}),5000))
        ]);
        data=result?.data??null;error=result?.error??null;
      }catch(err){error=err}
      const statusValue=!error&&data?.ok?data:null;
      if(statusValue&&epoch===modelEpoch){
        licenseStatusCache.set(driverId,statusValue);
        model.license_statuses=[...(model.license_statuses||[]).filter(s=>s.driver_id!==driverId),{driver_id:driverId,status:statusValue}];
      }
      return statusValue;
    })();
    licenseStatusInFlight.set(driverId,request);
    try{return await request}finally{if(licenseStatusInFlight.get(driverId)===request)licenseStatusInFlight.delete(driverId)}
  }

  async function ensureQualifyingProgress(driverId){
    if(qualifyingProgressCache.has(driverId))return qualifyingProgressCache.get(driverId);
    if(qualifyingProgressInFlight.has(driverId))return qualifyingProgressInFlight.get(driverId);
    const driver=(model.drivers||[]).find(d=>d.id===driverId);
    if(!driver||isStateNeutral(driver))return null;
    const epoch=modelEpoch;
    const request=(async()=>{
      const {data:{session}={}}=await client.auth.getSession();
      if(!session?.access_token)throw new Error('A valid session is required');
      // Operators inspecting a VIEW-only driver use the existing bounded read contract.
      // A household MANAGE view keeps the normal driver/guardian authorization path.
      const action=model.is_operator===true&&getAccessMode(driverId)==='VIEW'?'license_inspect':'license_overview';
      const response=await fetch(`${cfg.supabaseUrl}/functions/v1/profile-api`,{
        method:'POST',
        headers:{'content-type':'application/json',authorization:`Bearer ${session.access_token}`,apikey:cfg.publishableKey},
        body:JSON.stringify({action,driver_id:driverId})
      });
      const body=await response.json();
      if(!response.ok||body?.ok!==true)throw new Error(body?.error||'Qualifying credit unavailable');
      // These values are evaluated by get_driver_credited_totals_v2 on the server.
      // Missing evidence stays pending; raw recorded minutes must never be substituted.
      const requirements=body.license?.targets?.[0]?.requirements||[];
      const actual=type=>{
        const row=requirements.find(r=>r.requirement_type===type);
        if(row?.actual==null||row.actual==='')return null;
        const value=Number(row.actual);
        return Number.isFinite(value)&&value>=0?Math.round(value*60):null;
      };
      const result={total_minutes:actual('MinimumPracticeHours'),night_minutes:actual('MinimumNightHours')};
      if(epoch===modelEpoch){
        qualifyingProgressCache.set(driverId,result);
        if(currentDriverId===driverId)render(renderGeneration);
      }
      return result;
    })();
    qualifyingProgressInFlight.set(driverId,request);
    try{return await request}finally{if(qualifyingProgressInFlight.get(driverId)===request)qualifyingProgressInFlight.delete(driverId)}
  }

  async function ensureOverlapSummary(driverId){
    if(overlapSummaryCache.has(driverId))return overlapSummaryCache.get(driverId);
    if(overlapSummaryInFlight.has(driverId))return overlapSummaryInFlight.get(driverId);
    const epoch=modelEpoch;
    const request=(async()=>{
      try{
        const {data,error}=await client.rpc('get_authenticated_driver_overlap_summary_v1',{p_driver_id:driverId});
        if(error)throw error;
        const rows=Array.isArray(data)?data:[];
        if(epoch===modelEpoch){
          overlapSummaryCache.set(driverId,rows);
          const byDrive=new Map(rows.map(row=>[String(row.drive_id),row]));
          model.recent_drives=(model.recent_drives||[]).map(d=>String(d.driver_id)===String(driverId)?{...d,overlap:byDrive.get(String(d.id))||null}:d);
        }
        return rows;
      }catch(_){return []}
    })();
    overlapSummaryInFlight.set(driverId,request);
    try{return await request}finally{if(overlapSummaryInFlight.get(driverId)===request)overlapSummaryInFlight.delete(driverId)}
  }

  function syncFloridaRecentWarnings(){
    if(String(currentDriver()?.home_state||'').toUpperCase()!=='FL')return;
    const list=document.getElementById('drive-list');if(!list)return;
    for(const drive of currentDrives()){
      const card=[...list.querySelectorAll('[data-drive-id]')].find(x=>x.dataset.driveId===String(drive.id));
      if(!card)continue;
      const count=floridaDashboardRestrictedMinutes(drive,currentDriver());
      card.classList.toggle('drive-item-fl-restricted',count>0);
      const old=card.querySelector('[data-fl-credit-notice]');
      if(old)old.remove();
      // The main renderer may already contain the warning. The independent
      // synchronizer is a fallback, not a second notice.
      if(count>0&&!card.querySelector('.drive-fl-restricted-eyebrow')){
        const notice=document.createElement('div');
        notice.dataset.flCreditNotice='true';
        notice.className='drive-fl-restricted-eyebrow';
        notice.setAttribute('role','status');
        notice.textContent='FLORIDA RESTRICTION · '+count+' MIN DO NOT COUNT';
        card.prepend(notice);
      }
    }
  }
  function mergeFloridaCreditRows(drives,driverId,rows){
    const byDrive=new Map(rows.map(row=>[String(row.drive_id),row]));
    return drives.map(d=>{
      if(String(d.driver_id)!==String(driverId))return d;
      const row=byDrive.get(String(d.id));
      // Legacy Dashboard v1 omits drive_revision; trusted drive-ops adds it.
      const revisionMatches=!!row&&Number.isInteger(Number(row.drive_revision))
        &&(d.drive_revision==null||Number(row.drive_revision)===Number(d.drive_revision));
      // The authenticated dashboard supplies the same revision-scoped credit
      // snapshot before async enrichment. Do not erase it if the optional
      // context endpoint has no snapshot; do reject explicit stale revisions.
      const revisionConflict=!!row&&d.drive_revision!=null
        &&Number(row.drive_revision)!==Number(d.drive_revision);
      const credit=revisionConflict?null:(revisionMatches&&row.florida_credit||d.florida_credit||null);
      return {...d,drive_revision:revisionMatches?Number(row.drive_revision):d.drive_revision,
        fl_credit_missing:!credit,
        florida_credit:credit,
        fl_can_confirm_work:revisionMatches&&row.can_confirm_work===true};
    });
  }
  async function ensureFloridaCredits(driverId){
    if(floridaCreditCache.has(driverId))return floridaCreditCache.get(driverId);
    if(floridaCreditInFlight.has(driverId))return floridaCreditInFlight.get(driverId);
    const driver=(model.drivers||[]).find(d=>String(d.id)===String(driverId));
    if(String(driver?.home_state||'').toUpperCase()!=='FL'
      ||!['LEARNER','INTERMEDIATE'].includes(String(driver?.license_stage||'').toUpperCase()))return [];
    const epoch=modelEpoch;
    const request=(async()=>{
      const {data:{session}={}}=await client.auth.getSession();
      if(!session?.access_token)throw new Error('A valid session is required');
      const response=await fetch(`${cfg.supabaseUrl}/functions/v1/drive-ops`,{
        method:'POST',
        headers:{'content-type':'application/json',authorization:`Bearer ${session.access_token}`,apikey:cfg.publishableKey},
        body:JSON.stringify({action:'fl_credit_context',driver_id:driverId})
      });
      if(!response.ok)throw new Error('Florida credit detail could not be loaded');
      const body=await response.json();
      if(body?.ok!==true||!Array.isArray(body.florida_credit_rows))throw new Error('Invalid Florida credit response');
      const rows=body.florida_credit_rows;
      if(epoch===modelEpoch){
        floridaCreditCache.set(driverId,rows);
        model.recent_drives=mergeFloridaCreditRows(model.recent_drives||[],driverId,rows);
        // Repaint as part of the successful credit merge itself. A later
        // driver-selection callback may be superseded by a dashboard refresh.
        if(currentDriverId===driverId){render(renderGeneration);syncFloridaRecentWarnings();}
      }
      return rows;
    })();
    floridaCreditInFlight.set(driverId,request);
    try{return await request}finally{if(floridaCreditInFlight.get(driverId)===request)floridaCreditInFlight.delete(driverId)}
  }

  async function selectDriver(nextDriverId,{persist=true}={}){
    if(!(model.drivers||[]).some(d=>d.id===nextDriverId))return false;
    const previousDriverId=currentDriverId;
    const generation=++renderGeneration;
    currentDriverId=nextDriverId;
    if(driverSelect)driverSelect.value=nextDriverId;
    if(persist){try{localStorage.setItem('dv.log.driver',currentDriverId)}catch(_){}}
    window.dispatchEvent(new CustomEvent('dv:driver-changing',{detail:{driverId:nextDriverId,previousDriverId,generation}}));
    resetDriverPresentation();
    const neutral=isStateNeutral(currentDriver()),hasLicense=!!currentLicenseStatus();
    render(generation);
    ensureOverlapSummary(nextDriverId).then(()=>{if(generation===renderGeneration&&currentDriverId===nextDriverId)render(generation)}).catch(()=>{});
    ensureFloridaCredits(nextDriverId).then(()=>{if(generation===renderGeneration&&currentDriverId===nextDriverId)render(generation)}).catch(error=>console.warn('Florida credit context pending',error));
    ensureQualifyingProgress(nextDriverId).catch(error=>console.warn('Qualifying credit pending',error));
    if(neutral||hasLicense)return true;
    ensureLicenseStatus(nextDriverId).then(()=>{
      if(generation!==renderGeneration||currentDriverId!==nextDriverId)return;
      renderLicenseOnly(generation);
    }).catch(()=>{});
    return true;
  }

  async function loadDashboard({quiet=false}={}){
    if(!quiet)status(loginStatus,'Access linked. Loading dashboard…');
    const result=await Promise.race([client.rpc('get_authenticated_dashboard_v1'),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Dashboard request timed out after 15 seconds.')),15000))]);
    const {data,error}=result;
    if(error)throw new Error(`Dashboard: ${error.message||'Unable to load dashboard'}`);
    if(!data||data.ok!==true)throw new Error(`Dashboard: ${data?.error||'Unable to load dashboard'}`);
    model=data;
    modelEpoch+=1;
    model.license_statuses=[];
    licenseStatusCache.clear();
    licenseStatusInFlight.clear();
    overlapSummaryCache.clear();
    overlapSummaryInFlight.clear();
    floridaCreditCache.clear();
    floridaCreditInFlight.clear();
    qualifyingProgressCache.clear();
    qualifyingProgressInFlight.clear();
    if(!currentDriverId||!model.drivers.some(d=>d.id===currentDriverId)){let savedDriverId='';try{savedDriverId=localStorage.getItem('dv.log.driver')||''}catch(_){}const requestedDriverId=new URLSearchParams(location.search).get('driver');currentDriverId=model.drivers.some(d=>d.id===requestedDriverId)?requestedDriverId:model.drivers.some(d=>d.id===savedDriverId)?savedDriverId:(model.drivers[0]?.id||'')}
    if(!currentDriverId)throw new Error('Dashboard: no active driver is linked to this account yet.');
    if(driverSelect){driverSelect.innerHTML=orderedDrivers().map(d=>`<option value="${esc(d.id)}">${esc(d.display_name||'Driver')}${getAccessMode(d.id)==='VIEW'?' · View only':''}</option>`).join('');driverSelect.value=currentDriverId}
    if(driverSwitcher)driverSwitcher.hidden=model.drivers.length<=1;
    await selectDriver(currentDriverId,{persist:false});
    return model;
  }

  // A registered grown-up may legitimately have no drivers yet. Only the Family API
  // can authorize their Family Hub access; do not treat a dashboard error as permission.
  async function routeZeroDriverGrownup(dashboardError){
    if(!/no active driver is linked to this account yet/i.test(String(dashboardError?.message||'')))return false;
    const {data:{session}={}}=await client.auth.getSession();
    if(!session?.access_token)return false;
    try{
      const response=await fetch(`${cfg.supabaseUrl}/functions/v1/family-api`,{
        method:'POST',
        headers:{'content-type':'application/json',authorization:`Bearer ${session.access_token}`,apikey:cfg.publishableKey},
        body:JSON.stringify({action:'overview'})
      });
      if(!response.ok)return false;
      const family=await response.json();
      if(family?.ok!==true||!family.current_person_id||!(family.family_contexts||[]).length)return false;
      location.replace('/family/');
      return true;
    }catch(error){console.warn('Zero-driver Family Hub eligibility check failed',error);return false}
  }

  async function establishAccess(){
    if(accessReady)return;
    if(accessInFlight)return accessInFlight;
    accessInFlight=(async()=>{
      status(loginStatus,'Resolving Drive Venture access…');
      const {data,error}=await client.rpc('claim_authenticated_access_v1');
      if(error)throw new Error(`Access claim: ${error.message||'Unable to resolve access'}`);
      if(!data||data.ok!==true)throw new Error(`Access claim: ${data?.error||'Unable to resolve access'}`);
      try{await loadDashboard()}catch(error){if(await routeZeroDriverGrownup(error))return;throw error}
      loginCard.classList.add('app-hidden');
      appMain.classList.remove('app-hidden');
      syncAuthUi(true);
      accessReady=true;
    })();
    try{await accessInFlight}finally{accessInFlight=null}
  }

  window.DV_LOG_APP={
    client,
    refreshDashboard:()=>loadDashboard({quiet:true}),
    getModel:()=>model,
    getDriverId:()=>currentDriverId,
    getActiveVehicles:activeVehicles,
    getAccessMode,
    getRenderGeneration:()=>renderGeneration,
    selectDriver
  };

  if(!document.querySelector('link[data-dv-drive-detail-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/assets/css/log-drive-detail-v4.css?v=20261018-bklg0267-layout1&bklg0278=fl-redbrow2';l.dataset.dvDriveDetailCss='true';document.head.appendChild(l)}
  if(!document.querySelector('script[data-dv-drive-detail]')){const s=document.createElement('script');s.src='/assets/js/log-drive-detail-v4.js?v=20261101-bklg0235-attribution1&bklg0278=fl-redbrow2';s.dataset.dvDriveDetail='true';document.body.appendChild(s)}

  document.getElementById('drive-list')?.addEventListener('submit',async event=>{
    const form=event.target?.closest?.('form[data-fl-work-drive]');
    if(!form)return;
    event.preventDefault();
    const feedback=form.querySelector('.fl-attest-status'),button=form.querySelector('button[type=submit]');
    const selected=currentDrives().find(d=>String(d.id)===String(form.dataset.flWorkDrive));
    if(!selected||selected.fl_can_confirm_work!==true||Number(selected.drive_revision)!==Number(form.dataset.flWorkRevision)){
      if(feedback)feedback.textContent='Drive details changed. Reload before declaring the work exception.';
      return;
    }
    if(form.elements.namedItem('direct_to_from_work')?.checked!==true||
       form.elements.namedItem('adult_confirms_facts')?.checked!==true){
      if(feedback)feedback.textContent='Please affirm both work-commute statements.';
      return;
    }
    if(button)button.disabled=true;
    if(feedback)feedback.textContent='Recording work declaration…';
    try{
      const {data:{session}={}}=await client.auth.getSession();
      if(!session?.access_token)throw new Error('Sign-in expired; please sign in again.');
      const response=await fetch(`${cfg.supabaseUrl}/functions/v1/drive-ops`,{
        method:'POST',
        headers:{'content-type':'application/json',authorization:`Bearer ${session.access_token}`,apikey:cfg.publishableKey},
        body:JSON.stringify({action:'attest_fl_work_commute',driver_id:selected.driver_id,
          drive_id:selected.id,expected_revision:selected.drive_revision,
          direct_to_from_work:true,adult_confirms_facts:true})
      });
      const body=await response.json();
      if(!response.ok||body?.ok!==true)throw new Error(body?.error||'Unable to record work declaration.');
      if(feedback)feedback.textContent='Work declaration recorded. Refreshing details…';
      await loadDashboard({quiet:true});
    }catch(error){
      if(feedback)feedback.textContent=error instanceof Error?error.message:'Unable to record work declaration.';
      if(button)button.disabled=false;
    }
  });
  loginForm.addEventListener('submit',async e=>{e.preventDefault();status(loginStatus,'Sending sign-in link…');const email=loginEmail.value.trim();if(!email)return;const route=document.documentElement.dataset.dvRoute||'dv03',redirectPath={dv00:'/log/DV00/',dv01:'/log/DV01/',dv02:'/log/DV02/',dv03:'/log/'}[route]||'/log/';const{error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:`${window.location.origin}${redirectPath}`,shouldCreateUser:false}});if(error){if(isUnregisteredOtpError(error))joinPrompt();else status(loginStatus,'We could not send a sign-in link right now. Please try again.','error')}else status(loginStatus,'Check your email for a secure sign-in link.','success')});
  signOut?.addEventListener('click',async()=>{accessReady=false;await client.auth.signOut();syncAuthUi(false);appMain.classList.add('app-hidden');loginCard.classList.remove('app-hidden');status(loginStatus,'Signed out.')});
  driverSelect?.addEventListener('change',()=>{selectDriver(driverSelect.value).catch(()=>status(loginStatus,'We could not switch drivers. Please try again.','error'))});

  const today=new Date(),dateEl=document.getElementById('drive-date');
  if(dateEl)dateEl.value=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

  syncAuthUi(false);
  client.auth.onAuthStateChange((_e,session)=>{syncAuthUi(!!session);if(!session){accessReady=false;return}if(!accessReady)setTimeout(()=>establishAccess().catch(()=>status(loginStatus,'We could not open your Drive Venture account. Please try again or contact us.','error')),0)});
  client.auth.getSession().then(({data})=>{syncAuthUi(!!data.session);if(data.session)establishAccess().catch(()=>status(loginStatus,'We could not open your Drive Venture account. Please try again or contact us.','error'))});
})();
