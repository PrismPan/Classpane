import type { WeatherInfo, WeatherLifeTip } from './types';
import { computeSunTimes } from './greetingAndSun';

function resolveAstronomicalIsNight(now: Date, lat?: number, lon?: number): boolean {
  if (lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon)) {
    const sun = computeSunTimes(now, lat, lon);
    const mins = now.getHours() * 60 + now.getMinutes();
    return mins < sun.sunriseMinutes || mins >= sun.sunsetMinutes;
  }
  const hour = now.getHours();
  return hour < 6 || hour >= 19;
}

export const PRESET_CITIES: Array<{ name: string; lat: number; lon: number }> = [
  { name: '北京', lat: 39.9042, lon: 116.4074 },
  { name: '上海', lat: 31.2304, lon: 121.4737 },
  { name: '广州', lat: 23.1291, lon: 113.2644 },
  { name: '深圳', lat: 22.5431, lon: 114.0579 },
  { name: '杭州', lat: 30.2741, lon: 120.1551 },
  { name: '南京', lat: 32.0603, lon: 118.7969 },
  { name: '武汉', lat: 30.5928, lon: 114.3055 },
  { name: '成都', lat: 30.5728, lon: 104.0668 },
  { name: '西安', lat: 34.3416, lon: 108.9398 },
  { name: '长沙', lat: 28.2282, lon: 112.9388 },
  { name: '哈尔滨', lat: 45.8038, lon: 126.5350 },
  { name: '厦门', lat: 24.4798, lon: 118.0894 },
];

export const WEATHER_CACHE_KEY = 'classpane_weather_cache_v1';
export const WEATHER_CACHE_TTL_MS = 6 * 3600 * 1000;

export interface WeatherAdviceInput {
  temperatureC: number;
  apparentC: number;
  tempMaxC?: number;
  tempMinC?: number;
  humidityPct?: number;
  windKmh?: number;
  uvIndex?: number;
  precipProbPct?: number;
  weatherCode: number;
  isNight: boolean;
}

export function decodeWmoCondition(code: number): string {
  if (code === 0) return '晴朗';
  if (code === 1) return '大部晴朗';
  if (code === 2) return '晴转多云';
  if (code === 3) return '多云';
  if (code === 45 || code === 48) return '轻雾';
  if (code >= 51 && code <= 57) return '毛毛雨';
  if (code >= 61 && code <= 63) return '小雨';
  if (code >= 64 && code <= 67) return '中大雨';
  if (code >= 71 && code <= 77) return '降雪';
  if (code >= 80 && code <= 82) return '阵雨';
  if (code >= 95) return '雷阵雨';
  return '多云';
}

function mapWwoToWmoCode(wwoCode: number): number {
  if (wwoCode === 113) return 0;
  if (wwoCode === 116) return 2;
  if (wwoCode === 119 || wwoCode === 122) return 3;
  if (wwoCode === 143 || wwoCode === 248 || wwoCode === 260) return 45;
  if ([200, 386, 389, 392, 395].includes(wwoCode)) return 95;
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(wwoCode)) return 73;
  if ([299, 302, 305, 308, 356, 359].includes(wwoCode)) return 65;
  if ([176, 263, 266, 293, 296, 353].includes(wwoCode)) return 61;
  return 2;
}

