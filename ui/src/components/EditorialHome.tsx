import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Leaf,
  MapPin,
  Moon,
  RefreshCw,
  Shirt,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import { useLiveSecondClock } from '../state/ClockContext';
import {
  formatDateISO,
  formatHM,
  getCurrentAndNextSession,
  getDaySessions,
  parseDateISO,
  type ResolvedClassSession,
} from '../core/calendarEngine';
import { resolveHomeContext } from '../core/homeContextEngine';
import { analyzeNoteForSmartSuggestion } from '../core/smartNoteNlu';
import { buildDynamicGreeting } from '../core/greetingAndSun';
import {
  formatWeatherUpdatedAgo,
  geocodeCity,
  PRESET_CITIES,
} from '../core/weatherService';
import type { WeatherLifeTip } from '../core/types';
import {
  cn,
  GlassInput,
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverTrigger,
  GlassTooltip,
} from './ui/GlassPrimitives';
import { SmartSuggestionStack, type NoteSuggestionItem } from './SmartSuggestionStack';
import { ContextStage } from './home/ContextStage';

const CN_DAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const CN_SHORT_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const ZERO_CLASS_ALL_DAY_LINES = [
  '今天没课，自由时间拉满',
  '今日无课，按自己的节奏安排这一天',
  '今天一整天没课，安心享受慢节奏',
];

const ZERO_CLASS_FINISHED_LINES = [
  '今天的课已全部结束',
  '今日课程已清空，辛苦一天好好歇一歇',
  '今天的课全上完了，自由时光开启',
];

function formatNextSessionDayPrefix(targetIso: string, todayIso: string): { label: string; diffDays: number } {
  const target = parseDateISO(targetIso);
  const today = parseDateISO(todayIso);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diffDays <= 0) return { label: '今天', diffDays: 0 };
  if (diffDays === 1) return { label: '明天', diffDays: 1 };
  if (diffDays === 2) return { label: '后天', diffDays: 2 };
  if (diffDays === 3) return { label: '大后天', diffDays: 3 };
  return {
    label: `${CN_SHORT_DAYS[target.getDay()]}(${target.getMonth() + 1}月${target.getDate()}日)`,
    diffDays,
  };
}

function WeatherGlyph({ code, isNight, className }: { code: number; isNight: boolean; className?: string }) {
  const cls = cn('h-4 w-4 text-[var(--accent)] shrink-0', className);
  if (code === 0) return isNight ? <Moon className={cls} /> : <Sun className={cls} />;
  if (code <= 2) return <CloudSun className={cls} />;
  if (code === 3) return <Cloud className={cls} />;
  if (code === 45 || code === 48) return <CloudFog className={cls} />;
  if (code >= 71 && code <= 77) return <CloudSnow className={cls} />;
  if (code >= 95) return <CloudLightning className={cls} />;
  if (code >= 51) return <CloudRain className={cls} />;
  return <CloudSun className={cls} />;
}

function LifeTipIcon({ category }: { category: WeatherLifeTip['category'] }) {
  const cls = 'h-3 w-3 shrink-0';
  switch (category) {
    case 'umbrella':
      return <Umbrella className={cn(cls, 'text-[var(--info)]')} />;
    case 'clothing':
      return <Shirt className={cn(cls, 'text-[var(--warning)]')} />;
    case 'uv':
      return <Sun className={cn(cls, 'text-[var(--warning)]')} />;
    case 'wind':
      return <Wind className={cn(cls, 'text-[var(--info)]')} />;
    case 'humidity':
      return <Droplets className={cn(cls, 'text-[var(--success)]')} />;
    default:
      return <Leaf className={cn(cls, 'text-[var(--success)]')} />;
  }
}

const LiveClockDisplay: React.FC = () => {
  const secNow = useLiveSecondClock();
  const timeString = `${String(secNow.getHours()).padStart(2, '0')}:${String(secNow.getMinutes()).padStart(2, '0')}:${String(secNow.getSeconds()).padStart(2, '0')}`;
  return (
    <span className="font-display text-[clamp(16px,1.25vw,19px)] font-semibold text-[var(--text-primary)] tabular-nums tracking-tight">
      {timeString}
    </span>
  );
};

