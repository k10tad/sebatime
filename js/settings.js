//========================
// Haven Settings Engine
// 設定保存と画面反映だけを管理する
//========================

const HAVEN_SETTINGS_KEY = "havenSettings";
const HAVEN_PREFECTURES = [
    ["hokkaido", "北海道", 43.0618, 141.3545],
    ["aomori", "青森県", 40.8244, 140.7400],
    ["iwate", "岩手県", 39.7036, 141.1527],
    ["miyagi", "宮城県", 38.2682, 140.8694],
    ["akita", "秋田県", 39.7186, 140.1024],
    ["yamagata", "山形県", 38.2404, 140.3633],
    ["fukushima", "福島県", 37.7503, 140.4676],
    ["ibaraki", "茨城県", 36.3418, 140.4468],
    ["tochigi", "栃木県", 36.5657, 139.8836],
    ["gunma", "群馬県", 36.3912, 139.0608],
    ["saitama", "埼玉県", 35.8569, 139.6489],
    ["chiba", "千葉県", 35.6046, 140.1233],
    ["tokyo", "東京都", 35.6762, 139.6503],
    ["kanagawa", "神奈川県", 35.4478, 139.6425],
    ["niigata", "新潟県", 37.9026, 139.0232],
    ["toyama", "富山県", 36.6953, 137.2113],
    ["ishikawa", "石川県", 36.5947, 136.6256],
    ["fukui", "福井県", 36.0652, 136.2216],
    ["yamanashi", "山梨県", 35.6642, 138.5684],
    ["nagano", "長野県", 36.6513, 138.1810],
    ["gifu", "岐阜県", 35.3912, 136.7223],
    ["shizuoka", "静岡県", 34.9769, 138.3831],
    ["aichi", "愛知県", 35.1802, 136.9066],
    ["mie", "三重県", 34.7303, 136.5086],
    ["shiga", "滋賀県", 35.0045, 135.8686],
    ["kyoto", "京都府", 35.0116, 135.7681],
    ["osaka", "大阪府", 34.6937, 135.5023],
    ["hyogo", "兵庫県", 34.6913, 135.1830],
    ["nara", "奈良県", 34.6851, 135.8048],
    ["wakayama", "和歌山県", 34.2260, 135.1675],
    ["tottori", "鳥取県", 35.5039, 134.2381],
    ["shimane", "島根県", 35.4723, 133.0505],
    ["okayama", "岡山県", 34.6618, 133.9350],
    ["hiroshima", "広島県", 34.3966, 132.4596],
    ["yamaguchi", "山口県", 34.1859, 131.4714],
    ["tokushima", "徳島県", 34.0658, 134.5593],
    ["kagawa", "香川県", 34.3401, 134.0434],
    ["ehime", "愛媛県", 33.8416, 132.7657],
    ["kochi", "高知県", 33.5597, 133.5311],
    ["fukuoka", "福岡県", 33.5904, 130.4017],
    ["saga", "佐賀県", 33.2494, 130.2988],
    ["nagasaki", "長崎県", 32.7503, 129.8777],
    ["kumamoto", "熊本県", 32.8031, 130.7079],
    ["oita", "大分県", 33.2382, 131.6126],
    ["miyazaki", "宮崎県", 31.9077, 131.4239],
    ["kagoshima", "鹿児島県", 31.5966, 130.5571],
    ["okinawa", "沖縄県", 26.2124, 127.6809]
].map(([id, label, latitude, longitude]) => ({ id, label, latitude, longitude }));

const havenDefaultSettings = {
    userName: "レイ",
    weatherRegion: "大阪市",
    weatherLocation: {
        query: "大阪市",
        prefecture: "大阪府",
        city: "大阪市",
        displayName: "大阪市・大阪府",
        latitude: 34.6937,
        longitude: 135.5023,
        timezone: "Asia/Tokyo"
    },
    idleFrequency: "normal"
};

