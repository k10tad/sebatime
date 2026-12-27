(function () {
    'use strict';
    const data = window.HavenAdventData;
    if (!data || data.days.length !== 24) return;
    const KEY = 'havenAdventV1';
    const $ = id => document.getElementById(id);
    let storageError = '', state = readState(), year = new Date().getFullYear();
    let selected = null, player = null, generation = 0, returnFocus = null, oldOverflow = '';
    let giftRevealed = false, audioFailed = false, backdropState = [], imageSource = '', lastPrompt = '';
    let sceneGeneration = 0, manualScene = null, loadedScenes = [], requestedGift = false, activeSceneId = null;
    let soundtrack = null, soundtrackFailed = false;
    const sceneConfig = window.HavenAdventScenes || {scenes: [], fadeAt: null, gift: null};
    const activeSeason = (now = new Date()) => now.getMonth() === 11 && now.getDate() <= 24;
    function refreshSeason() {
        const active = activeSeason();
        if ($('openAdventIcon')) $('openAdventIcon').hidden = !active;
        if (!active && $('adventInvitation')) $('adventInvitation').hidden = true;
    }
    function readState() {
        try {
            const raw = localStorage.getItem(KEY);
            const value = raw ? JSON.parse(raw) : {years: {}, prompted: ''};
            if (!value || typeof value.years !== 'object' || Array.isArray(value.years) || !value.years) throw Error();
            storageError = "";
            return value;
        } catch (_) { storageError = '保存記録を読み込めません。既存記録を上書きせず、字幕を表示します。'; return {years: {}, prompted: ''}; }
    }
    function save() {
        if(window.HavenRestoringBackup)return false;
        if (storageError.startsWith('保存記録を読み込めません')) return false;
        try { localStorage.setItem(KEY, JSON.stringify(state)); storageError = ''; return true; }
        catch (_) { storageError = '開封状態を保存できません。この画面では読めますが、再読み込みすると失われる可能性があります。'; return false; }
    }
    // Device-local calendar date; past years remain collectible, including after New Year.
    function isUnlocked(y, day, now = new Date()) {
        return Number.isInteger(y) && Number.isInteger(day) && day >= 1 && day <= 24 &&
            (y < now.getFullYear() || (y === now.getFullYear() && now.getMonth() === 11 && day <= now.getDate()));
    }
    function visible(el) { return !!el && !el.closest('[hidden]') && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; }
    function busy() {
        return document.hidden || document.body.classList.contains('splash-active') || !!window.AMiLado?.isActive?.() ||
            (typeof alarmIsRinging !== 'undefined' && alarmIsRinging) ||
            [...document.querySelectorAll('[aria-modal="true"], #huellaOverlay, #huellaViewer, #huellaEntryEditor, #huellaPhotoRegister, #santJordiOverlay')]
                .some(el => !el.closest('#adventDialog') && visible(el));
    }
    const visual = document.querySelector('.haven-presence-visual');
    if (visual) {
        const icon = document.createElement('button');
        icon.type = 'button'; icon.id = 'openAdventIcon'; icon.className = 'advent-icon';
        icon.setAttribute('aria-label', 'Calendrier de l’amourを開く');
        icon.title = 'Calendrier de l’amour';
        icon.innerHTML = `<svg viewBox="0 0 32 34" aria-hidden="true" focusable="false"><rect x="5" y="7" width="22" height="23" rx="4"/><path d="M10 4v6m12-6v6M5 14h22"/><text x="16" y="25" text-anchor="middle">24</text><path d="m28 1 .6 2.4L31 4l-2.4.6L28 7l-.6-2.4L25 4l2.4-.6Z"/></svg>`;
        icon.hidden = !activeSeason();
        icon.addEventListener('click', () => {if (activeSeason()) open();});
        visual.append(icon);
        const invitation = document.createElement('p');
        invitation.id = 'adventInvitation'; invitation.className = 'advent-icon-invitation';
        invitation.setAttribute('role', 'status'); invitation.hidden = true;
        visual.append(invitation);
    }
    const settings = document.createElement('section');
    settings.className = 'settings-panel';
    settings.setAttribute('aria-labelledby', 'adventSettingsTitle');
    settings.innerHTML = `<div class="settings-section-heading"><div><div class="settings-label" lang="fr">CALENDRIER DE L’AMOUR</div><h2 id="adventSettingsTitle">アドベントの記憶</h2></div></div><p class="settings-note">セバスからの24の言葉と、クリスマス・イヴの贈り物。</p><button type="button" id="openAdventSettings" class="settings-inline-button advent-history-button">思い出を開く</button>`;
    const santPanel = document.querySelector('[aria-labelledby="santJordiSettingsTitle"]');
    if (santPanel) santPanel.insertAdjacentElement('afterend', settings);
    else document.querySelector('.settings-about')?.insertAdjacentElement('beforebegin', settings);
    if (!settings.isConnected) document.querySelector('.settings-page-shell')?.append(settings);
    const dialog = document.createElement('dialog');
    dialog.id = 'adventDialog';
    dialog.setAttribute('aria-labelledby', 'adventTitle');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = `<div class="advent-shell"><header class="advent-header"><div><p class="advent-kicker">HAVEN · DECEMBER</p><h2 id="adventTitle" lang="fr">Calendrier de l’amour</h2><p lang="es">24 días, 24 maneras de quererte.</p></div><button type="button" id="adventClose" aria-label="カレンダーを閉じる">閉じる</button></header>
    <div class="advent-scroll"><label class="advent-year">記録の年 <select id="adventYear"></select></label><p id="adventSaveStatus" role="status"></p>
    <section id="adventCalendar"><p>12月1日から、ひとつずつ。過ぎた日の扉は、いつでも開けられる。</p><p id="adventProgress"></p><div id="adventGrid" class="advent-grid"></div></section>
    <article id="adventStory" hidden><button type="button" id="adventBack">24の扉へ戻る</button><h3 id="adventDayTitle" tabindex="-1"></h3><p id="adventScene"></p><div class="advent-stage" id="adventStage" hidden><img id="adventPreviousImage" alt="" aria-hidden="true"><img id="adventImage" alt=""></div><div id="adventGallery" class="advent-gallery" hidden><button type="button" id="adventScenePrev" aria-label="前の写真">‹</button><span id="adventSceneLabel"></span><button type="button" id="adventSceneNext" aria-label="次の写真">›</button><button type="button" id="adventSceneAuto" hidden>音声に合わせる</button></div>
    <div class="advent-controls"><button type="button" id="adventPlay">音声を再生</button><button type="button" id="adventRestart">最初から</button><label>再生位置 <input id="adventSeek" type="range" min="0" max="0" step="0.1" value="0" disabled></label><output id="adventTime">0:00 / 0:00</output></div><p id="adventAudioStatus" role="status"></p>
    <div id="adventJapanese" class="advent-text" lang="ja"></div><details><summary>原文を読む</summary><div id="adventOriginal" class="advent-text"></div></details>
    <button type="button" id="adventCardButton" class="advent-gift-button" hidden><span class="advent-gift-box" aria-hidden="true"><span></span></span><span id="adventGiftLabel">贈り物を開く</span></button><section id="adventCard" class="advent-card" hidden aria-label="クリスマスの記念カード"><p lang="fr"></p><p lang="ja"></p><p class="advent-signature"></p><img id="adventGiftPhoto" class="advent-gift-photo" alt="" hidden></section></article></div></div>`;
    document.body.append(dialog);
    const card = $('adventCard');
    card.children[0].textContent = data.card.original;
    card.children[1].textContent = data.card.ja;
    card.children[2].textContent = data.card.signature;
    function status() { $('adventSaveStatus').textContent = storageError; }
    function years() {
        const current = new Date().getFullYear();
        const values = [...new Set([current, year, ...Object.keys(state.years).map(Number).filter(y => Number.isInteger(y) && y >= 1900 && y <= current)])].sort((a,b) => b-a);
        $('adventYear').replaceChildren(...values.map(y => new Option(`${y}年`, String(y))));
        if (!values.includes(year)) year = current;
        $('adventYear').value = year;
    }
    function grid() {
        const opened = Array.isArray(state.years[year]?.opened) ? state.years[year].opened : [];
        $('adventProgress').textContent = `${year}年 · ${data.days.filter(d => opened.includes(d.day)).length} / 24 開封`;
        $('adventGrid').replaceChildren(...data.days.map(d => {
            const b = document.createElement('button'), unlocked = isUnlocked(year, d.day), done = opened.includes(d.day);
            b.type = 'button'; b.className = 'advent-door'; b.dataset.day = d.day;
            b.classList.toggle('is-opened', done); b.classList.toggle('is-special', d.day === 24);
            b.disabled = !unlocked;
            const number = document.createElement('strong'), text = document.createElement('span');
            number.textContent = String(d.day).padStart(2,'0'); text.textContent = done ? '開封済み' : unlocked ? d.theme : 'まだ先の扉';
            b.append(number, text); b.setAttribute('aria-label', `12月${d.day}日 ${d.theme} ${done ? '開封済み' : unlocked ? '開ける' : 'ロック中'}`);
            b.addEventListener('click', () => showDay(d.day)); return b;
        })); status();
    }
    function stopSoundtrack() {
        if (!soundtrack) return;
        const track = soundtrack; soundtrack = null;
        track.pause(); track.removeAttribute('src'); track.load();
    }
    function pauseSoundtrack() { if (soundtrack) soundtrack.pause(); }
    function syncSoundtrack({start = false} = {}) {
        const config = sceneConfig.soundtrack;
        if (!config?.enabled || !config.src || selected?.day !== 24 || !player || soundtrackFailed || audioFailed) return;
        if (player.paused || player.ended || document.hidden) { pauseSoundtrack(); return; }
        if (!soundtrack) {
            if (!start) return;
            const track = soundtrack = new Audio(config.src);
            track.preload = 'auto'; track.loop = false;
            track.addEventListener('error', () => { if (soundtrack === track) { soundtrackFailed = true; stopSoundtrack(); } });
        }
        const track = soundtrack;
        if (!track) return;
        track.volume = Math.max(0, Math.min(1, Number(config.volume ?? 0.25)));
        if (Number.isFinite(track.duration) && player.currentTime >= track.duration) {track.pause(); return;}
        if (track.readyState >= 1 && Math.abs(track.currentTime - player.currentTime) > 0.35) {
            try { track.currentTime = player.currentTime; } catch (_) {}
        }
        if (start && track.paused) {
            track.play().catch(() => { if (soundtrack === track) { soundtrackFailed = true; stopSoundtrack(); } });
        }
    }
    function stopPlayer() { generation++; stopSoundtrack(); if (player) { player.pause(); player.removeAttribute('src'); player.load(); player = null; } }
    function back() {
        stopPlayer(); selected = null; giftRevealed = false; resetGallery();
        $('adventStory').hidden = true; $('adventCalendar').hidden = false; dialog.classList.remove('advent-special'); grid();
        $('adventYear').disabled = false;
    }
    function open({archive = false, requestedYear = null} = {}) {
        if (dialog.open || busy()) return false;
        state = readState(); refreshSeason(); returnFocus = document.activeElement;
        const now = new Date(), current = now.getFullYear();
        const past = Object.keys(state.years).map(Number).filter(y => Number.isInteger(y) && y >= 1900 && y < current);
        year = Number.isInteger(requestedYear) && requestedYear >= 1900 && requestedYear <= current ? requestedYear : (archive && now.getMonth() !== 11 && past.length ? Math.max(...past) : current);
        years(); back();
        window.HavenAdventAudio?.suspend(); window.HavenVoice?.suspendForAdvent?.();
        oldOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
        backdropState = [...document.body.children].filter(el => el !== dialog && !['SCRIPT','STYLE'].includes(el.tagName)).map(el => [el,el.inert]);
        backdropState.forEach(([el]) => {el.inert = true;});
        dialog.showModal(); $('adventClose').focus(); return true;
    }
    function close({resume = true} = {}) {
        if (!dialog.open) return;
        stopPlayer(); selected = null; resetGallery(); dialog.close(); document.body.style.overflow = oldOverflow;
        backdropState.forEach(([el,inert]) => {el.inert = inert;}); backdropState = [];
        window.HavenAdventAudio?.release(resume); window.HavenVoice?.releaseFromAdvent?.(resume);
        if (returnFocus?.isConnected && resume) returnFocus.focus();
    }
    function showDay(day) {
        if (!isUnlocked(year,day)) return;
        stopPlayer(); resetGallery(); selected = data.days[day-1]; giftRevealed = false; audioFailed = false; soundtrackFailed = false;
        let record = state.years[year];
        if (!record || typeof record !== 'object' || Array.isArray(record)) record = state.years[year] = {opened: []};
        if (!Array.isArray(record.opened)) record.opened = [];
        if (!record.opened.includes(day)) record.opened.push(day);
        save(); status();
        $('adventCalendar').hidden = true; $('adventStory').hidden = false; $('adventYear').disabled = true;
        dialog.classList.toggle('advent-special', day === 24);
        $('adventDayTitle').textContent = `12月${day}日｜${selected.theme}` + (selected.titleOriginal ? '\n' + selected.titleOriginal : '');
        $('adventScene').textContent = selected.scene || ''; $('adventScene').hidden = !selected.scene;
        $('adventJapanese').textContent = selected.ja; $('adventOriginal').textContent = selected.original;
        $('adventOriginal').lang = selected.language;
        if (day === 24) {
            const frenchStart = selected.original.indexOf('Je t’aime.');
            const frenchEnd = selected.original.indexOf('\n\n…\n\nFeliz Navidad', frenchStart);
            if (frenchStart >= 0 && frenchEnd > frenchStart) {
                const french = document.createElement('span');
                french.lang = 'fr'; french.textContent = selected.original.slice(frenchStart, frenchEnd);
                $('adventOriginal').replaceChildren(document.createTextNode(selected.original.slice(0, frenchStart)), french, document.createTextNode(selected.original.slice(frenchEnd)));
            }
        }
        $('adventOriginal').parentElement.open = false;
        $('adventCardButton').hidden = day !== 24; card.hidden = true;
        if (day === 24) loadGallery();
        $('adventPlay').disabled = !selected.audio; $('adventRestart').disabled = !selected.audio;
        $('adventPlay').textContent = '音声を再生';
        $('adventSeek').disabled = true; $('adventSeek').value = 0;
        $('adventTime').textContent = '0:00 / 0:00';
        $('adventAudioStatus').textContent = selected.audio ? '' : '音声はまだ用意されていません。字幕でお楽しみください。';
        sync(); $('adventDayTitle').focus();
    }
    function resetGallery() {
        sceneGeneration++; loadedScenes = []; manualScene = null; imageSource = ''; activeSceneId = null; requestedGift = false;
        for (const id of ['adventImage','adventPreviousImage','adventGiftPhoto']) {
            const img = $(id); img.removeAttribute('src'); img.hidden = true;
        }
        $('adventStage').hidden = true; $('adventGallery').hidden = true;
        $('adventStage').classList.remove('is-dark'); card.hidden = true;
    }
    function loadGallery() {
        const token = sceneGeneration;
        const definitions = (sceneConfig.scenes || []).map((scene, index) => ({...scene, index}));
        // 前の版で画像と秒数を設定済みなら、その2場面も引き継ぐ。
        for (const [id, key] of [['piano','piano'],['sofa','sofa']]) {
            const scene = definitions.find(item => item.id === id);
            if (scene && selected.images?.[key]) {
                scene.src = selected.images[key];
                if (key === 'sofa' && Number.isFinite(selected.cues?.sofa)) scene.at = selected.cues.sofa;
            }
        }
        for (const scene of definitions) {
            const candidates = [scene.src, ...(scene.fallbacks || [])].filter(Boolean);
            const attempt = i => {
                if (token !== sceneGeneration || selected?.day !== 24 || i >= candidates.length) return;
                const probe = new Image();
                probe.onload = () => {
                    if (token !== sceneGeneration || selected?.day !== 24) return;
                    loadedScenes.push({...scene, src:candidates[i]}); loadedScenes.sort((a,b) => a.index - b.index); sync();
                };
                probe.onerror = () => attempt(i+1);
                probe.src = candidates[i];
            };
            attempt(0);
        }
    }
    function syncScene(time) {
        const timed = loadedScenes.filter(s => Number.isFinite(s.at) && s.at >= 0);
        const eligible = timed.filter(s => s.at <= time).sort((a,b) => a.at-b.at || a.index-b.index);
        const scene = loadedScenes.find(s => s.id === manualScene) || eligible.at(-1) || loadedScenes[0];
        const src = scene?.src || '';
        activeSceneId = scene?.id || null;
        if (src !== imageSource) {
            imageSource = src;
            const img = $('adventImage'), previous = $('adventPreviousImage');
            const old = img.getAttribute('src');
            if (old && src) previous.src = old; else previous.removeAttribute('src');
            previous.hidden = !old || !src;
            img.classList.remove('advent-image-arrive');
            img.hidden = !src;
            if (src) { img.alt = scene.label; img.src = src; }
            else img.removeAttribute('src');
        }
        $('adventStage').hidden = !src;
        const fadeAt = sceneConfig.fadeAt ?? selected.cues?.fade;
        $('adventStage').classList.toggle('is-dark', !manualScene && !!player && Number.isFinite(fadeAt) && fadeAt >= 0 && time >= fadeAt);
        const index = loadedScenes.indexOf(scene);
        $('adventGallery').hidden = loadedScenes.length < 2;
        $('adventScenePrev').disabled = index <= 0;
        $('adventSceneNext').disabled = index >= loadedScenes.length - 1;
        $('adventSceneLabel').textContent = scene ? `${index+1} / ${loadedScenes.length} · ${scene.label}` : '';
        $('adventSceneAuto').hidden = !manualScene || !timed.length;
    }
    function stepScene(delta) {
        if (selected?.day !== 24) return;
        const index = loadedScenes.findIndex(s => s.id === activeSceneId);
        const scene = loadedScenes[index + delta];
        if (scene) {manualScene = scene.id; sync();}
    }
    function showGiftPhoto() {
        if (requestedGift || !sceneConfig.gift?.src) return;
        requestedGift = true;
        const token = sceneGeneration, probe = new Image();
        probe.onload = () => {
            if (token !== sceneGeneration || !giftRevealed || selected?.day !== 24) return;
            const img = $('adventGiftPhoto');
            img.alt = sceneConfig.gift.label || 'クリスマスの贈り物';
            img.src = sceneConfig.gift.src; img.hidden = false;
        };
        probe.onerror = () => {if (token === sceneGeneration) $('adventGiftPhoto').hidden = true;};
        probe.src = sceneConfig.gift.src;
    }
    function sync() {
        if (!selected) return;
        const time = player?.currentTime || 0;
        if (selected.day === 24) syncScene(time);
        const opened = !!state.years[year]?.giftOpened;
        const available = selected.day === 24 && (!player || player.ended || audioFailed || (opened && player.paused));
        $('adventGiftLabel').textContent = opened ? '贈り物をもう一度見る' : (!player ? '音声なしで贈り物を開く' : '贈り物を開く');
        $('adventCardButton').hidden = !available || giftRevealed;
        card.hidden = selected.day !== 24 || !giftRevealed;
        if (player) {
            const duration = Number.isFinite(player.duration) ? player.duration : 0;
            $('adventSeek').max = duration; $('adventSeek').disabled = !duration; $('adventSeek').value = time;
            $('adventTime').textContent = `${format(time)} / ${format(duration)}`;
            $('adventPlay').textContent = player.paused ? '音声を再生' : '一時停止';
        }
    }
    function format(sec) { sec = Math.floor(sec); return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`; }
    function applyVolume() {
        if (!player) return;
        let settings = {}, fallback = 72;
        try { settings = JSON.parse(localStorage.getItem('havenSettings')) || {}; fallback = localStorage.getItem('havenVoiceVolume') ?? 72; } catch (_) {}
        player.volume = Math.max(0, Math.min(1, Number(settings.voiceVolume ?? fallback) / 100 || 0));
    }
    async function play() {
        if (!selected?.audio || !dialog.open || document.hidden) return;
        if (player && !player.paused) {generation++; player.pause(); pauseSoundtrack(); $('adventAudioStatus').textContent = '一時停止'; sync(); return;}
        manualScene = null; audioFailed = false;
        if (!player) {
            player = new Audio(selected.audio); player.preload = 'metadata';
            const local = player;
            ['timeupdate','loadedmetadata','seeked','pause','play','ended'].forEach(event => local.addEventListener(event, () => {if (player === local) { sync(); syncSoundtrack(); if(event === "ended") { $("adventAudioStatus").textContent = "再生終了"; if (selected?.day === 24 && !$("adventCardButton").hidden) $("adventCardButton").scrollIntoView({block:"nearest"}); } }}));
            local.addEventListener('error', () => {if(player === local) {audioFailed = true; pauseSoundtrack(); $('adventAudioStatus').textContent = '音声を読み込めませんでした。素材の配置や通信を確認してください。字幕は読めます。'; sync();}});
        }
        if (player.error) player.load();
        if (player.ended) player.currentTime = 0;
        applyVolume(); const local = player, run = ++generation;
        $('adventAudioStatus').textContent = '音声を読み込み中…';
        try {await local.play(); if(run !== generation || player !== local || !dialog.open || document.hidden) {local.pause(); return;}
            $('adventAudioStatus').textContent = '再生中'; sync(); syncSoundtrack({start:true});
        } catch (error) { if(run !== generation || player !== local) return;
            audioFailed = true; pauseSoundtrack(); sync();
            $('adventAudioStatus').textContent = error.name === 'NotAllowedError' ? 'ブラウザが再生を許可しませんでした。再生ボタンをもう一度押してください。字幕は読めます。' : error.name === 'AbortError' ? '再生を中断しました。再生ボタンから再開できます。' : '音声を読み込めませんでした。素材の配置や通信を確認してください。字幕は読めます。';
        }
    }
    $('adventImage').addEventListener('load', () => { $('adventImage').classList.add('advent-image-arrive'); });
    $('adventImage').addEventListener('error', () => {
        if (!imageSource || $('adventImage').getAttribute('src') !== imageSource) return;
        loadedScenes = loadedScenes.filter(s => s.id !== activeSceneId); imageSource = ''; sync();
    });
    $('adventGiftPhoto').addEventListener('error', () => { $('adventGiftPhoto').hidden = true; });
    $('adventScenePrev').addEventListener('click', () => stepScene(-1));
    $('adventSceneNext').addEventListener('click', () => stepScene(1));
    $('adventSceneAuto').addEventListener('click', () => {manualScene = null; sync();});
    $('adventPlay').addEventListener('click',play);
    $('adventRestart').addEventListener('click', () => {if(player) player.currentTime = 0; manualScene = null; sync(); if(!player || player.paused) play();});
    $('adventSeek').addEventListener('input',e => {if(player && Number.isFinite(player.duration)) {manualScene = null; player.currentTime = Number(e.target.value); sync();}});
    $('adventCardButton').addEventListener('click', () => {
        if (selected?.day !== 24 || !isUnlocked(year, 24) || $('adventCardButton').hidden) return;
        state.years[year].giftOpened = true; save(); status();
        giftRevealed = true; showGiftPhoto(); sync();
        card.scrollIntoView({block:'nearest'}); card.focus();
    });
    card.setAttribute('tabindex', '-1');
    $('adventBack').addEventListener('click', () => {const day = selected?.day; back(); $('adventGrid').querySelector(`[data-day="${day}"]`)?.focus();});
    $('adventClose').addEventListener('click', () => close());
    dialog.addEventListener('cancel', e => {e.preventDefault(); close();});
    $('adventYear').addEventListener('change',e => {year = Number(e.target.value); grid();});
    $('openAdventSettings').addEventListener('click',() => open({archive:true}));
    $('voiceVolume')?.addEventListener('input',applyVolume);
    document.addEventListener('visibilitychange', () => {if(!document.hidden) refreshSeason(); if(document.hidden && player) {generation++; player.pause(); pauseSoundtrack(); $('adventAudioStatus').textContent = 'バックグラウンド移行で一時停止しました。再生ボタンから続けられます。';} else if(dialog.open && !selected) {years(); grid();}});
    window.addEventListener('pagehide', () => {if(dialog.open) close({resume:false});});
    // Inline invitation only: no unsolicited modal, no focus movement.
    function invite() {
        if(window.HavenRestoringBackup)return;
        refreshSeason();
        if (!$('adventInvitation')) return;
        const now = new Date(), date = `${now.getFullYear()}-${now.getMonth()+1}-${now.getDate()}`;
        if (!activeSeason(now)) {$('adventInvitation').hidden = true; return;}
        if (dialog.open || busy() || document.body.dataset.havenPage !== 'home') return;
        if (state.prompted === date || lastPrompt === date) return;
        $('adventInvitation').textContent = `12月${now.getDate()}日の扉を開けられます。`;
        $('adventInvitation').hidden = false; state.prompted = date; lastPrompt = date; save();
    }
    let gridDate = new Date().toDateString();
    setInterval(() => {
        invite();
        const date = new Date().toDateString();
        if (date !== gridDate && dialog.open && !selected) {years(); grid();}
        gridDate = date;
    }, 15000);
    setTimeout(invite, 10000);
    // Use exactly the original player, subtitles, photos and soundtrack.
    function openArchiveDay(y, day) {
        if (!isUnlocked(y, day)) return false;
        const start = window.getHavenEventArchiveStart?.();
        const date = new Date(y, 11, day);
        if (!start || date < start || !data.days[day-1]?.audio) return false;
        if (!open({archive:true, requestedYear:y})) return false;
        showDay(day);
        play();
        return true;
    }
    window.HavenAdvent = {open, close, isOpen: () => dialog.open, isUnlocked, openArchiveDay};
})();
