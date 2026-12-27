//========================
// 作業・休憩カウントアップ
//========================

const HAVEN_SESSION_KEYS = {
    date: "havenSessionDate",
    workSeconds: "havenWorkSeconds",
    breakSeconds: "havenBreakSeconds",
    state: "havenSessionState",
    lastTick: "havenSessionLastTick"
};

let sessionState = localStorage.getItem(HAVEN_SESSION_KEYS.state) || "idle";
let workSeconds = Number(localStorage.getItem(HAVEN_SESSION_KEYS.workSeconds)) || 0;
let breakSeconds = Number(localStorage.getItem(HAVEN_SESSION_KEYS.breakSeconds)) || 0;
let sessionLastTick = Number(localStorage.getItem(HAVEN_SESSION_KEYS.lastTick)) || Date.now();
let sessionDate = localStorage.getItem(HAVEN_SESSION_KEYS.date) || getTodayKey(sessionLastTick);
const HAVEN_DAILY_TOTALS_KEY = "havenSessionDailyTotalsV1";

// message.jsとの互換用。作業中・休憩中はnull以外になる。
let timerId = null;
let todayFocusSeconds = workSeconds;
let currentWeatherCode = null;
let currentPressure = null;

const message = document.getElementById("message");
const workTime = document.getElementById("workTime");
const breakTime = document.getElementById("breakTime");
const sessionStatus = document.getElementById("sessionStatus");
const workStartButton = document.getElementById("workStart");
const workBreakButton = document.getElementById("workBreak");
const workEndButton = document.getElementById("workEnd");
const HAVEN_SESSION_IMAGES = {
    idle: "assets/companion-normal.jpg",
    work: "assets/companion-work.jpg",
    break: "assets/companion-break.jpg"
};

function syncSessionCompanionImage() {
    const companion = document.getElementById("sebas");
    if (!companion) return;

    const activity = sessionState === "idle"
        ? window.HavenActivity?.getCurrent?.()
        : null;

    companion.src = activity?.image ||
        HAVEN_SESSION_IMAGES[sessionState] ||
        HAVEN_SESSION_IMAGES.idle;
    companion.alt = activity?.label || "Sebas";

    if (typeof window.HavenActivity?.renderStatus === "function") {
        window.HavenActivity.renderStatus(sessionState === "idle");
    }
}

function getTodayKey(value = Date.now()) {
    const now = new Date(value);
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getSessionDailyTotals() {
    try { const saved = JSON.parse(localStorage.getItem(HAVEN_DAILY_TOTALS_KEY)); return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}; } catch (_) { return {}; }
}
function dayStart(key) {
    const [y,m,d] = String(key).split("-").map(Number);
    return new Date(y,m-1,d);
}
function addSessionElapsed(until) {
    const elapsed = Math.max(0, Math.floor((until - sessionLastTick) / 1000));
    if (sessionState === "work") workSeconds += elapsed;
    if (sessionState === "break") breakSeconds += elapsed;
    if (sessionState === "idle") sessionLastTick = until;
    else sessionLastTick += elapsed * 1000;
}
function checkNewDay(now = Date.now()) {
    const today = getTodayKey(now);
    if (sessionDate === today) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) || !Number.isFinite(dayStart(sessionDate).getTime()) || sessionDate > today) {
        sessionDate = today; sessionLastTick = now; return;
    }
    const history = getSessionDailyTotals();
    const completeDay = () => {
        history[sessionDate] = {workSeconds, breakSeconds};
        workSeconds = 0; breakSeconds = 0;
    };
    if (sessionState === "idle") {
        completeDay(); sessionDate = today; sessionLastTick = now;
    } else {
        while (sessionDate < today) {
            const next = dayStart(sessionDate);
            next.setDate(next.getDate()+1);
            const boundary = next.getTime();
            addSessionElapsed(boundary);
            completeDay();
            sessionDate = getTodayKey(boundary);
            sessionLastTick = Math.max(boundary,sessionLastTick);
        }
    }
    const prev = dayStart(today); prev.setDate(prev.getDate()-1);
    localStorage.setItem("yesterdayFocusSeconds", String(history[getTodayKey(prev)]?.workSeconds || 0));
    const retained = Object.keys(history).sort().slice(-120);
    localStorage.setItem(HAVEN_DAILY_TOTALS_KEY,JSON.stringify(Object.fromEntries(retained.map(key=>[key,history[key]]))));
    todayFocusSeconds = workSeconds;
}

function formatSessionTime(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    return (
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0")
    );
}

function saveSessionState() {
    if(window.HavenRestoringBackup)return;
    localStorage.setItem(HAVEN_SESSION_KEYS.date, sessionDate);
    localStorage.setItem(HAVEN_SESSION_KEYS.workSeconds, String(workSeconds));
    localStorage.setItem(HAVEN_SESSION_KEYS.breakSeconds, String(breakSeconds));
    localStorage.setItem(HAVEN_SESSION_KEYS.state, sessionState);
    localStorage.setItem(HAVEN_SESSION_KEYS.lastTick, String(sessionLastTick));

    // 既存の独り言・起動メッセージとの互換用。
    localStorage.setItem("todayFocusSeconds", String(workSeconds));
}

