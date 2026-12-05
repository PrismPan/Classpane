import type { AmbientWallpaper, AppSettings, WeatherInfo } from './types';
import { formatDateISO } from './calendarEngine';

export interface SunTimes {
  sunriseMinutes: number;
  sunsetMinutes: number;
  sunriseLabel: string;
  sunsetLabel: string;
}

export interface DailyQuote {
  text: string;
  source: string;
  isOnline: boolean;
  dateIso: string;
}

function clampMinutes(mins: number): number {
  const m = Math.round(mins);
  return Math.max(0, Math.min(23 * 60 + 59, m));
}

export function formatMinutesHM(totalMinutes: number): string {
  const m = clampMinutes(totalMinutes);
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseHMToMinutes(hm: string, fallback: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hm || '').trim());
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return h * 60 + m;
}

/**
 * Offline NOAA solar position approximation for local sunrise & sunset.
 * Accurate to within ~2 minutes across China / mid-latitudes with zero network needed.
 */
export function computeSunTimes(
  date: Date,
  latitude: number,
  longitude: number,
  tzOffsetHoursOverride?: number
): SunTimes {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYear.getTime()) / 86400000);
  const rad = Math.PI / 180;
  const osTzHours = -date.getTimezoneOffset() / 60;
  const approxLonTzHours = Math.round(longitude / 15);
  // Respect the OS civil timezone when it aligns with the city's longitude (e.g. China UTC+8 across 73°E..135°E),
  // and fall back to the city's approximate solar timezone if OS timezone is far away (e.g. UTC CI runners).
  const tzOffsetHours =
    typeof tzOffsetHoursOverride === 'number'
      ? tzOffsetHoursOverride
      : Math.abs(osTzHours - approxLonTzHours) <= 3.5
        ? osTzHours
        : approxLonTzHours;

  // Fractional year (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = latitude * rad;
  const zenithRad = 90.833 * rad;
  const cosHa =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl);

  if (cosHa >= 1) {
    // Polar night fallback
    return { sunriseMinutes: 420, sunsetMinutes: 1080, sunriseLabel: '07:00', sunsetLabel: '18:00' };
  }
  if (cosHa <= -1) {
    // Polar day fallback
    return { sunriseMinutes: 300, sunsetMinutes: 1260, sunriseLabel: '05:00', sunsetLabel: '21:00' };
  }

  const haDeg = Math.acos(cosHa) / rad;
  const solarNoonMin = 720 - 4 * longitude - eqTime + tzOffsetHours * 60;
  const sunriseMinutes = clampMinutes(solarNoonMin - haDeg * 4);
  const sunsetMinutes = clampMinutes(solarNoonMin + haDeg * 4);

  return {
    sunriseMinutes,
    sunsetMinutes,
    sunriseLabel: formatMinutesHM(sunriseMinutes),
    sunsetLabel: formatMinutesHM(sunsetMinutes),
  };
}

export function resolveEffectiveDarkMode(
  settings: Pick<
    AppSettings,
    'themeMode' | 'autoThemeStrategy' | 'autoLightStart' | 'autoDarkStart' | 'weatherLatitude' | 'weatherLongitude'
  >,
  now: Date,
  isWindowsDark: boolean
): boolean {
  if (settings.themeMode === 'dark') return true;
  if (settings.themeMode === 'light') return false;
  if (settings.themeMode === 'system') return isWindowsDark;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let lightStart: number;
  let darkStart: number;

  if (settings.autoThemeStrategy === 'sun') {
    const sun = computeSunTimes(now, settings.weatherLatitude ?? 31.2304, settings.weatherLongitude ?? 121.4737);
    lightStart = sun.sunriseMinutes;
    darkStart = sun.sunsetMinutes;
  } else {
    lightStart = parseHMToMinutes(settings.autoLightStart, 7 * 60);
    darkStart = parseHMToMinutes(settings.autoDarkStart, 19 * 60);
  }

  if (lightStart < darkStart) {
    // Typical day window e.g. 07:00 .. 19:00 is light
    return nowMinutes < lightStart || nowMinutes >= darkStart;
  }
  // Inverted window e.g. 20:00 .. 06:00 is light
  return nowMinutes >= darkStart && nowMinutes < lightStart;
}

export function resolveEffectiveWallpaper(
  settings: Pick<AppSettings, 'wallpaper' | 'preferredDarkWallpaper'>,
  isDark: boolean
): AmbientWallpaper {
  if (settings.wallpaper === 'mica') return 'mica';
  if (isDark) {
    if (settings.wallpaper === 'ivory') {
      return settings.preferredDarkWallpaper && settings.preferredDarkWallpaper !== 'mica'
        ? settings.preferredDarkWallpaper
        : 'obsidian';
    }
    return settings.wallpaper;
  }
  // Light theme automatically harmonizes dark curated canvases to Ivory glass
  return 'ivory';
}

