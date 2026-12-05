import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { nativeBridge, type NativeEnvInfo } from '../bridge/nativeBridge';
import type {
  AmbientWallpaper,
  AppSettings,
  Course,
  ImportedCourseCandidate,
  NativeReminderPayload,
  PeriodSlot,
  ReminderEvent,
  StickyNote,
  TempScheduleEntry,
  TodoItem,
  WeatherInfo,
} from '../core/types';
import { DEFAULT_PERIOD_SLOTS } from '../core/types';
import { addDaysISO, exportTimetableToIcs, formatDateISO, getIsoDayOfWeek } from '../core/calendarEngine';
import { computeUpcomingReminders } from '../core/smartReminderEngine';
import { createFallbackWeather, fetchLiveWeather } from '../core/weatherService';
import {
  fetchDailyGreetingQuote,
  getOfflineDailyQuote,
  resolveEffectiveDarkMode,
  resolveEffectiveWallpaper,
  type DailyQuote,
} from '../core/greetingAndSun';
import { computeAdaptiveContrast, type AdaptiveContrastResult } from '../core/contrastEngine';
import { shouldAutoLaunchOnboarding } from '../core/onboardingPosition';
import { ClockProvider, useMinuteClock } from './ClockContext';
import {
  UiNavigationProvider,
  useUiNavigation,
  type ActivePage,
  type NavigationFocusTarget,
  type OnboardingPhase,
} from './UiNavigationContext';

export type { ActivePage, NavigationFocusTarget, OnboardingPhase };

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function computeDefaultSemesterStart(today = new Date()): string {
  const dow = getIsoDayOfWeek(today);
  const monday = addDaysISO(formatDateISO(today), -(dow - 1));
  return addDaysISO(monday, -7 * 11);
}

export function createDefaultSettings(): AppSettings {
  return {
    userName: '',
    themeMode: 'dark',
    autoThemeStrategy: 'sun',
    autoLightStart: '07:00',
    autoDarkStart: '19:00',
    preferredDarkWallpaper: 'obsidian',
    enableOnlineGreeting: true,
    wallpaper: 'obsidian',
    accentPreset: 'azure',
    visualTier: 'ultra',
    animationSpeed: 1.0,
    glassIntensity: 0.85,
    compactDensity: false,

    semesterName: '2026-2027 学年第一学期',
    semesterStartDate: computeDefaultSemesterStart(),
    totalWeeks: 20,

    weatherCity: '上海',
    weatherLatitude: 31.2304,
    weatherLongitude: 121.4737,

    smartReminderEnabled: true,
    firstClassLeadMinutes: 25,
    normalClassLeadMinutes: 10,
    buildingChangeExtraMinutes: 5,
    todoAvoidClassEnabled: true,
    overdueAutoRemindEnabled: true,
    overdueMaxRepeats: 6,
    quietHoursEnabled: true,
    quietStart: '23:00',
    quietEnd: '07:00',
    soundEnabled: true,

    noteMigrationMode: 'keepWithBadge',
    minimizeToTrayOnClose: true,
    launchAtStartup: false,

    enableOptionalVisionApi: false,
    visionApiBaseUrl: 'https://api.openai.com/v1',
    visionApiKey: '',
    visionApiModel: 'gpt-4o-mini',

    onboardingCompleted: true,
  };
}

