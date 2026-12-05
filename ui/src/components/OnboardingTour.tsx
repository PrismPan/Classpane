import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarClock,
  CalendarDays,
  Check,
  Compass,
  FileUp,
  LayoutGrid,
  MapPin,
  NotebookPen,
  Search,
  Sparkles,
  SunMedium,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore, type OnboardingPhase } from '../state/AppStore';
import { formatDateISO, getWeekNumber } from '../core/calendarEngine';
import { geocodeCity, PRESET_CITIES } from '../core/weatherService';
import { SMOOTH_EASE, useMotionTokens } from '../core/motionPresets';
import {
  computeSpotlightCardPosition,
  computeSpotlightCutout,
  type RectBox,
  type SpotlightCutout,
  type SpotlightPlacement,
} from '../core/onboardingPosition';
import { BrandMark } from './ui/BrandMark';
import { cn, GlassInput } from './ui/GlassPrimitives';

interface SpotlightStep {
  id: string;
  selector: string;
  badge: string;
  title: string;
  description: string;
  hint?: string;
  preferred: SpotlightPlacement;
  padding: number;
  radius: number;
  icon: React.ComponentType<{ className?: string }>;
}

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'hero',
    selector: '[data-tour="home-hero"]',
    badge: '主页概览',
    title: '动态问候与校园气象',
    description:
      '根据时段与天气生成每日问候和诗词，实时呈现当前时钟、本学期周次进度胶囊及穿衣/带伞建议；点击城市名可随时切换或查看气象详情。',
    preferred: 'bottom',
    padding: 8,
    radius: 22,
    icon: SunMedium,
  },
  {
    id: 'stage',
    selector: '[data-tour="home-stage"]',
    badge: '此刻焦点',
    title: '自适应情境舞台',
    description:
      '尚未导入课表时，这里提供一键智能导入、手动添加与示例数据体验；导入后会自动随状态切换为上课倒计时、跨楼换教室提示、近 7 天课程节奏与临期任务。',
    preferred: 'top',
    padding: 8,
    radius: 22,
    icon: Compass,
  },
  {
    id: 'timeline',
    selector: '[data-tour="home-timeline"]',
    badge: '课程 × 待办',
    title: '日程时间链',
    description:
      '按时间流统一串联常规课程、临时补/调课与待办事项，支持切换「今日 / 3天 / 近一周」与分类过滤；卡片底部常驻下一次智能提醒预告。',
    preferred: 'left',
    padding: 8,
    radius: 30,
    icon: CalendarClock,
  },
  {
    id: 'quicknote',
    selector: '[data-tour="home-quicknote"]',
    badge: '自然语言联动',
    title: '随手智能便签',
    description:
      '想到什么直接写，例如「明晚 8 点交高数作业」或「周五下午补物理课」；本地意图引擎会实时识别时间与课程，一键转为待办或临时课表。',
    hint: '全局快捷键：Ctrl + N 快速记录便签',
    preferred: 'top',
    padding: 8,
    radius: 26,
    icon: NotebookPen,
  },
  {
    id: 'dock',
    selector: '[data-tour="home-dock"]',
    badge: '全局导航',
    title: '液态悬浮菜单',
    description:
      '点击左侧圆球可收起或展开悬浮菜单，切换完整周课表、待办清单、智能便签、设置与关于；进入子页面后导航会自动收束到顶部标题栏。',
    hint: '快捷键：Ctrl + 1~6 切换页面 · Ctrl + I 导入课表',
    preferred: 'top',
    padding: 8,
    radius: 28,
    icon: LayoutGrid,
  },
];

const WELCOME_PILLS = [
  { icon: CalendarClock, label: '课程 × 待办统一时间链' },
  { icon: NotebookPen, label: '随手便签自动识别联动' },
  { icon: Bell, label: '上下文防冲突智能提醒' },
];