/* ==================== Rich Multi-Style Contextual Greeting ==================== */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildDynamicGreeting(
  now: Date,
  userName: string,
  weather: Pick<WeatherInfo, 'weatherCode' | 'temperatureC'>,
  remainingTodayCount: number,
  variantOffset = 0
): string {
  const hour = now.getHours();
  const dow = now.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const name = userName.trim();
  const suffix = name ? `，${name}` : '';
  const dateSeed = hashString(`${formatDateISO(now)}-${Math.floor(hour / 3)}`) + variantOffset;

  const isSnow = weather.weatherCode >= 71 && weather.weatherCode <= 77;
  const isRain =
    (weather.weatherCode >= 51 && weather.weatherCode <= 67) ||
    (weather.weatherCode >= 80 && weather.weatherCode <= 82) ||
    weather.weatherCode >= 95;
  const isSunny = weather.weatherCode === 0;

  let pool: string[];

  if (hour < 6) {
    pool = [
      `夜深了${suffix}，星光还没睡`,
      `凌晨好${suffix}，注意劳逸结合`,
      `万籁俱寂${suffix}，早点歇息吧`,
      `熬夜辛苦了${suffix}，记得喝口温水`,
    ];
  } else if (hour < 9) {
    pool = [
      `早安${suffix}，新的一天亮起来了`,
      `清晨好${suffix}，元气满满出发吧`,
      `早上好${suffix}，今天也值得期待`,
      isSunny ? `晨光正好${suffix}，带份好心情出门` : `早安${suffix}，先吃顿热乎早餐`,
      dow === 1 ? `周一早安${suffix}，开启崭新一周` : `早安${suffix}，从容迎接今日课表`,
    ];
  } else if (hour < 12) {
    pool = [
      `上午好${suffix}，保持专注的节奏`,
      `上午好${suffix}，灵感正在加载中`,
      isRain ? `雨声伴读${suffix}，出门别忘带伞` : `上午好${suffix}，阳光与书香都在路上`,
      remainingTodayCount === 0 ? `上午好${suffix}，今天是自由掌控的一天` : `上午好${suffix}，稳步推进每节课`,
    ];
  } else if (hour < 14) {
    pool = [
      `中午好${suffix}，去吃顿好吃的吧`,
      `午安${suffix}，小憩片刻下午更精神`,
      `正午时光${suffix}，给大脑充个电`,
      `中午好${suffix}，放慢呼吸歇一会儿`,
    ];
  } else if (hour < 18) {
    pool = [
      `下午好${suffix}，微风与光线刚刚好`,
      `午后好${suffix}，泡杯茶继续前进`,
      dow === 5 ? `周五下午好${suffix}，周末近在咫尺` : `下午好${suffix}，把进度条拉满`,
      isSnow ? `雪落午后${suffix}，注意添衣保暖` : `下午好${suffix}，一切都在有序进行`,
      remainingTodayCount === 0 ? `下午好${suffix}，享受自由支配的时光` : `下午好${suffix}，剩下的课轻松拿下`,
    ];
  } else if (hour < 22) {
    pool = [
      `晚上好${suffix}，今天也辛苦了`,
      `夜幕降临${suffix}，沉淀今天的收获`,
      `晚上好${suffix}，霓虹与晚风都很温柔`,
      dow === 0 || dow === 6 ? `周末夜晚好${suffix}，放松一下吧` : `晚上好${suffix}，复盘完就早些休息`,
      isRain ? `雨夜好${suffix}，窝在室内刚刚好` : `晚上好${suffix}，愿今晚步履轻盈`,
    ];
  } else {
    pool = [
      `晚安将至${suffix}，明天见`,
      `夜色渐深${suffix}，放下屏幕歇歇眼`,
      `深夜好${suffix}，今日份努力已存盘`,
      `快睡吧${suffix}，好梦正在路上`,
    ];
  }

  return pool[Math.abs(dateSeed) % pool.length];
}

/* ==================== Daily Curated Quotes (Online + Rich Offline Pool) ==================== */