export function buildWeatherLifeAdvice(input: WeatherAdviceInput): {
  adviceText: string;
  lifeTips: WeatherLifeTip[];
} {
  const tips: WeatherLifeTip[] = [];
  const {
    temperatureC,
    apparentC,
    tempMaxC,
    tempMinC,
    humidityPct,
    windKmh,
    uvIndex,
    precipProbPct,
    weatherCode,
    isNight,
  } = input;

  const isStorm = weatherCode >= 95;
  const isSnow = weatherCode >= 71 && weatherCode <= 77;
  const isRain = (weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82);
  const isFog = weatherCode === 45 || weatherCode === 48;
  const tempSwing =
    tempMaxC !== undefined && tempMinC !== undefined ? Math.round(tempMaxC - tempMinC) : 0;

  if (isStorm) {
    tips.push({
      category: 'umbrella',
      label: '雷雨避险',
      detail: '雷阵雨天气，尽量减少室外逗留并备好雨具',
    });
  } else if (isRain) {
    tips.push({
      category: 'umbrella',
      label: '出门带伞',
      detail: '正在降雨，出门上课务必带伞并注意防滑',
    });
  } else if (isSnow) {
    tips.push({
      category: 'umbrella',
      label: '雨雪防滑',
      detail: '降雪气温偏低，穿防滑鞋并预留通勤时间',
    });
  } else if ((precipProbPct ?? 0) >= 50) {
    tips.push({
      category: 'umbrella',
      label: `降雨 ${Math.round(precipProbPct!)}%`,
      detail: '今日降水概率偏高，书包里备把折叠伞更稳妥',
    });
  } else if ((precipProbPct ?? 0) >= 30) {
    tips.push({
      category: 'umbrella',
      label: '备伞出行',
      detail: '局部偶有飘雨可能，外出可顺手带伞',
    });
  } else if (isFog) {
    tips.push({
      category: 'umbrella',
      label: '轻雾慢行',
      detail: '能见度偏低，骑行或过马路注意安全',
    });
  }

  let clothLabel = '穿衣舒适';
  let clothDetail = '体感舒适，长袖或薄外套即可';
  if (apparentC <= 2) {
    clothLabel = '严寒厚穿';
    clothDetail = '气温严寒，建议穿羽绒服配围巾手套';
  } else if (apparentC <= 9) {
    clothLabel = '注意保暖';
    clothDetail = '体感偏冷，建议厚外套、毛衣或防风夹克';
  } else if (apparentC <= 16) {
    clothLabel = '薄外套叠穿';
    clothDetail = '微凉舒爽，卫衣配薄外套或风衣刚刚好';
  } else if (apparentC <= 23) {
    clothLabel = '轻便长袖';
    clothDetail = '体感宜人，长袖衬衫或针织衫最舒服';
  } else if (apparentC <= 29) {
    clothLabel = '清凉透气';
    clothDetail = '温暖偏热，短袖或透气浅色衣物更轻便';
  } else {
    clothLabel = '高温防暑';
    clothDetail = '暑热明显，注意防暑降温与及时补水';
  }

  if (tempSwing >= 9) {
    clothDetail += `；昼夜温差达 ${tempSwing}°C，早晚记得加衣`;
  }
  tips.push({ category: 'clothing', label: clothLabel, detail: clothDetail });

  if (!isNight && uvIndex !== undefined && uvIndex >= 7) {
    tips.push({
      category: 'uv',
      label: `强紫外线 UV ${Math.round(uvIndex)}`,
      detail: '日照较强，户外通勤建议涂防晒或戴遮阳帽',
    });
  } else if (!isNight && uvIndex !== undefined && uvIndex >= 5 && !isRain) {
    tips.push({
      category: 'uv',
      label: '适度防晒',
      detail: '午间紫外线中等，长时间户外可适当遮阳',
    });
  }

  if (windKmh !== undefined && windKmh >= 28) {
    tips.push({
      category: 'wind',
      label: `大风 ${Math.round(windKmh)} km/h`,
      detail: '阵风较强，骑车通勤注意防风与保暖',
    });
  } else if (windKmh !== undefined && windKmh >= 18 && temperatureC <= 18) {
    tips.push({
      category: 'wind',
      label: '微风略凉',
      detail: '风感明显，课间室外行走注意防风',
    });
  }

  if (humidityPct !== undefined && humidityPct <= 32) {
    tips.push({
      category: 'humidity',
      label: `偏干 ${Math.round(humidityPct)}%`,
      detail: '空气偏干燥，自习和上课记得多喝温水',
    });
  } else if (humidityPct !== undefined && humidityPct >= 82 && !isRain) {
    tips.push({
      category: 'humidity',
      label: `偏湿 ${Math.round(humidityPct)}%`,
      detail: '空气湿度偏高，宿舍与书桌注意通风',
    });
  }

  if (isNight && apparentC <= 16) {
    tips.push({
      category: 'comfort',
      label: '晚归添衣',
      detail: '晚间降温明显，自习或晚课返程记得拉好外套',
    });
  } else if (tips.length < 2) {
    tips.push({
      category: 'comfort',
      label: weatherCode === 0 ? '适宜散步' : '专注学习',
      detail: weatherCode === 0 ? '天气晴好，课后很适合去校园走走透透气' : '天色柔和舒适，很适合图书馆深度专注',
    });
  }

  const conciseParts: string[] = [];
  if (tips[0]) conciseParts.push(tips[0].detail.split('；')[0]);
  if (tempSwing >= 9 && !conciseParts[0]?.includes('温差')) {
    conciseParts.push(`昼夜温差 ${tempSwing}°C 注意叠穿`);
  } else if (tips[1] && conciseParts.length < 2 && tips[0]?.category === 'umbrella') {
    conciseParts.push(tips[1].label);
  } else if (tips[1] && conciseParts.length < 2 && tips[1].category !== 'clothing') {
    conciseParts.push(tips[1].label);
  }

  return {
    adviceText: conciseParts.join(' · '),
    lifeTips: tips.slice(0, 4),
  };
}