function updateSessionDisplay() {
    syncSessionCompanionImage();

    if (workTime) workTime.textContent = formatSessionTime(workSeconds);
    if (breakTime) breakTime.textContent = formatSessionTime(breakSeconds);

    if (sessionStatus) {
        const labels = {
            idle: "待機中",
            work: "作業中",
            break: "休憩中"
        };

        sessionStatus.textContent = labels[sessionState] || labels.idle;
        sessionStatus.dataset.state = sessionState;
    }

    if (workStartButton) {
        workStartButton.textContent = sessionState === "break" ? "作業再開" : "作業開始";
        workStartButton.disabled = sessionState === "work";
    }

    if (workBreakButton) {
        workBreakButton.disabled = sessionState !== "work";
    }

    if (workEndButton) {
        workEndButton.disabled = sessionState === "idle";
    }
}

function applyElapsedTime() {
    if(window.HavenRestoringBackup)return;
    const now = Date.now();
    checkNewDay(now);
    if (sessionLastTick > now) sessionLastTick = now;
    addSessionElapsed(now);
    todayFocusSeconds = workSeconds;
}

function stopSessionInterval() {
    if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
    }
}

function startSessionInterval() {
    stopSessionInterval();

    if (sessionState === "idle") return;

    timerId = setInterval(function () {
        applyElapsedTime();
        saveSessionState();
        updateSessionDisplay();
    }, 1000);
}

function startWorkSoundsSafely() {
    if (typeof unlockAudio === "function") unlockAudio();
    if (typeof startRoomSounds === "function") startRoomSounds();
    if (typeof startIdleMessages === "function") startIdleMessages();
}

function startBreakSoundsSafely() {
    if (typeof unlockAudio === "function") unlockAudio();
    if (typeof stopIdleMessages === "function") stopIdleMessages();
    if (typeof startBreakBgm === "function") startBreakBgm();
}

function stopSessionSoundsSafely() {
    if (typeof stopIdleMessages === "function") stopIdleMessages();

    if (typeof stopAllSounds === "function") {
        stopAllSounds();
        return;
    }

    if (typeof stopRoomSounds === "function") stopRoomSounds();
    if (typeof stopBreakBgm === "function") stopBreakBgm();
}

function beginWorkSession() {
    window.AMiLado?.stop?.("work-started", { silent: true });
    applyElapsedTime();
    sessionState = "work";
    sessionLastTick = Date.now();

    startWorkSoundsSafely();

    if (message) {
        const list = typeof getMessageList === "function"
            ? getMessageList(currentWeatherCode, currentPressure)
            : ["始めるぞ。"];
        message.textContent = typeof randomMessage === "function"
            ? randomMessage(list)
            : list[0];
    }

    saveSessionState();
    updateSessionDisplay();
    startSessionInterval();
}

function beginBreakSession() {
    if (sessionState !== "work") return;

    window.AMiLado?.stop?.("break-started", { silent: true });
    applyElapsedTime();
    sessionState = "break";
    sessionLastTick = Date.now();

    startBreakSoundsSafely();

    if (message) {
        const list = typeof breakMessages !== "undefined"
            ? breakMessages
            : ["少し休め。"];
        message.textContent = typeof randomMessage === "function"
            ? randomMessage(list)
            : list[0];
    }

    saveSessionState();
    updateSessionDisplay();
    startSessionInterval();
}

function endWorkSession() {
    applyElapsedTime();
    stopSessionInterval();
    stopSessionSoundsSafely();

    sessionState = "idle";
    sessionLastTick = Date.now();
    saveSessionState();
    updateSessionDisplay();

    if (message) {
        const workText = formatSessionTime(workSeconds);
        const breakText = formatSessionTime(breakSeconds);
        message.textContent = `今日は作業 ${workText}、休憩 ${breakText} だ。よく戻ってきたな。`;
    }
}

function restoreWorkSession() {
    applyElapsedTime();
    saveSessionState();
    updateSessionDisplay();

    if (sessionState === "work") {
        startWorkSoundsSafely();
        startSessionInterval();
    } else if (sessionState === "break") {
        startBreakSoundsSafely();
        startSessionInterval();
    }
}

// Idle counters also roll over at midnight without requiring a reload.
setInterval(() => { if (sessionState === "idle" && sessionDate !== getTodayKey()) { applyElapsedTime(); saveSessionState(); updateSessionDisplay(); } }, 1000);
window.syncSessionCompanionImage = syncSessionCompanionImage;
window.getHavenSessionState = function () {
    return sessionState;
};

if (workStartButton) {
    workStartButton.addEventListener("click", beginWorkSession);
}

if (workBreakButton) {
    workBreakButton.addEventListener("click", beginBreakSession);
}

if (workEndButton) {
    workEndButton.addEventListener("click", endWorkSession);
}

window.addEventListener("beforeunload", function () {
    applyElapsedTime();
    saveSessionState();
});

document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
        applyElapsedTime();
        saveSessionState();
        updateSessionDisplay();
    }
});