export function createDemoSeedData(todayIso: string) {
  const courses: Course[] = [
    { id: 'c1', name: '高等数学 (上)', teacher: '陈志远', location: '理教 204', dayOfWeek: 1, startPeriod: 1, endPeriod: 2, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#38BDF8', reminderOverrideMinutes: null, notes: '重点复习多元微积分' },
    { id: 'c2', name: '大学英语 III', teacher: '林静', location: '外语楼 305', dayOfWeek: 1, startPeriod: 5, endPeriod: 6, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#34D399', reminderOverrideMinutes: null, notes: '' },
    { id: 'c3', name: '数据结构与算法', teacher: '王明轩', location: '信息楼 A302', dayOfWeek: 2, startPeriod: 3, endPeriod: 4, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#818CF8', reminderOverrideMinutes: null, notes: '需带笔记本电脑上机' },
    { id: 'c4', name: '线性代数', teacher: '周文博', location: '主楼 108', dayOfWeek: 2, startPeriod: 7, endPeriod: 8, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#FBBF24', reminderOverrideMinutes: null, notes: '' },
    { id: 'c5', name: '高等数学 (上)', teacher: '陈志远', location: '理教 204', dayOfWeek: 3, startPeriod: 1, endPeriod: 2, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#38BDF8', reminderOverrideMinutes: null, notes: '' },
    { id: 'c6', name: '大学物理', teacher: '李晓峰', location: '实验楼 B201', dayOfWeek: 3, startPeriod: 5, endPeriod: 6, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#FB7185', reminderOverrideMinutes: null, notes: '' },
    { id: 'c7', name: '大学物理实验', teacher: '李晓峰', location: '物理实验中心 402', dayOfWeek: 4, startPeriod: 3, endPeriod: 4, weekStart: 2, weekEnd: 16, weekParity: 'even', customWeeks: '', colorHex: '#F472B6', reminderOverrideMinutes: null, notes: '' },
    { id: 'c8', name: '数据结构与算法', teacher: '王明轩', location: '信息楼 A302', dayOfWeek: 4, startPeriod: 5, endPeriod: 6, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#818CF8', reminderOverrideMinutes: null, notes: '' },
    { id: 'c9', name: '计算机组成原理', teacher: '赵启明', location: '信息楼 B105', dayOfWeek: 4, startPeriod: 9, endPeriod: 10, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#2DD4BF', reminderOverrideMinutes: null, notes: '' },
    { id: 'c10', name: '形势与政策', teacher: '刘海燕', location: '大礼堂 101', dayOfWeek: 5, startPeriod: 1, endPeriod: 2, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#4ADE80', reminderOverrideMinutes: null, notes: '' },
    { id: 'c11', name: '体育 · 羽毛球', teacher: '张健', location: '综合体育馆', dayOfWeek: 5, startPeriod: 7, endPeriod: 8, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#FB923C', reminderOverrideMinutes: null, notes: '' },
  ];

  const tomorrowIso = addDaysISO(todayIso, 1);
  const afterTomorrowIso = addDaysISO(todayIso, 2);

  const todos: TodoItem[] = [
    {
      id: 't1',
      title: '提交数据结构二叉树实验报告',
      description: '打包源码与实验心得 PDF 上传至教务学习通',
      dueAt: `${todayIso}T22:00`,
      reminderAt: `${todayIso}T18:00`,
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'high',
      isCompleted: false,
      completedAt: null,
      courseTag: '数据结构与算法',
      repeatRule: 'none',
      createdAt: new Date().toISOString(),
    },
    {
      id: 't2',
      title: '整理高等数学第五章积分错题',
      description: '重点复习分部积分与定积分换元法',
      dueAt: `${tomorrowIso}T20:00`,
      reminderAt: `${tomorrowIso}T15:30`,
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'medium',
      isCompleted: false,
      completedAt: null,
      courseTag: '高等数学 (上)',
      repeatRule: 'none',
      createdAt: new Date().toISOString(),
    },
    {
      id: 't3',
      title: '去图书馆归还《深入理解计算机系统》',
      description: '二楼自助还书机，顺便借阅算法导论',
      dueAt: `${afterTomorrowIso}T17:00`,
      reminderAt: null,
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'low',
      isCompleted: false,
      completedAt: null,
      courseTag: '计算机组成原理',
      repeatRule: 'none',
      createdAt: new Date().toISOString(),
    },
    {
      id: 't4',
      title: '预习组成原理流水线冒险章节',
      description: '',
      dueAt: `${todayIso}T18:45`,
      reminderAt: null,
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'medium',
      isCompleted: false,
      completedAt: null,
      courseTag: '计算机组成原理',
      repeatRule: 'none',
      createdAt: new Date().toISOString(),
    },
  ];

  const notes: StickyNote[] = [
    {
      id: 'n1',
      title: '今日随手记',
      content: '今天下午去外面看看，顺便买两支中性笔和活页笔记本',
      colorTag: 'sky',
      isPinned: true,
      isArchived: false,
      linkedType: 'none',
      linkedSummary: '',
      dismissedSuggestionSignature: '',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'n2',
      title: '临时补课备忘',
      content: '下午要补高数课，陈老师说在理教 204 讲期中真题',
      colorTag: 'violet',
      isPinned: true,
      isArchived: false,
      linkedType: 'none',
      linkedSummary: '',
      dismissedSuggestionSignature: '',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'n3',
      title: '期末复习灵感',
      content: '数据结构重点梳理图的最短路径（Dijkstra / Floyd）以及平衡二叉树旋转。',
      colorTag: 'mint',
      isPinned: false,
      isArchived: false,
      linkedType: 'none',
      linkedSummary: '',
      dismissedSuggestionSignature: '',
      updatedAt: new Date().toISOString(),
    },
  ];

  return { courses, todos, notes };
}

export interface AppDataContextValue {
  ready: boolean;
  env: NativeEnvInfo;
  isDark: boolean;
  effectiveWallpaper: AmbientWallpaper;
  adaptiveContrast: AdaptiveContrastResult;

  weather: WeatherInfo;
  weatherLoading: boolean;
  refreshWeather: (force?: boolean) => Promise<void>;
  dailyQuote: DailyQuote;
  greetingVariantOffset: number;
  refreshDailyGreeting: () => Promise<void>;

  courses: Course[];
  tempEntries: TempScheduleEntry[];
  periodSlots: PeriodSlot[];
  todos: TodoItem[];
  notes: StickyNote[];
  settings: AppSettings;
  upcomingReminders: ReminderEvent[];

  updateSettings: (patch: Partial<AppSettings>) => void;
  savePeriodSlots: (slots: PeriodSlot[]) => void;

  upsertCourse: (course: Course) => void;
  deleteCourse: (id: string) => void;
  importCourses: (candidates: ImportedCourseCandidate[], replaceExisting: boolean) => void;

  upsertTempEntry: (entry: TempScheduleEntry) => void;
  deleteTempEntry: (id: string) => void;

  upsertTodo: (todo: TodoItem) => void;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;
  clearCompletedTodos: () => void;
  snoozeTodo: (id: string, minutes: number) => void;

  upsertNote: (note: StickyNote) => void;
  deleteNote: (id: string) => void;
  migrateNoteToTodo: (sourceNote: StickyNote | null, todo: TodoItem) => void;
  migrateNoteToTempSchedule: (sourceNote: StickyNote | null, entry: TempScheduleEntry) => void;

  loadDemoData: () => void;
  exportBackup: () => Promise<void>;
  importBackup: () => Promise<void>;
  exportTimetableIcs: () => Promise<void>;
  triggerTestReminder: () => void;
  triggerTestTodoReminder: () => void;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { minuteNow, minuteKey, todayIso } = useMinuteClock();
  const { setActivePage, navigateAndFocus, setImportModalOpen, setQuickNoteOpen, openOnboarding } = useUiNavigation();

  const [ready, setReady] = useState(false);
  const [env, setEnv] = useState<NativeEnvInfo>({
    native: false,
    platform: 'Windows 11',
    isWindowsDark: true,
    ocrAvailable: false,
    maximized: false,
    dbOpen: true,
  });

  const [courses, setCourses] = useState<Course[]>([]);
  const [tempEntries, setTempEntries] = useState<TempScheduleEntry[]>([]);
  const [periodSlots, setPeriodSlots] = useState<PeriodSlot[]>(DEFAULT_PERIOD_SLOTS);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [settings, setSettings] = useState<AppSettings>(createDefaultSettings);

  const coursesRef = useRef(courses);
  const tempEntriesRef = useRef(tempEntries);
  const periodSlotsRef = useRef(periodSlots);
  const todosRef = useRef(todos);
  const notesRef = useRef(notes);
  const settingsRef = useRef(settings);

  const [weather, setWeather] = useState<WeatherInfo>(() => createFallbackWeather('上海', 31.2304, 121.4737));
  const [weatherLoading, setWeatherLoading] = useState(false);
  const weatherReqIdRef = useRef(0);
  const lastLiveWeatherAtRef = useRef(0);
  const [greetingVariantOffset, setGreetingVariantOffset] = useState(0);
  const [liveBackdropLuminance, setLiveBackdropLuminance] = useState<number | null>(null);
  const [dailyQuote, setDailyQuote] = useState<DailyQuote>(() => getOfflineDailyQuote(formatDateISO(new Date())));
  const firedRef = useRef<Set<string>>(new Set());
  const noteSaveTimerRef = useRef<number | null>(null);

  const persistKeySafe = useCallback((key: string, value: unknown) => {
    nativeBridge.saveDbKey(key, value).then((res) => {
      if (res && res.saved === false) {
        toast.error('数据保存失败', { description: `无法写入本地数据库 (${key})` });
      }
    }).catch(() => {
      toast.error('数据保存超时或失败', { description: `请检查本地磁盘权限 (${key})` });
    });
  }, []);

  const flushPendingNoteSave = useCallback(() => {
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
      persistKeySafe('notes', notesRef.current);
    }
  }, [persistKeySafe]);

  const applyHydratedDb = useCallback((dbAll: Record<string, any>) => {
    const rawSettings = { ...createDefaultSettings(), ...(dbAll.settings || {}) };
    const nextSettings: AppSettings = {
      ...rawSettings,
      overdueMaxRepeats: Math.max(1, Math.min(20, Math.round(rawSettings.overdueMaxRepeats ?? 6))),
    };
    const nextCourses = Array.isArray(dbAll.courses) ? dbAll.courses : [];
    const nextTemps = Array.isArray(dbAll.tempEntries) ? dbAll.tempEntries : [];
    const nextSlots =
      Array.isArray(dbAll.periodSlots) && dbAll.periodSlots.length > 0
        ? dbAll.periodSlots
        : DEFAULT_PERIOD_SLOTS;
    const nextTodos = Array.isArray(dbAll.todos) ? dbAll.todos : [];
    const nextNotes = Array.isArray(dbAll.notes) ? dbAll.notes : [];

    settingsRef.current = nextSettings;
    coursesRef.current = nextCourses;
    tempEntriesRef.current = nextTemps;
    periodSlotsRef.current = nextSlots;
    todosRef.current = nextTodos;
    notesRef.current = nextNotes;

    setSettings(nextSettings);
    setCourses(nextCourses);
    setTempEntries(nextTemps);
    setPeriodSlots(nextSlots);
    setTodos(nextTodos);
    setNotes(nextNotes);
    if (Array.isArray(dbAll.firedReminders)) {
      firedRef.current = new Set(dbAll.firedReminders);
    } else {
      firedRef.current = new Set();
    }
  }, []);

  const isDark = useMemo(
    () => resolveEffectiveDarkMode(settings, minuteNow, env.isWindowsDark),
    [
      settings.themeMode,
      settings.autoThemeStrategy,
      settings.autoLightStart,
      settings.autoDarkStart,
      settings.weatherLatitude,
      settings.weatherLongitude,
      env.isWindowsDark,
      minuteKey,
    ]
  );

  const effectiveWallpaper = useMemo(
    () => resolveEffectiveWallpaper(settings, isDark),
    [settings.wallpaper, settings.preferredDarkWallpaper, isDark]
  );

  const adaptiveContrast = useMemo(
    () => computeAdaptiveContrast(isDark, effectiveWallpaper, liveBackdropLuminance, env.native),
    [isDark, effectiveWallpaper, liveBackdropLuminance, env.native]
  );

  // Initial Hydrate from SQLite (Native C++20) or localStorage (Web Preview)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [envInfo, dbAll] = await Promise.all([nativeBridge.getEnv(), nativeBridge.loadAllDb()]);
      if (!mounted) return;
      setEnv(envInfo);

      if (envInfo.native && envInfo.dbOpen === false) {
        toast.error('本地数据库打开失败', { description: '数据可能无法持久化，请检查磁盘空间或权限。' });
      }

      if (!dbAll.initialized) {
        const defaultSettings: AppSettings = {
          ...createDefaultSettings(),
          onboardingCompleted: false,
        };
        settingsRef.current = defaultSettings;
        coursesRef.current = [];
        tempEntriesRef.current = [];
        periodSlotsRef.current = DEFAULT_PERIOD_SLOTS;
        todosRef.current = [];
        notesRef.current = [];

        setSettings(defaultSettings);
        setCourses([]);
        setTempEntries([]);
        setPeriodSlots(DEFAULT_PERIOD_SLOTS);
        setTodos([]);
        setNotes([]);

        await Promise.all([
          nativeBridge.saveDbKey('settings', defaultSettings),
          nativeBridge.saveDbKey('courses', []),
          nativeBridge.saveDbKey('tempEntries', []),
          nativeBridge.saveDbKey('periodSlots', DEFAULT_PERIOD_SLOTS),
          nativeBridge.saveDbKey('todos', []),
          nativeBridge.saveDbKey('notes', []),
          nativeBridge.saveDbKey('initialized', true),
        ]);
        if (mounted) {
          openOnboarding('wizard');
        }
      } else {
        applyHydratedDb(dbAll);
        if (mounted && shouldAutoLaunchOnboarding(dbAll)) {
          openOnboarding('wizard');
        }
      }
      setReady(true);
    })();

    const unsub1 = nativeBridge.on('tray.newNote', () => setQuickNoteOpen(true));
    const unsub2 = nativeBridge.on('tray.openImport', () => setImportModalOpen(true));
    const unsub3 = nativeBridge.on('window.maximizedChanged', (p) =>
      setEnv((prev) => ({ ...prev, maximized: Boolean(p.maximized) }))
    );
    const unsub4 = nativeBridge.on('backdrop.luminanceChanged', (p) => {
      if (typeof p?.luminance === 'number' && Number.isFinite(p.luminance)) {
        setLiveBackdropLuminance(p.luminance);
      }
    });
    const unsub5 = nativeBridge.on('system.themeChanged', (p) => {
      setEnv((prev) => ({ ...prev, isWindowsDark: Boolean(p?.isWindowsDark) }));
    });
    const unsub6 = nativeBridge.on('reminders.fired', (p) => {
      const items = Array.isArray(p?.items) ? p.items : [];
      for (const item of items) {
        if (item?.key) firedRef.current.add(item.key);
        if (item?.title) {
          toast(item.title, {
            description: item.body || undefined,
            duration: 6000,
          });
        }
      }
    });
    const unsub7 = nativeBridge.on('todos.syncFromNative', (p) => {
      if (Array.isArray(p?.todos)) {
        const nextTodos = p.todos as TodoItem[];
        todosRef.current = nextTodos;
        setTodos(nextTodos);
      }
      if (typeof p?.message === 'string' && p.message.trim()) {
        toast.success(p.message);
      }
    });
    const unsub8 = nativeBridge.on('toast.focusTodo', (p) => {
      if (typeof p?.todoId === 'string' && p.todoId) {
        navigateAndFocus('todo', { type: 'todo', id: p.todoId, openEdit: true });
      }
    });
    const unsub9 = nativeBridge.on('toast.testAction', (p) => {
      if (p?.action === 'complete') {
        toast.success('已收到 Windows 原生通知「完成」回调，后台操作正常');
      } else if (p?.action === 'snooze') {
        toast.success(`已收到 Windows 原生通知「稍后 ${p?.minutes ?? 10} 分钟」回调`);
      }
    });

    const onBeforeUnload = () => flushPendingNoteSave();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingNoteSave();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      flushPendingNoteSave();
      unsub1();
      unsub2();
      unsub3();
      unsub4();
      unsub5();
      unsub6();
      unsub7();
      unsub8();
      unsub9();
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [applyHydratedDb, flushPendingNoteSave, navigateAndFocus, openOnboarding, setImportModalOpen, setQuickNoteOpen]);

  // Sync Native Windows 11 DWM Mica / Acrylic / Dark Mode
  useEffect(() => {
    if (!ready) return;
    const isMica = effectiveWallpaper === 'mica';
    nativeBridge
      .setBackdrop(isDark, settings.visualTier, settings.minimizeToTrayOnClose, isMica)
      .then(() => {
        if (isMica) {
          nativeBridge.getBackdropLuminance().then((res) => {
            if (res && typeof res.luminance === 'number' && Number.isFinite(res.luminance)) {
              setLiveBackdropLuminance(res.luminance);
            }
          }).catch(() => {});
        }
      })
      .catch(() => {});
  }, [ready, isDark, settings.visualTier, settings.minimizeToTrayOnClose, effectiveWallpaper]);

  // Daily greeting quote fetcher
  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetchDailyGreetingQuote(settings.enableOnlineGreeting, false, greetingVariantOffset).then((q) => {
      if (active) setDailyQuote(q);
    });
    return () => {
      active = false;
    };
  }, [ready, settings.enableOnlineGreeting, todayIso]);

  const refreshDailyGreeting = useCallback(async () => {
    const nextOffset = greetingVariantOffset + 1;
    setGreetingVariantOffset(nextOffset);
    const q = await fetchDailyGreetingQuote(settings.enableOnlineGreeting, true, nextOffset);
    setDailyQuote(q);
  }, [greetingVariantOffset, settings.enableOnlineGreeting]);

  // Resilient real-time weather fetcher
  const refreshWeather = useCallback(async (force = false) => {
    const reqId = ++weatherReqIdRef.current;
    setWeatherLoading(true);
    try {
      const w = await fetchLiveWeather(settings.weatherCity, settings.weatherLatitude, settings.weatherLongitude);
      if (reqId !== weatherReqIdRef.current) return;
      setWeather(w);
      if (w.isLive) {
        lastLiveWeatherAtRef.current = Date.now();
        if (force) {
          toast.success(`已更新 ${w.city} 实时天气`, {
            description: `${w.conditionText} ${w.temperatureC ?? '--'}°C · ${w.adviceText}`,
          });
        }
      } else if (force) {
        toast('当前网络暂不可达，已保留最近气象缓存', {
          description: '网络恢复后将自动重新同步实时天气',
        });
      }
    } finally {
      if (reqId === weatherReqIdRef.current) {
        setWeatherLoading(false);
      }
    }
  }, [settings.weatherCity, settings.weatherLatitude, settings.weatherLongitude]);

  useEffect(() => {
    if (!ready) return;
    setWeather(createFallbackWeather(settings.weatherCity, settings.weatherLatitude, settings.weatherLongitude));
    refreshWeather(false);
  }, [ready, settings.weatherCity, settings.weatherLatitude, settings.weatherLongitude, refreshWeather]);

  useEffect(() => {
    if (!ready) return;
    const intervalMs = weather.isLive ? 10 * 60 * 1000 : 45 * 1000;
    const id = window.setInterval(() => {
      refreshWeather(false);
    }, intervalMs);

    const refreshIfStale = () => {
      const stale = !weather.isLive || Date.now() - lastLiveWeatherAtRef.current > 5 * 60 * 1000;
      if (stale) refreshWeather(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshIfStale();
    };
    window.addEventListener('focus', refreshIfStale);
    window.addEventListener('online', refreshIfStale);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', refreshIfStale);
      window.removeEventListener('online', refreshIfStale);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready, weather.isLive, refreshWeather]);

  const upcomingReminders = useMemo(
    () => computeUpcomingReminders(minuteNow, 48, courses, tempEntries, todos, periodSlots, settings),
    [minuteKey, courses, tempEntries, todos, periodSlots, settings]
  );

  // Sync 48h precomputed reminders down to C++ ReminderDaemon (and signal hydration when ready)
  const hydratedNotifiedRef = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const payload: NativeReminderPayload[] = upcomingReminders.map((rem) => ({
      key: rem.key,
      title: rem.isOverdueFollowUp ? `${rem.title} · 未完成提醒` : rem.title,
      body: `${rem.subtitle}${rem.smartReason && !rem.isOverdueFollowUp ? ` · ${rem.smartReason}` : ''}`,
      fireAtMs: rem.fireAt.getTime(),
      playSound: settings.soundEnabled,
      targetType: rem.targetType,
      targetId: rem.targetId,
      iconKind: rem.iconKind,
      isOverdueFollowUp: Boolean(rem.isOverdueFollowUp),
      followUpIndex: rem.followUpIndex ?? 0,
      intervalMinutes: rem.intervalMinutes ?? 0,
      tag: rem.targetType === 'todo' ? `todo_${rem.targetId}` : undefined,
    }));

    nativeBridge.syncReminderSchedule(payload).finally(() => {
      if (!hydratedNotifiedRef.current) {
        hydratedNotifiedRef.current = true;
        nativeBridge.notifyHydrated().catch(() => {});
      }
    });
  }, [ready, upcomingReminders, settings.soundEnabled]);

  // Web Preview fallback reminder polling (Native host uses C++ ReminderDaemon so TrySuspend keeps working)
  useEffect(() => {
    if (!ready || env.native) return;
    const check = () => {
      const cur = new Date();
      const soon = computeUpcomingReminders(cur, 0.08, courses, tempEntries, todos, periodSlots, settings);
      let nextTodos: TodoItem[] | null = null;
      const nowIso = cur.toISOString();

      for (const rem of soon) {
        if (rem.fireAt.getTime() > cur.getTime() + 18000) continue;
        if (firedRef.current.has(rem.key)) continue;
        firedRef.current.add(rem.key);
        persistKeySafe('firedReminders', [...firedRef.current].slice(-300));
        toast(rem.isOverdueFollowUp ? `${rem.title} · 未完成提醒` : rem.title, {
          description: `${rem.subtitle}${rem.smartReason && !rem.isOverdueFollowUp ? ` · ${rem.smartReason}` : ''}`,
          duration: 6000,
        });

        if (rem.targetType === 'todo') {
          const baseList: TodoItem[] = nextTodos ?? todosRef.current;
          nextTodos = baseList.map((t) => {
            if (t.id !== rem.targetId || t.isCompleted) return t;
            if (rem.isOverdueFollowUp) {
              return {
                ...t,
                overdueRemindCount: Math.max((t.overdueRemindCount ?? 0) + 1, rem.followUpIndex ?? 1),
                lastOverdueRemindedAt: nowIso,
              };
            }
            return t.initialRemindedAt ? t : { ...t, initialRemindedAt: nowIso };
          });
        }
      }

      if (nextTodos) {
        todosRef.current = nextTodos;
        setTodos(nextTodos);
        persistKeySafe('todos', nextTodos);
      }
    };
    const id = window.setInterval(check, 15000);
    return () => window.clearInterval(id);
  }, [ready, env.native, courses, tempEntries, todos, periodSlots, settings, persistKeySafe]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const prev = settingsRef.current;
    const next: AppSettings = { ...prev, ...patch };
    if (patch.wallpaper && patch.wallpaper !== 'ivory' && patch.wallpaper !== 'mica') {
      next.preferredDarkWallpaper = patch.wallpaper;
    }
    if (patch.themeMode === 'light' && ['obsidian', 'aurora', 'twilight'].includes(next.wallpaper)) {
      next.wallpaper = 'ivory';
    } else if (patch.themeMode === 'dark' && next.wallpaper === 'ivory') {
      next.wallpaper = next.preferredDarkWallpaper || 'obsidian';
    }
    settingsRef.current = next;
    setSettings(next);
    persistKeySafe('settings', next);
    if (patch.launchAtStartup !== undefined) {
      nativeBridge.setAutoStart(next.launchAtStartup).catch(() => {});
    }
  }, [persistKeySafe]);

  const savePeriodSlots = useCallback((slots: PeriodSlot[]) => {
    periodSlotsRef.current = slots;
    setPeriodSlots(slots);
    persistKeySafe('periodSlots', slots);
  }, [persistKeySafe]);

  const upsertCourse = useCallback((course: Course) => {
    const prev = coursesRef.current;
    const idx = prev.findIndex((c) => c.id === course.id);
    const next = idx >= 0 ? prev.map((c) => (c.id === course.id ? course : c)) : [...prev, course];
    coursesRef.current = next;
    setCourses(next);
    persistKeySafe('courses', next);
  }, [persistKeySafe]);

  const deleteCourse = useCallback((id: string) => {
    const next = coursesRef.current.filter((c) => c.id !== id);
    coursesRef.current = next;
    setCourses(next);
    persistKeySafe('courses', next);
  }, [persistKeySafe]);

  const importCourses = useCallback((candidates: ImportedCourseCandidate[], replaceExisting: boolean) => {
    const selected = candidates.filter((c) => c.isSelected && c.name.trim());
    const mapped: Course[] = selected.map((c) => ({
      id: createId('c'),
      name: c.name.trim(),
      teacher: c.teacher.trim(),
      location: c.location.trim(),
      dayOfWeek: Math.max(1, Math.min(7, c.dayOfWeek)),
      startPeriod: Math.max(1, Math.min(12, c.startPeriod)),
      endPeriod: Math.max(c.startPeriod, Math.min(12, c.endPeriod)),
      weekStart: Math.max(1, c.weekStart),
      weekEnd: Math.max(c.weekStart, c.weekEnd),
      weekParity: c.weekParity,
      customWeeks: c.customWeeks || '',
      colorHex: c.colorHex || '#38BDF8',
      reminderOverrideMinutes: null,
      notes: '',
    }));

    const next = replaceExisting ? mapped : [...coursesRef.current, ...mapped];
    coursesRef.current = next;
    setCourses(next);
    persistKeySafe('courses', next);

    toast.success(`成功导入 ${mapped.length} 门课程`, {
      description: replaceExisting ? '已替换为全新学期课表' : '已合并到当前课程表',
    });
  }, [persistKeySafe]);

  const upsertTempEntry = useCallback((entry: TempScheduleEntry) => {
    const prev = tempEntriesRef.current;
    const idx = prev.findIndex((t) => t.id === entry.id);
    const next = idx >= 0 ? prev.map((t) => (t.id === entry.id ? entry : t)) : [...prev, entry];
    tempEntriesRef.current = next;
    setTempEntries(next);
    persistKeySafe('tempEntries', next);
  }, [persistKeySafe]);

  const deleteTempEntry = useCallback((id: string) => {
    const next = tempEntriesRef.current.filter((t) => t.id !== id);
    tempEntriesRef.current = next;
    setTempEntries(next);
    persistKeySafe('tempEntries', next);
  }, [persistKeySafe]);

  const upsertTodo = useCallback((todo: TodoItem) => {
    const prev = todosRef.current;
    const idx = prev.findIndex((t) => t.id === todo.id);
    const prevTodo = idx >= 0 ? prev[idx] : null;
    const shouldResetOverdue = Boolean(
      !prevTodo ||
        prevTodo.dueAt !== todo.dueAt ||
        prevTodo.reminderAt !== todo.reminderAt ||
        prevTodo.isCompleted !== todo.isCompleted
    );
    const sanitized: TodoItem = shouldResetOverdue
      ? { ...todo, overdueRemindCount: 0, lastOverdueRemindedAt: null, initialRemindedAt: null }
      : todo;
    const next = idx >= 0 ? prev.map((t) => (t.id === sanitized.id ? sanitized : t)) : [sanitized, ...prev];
    todosRef.current = next;
    setTodos(next);
    persistKeySafe('todos', next);
  }, [persistKeySafe]);

  const toggleTodo = useCallback((id: string) => {
    const prev = todosRef.current;
    const target = prev.find((t) => t.id === id);
    if (!target) return;
    const done = !target.isCompleted;
    const updated: TodoItem = {
      ...target,
      isCompleted: done,
      completedAt: done ? new Date().toISOString() : null,
      snoozeUntil: null,
      overdueRemindCount: 0,
      lastOverdueRemindedAt: null,
      initialRemindedAt: null,
    };

    let next = prev.map((t) => (t.id === id ? updated : t));
    if (done && target.repeatRule !== 'none' && target.dueAt && !target.recurrenceSpawnedId) {
      const dueDate = new Date(target.dueAt);
      const nextDueDate = new Date(dueDate.getTime());
      nextDueDate.setDate(nextDueDate.getDate() + (target.repeatRule === 'daily' ? 1 : 7));
      const nextDueIso = `${formatDateISO(nextDueDate)}T${String(nextDueDate.getHours()).padStart(2, '0')}:${String(nextDueDate.getMinutes()).padStart(2, '0')}`;

      let nextReminderIso: string | null = null;
      if (target.reminderAt) {
        const remDate = new Date(target.reminderAt);
        const offsetMs = dueDate.getTime() - remDate.getTime();
        const nextRemDate = new Date(nextDueDate.getTime() - offsetMs);
        nextReminderIso = `${formatDateISO(nextRemDate)}T${String(nextRemDate.getHours()).padStart(2, '0')}:${String(nextRemDate.getMinutes()).padStart(2, '0')}`;
      }

      const spawnedId = createId('t');
      updated.recurrenceSpawnedId = spawnedId;
      next = next.map((t) => (t.id === id ? updated : t));
      next = [
        {
          ...target,
          id: spawnedId,
          isCompleted: false,
          completedAt: null,
          snoozeUntil: null,
          overdueRemindCount: 0,
          lastOverdueRemindedAt: null,
          initialRemindedAt: null,
          recurrenceSpawnedId: undefined,
          dueAt: nextDueIso,
          reminderAt: nextReminderIso,
          createdAt: new Date().toISOString(),
        },
        ...next,
      ];
    }

    todosRef.current = next;
    setTodos(next);
    persistKeySafe('todos', next);
  }, [persistKeySafe]);

  const deleteTodo = useCallback((id: string) => {
    const next = todosRef.current.filter((t) => t.id !== id);
    todosRef.current = next;
    setTodos(next);
    persistKeySafe('todos', next);
  }, [persistKeySafe]);

  const clearCompletedTodos = useCallback(() => {
    const doneCount = todosRef.current.filter((t) => t.isCompleted).length;
    if (doneCount === 0) return;
    const next = todosRef.current.filter((t) => !t.isCompleted);
    todosRef.current = next;
    setTodos(next);
    persistKeySafe('todos', next);
    toast(`已清理 ${doneCount} 条已完成待办`);
  }, [persistKeySafe]);

  const snoozeTodo = useCallback((id: string, minutes: number) => {
    const until = new Date(Date.now() + minutes * 60000).toISOString();
    const next = todosRef.current.map((t) => (t.id === id ? { ...t, snoozeUntil: until } : t));
    todosRef.current = next;
    setTodos(next);
    persistKeySafe('todos', next);
    toast(`已推迟 ${minutes} 分钟提醒`);
  }, [persistKeySafe]);

  const upsertNote = useCallback((note: StickyNote) => {
    const stamped = { ...note, updatedAt: new Date().toISOString() };
    const prev = notesRef.current;
    const idx = prev.findIndex((n) => n.id === note.id);
    const next = idx >= 0 ? prev.map((n) => (n.id === note.id ? stamped : n)) : [stamped, ...prev];
    notesRef.current = next;
    setNotes(next);

    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = window.setTimeout(() => {
      noteSaveTimerRef.current = null;
      persistKeySafe('notes', notesRef.current);
    }, 350);
  }, [persistKeySafe]);

  const deleteNote = useCallback((id: string) => {
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    const next = notesRef.current.filter((n) => n.id !== id);
    notesRef.current = next;
    setNotes(next);
    persistKeySafe('notes', next);
  }, [persistKeySafe]);

  const applyPostMigrationPolicy = useCallback(
    (sourceNote: StickyNote | null, linkType: 'todo' | 'tempSchedule', linkedId: string, summary: string) => {
      if (!sourceNote) return;
      if (settingsRef.current.noteMigrationMode === 'delete') {
        deleteNote(sourceNote.id);
      } else {
        const stamped: StickyNote = {
          ...sourceNote,
          linkedType: linkType,
          linkedId,
          linkedSummary: summary,
          isArchived: settingsRef.current.noteMigrationMode === 'autoArchive' ? true : sourceNote.isArchived,
          updatedAt: new Date().toISOString(),
        };
        if (noteSaveTimerRef.current !== null) {
          window.clearTimeout(noteSaveTimerRef.current);
          noteSaveTimerRef.current = null;
        }
        const prev = notesRef.current;
        const idx = prev.findIndex((n) => n.id === stamped.id);
        const next = idx >= 0 ? prev.map((n) => (n.id === stamped.id ? stamped : n)) : [stamped, ...prev];
        notesRef.current = next;
        setNotes(next);
        persistKeySafe('notes', next);
      }
    },
    [deleteNote, persistKeySafe]
  );

  const migrateNoteToTodo = useCallback(
    (sourceNote: StickyNote | null, todo: TodoItem) => {
      const created = { ...todo, sourceNoteId: sourceNote?.id };
      upsertTodo(created);
      applyPostMigrationPolicy(sourceNote, 'todo', created.id, `已迁移至待办 · ${created.title}`);
      toast.success('已迁移到 To-Do 待办', {
        description: created.title,
        action: { label: '前往待办清单', onClick: () => setActivePage('todo') },
      });
    },
    [upsertTodo, applyPostMigrationPolicy, setActivePage]
  );

  const migrateNoteToTempSchedule = useCallback(
    (sourceNote: StickyNote | null, entry: TempScheduleEntry) => {
      const created = { ...entry, sourceNoteId: sourceNote?.id };
      upsertTempEntry(created);
      applyPostMigrationPolicy(
        sourceNote,
        'tempSchedule',
        created.id,
        `已加入临时课表 · ${created.date} 第${created.startPeriod}-${created.endPeriod}节`
      );
      toast.success('已添加到临时课表', {
        description: `${created.title} · ${created.date} 第${created.startPeriod}-${created.endPeriod}节`,
        action: { label: '查看课表', onClick: () => setActivePage('timetable') },
      });
    },
    [upsertTempEntry, applyPostMigrationPolicy, setActivePage]
  );

  const loadDemoData = useCallback(() => {
    flushPendingNoteSave();
    const seed = createDemoSeedData(todayIso);
    coursesRef.current = seed.courses;
    todosRef.current = seed.todos;
    notesRef.current = seed.notes;
    setCourses(seed.courses);
    setTodos(seed.todos);
    setNotes(seed.notes);
    persistKeySafe('courses', seed.courses);
    persistKeySafe('todos', seed.todos);
    persistKeySafe('notes', seed.notes);
    toast.success('已加载示例学期课表与待办体验数据', {
      description: '包含 11 门课程、4 项待办与 3 条智能联动便签',
    });
  }, [flushPendingNoteSave, persistKeySafe, todayIso]);

  const exportBackup = useCallback(async () => {
    flushPendingNoteSave();
    const res = await nativeBridge.exportBackupJson();
    if (res.cancelled) return;
    if (res.saved) {
      toast.success('完整数据备份已导出', {
        description: res.path ? `已保存至 ${res.path}` : 'API 密钥已自动脱敏处理',
      });
    } else {
      toast.error('导出备份失败', { description: res.error || '请检查文件权限' });
    }
  }, [flushPendingNoteSave]);

  const importBackup = useCallback(async () => {
    flushPendingNoteSave();
    const res = await nativeBridge.importBackupJson();
    if (res.cancelled) return;
    if (res.imported && res.data) {
      applyHydratedDb(res.data);
      toast.success('数据备份已恢复', { description: '所有课程、待办、便签与设置已同步' });
    } else {
      toast.error('恢复备份失败', { description: res.error || '无效的备份文件' });
    }
  }, [applyHydratedDb, flushPendingNoteSave]);

  const exportTimetableIcs = useCallback(async () => {
    const ics = exportTimetableToIcs(
      coursesRef.current,
      tempEntriesRef.current,
      periodSlotsRef.current,
      settingsRef.current
    );
    const res = await nativeBridge.saveTextFile({
      title: '导出课程表为 iCalendar (.ics)',
      defaultName: 'Classpane_Schedule.ics',
      filterLabel: 'iCalendar 日历文件 (*.ics)',
      filterSpec: '*.ics',
      content: ics,
    });
    if (res.cancelled) return;
    if (res.saved) {
      toast.success('课程表已导出为 .ics 日历', {
        description: res.path ? `已保存至 ${res.path}` : '可直接导入系统日历或手机日历',
      });
    } else {
      toast.error('导出课表失败', { description: res.error || '请检查文件路径权限' });
    }
  }, []);

  const triggerTestReminder = useCallback(() => {
    nativeBridge.sendNotification(
      '高等数学 (上) · 智能提醒测试',
      '第 1-2 节 · 理教 204 · 今日首节课智能提前 25 分钟',
      settingsRef.current.soundEnabled,
      { targetType: 'course', targetId: '__test__', iconKind: 'course', tag: 'course_test' }
    );
    toast('高等数学 (上) · 智能提醒测试', {
      description: '第 1-2 节 · 理教 204 · Windows 原生通知通道已就绪',
    });
  }, []);

  const triggerTestTodoReminder = useCallback(() => {
    nativeBridge.sendNotification(
      '数据结构实验报告 · 待办通知测试',
      '可直接在 Windows 通知上点击「完成」或「稍后 10 分钟」',
      settingsRef.current.soundEnabled,
      {
        targetType: 'todo',
        targetId: '__test__',
        iconKind: 'todo',
        includeTodoActions: true,
        tag: 'todo___test__',
      }
    );
    toast('已发送带交互按钮的 Windows 原生待办通知', {
      description: '点击桌面通知中的「完成」即可直接闭环回调',
    });
  }, []);

  const value = useMemo<AppDataContextValue>(
    () => ({
      ready,
      env,
      isDark,
      effectiveWallpaper,
      adaptiveContrast,
      weather,
      weatherLoading,
      refreshWeather,
      dailyQuote,
      greetingVariantOffset,
      refreshDailyGreeting,
      courses,
      tempEntries,
      periodSlots,
      todos,
      notes,
      settings,
      upcomingReminders,
      updateSettings,
      savePeriodSlots,
      upsertCourse,
      deleteCourse,
      importCourses,
      upsertTempEntry,
      deleteTempEntry,
      upsertTodo,
      toggleTodo,
      deleteTodo,
      clearCompletedTodos,
      snoozeTodo,
      upsertNote,
      deleteNote,
      migrateNoteToTodo,
      migrateNoteToTempSchedule,
      loadDemoData,
      exportBackup,
      importBackup,
      exportTimetableIcs,
      triggerTestReminder,
      triggerTestTodoReminder,
    }),
    [
      ready,
      env,
      isDark,
      effectiveWallpaper,
      adaptiveContrast,
      weather,
      weatherLoading,
      refreshWeather,
      dailyQuote,
      greetingVariantOffset,
      refreshDailyGreeting,
      courses,
      tempEntries,
      periodSlots,
      todos,
      notes,
      settings,
      upcomingReminders,
      updateSettings,
      savePeriodSlots,
      upsertCourse,
      deleteCourse,
      importCourses,
      upsertTempEntry,
      deleteTempEntry,
      upsertTodo,
      toggleTodo,
      deleteTodo,
      clearCompletedTodos,
      snoozeTodo,
      upsertNote,
      deleteNote,
      migrateNoteToTodo,
      migrateNoteToTempSchedule,
      loadDemoData,
      exportBackup,
      importBackup,
      exportTimetableIcs,
      triggerTestReminder,
      triggerTestTodoReminder,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ClockProvider>
    <UiNavigationProvider>
      <AppDataProvider>{children}</AppDataProvider>
    </UiNavigationProvider>
  </ClockProvider>
);

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppStoreProvider');
  return ctx;
}

export { useUiNavigation, useMinuteClock };

export function useAppStore() {
  const data = useAppData();
  const nav = useUiNavigation();
  const { minuteNow } = useMinuteClock();
  return { ...data, ...nav, now: minuteNow };
}