function cacheKey(city: string, lat: number, lon: number): string {
  return `${city.trim()}|${lat.toFixed(2)},${lon.toFixed(2)}`;
}

function readCachedWeather(city: string, lat: number, lon: number): WeatherInfo | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, WeatherInfo>;
    const hit = map[cacheKey(city, lat, lon)];
    if (!hit || typeof hit.temperatureC !== 'number') return null;
    const updatedMs = new Date(hit.updatedAt).getTime();
    if (!Number.isFinite(updatedMs) || Date.now() - updatedMs > WEATHER_CACHE_TTL_MS) {
      return null;
    }

    const isNight = resolveAstronomicalIsNight(new Date(), lat, lon);
    const apparentC = typeof hit.apparentC === 'number' ? hit.apparentC : hit.temperatureC;
    const { adviceText, lifeTips } = buildWeatherLifeAdvice({
      temperatureC: hit.temperatureC,
      apparentC,
      tempMaxC: hit.tempMaxC,
      tempMinC: hit.tempMinC,
      humidityPct: hit.humidityPct,
      windKmh: hit.windKmh,
      uvIndex: hit.uvIndex,
      precipProbPct: hit.precipProbPct,
      weatherCode: hit.weatherCode,
      isNight,
    });
    return {
      ...hit,
      apparentC,
      isNight,
      adviceText,
      lifeTips,
      isLive: false,
      source: 'cached',
    };
  } catch {
    return null;
  }
}

function writeCachedWeather(lat: number, lon: number, info: WeatherInfo): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, WeatherInfo>) : {};
    map[cacheKey(info.city, lat, lon)] = info;
    const keys = Object.keys(map);
    if (keys.length > 8) {
      delete map[keys[0]];
    }
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function createFallbackWeather(city: string, lat?: number, lon?: number): WeatherInfo {
  if (lat !== undefined && lon !== undefined) {
    const cached = readCachedWeather(city, lat, lon);
    if (cached) return cached;
  }
  const isNight = resolveAstronomicalIsNight(new Date(), lat, lon);
  return {
    city: city || '上海',
    temperatureC: null,
    apparentC: null,
    conditionText: '暂未同步',
    adviceText: '离线模式 · 联网后自动同步实时气象',
    lifeTips: [],
    weatherCode: 2,
    isNight,
    updatedAt: '',
    isLive: false,
    source: 'offline',
  };
}

export function formatWeatherUpdatedAgo(updatedAtIso: string, now: Date): string {
  if (!updatedAtIso) return '待同步';
  const ts = new Date(updatedAtIso).getTime();
  if (!Number.isFinite(ts)) return '待同步';
  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));
  if (diffSec < 60) return '刚刚更新';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} 分钟前更新`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前更新`;
  return '较早缓存';
}