export const OnboardingTour: React.FC = () => {
  const {
    settings,
    courses,
    now,
    isDark,
    activePage,
    onboardingOpen,
    onboardingInitialPhase,
    onboardingSessionKey,
    updateSettings,
    setActivePage,
    setDockExpanded,
    setImportModalOpen,
    closeOnboarding,
  } = useAppStore();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const maskId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<OnboardingPhase>('wizard');
  const [wizardStep, setWizardStep] = useState<0 | 1>(0);
  const [spotIndex, setSpotIndex] = useState(0);

  // Local draft for Step 2 quick setup (pre-populated from current settings on each open)
  const [userName, setUserName] = useState(settings.userName);
  const [semesterName, setSemesterName] = useState(settings.semesterName);
  const [semesterStartDate, setSemesterStartDate] = useState(settings.semesterStartDate);
  const [totalWeeksDraft, setTotalWeeksDraft] = useState(String(settings.totalWeeks));
  const [weatherCity, setWeatherCity] = useState(settings.weatherCity);
  const [weatherLatitude, setWeatherLatitude] = useState(settings.weatherLatitude);
  const [weatherLongitude, setWeatherLongitude] = useState(settings.weatherLongitude);

  const [cityQuery, setCityQuery] = useState('');
  const [searchingCity, setSearchingCity] = useState(false);

  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [cardSize, setCardSize] = useState({ width: 408, height: 236 });

  // Reset wizard/spotlight state cleanly whenever an onboarding session starts
  useEffect(() => {
    if (!onboardingOpen) return;
    setPhase(onboardingInitialPhase);
    setWizardStep(0);
    setSpotIndex(0);
    setUserName(settings.userName);
    setSemesterName(settings.semesterName);
    setSemesterStartDate(settings.semesterStartDate);
    setTotalWeeksDraft(String(settings.totalWeeks));
    setWeatherCity(settings.weatherCity);
    setWeatherLatitude(settings.weatherLatitude);
    setWeatherLongitude(settings.weatherLongitude);
    setCityQuery('');
  }, [onboardingOpen, onboardingInitialPhase, onboardingSessionKey]);

  const parsedTotalWeeks = useMemo(() => {
    const n = Number(totalWeeksDraft);
    if (!Number.isFinite(n)) return settings.totalWeeks;
    return Math.max(1, Math.min(30, Math.round(n)));
  }, [totalWeeksDraft, settings.totalWeeks]);

  const weekPreview = useMemo(() => {
    const todayIso = formatDateISO(now);
    const previewSettings = {
      ...settings,
      semesterStartDate: semesterStartDate || settings.semesterStartDate,
      totalWeeks: parsedTotalWeeks,
    };
    const weekNum = getWeekNumber(todayIso, previewSettings);
    if (weekNum >= 1 && weekNum <= parsedTotalWeeks) {
      return {
        inSemester: true,
        text: `当前对应：第 ${weekNum} 周 / 共 ${parsedTotalWeeks} 周`,
      };
    }
    if (weekNum < 1) {
      return {
        inSemester: false,
        text: `距第 1 周开学还有约 ${Math.abs(weekNum)} 周（开学前）`,
      };
    }
    return {
      inSemester: false,
      text: `当前已超过第 ${parsedTotalWeeks} 周（假期时段）`,
    };
  }, [now, settings, semesterStartDate, parsedTotalWeeks]);

  const commitDraftSettings = useCallback(
    (markCompleted: boolean) => {
      updateSettings({
        userName: userName.trim(),
        semesterName: semesterName.trim() || settings.semesterName,
        semesterStartDate: semesterStartDate || settings.semesterStartDate,
        totalWeeks: parsedTotalWeeks,
        weatherCity: weatherCity.trim() || settings.weatherCity,
        weatherLatitude,
        weatherLongitude,
        ...(markCompleted ? { onboardingCompleted: true } : {}),
      });
    },
    [
      updateSettings,
      userName,
      semesterName,
      semesterStartDate,
      parsedTotalWeeks,
      weatherCity,
      weatherLatitude,
      weatherLongitude,
      settings.semesterName,
      settings.semesterStartDate,
      settings.weatherCity,
    ]
  );

  const finishOnboarding = useCallback(
    (openImportAfter = false) => {
      if (!settings.onboardingCompleted) {
        updateSettings({ onboardingCompleted: true });
      }
      closeOnboarding();
      if (openImportAfter) {
        window.setTimeout(() => setImportModalOpen(true), 120);
      }
    },
    [settings.onboardingCompleted, updateSettings, closeOnboarding, setImportModalOpen]
  );

  const handleSaveAndStartSpotlight = useCallback(() => {
    commitDraftSettings(false);
    setActivePage('home');
    setDockExpanded(true);
    setSpotIndex(0);
    setPhase('spotlight');
  }, [commitDraftSettings, setActivePage, setDockExpanded]);

  const handleSaveAndFinish = useCallback(() => {
    commitDraftSettings(true);
    closeOnboarding();
    toast.success('基础配置已保存，欢迎使用 Classpane');
  }, [commitDraftSettings, closeOnboarding]);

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
      setWeatherCity(found.name);
      setWeatherLatitude(found.lat);
      setWeatherLongitude(found.lon);
      setCityQuery('');
      toast.success(`已选择校区城市：${found.name}`);
    } finally {
      setSearchingCity(false);
    }
  };

  // Keep homepage mounted and dock expanded while Spotlight Tour is active
  useEffect(() => {
    if (!onboardingOpen || phase !== 'spotlight') return;
    if (activePage !== 'home') setActivePage('home');
    setDockExpanded(true);
  }, [onboardingOpen, phase, activePage, setActivePage, setDockExpanded]);

  // Measure target anchor & viewport continuously during Spotlight phase
  const activeStep = SPOTLIGHT_STEPS[spotIndex] ?? SPOTLIGHT_STEPS[0];

  useLayoutEffect(() => {
    if (!onboardingOpen || phase !== 'spotlight') return;

    let observedEl: HTMLElement | null = null;
    let ro: ResizeObserver | null = null;

    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const el = document.querySelector<HTMLElement>(activeStep.selector);
      if (el && el !== observedEl && typeof ResizeObserver !== 'undefined') {
        ro?.disconnect();
        ro = new ResizeObserver(measure);
        ro.observe(el);
        observedEl = el;
      }
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setTargetRect(null);
        return;
      }
      setTargetRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 90);
    const t2 = window.setTimeout(measure, 280);
    const t3 = window.setTimeout(measure, 560);

    let mo: MutationObserver | null = null;
    if (!observedEl && typeof MutationObserver !== 'undefined') {
      const mainEl = document.querySelector('main') ?? document.body;
      mo = new MutationObserver(() => {
        if (document.querySelector<HTMLElement>(activeStep.selector)) {
          measure();
          mo?.disconnect();
          mo = null;
        }
      });
      mo.observe(mainEl, { childList: true, subtree: true });
    }

    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      mo?.disconnect();
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [onboardingOpen, phase, activeStep.selector, activePage]);

  // Measure floating spotlight card height/width for collision-free placement
  useEffect(() => {
    if (!onboardingOpen || phase !== 'spotlight') return;
    const el = cardRef.current;
    if (!el) return;

    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
            ? prev
            : { width: Math.round(r.width), height: Math.round(r.height) }
        );
      }
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onboardingOpen, phase, spotIndex]);

  // Keyboard shortcuts during onboarding (Esc closes; Left/Right navigate Spotlight)
  useEffect(() => {
    if (!onboardingOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishOnboarding(false);
        return;
      }
      if (phase !== 'spotlight') return;

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (spotIndex < SPOTLIGHT_STEPS.length - 1) {
          setSpotIndex((i) => i + 1);
        } else {
          finishOnboarding(false);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (spotIndex > 0) {
          setSpotIndex((i) => i - 1);
        } else {
          setWizardStep(1);
          setPhase('wizard');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onboardingOpen, phase, spotIndex, finishOnboarding]);

  const cutout: SpotlightCutout | null = useMemo(() => {
    if (!targetRect) return null;
    return computeSpotlightCutout(targetRect, viewport, activeStep.padding, activeStep.radius);
  }, [targetRect, viewport, activeStep.padding, activeStep.radius]);

  const cardPosition = useMemo(() => {
    if (!cutout) {
      return {
        left: Math.max(16, Math.round((viewport.width - cardSize.width) / 2)),
        top: Math.max(16, Math.round((viewport.height - cardSize.height) / 2)),
      };
    }
    return computeSpotlightCardPosition(cutout, cardSize, viewport, activeStep.preferred);
  }, [cutout, cardSize, viewport, activeStep.preferred]);

  const allowBackdropBlur = settings.visualTier === 'ultra' || settings.visualTier === 'balanced';
  const spotlightTransition = mt.isInstant
    ? { duration: 0.001 }
    : { duration: Math.max(0.16, 0.34 / Math.max(0.5, settings.animationSpeed)), ease: SMOOTH_EASE };

  const ActiveStepIcon = activeStep.icon;
  const isLastSpot = spotIndex === SPOTLIGHT_STEPS.length - 1;

  return (
    <AnimatePresence>
      {onboardingOpen && (
        <motion.div
          key="onboarding-root"
          role="dialog"
          aria-modal="true"
          aria-label="Classpane 初次使用引导"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={mt.page}
          className="fixed inset-0 z-[60] select-none"
        >
          {/* ==================== Phase 1: Centered Liquid Glass Welcome & Setup Wizard ==================== */}
          {phase === 'wizard' && (
            <div
              className={cn(
                'flex h-full w-full items-center justify-center p-5',
                isDark ? 'bg-slate-950/52' : 'bg-slate-900/28',
                allowBackdropBlur && 'backdrop-blur-[8px]'
              )}
            >
              <motion.div
                key="wizard-shell"
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={mt.modal}
                className="relative flex w-full max-w-[548px] max-h-[calc(100vh-44px)] flex-col overflow-hidden rounded-[28px] liquid-glass-elevated"
              >
                {/* Top Header Bar: Step Indicator & Skip */}
                <div className="flex items-center justify-between px-6 pt-5 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                      <Sparkles className="h-3 w-3" />
                      <span>新手引导 · {wizardStep === 0 ? '欢迎' : '基础配置'}</span>
                    </span>
                    <div className="flex items-center gap-1 ml-1">
                      {[0, 1].map((idx) => (
                        <span
                          key={idx}
                          className={cn(
                            'h-1.5 rounded-full transition-all',
                            wizardStep === idx ? 'w-5 bg-[var(--accent)]' : 'w-1.5 bg-[var(--glass-border-strong)]'
                          )}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => finishOnboarding(false)}
                    title="跳过引导 (Esc)"
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    <span>跳过引导</span>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Wizard Body */}
                <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
                  <AnimatePresence mode="wait" initial={false}>
                    {wizardStep === 0 ? (
                      <motion.div
                        key="wizard-welcome"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={mt.contentSwap}
                        className="flex flex-col items-center text-center py-4"
                      >
                        <div className="relative mb-5">
                          <div
                            aria-hidden
                            className="pointer-events-none absolute -inset-4 rounded-full blur-2xl opacity-35"
                            style={{ background: 'var(--accent)' }}
                          />
                          <BrandMark size="lg" className="relative z-10" />
                        </div>

                        <h2 className="font-display text-[24px] font-semibold tracking-tight text-[var(--text-primary)]">
                          欢迎使用 Classpane
                        </h2>
                        <p className="mt-2 max-w-[400px] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                          安静、流畅、有温度的大学课程表与校园日程工作台。花 30 秒完成称呼、学期与城市设置，随后带你快速认识主页核心区域。
                        </p>

                        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                          {WELCOME_PILLS.map((pill) => {
                            const Icon = pill.icon;
                            return (
                              <span
                                key={pill.label}
                                className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)]"
                              >
                                <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                                <span>{pill.label}</span>
                              </span>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="wizard-setup"
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        transition={mt.contentSwap}
                        className="space-y-4 py-1"
                      >
                        <div>
                          <h2 className="font-display text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
                            基础信息快速配置
                          </h2>
                          <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                            所有选项之后都可以在「软件设置」或主页顶部随时修改。
                          </p>
                        </div>

                        {/* 1. Nickname */}
                        <div className="space-y-1.5">
                          <label
                            htmlFor="onboarding-username"
                            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]"
                          >
                            <User className="h-3.5 w-3.5 text-[var(--accent)]" />
                            <span>怎么称呼你？（选填，用于主页问候）</span>
                          </label>
                          <GlassInput
                            id="onboarding-username"
                            value={userName}
                            onChange={(e) => setUserName(e.target.value)}
                            placeholder="例如：林同学 / Alex（留空则使用通用问候）"
                            maxLength={24}
                          />
                        </div>

                        {/* 2. Semester & Week Start */}
                        <div className="space-y-2.5 rounded-2xl liquid-subtle p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
                              <CalendarDays className="h-3.5 w-3.5 text-[var(--accent)]" />
                              <span>当前学期与教学周</span>
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums',
                                weekPreview.inSemester
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'bg-[var(--warning-soft)] text-[var(--warning)]'
                              )}
                            >
                              {weekPreview.text}
                            </span>
                          </div>

                          <div className="space-y-2">
                            <GlassInput
                              value={semesterName}
                              onChange={(e) => setSemesterName(e.target.value)}
                              placeholder="例如：2026-2027 学年第一学期"
                              aria-label="学期名称"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_124px] gap-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[var(--text-tertiary)]">
                                  第一周周一日期
                                </span>
                                <input
                                  type="date"
                                  value={semesterStartDate}
                                  onChange={(e) => e.target.value && setSemesterStartDate(e.target.value)}
                                  className="w-full rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3 py-2 text-[13px] text-[var(--text-primary)] tabular-nums focus:border-[var(--accent)] focus:outline-none transition-colors"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[var(--text-tertiary)]">
                                  学期总周数
                                </span>
                                <GlassInput
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={totalWeeksDraft}
                                  onChange={(e) => setTotalWeeksDraft(e.target.value)}
                                  onBlur={() => setTotalWeeksDraft(String(parsedTotalWeeks))}
                                  className="tabular-nums"
                                />
                              </label>
                            </div>
                          </div>
                        </div>

                        {/* 3. Campus Weather City */}
                        <div className="space-y-2.5 rounded-2xl liquid-subtle p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
                              <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
                              <span>校区所在城市（用于实时天气与日出日落主题）</span>
                            </span>
                            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)] shrink-0">
                              当前：{weatherCity}
                            </span>
                          </div>

                          <form onSubmit={handleCitySearch} className="flex gap-1.5">
                            <GlassInput
                              value={cityQuery}
                              onChange={(e) => setCityQuery(e.target.value)}
                              placeholder="搜索其他城市名后回车（如：天津、苏州）..."
                              className="h-9 text-[12.5px]"
                            />
                            <button
                              type="submit"
                              disabled={searchingCity || !cityQuery.trim()}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-[12px] font-semibold text-[var(--on-accent)] hover:brightness-110 disabled:opacity-45 transition-all cursor-pointer"
                            >
                              <Search className="h-3.5 w-3.5" />
                              <span>{searchingCity ? '搜索中' : '定位'}</span>
                            </button>
                          </form>

                          <div className="flex flex-wrap gap-1.5">
                            {PRESET_CITIES.map((c) => {
                              const selected = weatherCity === c.name;
                              return (
                                <button
                                  key={c.name}
                                  type="button"
                                  onClick={() => {
                                    setWeatherCity(c.name);
                                    setWeatherLatitude(c.lat);
                                    setWeatherLongitude(c.lon);
                                  }}
                                  className={cn(
                                    'rounded-full px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer',
                                    selected
                                      ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                                      : 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] border border-[var(--glass-border)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
                                  )}
                                >
                                  {c.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Wizard Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-border)] px-6 py-4">
                  {wizardStep === 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('home');
                          setDockExpanded(true);
                          setSpotIndex(0);
                          setPhase('spotlight');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
                      >
                        <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>直接漫游主页</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWizardStep(1)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
                      >
                        <span>开始 30 秒配置</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setWizardStep(0)}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>上一步</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveAndFinish}
                          className="rounded-full px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          保存并直接开始
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveAndStartSpotlight}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
                        >
                          <span>保存并漫游主页</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            </div>
          )}

          {/* ==================== Phase 2: Homepage Interactive Spotlight Tour ==================== */}
          {phase === 'spotlight' && (
            <div className="relative h-full w-full">
              {/* Fullscreen SVG Dim Backdrop with Smooth Animated Rounded Cutout */}
              <svg
                aria-hidden
                className="fixed inset-0 h-full w-full"
                width={viewport.width}
                height={viewport.height}
                viewBox={`0 0 ${viewport.width} ${viewport.height}`}
              >
                <defs>
                  <mask id={maskId}>
                    <rect x={0} y={0} width={viewport.width} height={viewport.height} fill="white" />
                    {cutout && (
                      <motion.rect
                        initial={false}
                        animate={{
                          x: cutout.x,
                          y: cutout.y,
                          width: cutout.width,
                          height: cutout.height,
                          rx: cutout.radius,
                          ry: cutout.radius,
                        }}
                        transition={spotlightTransition}
                        fill="black"
                      />
                    )}
                  </mask>
                </defs>
                <rect
                  x={0}
                  y={0}
                  width={viewport.width}
                  height={viewport.height}
                  fill={isDark ? 'rgba(4, 8, 18, 0.72)' : 'rgba(15, 23, 42, 0.46)'}
                  mask={`url(#${maskId})`}
                />
              </svg>

              {/* Glowing Accent Focus Ring Framing the Cutout */}
              {cutout && (
                <motion.div
                  aria-hidden
                  initial={false}
                  animate={{
                    left: cutout.x,
                    top: cutout.y,
                    width: cutout.width,
                    height: cutout.height,
                    borderRadius: cutout.radius,
                  }}
                  transition={spotlightTransition}
                  className="pointer-events-none fixed border-2 border-[var(--accent)]"
                  style={{
                    boxShadow: '0 0 0 4px var(--accent-soft), 0 0 28px var(--accent-glow)',
                  }}
                />
              )}

              {/* Floating Auto-Positioned Liquid Glass Explanation Card */}
              <motion.div
                ref={cardRef}
                initial={false}
                animate={{ left: cardPosition.left, top: cardPosition.top }}
                transition={spotlightTransition}
                className="fixed z-10 w-[min(408px,calc(100vw-32px))] rounded-[24px] liquid-glass-elevated p-5"
              >
                {/* Header: Badge + Progress + Close */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <ActiveStepIcon className="h-4 w-4" />
                    </span>
                    <span className="rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                      {activeStep.badge}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--text-tertiary)] tabular-nums">
                      {spotIndex + 1} / {SPOTLIGHT_STEPS.length}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => finishOnboarding(false)}
                    title="退出引导 (Esc)"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Step Copy with Smooth Crossfade */}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeStep.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={mt.contentSwap}
                    className="space-y-2"
                  >
                    <h3 className="font-display text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
                      {activeStep.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {activeStep.description}
                    </p>
                    {activeStep.hint && (
                      <p className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--glass-bg-subtle)] border border-[var(--glass-border)] px-2.5 py-1 text-[11.5px] text-[var(--text-tertiary)]">
                        <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                        <span>{activeStep.hint}</span>
                      </p>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Step Dots + Action Buttons */}
                <div className="mt-4 pt-3.5 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 shrink-0" role="tablist" aria-label="引导步骤">
                    {SPOTLIGHT_STEPS.map((step, idx) => (
                      <button
                        key={step.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === spotIndex}
                        aria-label={`第 ${idx + 1} 步：${step.title}`}
                        onClick={() => setSpotIndex(idx)}
                        className={cn(
                          'h-1.5 rounded-full transition-all cursor-pointer',
                          idx === spotIndex
                            ? 'w-4 bg-[var(--accent)]'
                            : 'w-1.5 bg-[var(--glass-border-strong)] hover:bg-[var(--text-tertiary)]'
                        )}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (spotIndex > 0) {
                          setSpotIndex((i) => i - 1);
                        } else {
                          setWizardStep(1);
                          setPhase('wizard');
                        }
                      }}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full liquid-subtle px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                      <span>{spotIndex === 0 ? '返回配置' : '上一步'}</span>
                    </button>

                    {!isLastSpot ? (
                      <button
                        type="button"
                        onClick={() => setSpotIndex((i) => i + 1)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] shadow-[0_0_16px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
                      >
                        <span>下一步</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {courses.length === 0 && (
                          <button
                            type="button"
                            onClick={() => finishOnboarding(true)}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full liquid-subtle border-[var(--accent)]/40 px-3 py-1.5 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                          >
                            <FileUp className="h-3.5 w-3.5 shrink-0" />
                            <span>导入课表</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => finishOnboarding(false)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] shadow-[0_0_16px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>开始使用</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
