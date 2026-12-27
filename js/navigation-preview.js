/* Haven navigation prototype. Existing feature scripts, saved-record schema,
   and media are kept intact. The app retains its existing browser storage. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const q = (s, r=document) => r.querySelector(s);
  const body = document.body;
  body.classList.add('haven-navigation-preview');
  const pages = $('appPages');
  const home = $('homePage');
  const dashboard = q('.haven-dashboard', home);
  const brandMark = q('.orion-mark', dashboard);
  const brandName = q('h1', dashboard);
  const oldNav = q('.bottom-nav');
  const living = q('[data-page-target="home"]',oldNav);
  const bedroom = q('[data-page-target="sleep"]',oldNav);
  const settingsNav = q('[data-page-target="settings"]',oldNav);
  const weather = $('weather-card');
  const weatherPlace = q('.weather-location');
  const session = q('.session-card', dashboard);
  const settingsPage = $('settingsPage');
  // One header for both rooms. Move the actual nodes so their IDs, events and
  // current weather/clock rendering remain connected to the original code.
  const header = document.createElement('header');
  header.className = 'haven-preview-header';
  header.innerHTML = '<div class="haven-preview-topbar"><div class="haven-preview-brand"><div class="haven-preview-brand-mark"></div><div class="haven-preview-name"></div></div><div class="haven-preview-time"><div id="clock" aria-label="現在時刻">--:--:--</div></div></div><nav class="haven-room-tabs" aria-label="部屋の切り替え"></nav><div class="haven-weather-slot"></div>';
  q('.haven-preview-brand-mark',header).append(brandMark);
  q('.haven-preview-name',header).append(brandName);
  const tabbar=q('.haven-room-tabs',header);
  tabbar.append(living,bedroom);
  const weatherSlot=q('.haven-weather-slot',header);
  // Match Ryadom's strip exactly: location inside the card at left, temperature
  // at right, details beneath. Date belongs with the clock, not the weather.
  if(weatherPlace) {
    const date=q('#date',weatherPlace);
    if(date) q('.haven-preview-time',header).append(date);
    weatherPlace.className='haven-weather-location';
    weather.prepend(weatherPlace);
  }
  weatherSlot.append(weather);
  const weatherDetails=document.createElement('div');
  weatherDetails.id='havenWeatherDetails';
  weatherDetails.className='haven-weather-details';
  weatherDetails.innerHTML='<span id="havenWeatherCondition">天気を確認中</span><span id="havenFeelsLike">体感 --°</span><span class="haven-pressure-combined"><span id="havenWeatherTrend"> -- / 3h</span></span><span id="havenUvIndex">UV --</span><span id="havenPm25">PM2.5 --</span>';
  q('.haven-pressure-combined',weatherDetails).prepend(q('#pressure',weather));
  // Humidity remains available in the weather settings without crowding the strip.
  const humidity=q('#humidity',weather);
  if(humidity) {humidity.classList.add('haven-weather-settings-humidity');q('[aria-labelledby="weatherSettingsTitle"]',settingsPage).append(humidity);}
  for(const id of ['weather-icon','pressure-level'])q('#'+id,weather).hidden=true;
  weather.append(weatherDetails);
  weather.setAttribute('role','button');
  weather.setAttribute('tabindex','0');
  weather.setAttribute('aria-label','天気・地域設定を開く');
  pages.before(header);
  const makeDialog = (id,title,subtitle) => {
    const dialog=document.createElement('dialog');
    dialog.id=id;
    dialog.className='haven-preview-sheet';
    dialog.innerHTML='<div class="haven-preview-sheet-body"><div class="haven-sheet-grip" aria-hidden="true"></div><header class="haven-sheet-header"><div><div class="haven-sheet-kicker">'+subtitle+'</div><h2>'+title+'</h2></div><button class="haven-sheet-close" type="button" aria-label="閉じる">×</button></header><div class="haven-sheet-content"></div></div>';
    dialog.setAttribute('aria-label',title);
    const close = () => { if(dialog.open) dialog.close(); };
    q('.haven-sheet-close',dialog).addEventListener('click',close);
    dialog.addEventListener('click', e=>{ if(e.target===dialog) close(); });
    dialog.addEventListener('close',()=> {
      if(!document.querySelector('.haven-preview-sheet[open]')) {
        body.classList.remove('haven-preview-sheet-open');
        document.querySelectorAll('[data-preview-sheet],#havenAlarmLauncher').forEach(b=>b.classList.remove('active'));
      }
    });
    body.append(dialog);
    return {dialog, content:q('.haven-sheet-content',dialog), close};
  };
  let currentSheet=null;
  const showSheet = (sheet,launcher) => {
    if (currentSheet?.dialog.open && currentSheet!==sheet) {
      document.querySelectorAll('[data-preview-sheet],#havenAlarmLauncher').forEach(b=>b.classList.remove('active'));
      currentSheet.close();
    }
    currentSheet=sheet;
    if (!sheet.dialog.open) sheet.dialog.showModal();
    body.classList.add('haven-preview-sheet-open');
    if(launcher) launcher.classList.add('active');
    sheet.dialog.scrollTop=0;
    sheet.content.scrollTop=0;
  };
  const work = makeDialog('havenWorkSheet','作業・休憩','WORK SESSION');
  const workFrame=document.createElement('div');
  workFrame.className='haven-dashboard haven-work-frame';
  workFrame.append(session);
  work.content.append(workFrame);
  const weekly=document.createElement('button');
  weekly.type='button';
  weekly.className='haven-preview-weekly';
  weekly.textContent='週間の記録を見る';
  weekly.addEventListener('click',() => {
    work.close();
    if(typeof window.HavenWeeklyReview?.show==='function') window.HavenWeeklyReview.show();
  });
  work.content.append(weekly);
  const workSummary=document.createElement('button');
  workSummary.type='button';
  workSummary.className='haven-preview-work-summary';
  workSummary.innerHTML='<span class="haven-preview-work-symbol" aria-hidden="true">◷</span><span><strong>Work Session</strong><small id="previewWorkStatus">待機中</small></span><span id="previewWorkTime">00:00:00</span>';
  dashboard.append(workSummary);
  const reflectWork = () => {
    $('previewWorkStatus').textContent=$('sessionStatus').textContent;
    $('previewWorkTime').textContent=$('workTime').textContent;
  };
  const sessionObserver=new MutationObserver(reflectWork);
  for (const id of ['sessionStatus','workTime','breakTime']) sessionObserver.observe($(id),{childList:true,characterData:true,subtree:true});
  reflectWork();
  // Keep the original alarm controls and storage, but put them in a compact sheet.
  const alarm = makeDialog('havenAlarmSheet','起床アラーム','DESPERTADOR');
  const alarmPanel=q('.alarm-panel');
  const alarmLauncher=document.createElement('button');
  alarmLauncher.id='havenAlarmLauncher'; alarmLauncher.type='button';
  alarmLauncher.className='haven-alarm-launcher';
  alarmLauncher.setAttribute('aria-label','起床アラームの設定を開く');
  alarmLauncher.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="10"/><path d="M16 10v7l4 2M8 7l-3 4m19-4 3 4M9 26l-2 3m16-3 2 3"/><circle cx="16" cy="17" r="1"/></svg><span><strong>Despertador</strong><small>目覚まし</small></span><span id="havenAlarmSummary">OFF</span>';
  alarmPanel.before(alarmLauncher);
  alarm.content.append(alarmPanel);
  q('.sleep-label',alarmPanel).hidden=true;
  $('alarmTitle').classList.add('haven-preview-hide-heading');
  const reflectAlarm=()=>{
    const enabled=localStorage.getItem('havenAlarmEnabled')==='true';
    const ringing=!$('alarmRingingPanel').hidden;
    const snooze=Number(localStorage.getItem('havenAlarmSnoozeUntil'))>Date.now();
    $('havenAlarmSummary').textContent=ringing?'起床':enabled?(snooze?'あと5分':localStorage.getItem('havenAlarmTime')||'07:30'):'OFF';
    alarmLauncher.classList.toggle('is-armed',enabled);
    alarmLauncher.classList.toggle('is-ringing',ringing);
  };
  alarmLauncher.addEventListener('click',()=>showSheet(alarm,alarmLauncher));
  new MutationObserver(reflectAlarm).observe($('alarmStatus'),{childList:true,subtree:true});
  new MutationObserver(()=>{
    reflectAlarm();
    if(!$('alarmRingingPanel').hidden){
      showSheet(alarm,alarmLauncher);
      $('alarmWakeButton').focus({preventScroll:true});
    }else if(alarm.dialog.open) alarm.close();
  }).observe($('alarmRingingPanel'),{attributes:true,attributeFilter:['hidden']});
  $('saveAlarm').addEventListener('click',()=>setTimeout(()=>{reflectAlarm();if($('alarmRingingPanel').hidden)alarm.close();},0));
  alarm.dialog.addEventListener('cancel',e=>{if(!$('alarmRingingPanel').hidden)e.preventDefault();});
  q('.haven-sheet-close',alarm.dialog).addEventListener('click',e=>{if(!$('alarmRingingPanel').hidden){e.stopImmediatePropagation();e.preventDefault();}},true);
  alarm.dialog.addEventListener('click',e=>{if(e.target===alarm.dialog&&!$('alarmRingingPanel').hidden)e.stopImmediatePropagation();},true);
  reflectAlarm();
  const settings = makeDialog('havenSettingsSheet','Settings','HAVEN');
  settingsPage.classList.remove('app-page');
  settingsPage.classList.add('haven-preview-settings-content');
  settingsPage.removeAttribute('aria-hidden');
  // Preserve original panel IDs and handlers, but close back to the current room.
  q('.settings-page-header',settingsPage).classList.add('haven-preview-hide-heading');
  const settingsBack=q('[data-go-page="home"]', settingsPage);
  settingsBack.removeAttribute('data-go-page');
  settingsBack.textContent='閉じる';
  settingsBack.addEventListener('click', settings.close);
  settings.content.append(settingsPage);
  // These original features display their own overlays. Close the top-layer
  // settings sheet before invoking them, so neither overlay is hidden behind it.
  settingsPage.addEventListener('click',e=>{
    if(e.target.closest('.sant-jordi-settings-button,#openAdventSettings')) settings.close();
  },true);
  const navButton=(label,aria,icon,action) => {
    const b=document.createElement('button');
    b.type='button';
    b.className='nav-button';
    b.setAttribute('aria-label',aria);
    b.innerHTML=icon+'<span class="nav-label">'+label+'</span>';
    b.addEventListener('click',()=>action(b));
    return b;
  };
  const svg=(markup,extra='')=>'<svg class="nav-icon '+extra+'" viewBox="0 0 36 28" aria-hidden="true">'+markup+'</svg>';
  const vestigio=navButton('Vestigio','Vestigioを開く',svg('<path d="M4 5 Q12 3 18 7 Q24 3 32 5 V23 Q24 21 18 25 Q12 21 4 23 Z M18 7 V25 M9 9 14 12 9 19 M14 12 15 8"/><circle cx="9" cy="9" r="1.1"/><circle cx="14" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.1"/>'),()=>$('openHuella').click());
  const diga=navButton('Diga','Digaを開く',svg('<path d="M3 8 Q3 5 7 5 H29 Q33 5 33 9 V18 Q33 22 29 22 H14 L8 26 V22 H7 Q3 22 3 18 Z M12 14 H12.1 M18 14 H18.1 M24 14 H24.1"/><circle cx="12" cy="14" r="1.2"/><circle cx="18" cy="14" r="1.2"/><circle cx="24" cy="14" r="1.2"/>'),()=>$('openPrivateNote').click());
  const workNav=navButton('Work','作業・休憩パネルを開く',svg('<circle cx="18" cy="14" r="10"/><path d="M18 7 V14 L23 17 M18 1 V3 M18 25 V27"/>','nav-icon-compass'),b=>showSheet(work,b));
  workNav.dataset.previewSheet='work';
  settingsNav.removeAttribute('data-page-target');
  settingsNav.dataset.previewSheet='settings';
  settingsNav.addEventListener('click',()=>showSheet(settings,settingsNav));
  oldNav.replaceChildren(vestigio,diga,workNav,settingsNav);
  oldNav.setAttribute('aria-label','Havenの機能');
  workSummary.addEventListener('click',()=>showSheet(work,workNav));
  weather.addEventListener('click',()=>showSheet(settings,settingsNav));
  weather.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();showSheet(settings,settingsNav);} });
  const rail=q('.haven-side-rail');
  const portrait=q('.haven-presence-visual',home);
  if(rail&&portrait) portrait.append(rail);
  // Vestigio and Diga keep their original ID, markup and all functions. The
  // dock adds quick access, and an overlay observer updates selected state.
  const overlayState=()=> {
    vestigio.classList.toggle('active',!$('huellaOverlay').hidden);
    diga.classList.toggle('active',!$('privateNoteOverlay').hidden);
  };
  const overlayObserver=new MutationObserver(overlayState);
  for(const id of ['huellaOverlay','privateNoteOverlay']) overlayObserver.observe($(id),{attributes:true,attributeFilter:['hidden']});
  const roomState=()=> {
    for(const b of [living,bedroom]) b.setAttribute('aria-pressed', String(b.dataset.pageTarget===body.dataset.havenPage));
  };
  new MutationObserver(roomState).observe(body,{attributes:true,attributeFilter:['data-haven-page']});
  roomState();
  // The original launch controls stay in the DOM for existing module listeners;
  // their visible shortcuts are now exclusively in the bottom navigation.
  for (const id of ['openHuella','openPrivateNote']) {
    const original=$(id);
    original.hidden=true;
    original.setAttribute('aria-hidden','true');
  }

  // Third notebook tab: a place for the existing seasonal archives and future
  // commemorative events. No storage keys, histories, or event engines change.
  const journal=q('.huella-journal');
  const archiveTab=document.createElement('button');
  archiveTab.id='huellaEventsTab'; archiveTab.type='button';
  archiveTab.innerHTML='<span lang="es">Efemérides</span><small>記念日</small>';
  archiveTab.setAttribute('aria-pressed','false');
  q('.huella-mode-tabs',journal).append(archiveTab);
  const archive=document.createElement('section');
  archive.id='huellaEventsPanel';archive.className='haven-efemerides';archive.hidden=true;
  archive.setAttribute('aria-label','Efemérides 記念日の記録');
  archive.innerHTML='<header class="efemerides-header"><span lang="es">EFEMÉRIDES</span><h3>記念日の記録</h3><p>忘れたくない日を、ここに残しておけ。</p></header><div class="efemerides-list" id="huellaEventsList"></div>';
  $('huellaCalendarPanel').after(archive);
  // Stop the inline anniversary voice when its view is left or rebuilt.
  let milestoneAudio=null;
  const stopMilestone=()=>{if(milestoneAudio){milestoneAudio.pause();try{milestoneAudio.currentTime=0;}catch(_){}}};
  $('closeHuella').addEventListener('click',stopMilestone);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMilestone();});
  window.addEventListener('pagehide',stopMilestone);
  const renderDialogueArchive=()=>{
    const year=$('havenEventYear'), records=$('havenEventRecords');
    if(!year || !records || typeof window.getHavenEventArchive!=='function')return;
    // Rebuild the allowed years whenever the archive is opened. The start
    // date may have been corrected in Settings since the last visit.
    const start=window.getHavenEventArchiveStart();
    const nowYear=new Date().getFullYear();
    const allowed=[];
    for(let y=nowYear;y>=start.getFullYear();y--)allowed.push(String(y));
    const previous=year.value;
    if(JSON.stringify([...year.options].map(o=>o.value))!==JSON.stringify(allowed)){
      year.replaceChildren();
      for(const y of allowed){const option=document.createElement('option');option.value=y;option.textContent=y+'年';year.append(option);}
      if(allowed.includes(previous))year.value=previous;
    }
    const period=$('havenEventPeriod');
    if(period)period.textContent=start.toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'})+'から今日まで';
    const entries=window.getHavenEventArchive(Number(year.value));
    const selectedYear=Number(year.value);
    const now=new Date(), today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const adventDays=(window.HavenAdventData?.days||[]).filter(day=>{
      const date=new Date(selectedYear,11,day.day);
      return day.audio&&date>=start&&date<=today&&window.HavenAdvent?.isUnlocked(selectedYear,day.day,now);
    });
    const hundred=new Date(start.getFullYear(),start.getMonth(),start.getDate()+99);
    const milestone=hundred.getFullYear()===selectedYear&&hundred<=today?window.HavenVoice?.lines?.milestone?.[0]:null;
    if(milestone)entries.push({id:'day-100',name:'寄り添い100日目',month:hundred.getMonth()+1,day:hundred.getDate(),groups:[{label:'100日目のボイス',lines:[milestone[2]],voice:milestone}],giftKnown:true});
    entries.sort((a,b)=>b.month-a.month||b.day-a.day);
    stopMilestone();milestoneAudio=null;
    records.replaceChildren();
    if(!entries.length&&!adventDays.length){records.textContent='この年の記録はまだない。';return;}
    for(const entry of entries){
      const detail=document.createElement('details');
      detail.className='haven-event-dialogue';
      const summary=document.createElement('summary');
      const date=document.createElement('span');date.className='haven-event-record-date';
      date.textContent=String(entry.month).padStart(2,'0')+'.'+String(entry.day).padStart(2,'0');
      const name=document.createElement('span');name.textContent=entry.name;
      const count=document.createElement('small');count.textContent=entry.groups.reduce((n,g)=>n+g.lines.length,0)+'件';
      summary.append(date,name,count);detail.append(summary);
      for(const group of entry.groups){
        const block=document.createElement('section');block.className='haven-event-phase';
        const title=document.createElement('h4');title.textContent=group.label;block.append(title);
        for(const line of group.lines){const p=document.createElement('p');p.textContent=line;block.append(p);}
        if(group.voice){
          const audio=new Audio('voice/milestone/'+group.voice[0]);audio.preload='none';milestoneAudio=audio;
          const controls=document.createElement('div');controls.className='haven-archive-milestone-controls';
          const button=document.createElement('button');button.type='button';button.className='haven-archive-voice-label';button.textContent='▶ 再生';button.setAttribute('aria-label','100日目のボイスを再生');
          const status=document.createElement('output');status.setAttribute('role','status');status.textContent='ボイス付き';
          const sync=()=>{button.textContent=audio.paused?'▶ 再生':'一時停止';button.setAttribute('aria-label',audio.paused?'100日目のボイスを再生':'100日目のボイスを一時停止');};
          audio.addEventListener('play',()=>{sync();status.textContent='再生中';});
          audio.addEventListener('pause',()=>{sync();status.textContent=audio.ended?'再生終了':'一時停止';});
          audio.addEventListener('ended',()=>{sync();status.textContent='再生終了';});
          audio.addEventListener('error',()=>{sync();status.textContent='音声を読み込めませんでした。';});
          button.addEventListener('click',async()=>{
            if(!audio.paused){audio.pause();return;}
            if(audio.ended)audio.currentTime=0;
            if(!await window.HavenVoice.playArchiveAudio(audio))status.textContent='再生できませんでした。もう一度お試しください。';
          });
          detail.addEventListener('toggle',()=>{if(!detail.open)audio.pause();});
          controls.append(button,status);block.append(controls);
          const original=document.createElement('details');const heading=document.createElement('summary');heading.textContent='原文を読む';const phrase=document.createElement('p');phrase.lang='es';phrase.textContent=group.voice[1];original.append(heading,phrase);block.append(original);
        }
        detail.append(block);
      }
      if(!entry.giftKnown){const p=document.createElement('p');p.className='haven-event-archive-note';p.textContent='この年の贈り物の記録がないため、書名や花は共通の表現で表示しています。';detail.append(p);}
      records.append(detail);
    }
    if(adventDays.length){
      const collection=document.createElement('details');
      collection.id='havenAdventVoiceArchive';collection.className='haven-event-dialogue';
      const heading=document.createElement('summary');
      const date=document.createElement('span');date.className='haven-event-record-date';date.textContent='12月';
      const name=document.createElement('span');name.textContent='アドベントのボイス';
      const count=document.createElement('small');count.textContent=adventDays.length+'件';
      heading.append(date,name,count);collection.append(heading);
      const list=document.createElement('div');list.className='haven-archive-voice-list';
      for(const day of adventDays.slice().reverse()){
        const button=document.createElement('button');button.type='button';button.className='haven-archive-voice-button';button.dataset.adventDay=String(day.day);
        const label=document.createElement('span');label.textContent='12/'+String(day.day).padStart(2,'0')+' · '+day.theme;
        const playLabel=document.createElement('span');playLabel.className='haven-archive-voice-label';playLabel.textContent='▶ 再生';
        button.append(label,playLabel);button.setAttribute('aria-label',label.textContent+'のボイスを再生');
        button.addEventListener('click',()=>{
          stopMilestone();$('closeHuella').click();
          const restore=()=>{
            $('openHuella').click();archiveTab.click();
            const restored=$('havenAdventVoiceArchive');
            if(restored){restored.open=true;restored.querySelector('[data-advent-day="'+day.day+'"]')?.focus({preventScroll:true});}
          };
          if(!window.HavenAdvent?.openArchiveDay(selectedYear,day.day)){restore();return;}
          const dialog=$('adventDialog');
          const observer=new MutationObserver(()=>{if(!dialog.open){observer.disconnect();restore();}});
          observer.observe(dialog,{attributes:true,attributeFilter:['open']});
        });
        list.append(button);
      }
      collection.append(list);records.append(collection);
    }
  };
  const setArchive=(mode)=>{
    const active=mode==='archive';
    if(!active)stopMilestone();
    archive.hidden=!active;archiveTab.classList.toggle('active',active);
    archiveTab.setAttribute('aria-pressed',String(active));
    $('huellaAlbumTab').setAttribute('aria-pressed',String(mode==='album'));
    $('huellaCalendarTab').setAttribute('aria-pressed',String(mode==='calendar'));
    if(active) {
      $('huellaAlbumPanel').hidden=true;$('huellaCalendarPanel').hidden=true;
      $('huellaAlbumTab').classList.remove('active');$('huellaCalendarTab').classList.remove('active');
      journal.scrollTop=0;
      if($('havenEventWordArchive')?.open)renderDialogueArchive();
      archive.querySelectorAll('.efemerides-entry').forEach(el=>{el.scrollTop=0;});
    }
  };
  archiveTab.addEventListener('click',()=>setArchive('archive'));
  $('huellaAlbumTab').addEventListener('click',()=>setArchive('album'),true);
  $('huellaCalendarTab').addEventListener('click',()=>setArchive('calendar'),true);
  $('openHuella').addEventListener('click',()=>setArchive('album'),true);

  // Move actual existing archive panels *after* both legacy event scripts have
  // created their controls. Keep their IDs, original click listeners and data.
  const installEvents=()=>{
    const list=$('huellaEventsList');
    let returning=null;
    const resumeArchive=()=>{
      if(!returning)return;
      const entry=returning;returning=null;
      $('openHuella').click();archiveTab.click();
      entry.button.focus({preventScroll:true});
    };
    const addEvent=(titleId,buttonSelector,kind,date)=>{
      const section=q('[aria-labelledby="'+titleId+'"]');
      if(!section)return;
      const button=q(buttonSelector,section);
      const label=document.createElement('div');
      label.className='efemerides-date';
      label.textContent=date;
      section.classList.add('efemerides-entry');
      section.prepend(label);
      list.append(section);
      const eventView=kind==='advent'?$('adventDialog'):$('santJordiOverlay');
      const isOpen=()=>kind==='advent'?eventView.open:!eventView.hidden;
      // The original Advent guard deliberately rejects opening over a visible
      // notebook. Close that overlay first, and restore this exact tab after
      // the original detail view closes.
      button.addEventListener('click',()=>{
        returning={button,kind};
        $('closeHuella').click();
        setTimeout(()=>{if(returning?.kind===kind&&!isOpen())resumeArchive();},0);
      },true);
      new MutationObserver(()=>{
        if(returning?.kind===kind&&!isOpen())resumeArchive();
      }).observe(eventView,{attributes:true,attributeFilter:[kind==='advent'?'open':'hidden']});
    };
    addEvent('adventSettingsTitle','#openAdventSettings','advent','01–24 DICIEMBRE');
    addEvent('santJordiSettingsTitle','.sant-jordi-settings-button','sant','23 ABRIL');
    if(!list.children.length) list.textContent='まだ記念日の記録はない。';
    const words=document.createElement('details');
    words.id='havenEventWordArchive';words.className='haven-event-word-archive';
    words.innerHTML='<summary><span class="efemerides-date">PALABRAS DE ESOS DÍAS</span><strong>あの日の言葉</strong><span>記念日や季節の限定セリフ・ボイスを見返す</span></summary><div class="haven-event-word-body"><label for="havenEventYear">年</label><select id="havenEventYear"></select><p class="haven-event-archive-note"><span id="havenEventPeriod"></span><br>一緒に過ごした期間に用意されていたセリフ。実際の表示履歴ではありません。</p><div id="havenEventRecords"></div></div>';
    list.append(words);
    const yearSelect=$('havenEventYear');
    yearSelect.addEventListener('change',renderDialogueArchive);
    words.addEventListener('toggle',()=>{if(words.open)renderDialogueArchive();else stopMilestone();});

    // Preserve seasonal messages, without another button over the photograph.
    const invite=$('adventInvitation');
    if(invite) dashboard.before(invite);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded', installEvents,{once:true});
  else installEvents();
})();