const LOCAL_QUOTES: Array<{ text: string; source: string }> = [
  { text: '追风赶月莫停留，平芜尽处是春山。', source: '田锡 · 宋' },
  { text: '凡是过往，皆为序章；行而不辍，未来可期。', source: '每日笺言' },
  { text: '知不足而奋进，望远山而力行。', source: '校园手记' },
  { text: '慢一点也没关系，重要的是你在向前走。', source: '每日拾光' },
  { text: '把繁杂交给清单，把专注留给此刻。', source: 'Classpane' },
  { text: '星光不问赶路人，时光不负有心人。', source: '每日笺言' },
  { text: '生活明朗，万物可爱，人间值得，未来可期。', source: '每日拾光' },
  { text: '种一棵树最好的时间是十年前，其次是现在。', source: '谚语' },
  { text: '流水不争先，争的是滔滔不绝。', source: '道德经 · 意蕴' },
  { text: '保持热爱，奔赴下一场山海。', source: '每日拾光' },
  { text: '山有顶峰，湖有彼岸，在人生漫漫长途中，万物皆有回转。', source: '每日笺言' },
  { text: '清风不识字，何故乱翻书。', source: '徐骏 · 清' },
  { text: '须知少日拏云志，曾许人间第一流。', source: '吴庆坻 · 清' },
  { text: '且将新火试新茶，诗酒趁年华。', source: '苏轼 · 望江南' },
  { text: '长风破浪会有时，直挂云帆济沧海。', source: '李白 · 行路难' },
  { text: '少年不惧岁月长，彼方尚有荣光在。', source: '校园手记' },
  { text: '日子是散落的珍珠，自律是最好的丝线。', source: 'Classpane' },
  { text: '愿你在每一个平凡的课间，都能遇见微小的欢喜。', source: '校园手记' },
  { text: '心有山海，静而不争；眼有星辰，行而不怠。', source: '每日笺言' },
  { text: '所有的厚积薄发，都藏在不声不响的日常里。', source: '每日拾光' },
  { text: '但行好事，莫问前程；步履不停，自有回响。', source: '每日笺言' },
  { text: '云边有个小卖部，货架堆着岁月和夕阳。', source: '文学摘录' },
  { text: '读书之乐乐何如，绿满窗前草不除。', source: '翁森 · 四时读书乐' },
  { text: '慢慢来，谁还没有一个努力的过程。', source: '每日拾光' },
];

const QUOTE_CACHE_KEY = 'classpane_daily_quote_cache_v1';

export function getOfflineDailyQuote(dateIso: string, offset = 0): DailyQuote {
  const idx = (hashString(dateIso) + Math.max(0, offset)) % LOCAL_QUOTES.length;
  const pick = LOCAL_QUOTES[idx];
  return {
    text: pick.text,
    source: pick.source,
    isOnline: false,
    dateIso,
  };
}

export async function fetchDailyGreetingQuote(
  enableOnline: boolean,
  forceRefresh = false,
  offlineOffset = 0
): Promise<DailyQuote> {
  const todayIso = formatDateISO(new Date());

  if (!enableOnline) {
    return getOfflineDailyQuote(todayIso, offlineOffset);
  }

  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(QUOTE_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as DailyQuote;
        if (cached?.dateIso === todayIso && cached?.text) {
          return cached;
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  // Primary: Hitokoto (literature / poetry / philosophy)
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch('https://v1.hitokoto.cn/?c=d&c=i&c=k&encode=json', {
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = String(data?.hitokoto || '').trim();
        if (text && text.length <= 44) {
          const fromWho = String(data?.from_who || '').trim();
          const from = String(data?.from || '').trim();
          const source = [fromWho, from].filter(Boolean).join(' · ') || '一言';
          const quote: DailyQuote = { text, source, isOnline: true, dateIso: todayIso };
          try {
            localStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify(quote));
          } catch { /* ignore */ }
          return quote;
        }
      }
    } catch {
      // fallback to Jinrishici
    } finally {
      clearTimeout(timer);
    }
  }

  // Secondary: Jinrishici (classical Chinese poetry)
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch('https://v2.jinrishici.com/one.json', {
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = await resp.json();
        const content = String(data?.data?.content || '').trim();
        if (content) {
          const author = String(data?.data?.origin?.author || '').trim();
          const title = String(data?.data?.origin?.title || '').trim();
          const source = [author, title ? `《${title}》` : ''].filter(Boolean).join(' · ') || '今日诗词';
          const quote: DailyQuote = { text: content, source, isOnline: true, dateIso: todayIso };
          try {
            localStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify(quote));
          } catch { /* ignore */ }
          return quote;
        }
      }
    } catch {
      // offline fallback
    } finally {
      clearTimeout(timer);
    }
  }

  return getOfflineDailyQuote(todayIso, offlineOffset);
}