async function fetchFromOpenMeteo(city: string, lat: number, lon: number): Promise<WeatherInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max` +
      `&forecast_days=1&timezone=auto`;
    const resp = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) throw new Error(`open-meteo http ${resp.status}`);
    const data = await resp.json();
    const cur = data?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') throw new Error('open-meteo payload empty');

    const daily = data?.daily ?? {};
    const code = Number(cur.weather_code ?? 2);
    const temperatureC = Math.round(Number(cur.temperature_2m));
    const apparentC = Math.round(Number(cur.apparent_temperature ?? temperatureC));
    const tempMaxC = Array.isArray(daily.temperature_2m_max) && daily.temperature_2m_max[0] != null
      ? Math.round(Number(daily.temperature_2m_max[0]))
      : undefined;
    const tempMinC = Array.isArray(daily.temperature_2m_min) && daily.temperature_2m_min[0] != null
      ? Math.round(Number(daily.temperature_2m_min[0]))
      : undefined;
    const uvIndex = Array.isArray(daily.uv_index_max) && daily.uv_index_max[0] != null
      ? Number(daily.uv_index_max[0])
      : undefined;
    const precipProbPct = Array.isArray(daily.precipitation_probability_max) && daily.precipitation_probability_max[0] != null
      ? Math.round(Number(daily.precipitation_probability_max[0]))
      : undefined;
    const humidityPct = cur.relative_humidity_2m != null ? Math.round(Number(cur.relative_humidity_2m)) : undefined;
    const windKmh = cur.wind_speed_10m != null ? Math.round(Number(cur.wind_speed_10m)) : undefined;
    const isNight = cur.is_day === 0;

    const { adviceText, lifeTips } = buildWeatherLifeAdvice({
      temperatureC,
      apparentC,
      tempMaxC,
      tempMinC,
      humidityPct,
      windKmh,
      uvIndex,
      precipProbPct,
      weatherCode: code,
      isNight,
    });

    return {
      city,
      temperatureC,
      apparentC,
      tempMaxC,
      tempMinC,
      humidityPct,
      windKmh,
      uvIndex,
      precipProbPct,
      conditionText: decodeWmoCondition(code),
      adviceText,
      lifeTips,
      weatherCode: code,
      isNight,
      updatedAt: new Date().toISOString(),
      isLive: true,
      source: 'Open-Meteo',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromWttr(city: string, lat: number, lon: number): Promise<WeatherInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://wttr.in/${lat.toFixed(4)},${lon.toFixed(4)}?format=j1`;
    const resp = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) throw new Error(`wttr http ${resp.status}`);
    const data = await resp.json();
    const cur = data?.current_condition?.[0];
    if (!cur) throw new Error('wttr payload empty');

    const today = data?.weather?.[0];
    const code = mapWwoToWmoCode(Number(cur.weatherCode ?? 116));
    const temperatureC = Math.round(Number(cur.temp_C ?? 18));
    const apparentC = Math.round(Number(cur.FeelsLikeC ?? temperatureC));
    const humidityPct = cur.humidity != null ? Math.round(Number(cur.humidity)) : undefined;
    const windKmh = cur.windspeedKmph != null ? Math.round(Number(cur.windspeedKmph)) : undefined;
    const uvIndex = cur.uvIndex != null ? Number(cur.uvIndex) : undefined;
    const tempMaxC = today?.maxtempC != null ? Math.round(Number(today.maxtempC)) : undefined;
    const tempMinC = today?.mintempC != null ? Math.round(Number(today.mintempC)) : undefined;
    const hourlyList: Array<{ chanceofrain?: string }> = Array.isArray(today?.hourly) ? today.hourly : [];
    const precipProbPct = hourlyList.length
      ? Math.max(...hourlyList.map((h) => Number(h.chanceofrain ?? 0)))
      : undefined;
    const isNight = resolveAstronomicalIsNight(new Date(), lat, lon);

    const { adviceText, lifeTips } = buildWeatherLifeAdvice({
      temperatureC,
      apparentC,
      tempMaxC,
      tempMinC,
      humidityPct,
      windKmh,
      uvIndex,
      precipProbPct,
      weatherCode: code,
      isNight,
    });

    return {
      city,
      temperatureC,
      apparentC,
      tempMaxC,
      tempMinC,
      humidityPct,
      windKmh,
      uvIndex,
      precipProbPct,
      conditionText: decodeWmoCondition(code),
      adviceText,
      lifeTips,
      weatherCode: code,
      isNight,
      updatedAt: new Date().toISOString(),
      isLive: true,
      source: 'wttr.in',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveWeather(city: string, lat: number, lon: number): Promise<WeatherInfo> {
  try {
    const info = await fetchFromOpenMeteo(city, lat, lon);
    writeCachedWeather(lat, lon, info);
    return info;
  } catch {
    try {
      const info = await fetchFromWttr(city, lat, lon);
      writeCachedWeather(lat, lon, info);
      return info;
    } catch {
      return createFallbackWeather(city, lat, lon);
    }
  }
}

export async function geocodeCity(query: string): Promise<{ name: string; lat: number; lon: number } | null> {
  const trimmed = query.trim();
  const preset = PRESET_CITIES.find((c) => c.name === trimmed || trimmed.includes(c.name));
  if (preset) return preset;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=1&language=zh&format=json`,
      { signal: controller.signal }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const first = data?.results?.[0];
    if (!first) return null;
    return { name: first.name || trimmed, lat: Number(first.latitude), lon: Number(first.longitude) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