export const EditorialHome: React.FC<{
  onEditSession: (session: ResolvedClassSession) => void;
  onAddCourse: () => void;
}> = ({ onEditSession, onAddCourse }) => {
  const {
    now,
    weather,
    weatherLoading,
    refreshWeather,
    dailyQuote,
    greetingVariantOffset,
    refreshDailyGreeting,
    courses,
    tempEntries,
    todos,
    periodSlots,
    settings,
    notes,
    updateSettings,
  } = useAppStore();

  const [cityPopoverOpen, setCityPopoverOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [searchingCity, setSearchingCity] = useState(false);
  const [refreshingQuote, setRefreshingQuote] = useState(false);

  // Measure left editorial canvas height so ContextStage auto-compacts when vertical breathing space < 200px
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [compactStage, setCompactStage] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? 720;
      setCompactStage(h < 540);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const todayIso = formatDateISO(now);
  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}:${now.getMinutes()}`;

  const { current, next, remainingTodayCount } = useMemo(
    () => getCurrentAndNextSession(now, courses, tempEntries, periodSlots, settings),
    [minuteKey, courses, tempEntries, periodSlots, settings]
  );

  const todayTotalClasses = useMemo(
    () => getDaySessions(todayIso, courses, tempEntries, periodSlots, settings).filter((s) => !s.isCancelled).length,
    [todayIso, courses, tempEntries, periodSlots, settings]
  );

  const homeContext = useMemo(
    () => resolveHomeContext(now, courses, tempEntries, todos, periodSlots, settings),
    [minuteKey, courses, tempEntries, todos, periodSlots, settings]
  );

  const { semesterProgress, nextExam } = homeContext;

  const greeting = useMemo(
    () => buildDynamicGreeting(now, settings.userName, weather, remainingTodayCount, greetingVariantOffset),
    [
      now.getHours(),
      now.getDate(),
      settings.userName,
      weather.weatherCode,
      weather.temperatureC,
      remainingTodayCount,
      greetingVariantOffset,
    ]
  );

  // Collect ALL active proactive smart suggestions (pinned & newest first)
  const allNoteSuggestions = useMemo<NoteSuggestionItem[]>(() => {
    const sorted = [...notes].sort(
      (a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt)
    );
    const out: NoteSuggestionItem[] = [];
    for (const n of sorted) {
      if (n.isArchived || n.linkedType !== 'none') continue;
      const sug = analyzeNoteForSmartSuggestion(
        n.title,
        n.content,
        courses,
        periodSlots,
        now,
        n.dismissedSuggestionSignature
      );
      if (sug) out.push({ note: n, suggestion: sug });
    }
    return out;
  }, [notes, courses, periodSlots, minuteKey]);

  const handleRefreshGreeting = async () => {
    if (refreshingQuote) return;
    setRefreshingQuote(true);
    try {
      await refreshDailyGreeting();
    } finally {
      setTimeout(() => setRefreshingQuote(false), 320);
    }
  };

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim() || searchingCity) return;
    setSearchingCity(true);
    try {
      const found = await geocodeCity(cityQuery);
      if (!found) {
        toast.error('未找到该城市或网络暂不可用，请换个关键词重试');
        return;
      }
      updateSettings({ weatherCity: found.name, weatherLatitude: found.lat, weatherLongitude: found.lon });
      setCityQuery('');
      setCityPopoverOpen(false);
    } finally {
      setSearchingCity(false);
    }
  };

  const dateString = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${CN_DAYS[now.getDay()]}`;
  const updatedAgoLabel = formatWeatherUpdatedAgo(weather.updatedAt, now);

  const weekTooltipText = semesterProgress.isHoliday
    ? '当前处于假期时段 · 可在软件设置中调整第一周起始日期'
    : `本学期进度 第 ${semesterProgress.weekNum} / ${semesterProgress.totalWeeks} 周 (${semesterProgress.percent}%) · 剩余 ${semesterProgress.remainingWeeks} 周${nextExam ? ` · 距「${nextExam.title}」还有 ${nextExam.daysLeft} 天` : ''}`;

  const renderClassStatusSentence = () => {
    const phraseIdx = Math.abs(now.getDate() + greetingVariantOffset);

    if (!compactStage && homeContext.state.kind === 'in_class' && current) {
      const afterCurrent = Math.max(0, remainingTodayCount - 1);
      return (
        <>
          今天共 <span className="font-semibold text-[var(--text-primary)] tabular-nums">{todayTotalClasses}</span> 节课
          {afterCurrent === 0 ? (
            <> · 上完这节今日课程即告一段落</>
          ) : (
            <>
              {' '}· 之后还有{' '}
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">{afterCurrent}</span> 节课
            </>
          )}
        </>
      );
    }

    if (!compactStage && homeContext.state.kind === 'before_class' && next && todayTotalClasses > 0 && remainingTodayCount > 0) {
      const ordinal = Math.max(1, todayTotalClasses - remainingTodayCount + 1);
      return (
        <>
          今天共 <span className="font-semibold text-[var(--text-primary)] tabular-nums">{todayTotalClasses}</span> 节课
          {remainingTodayCount === 1
            ? ' · 今日最后一节即将开始'
            : ` · 当前剩余 ${remainingTodayCount} 节（即将进入第 ${ordinal} 节）`}
        </>
      );
    }

    if (current) {
      const leftMins = Math.max(1, Math.ceil((current.endAt.getTime() - now.getTime()) / 60000));
      const afterCurrent = Math.max(0, remainingTodayCount - 1);
      return (
        <>
          正在上{' '}
          <button
            type="button"
            onClick={() => onEditSession(current)}
            className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {current.title}
          </button>
          （{current.location || '教室待定'} · 剩余 {leftMins} 分钟）
          {afterCurrent === 0 ? (
            <>，上完这节今天课程就结束了</>
          ) : (
            <>
              ，今天之后还有{' '}
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">{afterCurrent}</span> 节课
            </>
          )}
        </>
      );
    }

    if (next) {
      const diffMins = Math.max(1, Math.ceil((next.startAt.getTime() - now.getTime()) / 60000));
      const { label: dayPrefix, diffDays } = formatNextSessionDayPrefix(next.date, todayIso);
      const todayCountdown =
        diffDays === 0
          ? diffMins < 60
            ? `${diffMins} 分钟后`
            : `${Math.floor(diffMins / 60)}小时${diffMins % 60 > 0 ? `${diffMins % 60}分` : ''}后`
          : '';

      const zeroLine =
        todayTotalClasses === 0
          ? ZERO_CLASS_ALL_DAY_LINES[phraseIdx % ZERO_CLASS_ALL_DAY_LINES.length]
          : ZERO_CLASS_FINISHED_LINES[phraseIdx % ZERO_CLASS_FINISHED_LINES.length];

      return (
        <>
          {remainingTodayCount === 0 ? (
            <>
              <span className="font-medium text-[var(--text-primary)]">{zeroLine}</span>
              <span className="mx-1.5 text-[var(--text-tertiary)]">·</span>
            </>
          ) : (
            <>
              今天还有{' '}
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">{remainingTodayCount}</span>{' '}
              节课，
            </>
          )}
          下一节课是{' '}
          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
            {dayPrefix} {formatHM(next.startAt)}
          </span>{' '}
          <button
            type="button"
            onClick={() => onEditSession(next)}
            className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {next.title}
          </button>
          （{next.location || '教室待定'}
          {todayCountdown ? ` · ${todayCountdown}` : ''}）
        </>
      );
    }

    const freeLine =
      todayTotalClasses === 0
        ? ZERO_CLASS_ALL_DAY_LINES[phraseIdx % ZERO_CLASS_ALL_DAY_LINES.length]
        : ZERO_CLASS_FINISHED_LINES[phraseIdx % ZERO_CLASS_FINISHED_LINES.length];
    return (
      <>
        <span className="font-medium text-[var(--text-primary)]">{freeLine}</span>
        ，近一周暂无排课，尽情享受专注与自由时光
      </>
    );
  };

  return (
    <div ref={stageRef} className="@container/stage flex flex-1 flex-col min-w-0 min-h-0">
      {/* ==================== Top-Left Editorial Hero ==================== */}
      <section data-tour="home-hero" className="glass-legible-text pt-3 pr-4 shrink-0">
        <div className="group/greet flex items-baseline gap-2.5">
          <h1 className="font-display text-[clamp(30px,2.5vw,44px)] leading-[1.15] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            {greeting}
          </h1>
          <GlassTooltip label={settings.enableOnlineGreeting ? '换一句今日问候（联网一言/诗词）' : '换一句本地精选问候'}>
            <button
              type="button"
              onClick={handleRefreshGreeting}
              aria-label="换一句问候语"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-tertiary)] opacity-45 hover:opacity-100 hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--accent)] transition-all cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshingQuote && 'animate-spin')} />
            </button>
          </GlassTooltip>
        </div>

        {/* Daily Online / Curated Poetic Subtitle */}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[var(--text-tertiary)]">
          <span className="text-[var(--text-secondary)]">「{dailyQuote.text}」</span>
          {dailyQuote.source && <span className="text-[12px] opacity-80">—— {dailyQuote.source}</span>}
        </p>

        <div className="mt-4 space-y-2 text-[14px] 2xl:text-[15px] leading-relaxed text-[var(--text-secondary)]">
          {/* Line 1: Live Clock, Date & Semester Progress Capsule */}
          <p className="flex flex-wrap items-center gap-1.5">
            <span>现在是</span>
            <LiveClockDisplay />
            <span className="text-[var(--text-tertiary)]">·</span>
            <span>{dateString}</span>

            <GlassTooltip label={weekTooltipText}>
              <span className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-primary)] ml-1 select-none">
                {!semesterProgress.isHoliday && (
                  <span
                    aria-hidden
                    style={{ width: `${semesterProgress.percent}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--accent-soft)] transition-all duration-500"
                  />
                )}
                <span className="relative z-10">
                  {semesterProgress.isHoliday ? '假期模式' : `第 ${semesterProgress.weekNum} 周`}
                </span>
                {!semesterProgress.isHoliday && (
                  <span className="relative z-10 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                    {semesterProgress.percent}%
                  </span>
                )}
              </span>
            </GlassTooltip>
          </p>

          {/* Line 2: Class Status */}
          <p>{renderClassStatusSentence()}</p>

          {/* Line 3: Compact Single-Flow Weather & Interactive Life-Tip Micro-Chips */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
            <WeatherGlyph code={weather.weatherCode} isNight={weather.isNight} />
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
              {weather.conditionText} {weather.temperatureC !== null ? `${weather.temperatureC}°C` : '暂未同步'}
            </span>
            {weather.tempMinC !== undefined && weather.tempMaxC !== undefined && (
              <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
                ({weather.tempMinC}°~{weather.tempMaxC}°)
              </span>
            )}
            <span className="text-[var(--text-tertiary)]">·</span>

            {/* City & Live Weather Details Popover */}
            <GlassPopover open={cityPopoverOpen} onOpenChange={setCityPopoverOpen}>
              <GlassPopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full hover:bg-[var(--glass-bg-subtle)] px-1.5 py-0.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <MapPin className="h-3 w-3 text-[var(--accent)]" />
                  <span>{weather.city}</span>
                </button>
              </GlassPopoverTrigger>
              <GlassPopoverContent align="start" className="w-[316px] space-y-3.5">
                {/* Live Metrics Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <WeatherGlyph code={weather.weatherCode} isNight={weather.isNight} className="h-4 w-4" />
                      <span className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
                        {weather.city} · {weather.conditionText} {weather.temperatureC !== null ? `${weather.temperatureC}°C` : '暂未同步'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                      {weather.isLive ? `实时气象 (${weather.source || 'Live'})` : weather.source === 'cached' ? '最近一次联网缓存' : '离线模式'} · {updatedAgoLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => refreshWeather(true)}
                    disabled={weatherLoading}
                    className="inline-flex items-center gap-1 rounded-full liquid-subtle px-2.5 py-1 text-[11px] text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={cn('h-3 w-3', weatherLoading && 'animate-spin')} />
                    <span>刷新</span>
                  </button>
                </div>

                {/* Detailed Metrics Grid */}
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <div className="rounded-xl liquid-subtle px-2.5 py-1.5">
                    <span className="flex items-center gap-1 text-[var(--text-tertiary)]">
                      <Thermometer className="h-3 w-3" />体感
                    </span>
                    <span className="mt-0.5 block font-semibold text-[var(--text-primary)] tabular-nums">
                      {weather.apparentC !== null ? `${weather.apparentC}°C` : '--'}
                    </span>
                  </div>
                  <div className="rounded-xl liquid-subtle px-2.5 py-1.5">
                    <span className="flex items-center gap-1 text-[var(--text-tertiary)]">
                      <Droplets className="h-3 w-3" />湿度
                    </span>
                    <span className="mt-0.5 block font-semibold text-[var(--text-primary)] tabular-nums">
                      {weather.humidityPct !== undefined ? `${weather.humidityPct}%` : '--'}
                    </span>
                  </div>
                  <div className="rounded-xl liquid-subtle px-2.5 py-1.5">
                    <span className="flex items-center gap-1 text-[var(--text-tertiary)]">
                      <Wind className="h-3 w-3" />风速
                    </span>
                    <span className="mt-0.5 block font-semibold text-[var(--text-primary)] tabular-nums">
                      {weather.windKmh !== undefined ? `${weather.windKmh} km/h` : '--'}
                    </span>
                  </div>
                </div>

                {/* Full Life Advice Summary & Details (moved here to keep Hero crisp & 1-line) */}
                <div className="space-y-1.5 pt-1 border-t border-[var(--glass-border)]">
                  <p className="text-[11px] font-semibold text-[var(--text-secondary)]">实时生活建议</p>
                  <p className="text-[12px] text-[var(--text-primary)] leading-snug">{weather.adviceText}</p>
                  {weather.lifeTips.map((tip) => (
                    <div key={`${tip.category}-${tip.label}`} className="flex items-start gap-2 text-[12px]">
                      <span className="mt-0.5">
                        <LifeTipIcon category={tip.category} />
                      </span>
                      <span className="text-[var(--text-secondary)] leading-snug">{tip.detail}</span>
                    </div>
                  ))}
                </div>

                {/* Switch Campus City */}
                <div className="space-y-2 pt-2 border-t border-[var(--glass-border)]">
                  <p className="text-[12px] font-semibold text-[var(--text-primary)]">切换校区所在城市</p>
                  <form onSubmit={handleCitySearch} className="flex gap-1.5">
                    <GlassInput
                      value={cityQuery}
                      onChange={(e) => setCityQuery(e.target.value)}
                      placeholder="输入城市名回车..."
                      className="h-8 text-[12px]"
                    />
                    <button
                      type="submit"
                      disabled={searchingCity}
                      className="shrink-0 rounded-xl bg-[var(--accent)] px-2.5 text-[12px] font-semibold text-[var(--on-accent)] disabled:opacity-50 cursor-pointer"
                    >
                      {searchingCity ? '搜索中' : '搜索'}
                    </button>
                  </form>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_CITIES.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => {
                          updateSettings({ weatherCity: c.name, weatherLatitude: c.lat, weatherLongitude: c.lon });
                          setCityPopoverOpen(false);
                        }}
                        className={cn(
                          'rounded-full px-2.5 py-0.5 text-[11px] transition-colors cursor-pointer',
                          weather.city === c.name
                            ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                            : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              </GlassPopoverContent>
            </GlassPopover>

            {/* Offline/Stale Freshness Indicator + One-Click Weather Refresh (live updates sit cleanly inside Popover) */}
            {(!weather.isLive || weather.temperatureC === null) && (
              <GlassTooltip label={`${updatedAgoLabel} · 点击重新联网同步实时天气`}>
                <button
                  type="button"
                  onClick={() => refreshWeather(true)}
                  disabled={weatherLoading}
                  aria-label="刷新实时天气"
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--accent)] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--warning)]" />
                  <span>{weatherLoading ? '更新中...' : updatedAgoLabel}</span>
                  <RefreshCw className={cn('h-3 w-3', weatherLoading && 'animate-spin')} />
                </button>
              </GlassTooltip>
            )}

            {/* Inline Life-Tip Micro-Chips (zero redundant long text row) */}
            {weather.lifeTips.length > 0 && (
              <>
                <span className="text-[var(--text-tertiary)] hidden sm:inline">·</span>
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  {weather.lifeTips.slice(0, 3).map((tip) => (
                    <GlassTooltip key={`${tip.category}-${tip.label}`} label={tip.detail}>
                      <button
                        type="button"
                        onClick={() => setCityPopoverOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2.5 py-0.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--accent)]/60 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <LifeTipIcon category={tip.category} />
                        <span>{tip.label}</span>
                      </button>
                    </GlassTooltip>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ==================== Frameless Smart Suggestions directly below Weather ==================== */}
      <SmartSuggestionStack items={allNoteSuggestions} />

      {/* ==================== Intentional Editorial Breathing Interval ==================== */}
      <div className="flex-1 min-h-[20px]" />

      {/* ==================== Context Stage: Adaptive Typographic Focus Anchor above Floating Dock ==================== */}
      <ContextStage
        context={homeContext}
        compact={compactStage}
        onEditSession={onEditSession}
        onAddCourse={onAddCourse}
      />
    </div>
  );
};