function normalizeStoredWeatherLocation(value) {
    if (!value || !Number.isFinite(Number(value.latitude)) || !Number.isFinite(Number(value.longitude))) {
        return null;
    }
    return {
        query: String(value.query || value.city || value.displayName || "").trim(),
        prefecture: String(value.prefecture || "").trim(),
        city: String(value.city || "").trim(),
        displayName: String(value.displayName || value.city || value.query || "観測地点").trim(),
        latitude: Number(value.latitude),
        longitude: Number(value.longitude),
        timezone: String(value.timezone || "Asia/Tokyo")
    };
}

function migrateLegacyWeatherLocation(saved) {
    const current = normalizeStoredWeatherLocation(saved?.weatherLocation);
    if (current) return current;

    const legacy = HAVEN_PREFECTURES.find(item => item.id === saved?.weatherPrefecture)
        || HAVEN_PREFECTURES.find(item => item.id === "osaka");
    return {
        query: legacy.id === "osaka" ? "大阪市" : legacy.label,
        prefecture: legacy.label,
        city: legacy.id === "osaka" ? "大阪市" : "",
        displayName: legacy.id === "osaka" ? "大阪市・大阪府" : `${legacy.label}（従来設定）`,
        latitude: legacy.latitude,
        longitude: legacy.longitude,
        timezone: "Asia/Tokyo"
    };
}

function clampSetting(value, min, max) {
    return Math.min(max, Math.max(min, Number(value)));
}

function loadHavenSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(HAVEN_SETTINGS_KEY));
        const weatherLocation = migrateLegacyWeatherLocation(saved);
        return {
            ...havenDefaultSettings,
            userName: String(saved?.userName || "レイ").trim() || "レイ",
            weatherRegion: String(saved?.weatherRegion || weatherLocation.query || "大阪市").trim() || "大阪市",
            weatherLocation,
            idleFrequency: ["low", "normal", "high"].includes(saved?.idleFrequency)
                ? saved.idleFrequency
                : "normal"
        };
    } catch (_) {
        return { ...havenDefaultSettings };
    }
}

let havenSettings = loadHavenSettings();
let lastSavedUserName = havenSettings.userName;

const userNameInput = document.getElementById("userNameInput");
const weatherRegionInput = document.getElementById("weatherRegionInput");
const weatherResolvedLocation = document.getElementById("weatherResolvedLocation");
const saveSettingsButton = document.getElementById("saveSettings");
const resetSettingsButton = document.getElementById("resetSettings");
const settingsSavedMessage = document.getElementById("settingsSavedMessage");
const frequencyInputs = Array.from(document.querySelectorAll('input[name="idleFrequency"]'));

function saveHavenSettings() {
        if(window.HavenRestoringBackup)return;
    localStorage.setItem(HAVEN_SETTINGS_KEY, JSON.stringify(havenSettings));
}

function getHavenUserName() {
    return havenSettings.userName || "レイ";
}

function getHavenWeatherLocation() {
    return normalizeStoredWeatherLocation(havenSettings.weatherLocation)
        || { ...havenDefaultSettings.weatherLocation };
}

function renderResolvedWeatherLocation(location = getHavenWeatherLocation()) {
    if (!weatherResolvedLocation) return;
    weatherResolvedLocation.textContent = `現在の観測地点：${location.displayName}`;
}

function personalizeHavenText(text) {
    return typeof text === "string" ? text.replaceAll("レイ", getHavenUserName()) : text;
}

function updateVisibleName(oldName, newName) {
    ["message", "sleepMessage", "alarmWakeMessage"]
        .map(id => document.getElementById(id))
        .filter(Boolean)
        .forEach(function (element) {
            element.textContent = (element.textContent || "")
                .replaceAll(oldName, newName)
                .replaceAll("レイ", newName);
        });
}

