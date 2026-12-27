//========================
// Haven 天気・気圧
//========================

const HAVEN_WEATHER_CACHE_KEY = "havenLastWeather";
const HAVEN_WEATHER_REFRESH_MS = 15 * 60 * 1000;
const HAVEN_WEATHER_CACHE_MS = 30 * 60 * 1000;
let havenWeatherRetryTimer = null;
let havenWeatherRequest = null;
let havenWeatherRequestLocation = null;
let havenWeatherRetrying = false;
let havenLastDisplayedWeatherLocation = null;
const HAVEN_WEATHER_SCHEMA = 2;

function normalizeHavenRegionQuery(region) {
    return String(region || "").trim().replace(/\s+/g, " ");
}

function normalizeHavenPlaceName(value) {
    return String(value || "").trim().replace(/[市区町村都道府県]$/, "").toLocaleLowerCase("ja");
}

async function resolveHavenWeatherLocation(region) {
    const query = normalizeHavenRegionQuery(region);
    if (query.length < 2) throw new Error("地域名をもう少し詳しく入力しろ。");

    const parameters = new URLSearchParams({
        name: query,
        count: "10",
        language: "ja",
        format: "json"
    });
    if (/[ぁ-んァ-ヶ一-龠々]/.test(query)) parameters.set("countryCode", "JP");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${parameters}`, {
            cache: "no-store",
            signal: controller.signal
        });
        if (!response.ok) throw new Error("地域を確認できなかった。もう一度試せ。");

        const data = await response.json();
        const candidates = Array.isArray(data.results) ? data.results : [];
        const normalizedQuery = normalizeHavenPlaceName(query);
        const place = candidates.find(candidate => normalizeHavenPlaceName(candidate.name) === normalizedQuery)
            || candidates.find(candidate => normalizeHavenPlaceName(candidate.admin1) === normalizedQuery)
            || candidates[0];
        if (!place) throw new Error("地域が見つからなかった。市区町村名で試せ。");

        const names = [place.name, place.admin1, place.country]
            .filter(Boolean)
            .filter((value, index, values) => values.indexOf(value) === index);
        return {
            query,
            prefecture: String(place.admin1 || ""),
            city: String(place.name || query),
            displayName: names.join("・") || query,
            latitude: Number(place.latitude),
            longitude: Number(place.longitude),
            timezone: String(place.timezone || "auto")
        };
    } catch (error) {
        if (error?.name === "AbortError") throw new Error("地域の確認に時間がかかっている。通信を確かめろ。");
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

function getHavenWeatherLocationKey(location) {
    return `${Number(location.latitude).toFixed(4)},${Number(location.longitude).toFixed(4)}`;
}

function readHavenWeatherCache(location) {
    try {
        const cached = JSON.parse(localStorage.getItem(HAVEN_WEATHER_CACHE_KEY));
        const matchesLocation = cached?.locationKey === getHavenWeatherLocationKey(location);
        const age=Date.now()-Number(cached?.savedAt||0);
        if (cached?.schema === HAVEN_WEATHER_SCHEMA && cached?.current && matchesLocation && Number.isFinite(age) && age>=0 && age<HAVEN_WEATHER_CACHE_MS) {
            return cached.current;
        }
    } catch (_) {}
    return null;
}

function clearHavenWeatherCache() {
    localStorage.removeItem(HAVEN_WEATHER_CACHE_KEY);
}

function getPressurePresentation(pressureValue) {
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 5;

    if (pressureValue <= 1005) {
        return {
            level: "気圧：低め",
            comment: "今日は無理をするな。静かに進めればいい。"
        };
    }

    if (pressureValue >= 1017) {
        return {
            level: "気圧：高め",
            comment: isNight
                ? "頭は冴えそうだ。だが夜更かしはほどほどにな。"
                : "今日は調子が出そうだ。"
        };
    }

    return {
        level: "気圧：安定",
        comment: isNight
            ? "静かな夜だ。焦らず進めよう。"
            : "いいペースで進めよう。"
    };
}

function getWeatherIcon(code) {
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 5;

    if (code === 0) return isNight ? "☾" : "☀";
    if (code >= 1 && code <= 3) return isNight ? "☾" : "⛅";
    if (code >= 45 && code <= 48) return "🌫";
    if (code >= 51 && code <= 67) return "🌦";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "❄";
    if (code >= 80 && code <= 99) return "🌧";
    return "☁";
}


function applyWeatherAtmosphere(code) {
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");

    if (code >= 45 && code <= 48) {
        document.body.classList.add("weather-fog");
    } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
        document.body.classList.add("weather-snow");
    } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 99)) {
        document.body.classList.add("weather-rain");
    }
}

// Ryadom display fields: weather, feels-like, three-hour pressure change,
// UV and PM2.5. A missing value must never be rendered as a real zero.
const HAVEN_WEATHER_LABELS = {
    0:"快晴",1:"晴れ",2:"一部くもり",3:"くもり",45:"霧",48:"霧氷",
    51:"弱い霧雨",53:"霧雨",55:"強い霧雨",56:"着氷性の霧雨",57:"着氷性の霧雨",
    61:"小雨",63:"雨",65:"強い雨",66:"着氷性の雨",67:"着氷性の雨",
    71:"小雪",73:"雪",75:"強い雪",77:"霧雪",80:"にわか雨",81:"にわか雨",
    82:"激しいにわか雨",85:"にわか雪",86:"強いにわか雪",95:"雷雨",96:"雷雨・雹",99:"強い雷雨・雹"
};
function havenWeatherNumber(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function havenPressureTrend(hourly, current) {
    const times=hourly?.time, pressures=hourly?.pressure_msl;
    if (!Array.isArray(times)||!Array.isArray(pressures)||!current?.time) return null;
    const index=times.findIndex(time=>time>=current.time);
    if(index<3) return null;
    const past=havenWeatherNumber(pressures[index-3]);
    const now=havenWeatherNumber(current.pressure_msl ?? current.surface_pressure);
    return past===null||now===null ? null : Number((now-past).toFixed(1));
}
function updateHavenWeatherLocation(location) {
    const city=document.getElementById("city");
    if(city) city.textContent=[location?.city,location?.prefecture].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join("・") || location?.displayName || "観測地点";
}
function renderHavenWeatherDetails(current) {
    const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
    const feels=havenWeatherNumber(current?.apparent_temperature);
    const uv=havenWeatherNumber(current?.uv_index);
    const pm=havenWeatherNumber(current?.pm2_5);
    const delta=havenWeatherNumber(current?.pressure_delta);
    set("havenWeatherCondition",current ? HAVEN_WEATHER_LABELS[current.weather_code] || "天気不明" : "天気を確認中");
    set("havenFeelsLike",feels===null?"体感 --°":("体感 "+Math.round(feels)+"°"));
    set("havenWeatherTrend",delta===null?" -- / 3h":(" "+(delta>0?"+":"")+delta.toFixed(1)+" / 3h"));
    set("havenUvIndex",uv===null?"UV --":("UV "+uv.toFixed(0)));
    set("havenPm25",pm===null?"PM2.5 --":("PM2.5 "+pm.toFixed(0)+" μg/m³"));
    const weatherCard=document.getElementById("weather-card");
    weatherCard?.classList.toggle("is-falling",delta!==null&&delta<=-2);
    let advice="";
    if(uv!==null&&uv>=8) advice="紫外線がかなり強い。外では肌を守れ。";
    else if(uv!==null&&uv>=6) advice="紫外線が強めだ。長く外にいるなら気をつけろ。";
    else if(pm!==null&&pm>=35) advice="PM2.5が高めだ。目や喉が気になるなら無理をするな。";
    else if(pm!==null&&pm>=15) advice="PM2.5が少し高めだ。帰ったら顔を洗っておけ。";
    else if(delta!==null&&delta<=-2) advice="気圧が下がっている。頭が痛むなら早めに休め。";
    return advice;
}

function renderWeather(current) {
    const temperature = document.getElementById("temperature");
    const pressure = document.getElementById("pressure");
    const humidity = document.getElementById("humidity");
    const weatherIcon = document.getElementById("weather-icon");
    const pressureLevel = document.getElementById("pressure-level");
    const weatherComment = document.getElementById("weather-comment");

    if (!temperature || !pressure || !humidity || !weatherIcon || !pressureLevel || !weatherComment) return false;

    const code = havenWeatherNumber(current.weather_code);
    const pressureValue = havenWeatherNumber(current.pressure_msl ?? current.surface_pressure);
    const temperatureValue = havenWeatherNumber(current.temperature_2m);
    const humidityValue = havenWeatherNumber(current.relative_humidity_2m);

    if (![code, pressureValue, temperatureValue].every(Number.isFinite)) {
        throw new Error("Weather data contains invalid values");
    }

    const presentation = getPressurePresentation(pressureValue);
    temperature.textContent = `${Math.round(temperatureValue)}°`;
    pressure.textContent = `気圧 ${Math.round(pressureValue)}hPa`;
    humidity.textContent = humidityValue===null ? "湿度 --%" : `湿度 ${Math.round(humidityValue)}%`;
    weatherIcon.textContent = getWeatherIcon(code);
    pressureLevel.textContent = presentation.level;
    const advice=renderHavenWeatherDetails(current);
    weatherComment.textContent = advice || presentation.comment;
    weatherComment.hidden = !weatherComment.textContent;
    applyWeatherAtmosphere(code);

    currentWeatherCode = code;
    currentPressure = pressureValue;
    return true;
}

function showWeatherUnavailable() {
    const temperature = document.getElementById("temperature");
    const pressure = document.getElementById("pressure");
    const humidity = document.getElementById("humidity");
    const weatherIcon = document.getElementById("weather-icon");
    const pressureLevel = document.getElementById("pressure-level");
    const weatherComment = document.getElementById("weather-comment");
    if (temperature) temperature.textContent = "--°";
    if (pressure) pressure.textContent = "気圧 --hPa";
    if (humidity) humidity.textContent = "湿度 --%";
    if (weatherIcon) weatherIcon.textContent = "✦";
    if (pressureLevel) pressureLevel.textContent = "気圧：再取得中";
    if (weatherComment) {weatherComment.textContent = "通信を確かめている。少し待て。";weatherComment.hidden=false;}
    renderHavenWeatherDetails(null);
    currentWeatherCode=null;
    currentPressure=null;
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");
}

async function loadWeather(force = false) {
    const location = typeof getHavenWeatherLocation === "function"
        ? getHavenWeatherLocation()
        : { latitude: 34.6937, longitude: 135.5023, timezone: "Asia/Tokyo" };

    const locationKey=getHavenWeatherLocationKey(location);
    if(window.HavenRestoringBackup)return;
    if(havenLastDisplayedWeatherLocation!==null && havenLastDisplayedWeatherLocation!==locationKey)showWeatherUnavailable();
    havenLastDisplayedWeatherLocation=locationKey;
    updateHavenWeatherLocation(location);
    if(havenWeatherRequest) {
        if(havenWeatherRequestLocation===locationKey) return havenWeatherRequest;
        await havenWeatherRequest;
        return loadWeather(true);
    }
    if (!force && !havenWeatherRetrying) {
        const cachedCurrent = readHavenWeatherCache(location);
        if (cachedCurrent) {
            try { if(renderWeather(cachedCurrent))return true; } catch (_) { clearHavenWeatherCache(); }
        }
    }

    const parameters = new URLSearchParams({
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        current: "temperature_2m,apparent_temperature,weather_code,pressure_msl,relative_humidity_2m,uv_index",
        hourly:"pressure_msl", past_hours:"4",forecast_hours:"4",
        timezone: String(location.timezone || "auto")
    });
    const url = `https://api.open-meteo.com/v1/forecast?${parameters}`;
    const airParameters=new URLSearchParams({latitude:String(location.latitude),longitude:String(location.longitude),timezone:String(location.timezone||"auto"),current:"pm2_5,us_aqi"});
    const airUrl=`https://air-quality-api.open-meteo.com/v1/air-quality?${airParameters}`;
    havenWeatherRequestLocation=locationKey;

    havenWeatherRequest = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);

        try {
            const [response,airResponse] = await Promise.all([
                fetch(url,{cache:"no-store",signal:controller.signal}),
                fetch(airUrl,{cache:"no-store",signal:controller.signal}).catch(()=>null)
            ]);

            if (!response.ok) {
                throw new Error(`Weather request failed: ${response.status}`);
            }

            const data = await response.json();
            if (!data.current) {
                throw new Error("Weather data is missing current values");
            }

            const airData=airResponse?.ok?await airResponse.json().catch(()=>null):null;
            const current={...data.current,pressure_delta:havenPressureTrend(data.hourly,data.current),pm2_5:havenWeatherNumber(airData?.current?.pm2_5),us_aqi:havenWeatherNumber(airData?.current?.us_aqi)};
            if(window.HavenRestoringBackup||getHavenWeatherLocationKey(getHavenWeatherLocation())!==locationKey)return;
            renderWeather(current);
            havenWeatherRetrying=false;
            localStorage.setItem(HAVEN_WEATHER_CACHE_KEY, JSON.stringify({
                schema:HAVEN_WEATHER_SCHEMA, savedAt: Date.now(),
                locationKey, current
            }));
            clearTimeout(havenWeatherRetryTimer);
        } catch (error) {
            if(window.HavenRestoringBackup||getHavenWeatherLocationKey(getHavenWeatherLocation())!==locationKey)return;
            havenWeatherRetrying=true;
            let restored = false;
            try {
                const current=readHavenWeatherCache(location);
                const saved=JSON.parse(localStorage.getItem(HAVEN_WEATHER_CACHE_KEY));
                restored=Boolean(current)&&renderWeather(current);
                if(restored){
                    const stamp=new Date(saved.savedAt).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
                    const comment=document.getElementById("weather-comment");
                    if(comment){comment.textContent=`通信できない。前回取得 ${stamp} の情報だ。`;comment.hidden=false;}
                }
            } catch (_) {}
            if (!restored) showWeatherUnavailable();
            clearTimeout(havenWeatherRetryTimer);
            havenWeatherRetryTimer = setTimeout(()=>loadWeather(true), 20000);
            console.error("Haven weather error:", error);
        } finally {
            clearTimeout(timeout);
            havenWeatherRequest = null;
            havenWeatherRequestLocation = null;
        }
    })();

    return havenWeatherRequest;
}

setInterval(loadWeather, HAVEN_WEATHER_REFRESH_MS);

window.resolveHavenWeatherLocation = resolveHavenWeatherLocation;
window.clearHavenWeatherCache = clearHavenWeatherCache;
