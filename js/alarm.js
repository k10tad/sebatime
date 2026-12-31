//========================
// Haven Alarm Engine
// 時刻判定・アラーム・スヌーズだけを管理する
//========================

const HAVEN_ALARM_KEYS = {
    time: "havenAlarmTime",
    enabled: "havenAlarmEnabled",
    lastTriggered: "havenAlarmLastTriggered",
    snoozeUntil: "havenAlarmSnoozeUntil",
    schedule: "havenAlarmScheduleV1"
};

const alarmTimeInput = document.getElementById("alarmTime");
const alarmEnabledInput = document.getElementById("alarmEnabled");
const saveAlarmButton = document.getElementById("saveAlarm");
const alarmStatus = document.getElementById("alarmStatus");
const alarmCountdown = document.getElementById("alarmCountdown");
const alarmRingingPanel = document.getElementById("alarmRingingPanel");
const alarmWakeMessage = document.getElementById("alarmWakeMessage");
const alarmWakeButton = document.getElementById("alarmWakeButton");
const alarmSnoozeButton = document.getElementById("alarmSnoozeButton");

let alarmCheckTimer = null;
let alarmIsRinging = false;
const HAVEN_ALARM_GRACE_MS = 15 * 60 * 1000;

function getSavedAlarmTime() {
    return localStorage.getItem(HAVEN_ALARM_KEYS.time) || "07:30";
}

function isSavedAlarmEnabled() {
    return localStorage.getItem(HAVEN_ALARM_KEYS.enabled) === "true";
}

function getSnoozeUntil() {
    const value = Number(localStorage.getItem(HAVEN_ALARM_KEYS.snoozeUntil));
    return Number.isFinite(value) && value > 0 ? value : null;
}