function getHavenIdleDelay(stage = "next") {
    const ranges = {
        low: { first: { min: 180000, max: 300000 }, next: { min: 420000, max: 720000 } },
        normal: { first: { min: 90000, max: 180000 }, next: { min: 180000, max: 420000 } },
        high: { first: { min: 45000, max: 90000 }, next: { min: 90000, max: 210000 } }
    };
    return ranges[havenSettings.idleFrequency][stage];
}

function fillSettingsForm() {
    if (userNameInput) userNameInput.value = havenSettings.userName;
    if (weatherRegionInput) weatherRegionInput.value = havenSettings.weatherRegion;
    renderResolvedWeatherLocation();
    frequencyInputs.forEach(input => input.checked = input.value === havenSettings.idleFrequency);
}

function readSettingsForm() {
    const selected = frequencyInputs.find(input => input.checked);
    return {
        userName: String(userNameInput?.value || "レイ").trim() || "レイ",
        weatherRegion: String(weatherRegionInput?.value || "").trim(),
        weatherLocation: havenSettings.weatherLocation,
        idleFrequency: selected?.value || "normal"
    };
}

function showSaved(text) {
    if (!settingsSavedMessage) return;
    settingsSavedMessage.textContent = text;
    settingsSavedMessage.classList.add("visible");
    clearTimeout(showSaved.timer);
    showSaved.timer = setTimeout(() => settingsSavedMessage.classList.remove("visible"), 2400);
}

async function commitSettings() {
    const oldName = lastSavedUserName;
    const previousRegion = havenSettings.weatherRegion;
    const nextSettings = readSettingsForm();

    if (nextSettings.weatherRegion.length < 2) {
        showSaved("市区町村名をもう少し詳しく入力しろ。");
        weatherRegionInput?.focus();
        return;
    }

    const regionChanged = nextSettings.weatherRegion !== previousRegion;
    if (regionChanged || !normalizeStoredWeatherLocation(nextSettings.weatherLocation)) {
        if (typeof resolveHavenWeatherLocation !== "function") {
            showSaved("地域検索の準備中だ。少し待て。");
            return;
        }
        try {
            if (saveSettingsButton) saveSettingsButton.disabled = true;
            showSaved("観測地点を確認している……");
            nextSettings.weatherLocation = await resolveHavenWeatherLocation(nextSettings.weatherRegion);
        } catch (error) {
            showSaved(error?.message || "地域を確認できなかった。市区町村名を見直せ。");
            return;
        } finally {
            if (saveSettingsButton) saveSettingsButton.disabled = false;
        }
    }

    if(window.HavenRestoringBackup)return;
    havenSettings = nextSettings;
    lastSavedUserName = havenSettings.userName;
    saveHavenSettings();
    updateVisibleName(oldName, havenSettings.userName);
    renderResolvedWeatherLocation(havenSettings.weatherLocation);
    if (regionChanged && typeof clearHavenWeatherCache === "function") {
        clearHavenWeatherCache();
    }
    if (regionChanged && typeof loadWeather === "function") {
        await loadWeather(true);
    }
    showSaved("保存した。");
}

function resetHavenSettings() {
    const oldName = lastSavedUserName;
    havenSettings = { ...havenDefaultSettings };
    lastSavedUserName = havenSettings.userName;
    saveHavenSettings();
    fillSettingsForm();
    updateVisibleName(oldName, havenSettings.userName);
    if (typeof loadWeather === "function") loadWeather();
    showSaved("初期設定へ戻した。");
}

if (saveSettingsButton) saveSettingsButton.addEventListener("click", commitSettings);
if (resetSettingsButton) resetSettingsButton.addEventListener("click", resetHavenSettings);
if (userNameInput) userNameInput.addEventListener("keydown", event => {
    if (event.key === "Enter") commitSettings();
});
if (weatherRegionInput) weatherRegionInput.addEventListener("keydown", event => {
    if (event.key === "Enter") commitSettings();
});

fillSettingsForm();
saveHavenSettings();

window.getHavenWeatherLocation = getHavenWeatherLocation;