function getNextAlarmDate(timeText, now = new Date()) {
    if (!/^\d{2}:\d{2}$/.test(timeText)) return null;
    const [hour, minute] = timeText.split(":").map(Number);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;

    const next = new Date(now.getTime());
    next.setHours(hour, minute, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next;
}

function formatRemaining(milliseconds) {
    const totalMinutes = Math.max(1, Math.ceil(milliseconds / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (!hours) return `あと ${minutes}分`;
    if (!minutes) return `あと ${hours}時間`;
    return `あと ${hours}時間 ${minutes}分`;
}

function alarmMinuteKey(date) {
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}
function getAlarmSchedule(rearm = false) {
    const sleepStartedAt = Number(localStorage.getItem("havenSleepStartedAt"));
    const time = getSavedAlarmTime();
    if (!sleepStartedAt || !isSavedAlarmEnabled()) return null;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(HAVEN_ALARM_KEYS.schedule)); } catch (_) {}
    if (!rearm && saved?.sleepStartedAt === sleepStartedAt && saved.time === time && Number.isFinite(saved.target)) return saved;
    const target = getNextAlarmDate(time, new Date(rearm ? Date.now() : sleepStartedAt))?.getTime();
    if (!Number.isFinite(target)) return null;
    const fired = !rearm && localStorage.getItem(HAVEN_ALARM_KEYS.lastTriggered) === alarmMinuteKey(new Date(target));
    saved = {sleepStartedAt,time,target,fired};
    localStorage.setItem(HAVEN_ALARM_KEYS.schedule,JSON.stringify(saved));
    return saved;
}
function getAlarmTarget() {
    return getSnoozeUntil() || getAlarmSchedule()?.target || getNextAlarmDate(getSavedAlarmTime())?.getTime() || null;
}

function updateAlarmPreview() {
    if (!alarmStatus || !alarmCountdown) return;

    if (!isSavedAlarmEnabled()) {
        alarmStatus.textContent = "アラームは設定されていません";
        alarmCountdown.textContent = "";
        return;
    }

    const snooze = getSnoozeUntil();
    const schedule = getAlarmSchedule();
    const target = getAlarmTarget();
    const missed = target && Date.now()-target > HAVEN_ALARM_GRACE_MS;
    alarmStatus.textContent = missed ? "予定時刻を過ぎた。標準の時計も確認してくれ。" :
        snooze ? "5分後にもう一度起こす。" :
        schedule?.fired ? "起床時刻になった。" : `${getSavedAlarmTime()} に起こす。`;
    alarmCountdown.textContent = target && target > Date.now() && (snooze || !schedule?.fired) ? formatRemaining(target - Date.now()) : "";
}

function saveAlarmSettings() {
    const time = alarmTimeInput?.value || "07:30";
    const enabled = Boolean(alarmEnabledInput?.checked);

    localStorage.setItem(HAVEN_ALARM_KEYS.time, time);
    localStorage.setItem(HAVEN_ALARM_KEYS.enabled, String(enabled));
    localStorage.removeItem(HAVEN_ALARM_KEYS.snoozeUntil);
    localStorage.removeItem(HAVEN_ALARM_KEYS.schedule);
    if (enabled) getAlarmSchedule(true);
    else cancelActiveAlarm();

    if (typeof armAlarmAudio === "function") armAlarmAudio();
    updateAlarmPreview();

    if (typeof setSleepMessages === "function") {
        setSleepMessages(enabled ? `${time}だな。起こす。` : "アラームを外した。");
    }
}

function setAlarmImage(src) {
    if (typeof setHomeImage === "function") setHomeImage(src);
    if (typeof setSleepImage === "function") setSleepImage(src);
}

function setAlarmMessage(text) {
    if (alarmWakeMessage) alarmWakeMessage.textContent = text;
    if (typeof setSleepMessages === "function") setSleepMessages(text, true);
}

function cancelActiveAlarm() {
    alarmIsRinging = false;
    if (typeof stopAlarmSound === "function") stopAlarmSound();
    document.body.classList.remove("alarm-mode");
    if (alarmRingingPanel) alarmRingingPanel.hidden = true;
}

function triggerAlarm() {
    if (alarmIsRinging) return;
    alarmIsRinging = true;

    const now = new Date();
    const schedule = getAlarmSchedule();
    if (schedule) localStorage.setItem(HAVEN_ALARM_KEYS.schedule,JSON.stringify({...schedule,fired:true}));
    localStorage.setItem(HAVEN_ALARM_KEYS.lastTriggered, alarmMinuteKey(schedule ? new Date(schedule.target) : now));
    localStorage.removeItem(HAVEN_ALARM_KEYS.snoozeUntil);

    if (typeof stopSleepBgm === "function") stopSleepBgm();
    document.body.classList.remove("sleep-mode");
    document.body.classList.add("alarm-mode");
    if (alarmRingingPanel) alarmRingingPanel.hidden = false;

    const sleepingImage = window.HAVEN_IMAGES?.sleeping || "assets/companion-sleep.jpg";
    setAlarmImage(sleepingImage);
    setAlarmMessage(`……${typeof getHavenUserName === "function" ? getHavenUserName() : "レイ"}。起きる時間だ。`);

    if (typeof startAlarmSound === "function") startAlarmSound();
}

function wakeFromAlarm() {
    cancelActiveAlarm();
    localStorage.removeItem(HAVEN_ALARM_KEYS.snoozeUntil);

    if (typeof stopSleepRecord === "function" && sleepStartTime) {
        stopSleepRecord();
    } else {
        const normalImage = window.HAVEN_IMAGES?.normal || "assets/companion-normal.jpg";
        setAlarmImage(normalImage);
        setAlarmMessage("……おはよう。");
    }
    updateAlarmPreview();
}

function snoozeAlarm() {
    cancelActiveAlarm();
    localStorage.setItem(
        HAVEN_ALARM_KEYS.snoozeUntil,
        String(Date.now() + 5 * 60 * 1000)
    );

    document.body.classList.add("sleep-mode");
    const sleepingImage = window.HAVEN_IMAGES?.sleeping || "assets/companion-sleep.jpg";
    setAlarmImage(sleepingImage);
    setAlarmMessage("あと5分だ。……眠れ。");
    if (typeof startSleepBgm === "function") startSleepBgm();
    updateAlarmPreview();
}

function shouldTriggerAlarm() {
    if (!isSavedAlarmEnabled() || alarmIsRinging) return false;

    const sleepStartedAt = Number(localStorage.getItem("havenSleepStartedAt"));
    if (!sleepStartedAt) return false;
    const snooze = getSnoozeUntil();
    const now = Date.now();
    if (snooze) return now >= snooze && now - snooze <= HAVEN_ALARM_GRACE_MS;
    const schedule = getAlarmSchedule();
    return Boolean(schedule && !schedule.fired && now >= schedule.target && now - schedule.target <= HAVEN_ALARM_GRACE_MS);
}

function checkAlarm() {
    if(window.HavenRestoringBackup)return;
    if (shouldTriggerAlarm()) triggerAlarm();
    updateAlarmPreview();
}

function loadAlarmSettings() {
    if (alarmTimeInput) alarmTimeInput.value = getSavedAlarmTime();
    if (alarmEnabledInput) alarmEnabledInput.checked = isSavedAlarmEnabled();
    clearInterval(alarmCheckTimer);
    alarmCheckTimer = setInterval(checkAlarm, 1000);
    setTimeout(checkAlarm, 0);
}

if (saveAlarmButton) saveAlarmButton.addEventListener("click", saveAlarmSettings);
if (alarmWakeButton) alarmWakeButton.addEventListener("click", wakeFromAlarm);
if (alarmSnoozeButton) alarmSnoozeButton.addEventListener("click", snoozeAlarm);

document.addEventListener("visibilitychange",()=>{ if (!document.hidden) checkAlarm(); });
window.addEventListener("pageshow",checkAlarm);
loadAlarmSettings();
