import { describe, expect, it } from 'vitest';
import { analyzeNoteForSmartSuggestion } from './smartNoteNlu';
import { computeUpcomingReminders, extractBuilding, isDifferentBuilding, resolveOverdueIntervalMinutes } from './smartReminderEngine';
import {
  extractWeeks,
  importFromRawText,
  parseIcs,
  recomputeCandidateConflicts,
  reconstructCoursesFromOcr,
} from './timetableImporter';
import {
  buildDynamicGreeting,
  computeSunTimes,
  resolveEffectiveDarkMode,
  resolveEffectiveWallpaper,
} from './greetingAndSun';
import { buildWeatherLifeAdvice, createFallbackWeather } from './weatherService';
import { buildHomeTimeline } from './timelineEngine';
import { resolveHomeContext } from './homeContextEngine';
import { createMotionTokens } from './motionPresets';
import { computeAdaptiveContrast } from './contrastEngine';
import {
  computeSpotlightCardPosition,
  computeSpotlightCutout,
  shouldAutoLaunchOnboarding,
} from './onboardingPosition';
import {
  buildPeriodSelectOptions,
  courseOccursInWeek,
  exportTimetableToIcs,
  formatHM,
  getDaySessions,
  parseCustomWeeks,
  resolvePeriodTimeBounds,
} from './calendarEngine';
import { DEFAULT_PERIOD_SLOTS, type AppSettings, type Course, type TempScheduleEntry, type TodoItem } from './types';

const SAMPLE_COURSES: Course[] = [
  { id: 'c1', name: '高等数学 (上)', teacher: '陈志远', location: '理教 204', dayOfWeek: 1, startPeriod: 1, endPeriod: 2, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#38BDF8', reminderOverrideMinutes: null, notes: '' },
  { id: 'c2', name: '大学物理', teacher: '李晓峰', location: '实验楼 B201', dayOfWeek: 3, startPeriod: 5, endPeriod: 6, weekStart: 1, weekEnd: 16, weekParity: 'all', customWeeks: '', colorHex: '#FB7185', reminderOverrideMinutes: null, notes: '' },
];

const BASE_SETTINGS: AppSettings = {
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
  animationSpeed: 1,
  glassIntensity: 0.85,
  compactDensity: false,
  semesterName: '2026秋',
  semesterStartDate: '2026-09-07',
  totalWeeks: 20,
  weatherCity: '上海',
  weatherLatitude: 31.23,
  weatherLongitude: 121.47,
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
  visionApiBaseUrl: '',
  visionApiKey: '',
  visionApiModel: '',
};

describe('Classpane Core Engines (TypeScript)', () => {
  const refNow = new Date(2026, 10, 26, 10, 0, 0); // 2026-11-26 Thu

  it('detects To-Do migration for "今天下午去外面看看"', () => {
    const sug = analyzeNoteForSmartSuggestion('随手记', '今天下午去外面看看', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(sug).not.toBeNull();
    expect(sug!.intentType).toBe('todo');
    expect(sug!.targetDate).toBe('2026-11-26');
    expect(sug!.suggestedTime).toBe('14:00');
    expect(sug!.extractedTitle).toContain('去外面看看');
  });

  it('detects Temp Schedule & matches course alias for "下午要补高数课"', () => {
    const sug = analyzeNoteForSmartSuggestion('', '下午要补高数课', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(sug).not.toBeNull();
    expect(sug!.intentType).toBe('tempSchedule');
    expect(sug!.suggestedTempType).toBe('makeup');
    expect(sug!.matchedCourseId).toBe('c1');
    expect(sug!.location).toBe('理教 204');
    expect(sug!.startPeriod).toBe(5);
    expect(sug!.endPeriod).toBe(6);
  });

  it('does not trigger false positives for pure study notes', () => {
    const sug = analyzeNoteForSmartSuggestion('复习笔记', '数据结构重点复习 Dijkstra 与 Floyd 最短路径算法。', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(sug).toBeNull();
  });

  it('computes first-class lead, building-change extra time, and To-Do class conflict avoidance', () => {
    const courses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2, location: '理教 204' }, // 08:00 -> 07:35 (25m)
      { ...SAMPLE_COURSES[1], dayOfWeek: 1, startPeriod: 3, endPeriod: 4, location: '信息楼 A302' }, // 10:00 -> 09:45 (10+5m)
    ];
    const todos: TodoItem[] = [{
      id: 't1',
      title: '去打印实验报告',
      description: '',
      dueAt: '2026-09-07T12:00',
      reminderAt: '2026-09-07T08:30', // Right inside 08:00-09:40 class!
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'medium',
      isCompleted: false,
      completedAt: null,
      courseTag: '',
      repeatRule: 'none',
      createdAt: '',
    }];
    const rems = computeUpcomingReminders(new Date(2026, 8, 7, 7, 0), 12, courses, [], todos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(rems[0].fireAt.getHours()).toBe(7);
    expect(rems[0].fireAt.getMinutes()).toBe(35);
    expect(rems.some((r) => r.targetType === 'todo' && r.fireAt.getHours() === 9 && r.fireAt.getMinutes() === 42)).toBe(true);
  });

  it('reconstructs 2D courses from spatial OCR boxes with Chinese hyphen quirks', () => {
    const res = reconstructCoursesFromOcr({
      imageWidth: 1280,
      imageHeight: 820,
      engineName: 'Windows OCR',
      fullText: '',
      lines: [
        { text: '周五', x: 1104, y: 27, width: 54, height: 26, words: [] },
        { text: '1', x: 48, y: 108, width: 10, height: 21, words: [] },
        { text: '2', x: 46, y: 198, width: 14, height: 22, words: [] },
        { text: '3', x: 48, y: 288, width: 13, height: 21, words: [] },
        { text: '5', x: 48, y: 469, width: 13, height: 20, words: [] },
        { text: '高等数学', x: 124, y: 94, width: 92, height: 22, words: [] },
        { text: '理教 204 陈志远', x: 122, y: 126, width: 134, height: 18, words: [] },
        { text: '1 一 16 周', x: 125, y: 156, width: 59, height: 17, words: [] },
        { text: '大学物理', x: 580, y: 454, width: 92, height: 22, words: [] },
        { text: '实验楼 B201 李晓峰', x: 578, y: 486, width: 170, height: 19, words: [] },
        { text: '1 一 16 周 （ 单 ）', x: 581, y: 514, width: 90, height: 21, words: [] },
      ],
    }, DEFAULT_PERIOD_SLOTS);

    expect(res.candidates.length).toBe(2);
    expect(res.candidates.some((c) => c.name === '高等数学' && c.dayOfWeek === 1 && c.location === '理教204')).toBe(true);
    expect(res.candidates.some((c) => c.name === '大学物理' && c.dayOfWeek === 3 && c.weekParity === 'odd')).toBe(true);
  });

  it('imports ICS & plain text timetables accurately', () => {
    const res = importFromRawText('周一 1-2节 线性代数 主楼108 周文博 1-16周\n周四 3-4节 计算机网络 信息楼B205 赵老师 2-16周(双)', DEFAULT_PERIOD_SLOTS, []);
    expect(res.candidates.length).toBe(2);
    expect(res.candidates[1].weekParity).toBe('even');
  });

  it('computes accurate local sunrise/sunset and auto day/night theme & wallpaper switching', () => {
    const sun = computeSunTimes(new Date(2026, 10, 26, 12, 0), 31.2304, 121.4737);
    expect(sun.sunriseMinutes).toBeGreaterThan(340); // ~05:40..07:00
    expect(sun.sunriseMinutes).toBeLessThan(440);
    expect(sun.sunsetMinutes).toBeGreaterThan(960); // ~16:00..18:30
    expect(sun.sunsetMinutes).toBeLessThan(1120);

    const autoSun: AppSettings = { ...BASE_SETTINGS, themeMode: 'auto', autoThemeStrategy: 'sun' };
    expect(resolveEffectiveDarkMode(autoSun, new Date(2026, 10, 26, 12, 0), true)).toBe(false);
    expect(resolveEffectiveDarkMode(autoSun, new Date(2026, 10, 26, 21, 0), false)).toBe(true);

    const autoSched: AppSettings = { ...BASE_SETTINGS, themeMode: 'auto', autoThemeStrategy: 'schedule', autoLightStart: '07:30', autoDarkStart: '18:30' };
    expect(resolveEffectiveDarkMode(autoSched, new Date(2026, 10, 26, 8, 0), true)).toBe(false);
    expect(resolveEffectiveDarkMode(autoSched, new Date(2026, 10, 26, 19, 0), false)).toBe(true);

    expect(resolveEffectiveWallpaper({ wallpaper: 'aurora', preferredDarkWallpaper: 'aurora' }, false)).toBe('ivory');
    expect(resolveEffectiveWallpaper({ wallpaper: 'ivory', preferredDarkWallpaper: 'aurora' }, true)).toBe('aurora');
    expect(resolveEffectiveWallpaper({ wallpaper: 'mica', preferredDarkWallpaper: 'obsidian' }, false)).toBe('mica');
  });

  it('generates varied contextual greetings across time periods and refresh clicks', () => {
    const g1 = buildDynamicGreeting(new Date(2026, 10, 26, 15, 0), '同学', { weatherCode: 0, temperatureC: 20 }, 2, 0);
    const g2 = buildDynamicGreeting(new Date(2026, 10, 26, 15, 0), '同学', { weatherCode: 0, temperatureC: 20 }, 2, 1);
    expect(g1).toContain('同学');
    expect(g1).not.toBe(g2);
  });

  it('builds contextual weather life advice for rain, cold swing, UV, wind, and dry air', () => {
    const rainyCold = buildWeatherLifeAdvice({
      temperatureC: 7,
      apparentC: 5,
      tempMaxC: 15,
      tempMinC: 4,
      humidityPct: 86,
      windKmh: 32,
      uvIndex: 2,
      precipProbPct: 80,
      weatherCode: 61,
      isNight: false,
    });
    expect(rainyCold.adviceText).toContain('带伞');
    expect(rainyCold.lifeTips.some((t) => t.category === 'umbrella')).toBe(true);
    expect(rainyCold.lifeTips.some((t) => t.category === 'clothing' && t.detail.includes('温差'))).toBe(true);
    expect(rainyCold.lifeTips.some((t) => t.category === 'wind')).toBe(true);

    const hotSunny = buildWeatherLifeAdvice({
      temperatureC: 33,
      apparentC: 35,
      humidityPct: 28,
      windKmh: 8,
      uvIndex: 9,
      precipProbPct: 5,
      weatherCode: 0,
      isNight: false,
    });
    expect(hotSunny.lifeTips.some((t) => t.category === 'uv')).toBe(true);
    expect(hotSunny.lifeTips.some((t) => t.category === 'humidity')).toBe(true);
  });

  it('merges courses and timed todos chronologically while separating unscheduled todos and surfacing overdue', () => {
    const monMorning = new Date(2026, 8, 7, 9, 0, 0); // 2026-09-07 Mon Week 1
    const courses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2 }, // 08:00 - 09:40
      { ...SAMPLE_COURSES[1], dayOfWeek: 1, startPeriod: 5, endPeriod: 6 }, // 14:00 - 15:40
    ];
    const todos: TodoItem[] = [
      {
        id: 't_mid',
        title: '中午买资料',
        description: '',
        dueAt: '2026-09-07T12:00',
        reminderAt: null,
        useSmartReminder: true,
        avoidClassConflict: true,
        priority: 'medium',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '2026-09-07T07:00:00Z',
      },
      {
        id: 't_overdue',
        title: '补交昨日实验',
        description: '',
        dueAt: '2026-09-06T20:00',
        reminderAt: null,
        useSmartReminder: true,
        avoidClassConflict: true,
        priority: 'high',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '2026-09-06T07:00:00Z',
      },
      {
        id: 't_unsched',
        title: '随时整理的书单',
        description: '',
        dueAt: null,
        reminderAt: null,
        useSmartReminder: false,
        avoidClassConflict: true,
        priority: 'low',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '2026-09-07T08:00:00Z',
      },
    ];

    const built = buildHomeTimeline(monMorning, 'today', 'all', courses, [], todos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(built.groups).toHaveLength(1);
    const ids = built.groups[0].entries.map((e) => e.id);
    // Overdue pinned first, then 08:00 course, then 12:00 todo, then 14:00 course
    expect(ids[0]).toBe('todo:t_overdue');
    expect(ids[1]).toContain('course:');
    expect(ids[2]).toBe('todo:t_mid');
    expect(ids[3]).toContain('course:');
    expect(built.unscheduledTodos.map((t) => t.id)).toEqual(['t_unsched']);
  });

  it('scales unified motion presets cleanly across visual tiers and animation speeds', () => {
    const ultraFast = createMotionTokens(1.5, 'ultra');
    const ultraSlow = createMotionTokens(0.5, 'ultra');
    const saver = createMotionTokens(1.0, 'saver');
    const instant = createMotionTokens(1.0, 'instant');

    expect((ultraFast.listLayout as { stiffness?: number }).stiffness).toBeGreaterThan(
      (ultraSlow.listLayout as { stiffness?: number }).stiffness ?? 0
    );
    expect(saver.isSaver).toBe(true);
    expect((saver.collapse as { duration?: number }).duration).toBeGreaterThan(0.1);
    expect(instant.isInstant).toBe(true);
    expect((instant.page as { duration?: number }).duration).toBeLessThan(0.01);
  });

  it('handles broad multi-context NLU expressions (relative time, timeless reminders, campus slang, cancel/reschedule, title+body)', () => {
    // Relative time
    const rel = analyzeNoteForSmartSuggestion('', '半小时后去拿快递', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(rel?.intentType).toBe('todo');
    expect(rel?.suggestedTime).toBe('10:30');

    // Timeless explicit reminder & daily errand
    const timeless = analyzeNoteForSmartSuggestion('', '别忘了交电费和买两支中性笔', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(timeless?.intentType).toBe('todo');
    expect(timeless?.hasExplicitTime).toBe(false);

    // Colloquial ba-construction & deadline urgency
    const col = analyzeNoteForSmartSuggestion('', '晚上顺路把快递拿了', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(col?.intentType).toBe('todo');
    expect(col?.suggestedTime).toBe('19:00');

    const urgent = analyzeNoteForSmartSuggestion('', '周五23:59前提交软工需求文档', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(urgent?.intentType).toBe('todo');
    expect(urgent?.isUrgent).toBe(true);
    expect(urgent?.suggestedTime).toBe('23:59');

    // Campus slang "早八" + cancel + reschedule + lecture + split title/content
    const zao8 = analyzeNoteForSmartSuggestion('', '明天早八补高数', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(zao8?.intentType).toBe('tempSchedule');
    expect(zao8?.startPeriod).toBe(1);
    expect(zao8?.endPeriod).toBe(2);

    const cancel = analyzeNoteForSmartSuggestion('', '明天下午高数老师请假不上课', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(cancel?.intentType).toBe('tempSchedule');
    expect(cancel?.suggestedTempType).toBe('cancel');

    const resched = analyzeNoteForSmartSuggestion('', '高数改到周四下午第一大节在理教101', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(resched?.intentType).toBe('tempSchedule');
    expect(resched?.suggestedTempType).toBe('reschedule');
    expect(resched?.startPeriod).toBe(5);
    expect(resched?.location).toBe('理教101');

    const split = analyzeNoteForSmartSuggestion('周五高数', '下午3点补课在理教204', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, refNow);
    expect(split?.intentType).toBe('tempSchedule');
    expect(split?.matchedCourseId).toBe('c1');
  });

  it('adapts glass veil and card opacity dynamically for opposing dark/light backdrops', () => {
    const darkOnBright = computeAdaptiveContrast(true, 'mica', 0.88, true);
    const darkOnDark = computeAdaptiveContrast(true, 'mica', 0.12, true);
    expect(darkOnBright.tone).toBe('light');
    expect(darkOnBright.isOpposingBackdrop).toBe(true);
    expect(darkOnBright.cardAlpha).toBeGreaterThan(darkOnDark.cardAlpha);

    const lightOnDark = computeAdaptiveContrast(false, 'mica', 0.08, true);
    const lightOnBright = computeAdaptiveContrast(false, 'mica', 0.88, true);
    const darkOnMid = computeAdaptiveContrast(true, 'mica', 0.5, true);
    expect(darkOnMid.tone).toBe('mid');
    expect(darkOnMid.cardAlpha).toBeGreaterThan(darkOnDark.cardAlpha);
    expect(darkOnBright.cardAlpha).toBeGreaterThan(darkOnMid.cardAlpha);

    const lightOnMid = computeAdaptiveContrast(false, 'mica', 0.5, true);
    expect(lightOnDark.tone).toBe('dark');
    expect(lightOnDark.isOpposingBackdrop).toBe(true);
    expect(lightOnDark.cardAlpha).toBeGreaterThan(lightOnMid.cardAlpha);
    expect(lightOnMid.cardAlpha).toBeGreaterThan(lightOnBright.cardAlpha);
    expect(lightOnBright.tone).toBe('light');
    expect(lightOnBright.isOpposingBackdrop).toBe(false);
  });

  it('prevents stale past-time NLU suggestions when a fuzzy window today has already passed', () => {
    // 1. Inside afternoon window (15:10): bumps to clean upcoming slot today instead of past 14:00
    const midAfternoon = new Date(2026, 10, 26, 15, 10, 0);
    const inWin = analyzeNoteForSmartSuggestion('', '今天下午去外面看看', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, midAfternoon);
    expect(inWin?.targetDate).toBe('2026-11-26');
    expect(inWin?.suggestedTime).toBe('15:30');

    // 2. After afternoon window (18:33) with explicit "今天": suggests "尽快" upcoming slot instead of past 14:00
    const evening = new Date(2026, 10, 26, 18, 33, 0);
    const explicitPast = analyzeNoteForSmartSuggestion('', '今天下午去外面看看', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, evening);
    expect(explicitPast?.targetDate).toBe('2026-11-26');
    expect(explicitPast?.suggestedTime).toBe('19:00');
    expect(explicitPast?.fuzzyTimeHint).toBe('尽快');

    // 3. After afternoon window (18:33) WITHOUT explicit "今天": rolls smoothly to tomorrow 14:00
    const implicitPast = analyzeNoteForSmartSuggestion('', '下午要补高数课', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, evening);
    expect(implicitPast?.intentType).toBe('tempSchedule');
    expect(implicitPast?.targetDate).toBe('2026-11-27');
    expect(implicitPast?.suggestedTime).toBe('14:00');

    // 4. Late night (22:40) with explicit "今天下午": rolls to tomorrow morning 09:00
    const lateNight = new Date(2026, 10, 26, 22, 40, 0);
    const latePast = analyzeNoteForSmartSuggestion('', '今天下午去外面看看', SAMPLE_COURSES, DEFAULT_PERIOD_SLOTS, lateNight);
    expect(latePast?.targetDate).toBe('2026-11-27');
    expect(latePast?.suggestedTime).toBe('09:00');
  });

  it('resolves all 6 Context Stage states cleanly from local courses, temp entries, and todos', () => {
    const monCourses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2, location: '理教 204' }, // 08:00-09:40
      { ...SAMPLE_COURSES[1], dayOfWeek: 1, startPeriod: 3, endPeriod: 4, location: '实验楼 B201' }, // 10:00-11:40
      { ...SAMPLE_COURSES[0], id: 'c3', name: '线性代数', dayOfWeek: 2, startPeriod: 1, endPeriod: 2, location: '主楼 108' }, // Tue 08:00
    ];
    const sampleTodos: TodoItem[] = [
      {
        id: 'td1',
        title: '高数习题集第三章',
        description: '',
        dueAt: '2026-09-07T21:00',
        reminderAt: null,
        useSmartReminder: true,
        avoidClassConflict: true,
        priority: 'high',
        isCompleted: false,
        completedAt: null,
        courseTag: '高等数学 (上)',
        repeatRule: 'none',
        createdAt: '2026-09-07T07:00:00Z',
      },
      {
        id: 'td2',
        title: '取图书馆预约书',
        description: '',
        dueAt: null,
        reminderAt: null,
        useSmartReminder: false,
        avoidClassConflict: true,
        priority: 'medium',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '2026-09-07T07:30:00Z',
      },
    ];
    const exams: TempScheduleEntry[] = [
      {
        id: 'ex1',
        date: '2026-09-12',
        entryType: 'exam',
        title: '高等数学阶段测验',
        teacher: '陈志远',
        location: '理教 101',
        startPeriod: 3,
        endPeriod: 4,
        colorHex: '#FBBF24',
        reminderOverrideMinutes: null,
        notes: '',
      },
    ];

    // State 6: empty_onboarding (no courses)
    const emptyCtx = resolveHomeContext(new Date(2026, 8, 7, 10, 0), [], [], sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(emptyCtx.state.kind).toBe('empty_onboarding');
    if (emptyCtx.state.kind === 'empty_onboarding') {
      expect(emptyCtx.state.reason).toBe('no_courses');
    }

    // State 1: in_class (Mon 08:30 during 08:00-09:40, next class in different building)
    const inClassCtx = resolveHomeContext(new Date(2026, 8, 7, 8, 30), monCourses, exams, sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(inClassCtx.state.kind).toBe('in_class');
    expect(inClassCtx.nextExam?.title).toBe('高等数学阶段测验');
    if (inClassCtx.state.kind === 'in_class') {
      expect(inClassCtx.state.remainingMinutes).toBe(70);
      expect(inClassCtx.state.isBuildingChange).toBe(true);
      expect(inClassCtx.state.relatedTodos.map((t) => t.id)).toEqual(['td1']);
    }

    // State 2: before_class (Mon 07:20 -> 40 min before 08:00 first class; class-related td1 prioritized first)
    const beforeCtx = resolveHomeContext(new Date(2026, 8, 7, 7, 20), monCourses, [], sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(beforeCtx.state.kind).toBe('before_class');
    if (beforeCtx.state.kind === 'before_class') {
      expect(beforeCtx.state.minutesUntil).toBe(40);
      expect(beforeCtx.state.suggestedLeaveTime).toBe('07:35');
      expect(beforeCtx.state.quickTodos.map((t) => t.id)).toEqual(['td1', 'td2']);
    }

    // State 3: free_block (Mon 13:30 after morning classes finished, before 17:30)
    const freeBlockCtx = resolveHomeContext(new Date(2026, 8, 7, 13, 30), monCourses, [], sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(freeBlockCtx.state.kind).toBe('free_block');
    if (freeBlockCtx.state.kind === 'free_block') {
      expect(freeBlockCtx.state.focusTodos[0].id).toBe('td1');
    }

    // State 4: evening_recap (Mon 18:30 after all classes finished)
    const eveningCtx = resolveHomeContext(new Date(2026, 8, 7, 18, 30), monCourses, [], sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(eveningCtx.state.kind).toBe('evening_recap');
    expect(eveningCtx.nextSchoolDay?.dayPrefix).toBe('明天');
    expect(eveningCtx.nextSchoolDay?.suggestedLeaveTime).toBe('07:35');
    if (eveningCtx.state.kind === 'evening_recap') {
      expect(eveningCtx.state.attendedClassesCount).toBe(2);
      expect(eveningCtx.state.remainingTodayCount).toBe(1);
    }

    // State 5: free_day (Wed 11:00 with 0 classes on Wed)
    const freeDayCtx = resolveHomeContext(new Date(2026, 8, 9, 11, 0), monCourses, exams, sampleTodos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(freeDayCtx.state.kind).toBe('free_day');
    expect(freeDayCtx.weekRhythm).toHaveLength(7);
  });

  it('prevents NLU false positives on iOS/decimal metrics, preserves multi-clause AM/PM, and stabilizes dismiss signatures', () => {
    const osCourses: Course[] = [
      ...SAMPLE_COURSES,
      { ...SAMPLE_COURSES[0], id: 'c_os', name: '操作系统', dayOfWeek: 4, startPeriod: 1, endPeriod: 2 },
    ];

    // ASCII word boundary: iOS/macOS/post must not match 操作系统
    const iosNote = analyzeNoteForSmartSuggestion('技术随笔', '下午看 iOS 与 macOS 的 post 接口文档', osCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(iosNote?.matchedCourseName).not.toBe('操作系统');
    const osExam = analyzeNoteForSmartSuggestion('', '明天上午考 OS 记得带计算器', osCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(osExam?.matchedCourseName).toBe('操作系统');

    // Decimal score/unit protection: GPA 3.8 / 1.5升水 must not become March 8 / Jan 5
    const decimalNote = analyzeNoteForSmartSuggestion('目标', '这学期 GPA 3.8 了，每天记得喝 1.5升水', osCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(decimalNote?.targetDate).toBe('2026-11-26');

    // Local AM/PM window: "早上8:00起床，下午去图书馆" must stay 08:00
    const multiClause = analyzeNoteForSmartSuggestion('', '明天早上8:00起床，下午去图书馆', osCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(multiClause?.suggestedTime).toBe('08:00');

    // Timeless single-char "买" guard
    expect(analyzeNoteForSmartSuggestion('感想', '这本书买不起', osCourses, DEFAULT_PERIOD_SLOTS, refNow)).toBeNull();

    // Stable dismiss signature across half-hour fuzzy bumps
    const at1510 = analyzeNoteForSmartSuggestion('', '今天下午去外面看看', osCourses, DEFAULT_PERIOD_SLOTS, new Date(2026, 10, 26, 15, 10));
    const at1540 = analyzeNoteForSmartSuggestion('', '今天下午去外面看看', osCourses, DEFAULT_PERIOD_SLOTS, new Date(2026, 10, 26, 15, 40));
    expect(at1510?.signature).toBe(at1540?.signature);
    expect(
      analyzeNoteForSmartSuggestion('', '今天下午去外面看看', osCourses, DEFAULT_PERIOD_SLOTS, new Date(2026, 10, 26, 15, 40), at1510!.signature)
    ).toBeNull();

    // Implicit today explicit past clock rolls to tomorrow
    const pastClock = analyzeNoteForSmartSuggestion('', '下午2点去打印资料', osCourses, DEFAULT_PERIOD_SLOTS, new Date(2026, 10, 26, 18, 33));
    expect(pastClock?.targetDate).toBe('2026-11-27');
    expect(pastClock?.suggestedTime).toBe('14:00');
  });

  it('falls back cleanly when snoozeUntil is expired and converges multi-pass quiet/class avoidance', () => {
    const courses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2 }, // Mon 08:00-09:40
    ];
    const todos: TodoItem[] = [
      {
        id: 't_expired_snooze',
        title: '提交实验室安全承诺书',
        description: '',
        dueAt: '2026-09-07T14:00',
        reminderAt: '2026-09-07T11:30',
        snoozeUntil: '2026-09-07T07:10', // already expired relative to 07:30!
        useSmartReminder: true,
        avoidClassConflict: true,
        priority: 'medium',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '',
      },
      {
        id: 't_quiet_into_class',
        title: '打印早八课件',
        description: '',
        dueAt: '2026-09-07T12:00',
        reminderAt: '2026-09-07T06:30', // quiet hours -> 07:00
        useSmartReminder: true,
        avoidClassConflict: true,
        priority: 'medium',
        isCompleted: false,
        completedAt: null,
        courseTag: '',
        repeatRule: 'none',
        createdAt: '',
      },
    ];
    const rems = computeUpcomingReminders(new Date(2026, 8, 7, 7, 30), 12, courses, [], todos, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    const expiredFallback = rems.find((r) => r.targetId === 't_expired_snooze');
    expect(expiredFallback).toBeDefined();
    expect(expiredFallback!.fireAt.getHours()).toBe(11);
    expect(expiredFallback!.fireAt.getMinutes()).toBe(30);
  });

  it('supports custom week ranges, ICS UTC conversion, ICS roundtrip export, and honest offline weather', () => {
    const customSet = parseCustomWeeks('1-3, 5, 8~10');
    expect([...customSet]).toEqual([1, 2, 3, 5, 8, 9, 10]);
    const customCourse: Course = { ...SAMPLE_COURSES[0], customWeeks: '1-3,5,8-10' };
    expect(courseOccursInWeek(customCourse, 2)).toBe(true);
    expect(courseOccursInWeek(customCourse, 4)).toBe(false);
    expect(courseOccursInWeek(customCourse, 9)).toBe(true);

    const exportedIcs = exportTimetableToIcs([SAMPLE_COURSES[0]], [], DEFAULT_PERIOD_SLOTS, { ...BASE_SETTINGS, totalWeeks: 2 });
    expect(exportedIcs).toContain('BEGIN:VCALENDAR');
    expect(exportedIcs).toContain('高等数学 (上)');
    const reparsed = parseIcs(exportedIcs, DEFAULT_PERIOD_SLOTS);
    expect(reparsed.candidates.length).toBeGreaterThanOrEqual(1);
    expect(reparsed.candidates[0].startPeriod).toBe(1);

    // UTC Z conversion test
    const utcDate = new Date(Date.UTC(2026, 8, 7, 0, 0, 0));
    const utcIcs = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:早八测试课',
      'DTSTART:20260907T000000Z',
      'DTEND:20260907T014000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const utcParsed = parseIcs(utcIcs, DEFAULT_PERIOD_SLOTS);
    expect(utcParsed.candidates).toHaveLength(1);
    expect(utcParsed.candidates[0].dayOfWeek).toBe(((utcDate.getDay() + 6) % 7) + 1);

    // Offline weather never fabricates fake 17°C temperature
    const offlineW = createFallbackWeather('上海', 31.23, 121.47);
    expect(offlineW.temperatureC).toBeNull();
    expect(offlineW.source).toBe('offline');
    expect(offlineW.lifeTips).toEqual([]);
  });

  it('schedules urgency-based overdue follow-ups (5/10/15m), accelerates after dueAt, caps repeats, and obeys quiet/class avoidance', () => {
    const medTodo: TodoItem = {
      id: 't_med',
      title: '提交高数作业',
      description: '',
      dueAt: '2026-09-07T15:00',
      reminderAt: '2026-09-07T14:40', // pre-due: medium priority -> 10m; once >= 15:00 -> accelerates to 5m!
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'medium',
      isCompleted: false,
      completedAt: null,
      courseTag: '',
      repeatRule: 'none',
      createdAt: '',
    };
    const lowTodo: TodoItem = {
      ...medTodo,
      id: 't_low',
      title: '借阅参考书',
      priority: 'low',
      dueAt: '2026-09-07T17:00',
      reminderAt: '2026-09-07T16:00',
    };
    const highTodo: TodoItem = {
      ...medTodo,
      id: 't_high',
      title: '急件确认',
      priority: 'high',
      dueAt: '2026-09-07T17:00',
      reminderAt: '2026-09-07T16:00',
    };

    expect(resolveOverdueIntervalMinutes(highTodo, new Date(2026, 8, 7, 16, 10))).toBe(5);
    expect(resolveOverdueIntervalMinutes(medTodo, new Date(2026, 8, 7, 14, 40))).toBe(10);
    expect(resolveOverdueIntervalMinutes(medTodo, new Date(2026, 8, 7, 15, 0))).toBe(5);
    expect(resolveOverdueIntervalMinutes(lowTodo, new Date(2026, 8, 7, 16, 0))).toBe(15);
    expect(resolveOverdueIntervalMinutes(lowTodo, new Date(2026, 8, 7, 17, 5))).toBe(5);

    const monCourses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2 }, // 08:00-09:40
    ];

    // Medium todo: primary 14:40 -> follow1 14:50 (10m) -> follow2 15:00 (10m) -> follow3 15:05 (5m, accelerated past dueAt) -> follow4 15:10
    const medSettings: AppSettings = { ...BASE_SETTINGS, overdueMaxRepeats: 4 };
    const medRems = computeUpcomingReminders(new Date(2026, 8, 7, 14, 30), 6, [], [], [medTodo], DEFAULT_PERIOD_SLOTS, medSettings);
    const followUps = medRems.filter((r) => r.targetId === 't_med' && r.isOverdueFollowUp);
    expect(followUps).toHaveLength(4);
    expect(followUps.map((f) => `${f.fireAt.getHours()}:${String(f.fireAt.getMinutes()).padStart(2, '0')}`)).toEqual([
      '14:50',
      '15:00',
      '15:05',
      '15:10',
    ]);
    expect(followUps[2].intervalMinutes).toBe(5);
    expect(followUps[2].subtitle).toContain('逾期提醒 · 第 3 次');

    // Completed todo produces zero reminders; disabling overdueAutoRemindEnabled omits follow-ups
    const doneRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 14, 30),
      6,
      [],
      [],
      [{ ...medTodo, isCompleted: true }],
      DEFAULT_PERIOD_SLOTS,
      medSettings
    );
    expect(doneRems).toHaveLength(0);

    const disabledRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 14, 30),
      6,
      [],
      [],
      [medTodo],
      DEFAULT_PERIOD_SLOTS,
      { ...medSettings, overdueAutoRemindEnabled: false }
    );
    expect(disabledRems).toHaveLength(1);
    expect(disabledRems[0].isOverdueFollowUp).toBe(false);

    // Follow-up hitting quiet hours / class shifts cleanly
    const lateTodo: TodoItem = {
      ...medTodo,
      id: 't_late',
      dueAt: '2026-09-07T22:55',
      reminderAt: '2026-09-07T22:55',
      priority: 'high',
    };
    const lateRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 22, 50),
      12,
      [],
      [],
      [lateTodo],
      DEFAULT_PERIOD_SLOTS,
      { ...BASE_SETTINGS, overdueMaxRepeats: 2 }
    );
    const lateFollows = lateRems.filter((r) => r.targetId === 't_late' && r.isOverdueFollowUp);
    expect(lateFollows[0].fireAt.getHours()).toBe(7); // shifted past 23:00-07:00 quiet hours
    expect(lateFollows[0].fireAt.getMinutes()).toBe(0);

    // Follow-up hitting 08:00-09:40 Monday class shifts to 09:42
    const classConflictTodo: TodoItem = {
      ...medTodo,
      id: 't_cls',
      dueAt: '2026-09-07T07:55',
      reminderAt: '2026-09-07T07:55',
      priority: 'high',
    };
    const clsRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 7, 50),
      4,
      monCourses,
      [],
      [classConflictTodo],
      DEFAULT_PERIOD_SLOTS,
      { ...BASE_SETTINGS, overdueMaxRepeats: 1 }
    );
    const clsFollow = clsRems.find((r) => r.targetId === 't_cls' && r.isOverdueFollowUp);
    expect(clsFollow?.fireAt.getHours()).toBe(9);
    expect(clsFollow?.fireAt.getMinutes()).toBe(42);
  });

  it('builds start/end period selector labels consistent with resolved session bounds', () => {
    const customSlots = DEFAULT_PERIOD_SLOTS.map((s) =>
      s.periodNumber === 9
        ? { ...s, startTime: '18:30', endTime: '19:15' }
        : s.periodNumber === 10
          ? { ...s, startTime: '19:25', endTime: '20:10' }
          : s.periodNumber === 11
            ? { ...s, startTime: '20:30', endTime: '21:15' }
            : s
    );

    const startOpts = buildPeriodSelectOptions(customSlots, 'start');
    const endOpts = buildPeriodSelectOptions(customSlots, 'end');
    const bounds = resolvePeriodTimeBounds('2026-12-04', 9, 11, customSlots);

    expect(startOpts.find((o) => o.value === '9')?.label).toBe(`第 9 节 (${formatHM(bounds.startAt)})`);
    expect(endOpts.find((o) => o.value === '11')?.label).toBe(`第 11 节 (${formatHM(bounds.endAt)})`);
    expect(endOpts.find((o) => o.value === '11')?.label).toBe('第 11 节 (21:15)');

    // Falls back to DEFAULT_PERIOD_SLOTS when custom slots array is empty
    const fallbackEnd = buildPeriodSelectOptions([], 'end');
    expect(fallbackEnd.find((o) => o.value === '1')?.label).toBe('第 1 节 (08:45)');
  });

  it('auto-launches onboarding only for fresh or unfinished installs without interrupting legacy upgrades', () => {
    expect(shouldAutoLaunchOnboarding({})).toBe(true);
    expect(shouldAutoLaunchOnboarding({ initialized: false })).toBe(true);
    expect(shouldAutoLaunchOnboarding({ initialized: true, settings: { userName: '老用户' } })).toBe(false);
    expect(shouldAutoLaunchOnboarding({ initialized: true, settings: { onboardingCompleted: true } })).toBe(false);
    expect(shouldAutoLaunchOnboarding({ initialized: true, settings: { onboardingCompleted: false } })).toBe(true);
  });

  it('clamps spotlight cutout and avoids viewport overflow across placements', () => {
    const viewport = { width: 1280, height: 800 };
    const card = { width: 372, height: 236 };

    // Right-side timeline rail prefers left without overlapping the rail
    const railCutout = computeSpotlightCutout(
      { left: 868, top: 52, width: 388, height: 676 },
      viewport,
      8,
      30
    );
    expect(railCutout.x).toBe(860);
    expect(railCutout.x + railCutout.width).toBeLessThanOrEqual(viewport.width - 4);
    const railPos = computeSpotlightCardPosition(railCutout, card, viewport, 'left');
    expect(railPos.placement).toBe('left');
    expect(railPos.left + card.width).toBeLessThanOrEqual(railCutout.x);
    expect(railPos.top).toBeGreaterThanOrEqual(16);

    // Bottom-edge anchor preferring 'bottom' falls back to 'top' cleanly
    const dockCutout = computeSpotlightCutout(
      { left: 24, top: 732, width: 580, height: 48 },
      viewport,
      10,
      28
    );
    expect(dockCutout.radius).toBeLessThanOrEqual(dockCutout.height / 2);
    const dockPos = computeSpotlightCardPosition(dockCutout, card, viewport, 'bottom');
    expect(dockPos.placement).toBe('top');
    expect(dockPos.top + card.height).toBeLessThanOrEqual(dockCutout.y);
    expect(dockPos.left).toBeGreaterThanOrEqual(16);
    expect(dockPos.left + card.width).toBeLessThanOrEqual(viewport.width - 16);
  });

  it('prevents NLU 2-char course cross-matching, parses compound CN numbers/ranges/clause PM, and supports multi-intent fallback', () => {
    const campusCourses: Course[] = [
      { ...SAMPLE_COURSES[1], id: 'c_phy', name: '大学物理', location: '实验楼B201' },
      { ...SAMPLE_COURSES[0], id: 'c_eng', name: '大学英语一级（A）_38', location: '东区第二公共教学楼C209' },
      { ...SAMPLE_COURSES[0], id: 'c_math', name: '高等数学C(理三1)_02', location: '东区第二公共教学楼A305' },
    ];

    // No 2-char "大学" prefix collision: 四六级 must bind to 大学英语, never 大学物理
    const cet = analyzeNoteForSmartSuggestion('', '明天上午9点考四六级', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(cet?.matchedCourseId).toBe('c_eng');
    const cetNoEng = analyzeNoteForSmartSuggestion('', '明天上午9点考四六级', [campusCourses[0]], DEFAULT_PERIOD_SLOTS, refNow);
    expect(cetNoEng?.matchedCourseId).toBeUndefined();
    expect(cetNoEng?.matchedCourseName).toBe('大学英语');

    // Compound Chinese numbers (25 min later, 15:25) & clause-wide PM & noon 1pm
    const rel25 = analyzeNoteForSmartSuggestion('', '二十五分钟后去取快递', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(rel25?.suggestedTime).toBe('10:25');
    const cn325 = analyzeNoteForSmartSuggestion('', '明天下午高数课三点二十五分补课', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(cn325?.intentType).toBe('tempSchedule');
    expect(cn325?.suggestedTime).toBe('15:25');
    expect(cn325?.matchedCourseId).toBe('c_math');
    const noon1 = analyzeNoteForSmartSuggestion('', '明天中午1点半去图书馆还书', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(noon1?.suggestedTime).toBe('13:30');

    // Time range maps to multi-period span (14:00-17:30 -> periods 5..8) & afternoon 1-2 period offset -> 5..6
    const longExam = analyzeNoteForSmartSuggestion('', '明天14:00-17:30 高数期中考试', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(longExam?.intentType).toBe('tempSchedule');
    expect(longExam?.startPeriod).toBe(5);
    expect(longExam?.endPeriod).toBe(8);
    const pmPeriods = analyzeNoteForSmartSuggestion('', '明天下午1-2节补高数课', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(pmPeriods?.startPeriod).toBe(5);
    expect(pmPeriods?.endPeriod).toBe(6);

    // Exam review / defense PPT submission stays To-Do rather than exam schedule
    const reviewExam = analyzeNoteForSmartSuggestion('', '明天晚上复习高数期中考试', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(reviewExam?.intentType).toBe('todo');
    const defensePpt = analyzeNoteForSmartSuggestion('', '周五23:59前提交答辩PPT', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(defensePpt?.intentType).toBe('todo');

    // Unprefixed same-day past weekday rolls to next week (Thu 20:00 writing "周四下午2点补高数" -> next Thu)
    const thuNight = new Date(2026, 10, 26, 20, 0, 0);
    const nextThu = analyzeNoteForSmartSuggestion('', '周四下午2点补高数课', campusCourses, DEFAULT_PERIOD_SLOTS, thuNight);
    expect(nextThu?.targetDate).toBe('2026-12-03');

    // Multi-intent note falls back to the second distinct suggestion once top suggestion is dismissed
    const multi1 = analyzeNoteForSmartSuggestion('', '明天晚上交高数作业。\n周五下午补大物课', campusCourses, DEFAULT_PERIOD_SLOTS, refNow);
    expect(multi1).not.toBeNull();
    const multi2 = analyzeNoteForSmartSuggestion('', '明天晚上交高数作业。\n周五下午补大物课', campusCourses, DEFAULT_PERIOD_SLOTS, refNow, multi1!.signature);
    expect(multi2).not.toBeNull();
    expect(multi2!.intentType).not.toBe(multi1!.intentType);
  });

  it('normalizes numeric/@/spaced campus buildings, prevents dropping reminders into the past, and catches up after sleep', () => {
    expect(extractBuilding('3教201')).toBe('3教');
    expect(extractBuilding('5教102')).toBe('5教');
    expect(isDifferentBuilding('3教201', '5教102')).toBe(true);
    expect(isDifferentBuilding('@东区第二公共教学楼A305', '东区第二公共教学楼C209')).toBe(false);
    expect(isDifferentBuilding('实验楼 B201', '实验楼B201')).toBe(false);
    expect(isDifferentBuilding('1号楼204', '2号楼305')).toBe(true);

    // During 08:00-09:40 class at 08:15, a todo due at 09:00 with reminderAt 08:30 must NOT be pushed to 07:50 (past!)
    const monCourse: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2, location: '3教201' },
    ];
    const tightTodo: TodoItem = {
      id: 't_tight',
      title: '课间提交签到码',
      description: '',
      dueAt: '2026-09-07T09:00',
      reminderAt: '2026-09-07T08:30',
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: 'high',
      isCompleted: false,
      completedAt: null,
      courseTag: '',
      repeatRule: 'none',
      createdAt: '',
    };
    const tightRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 8, 15),
      4,
      monCourse,
      [],
      [tightTodo],
      DEFAULT_PERIOD_SLOTS,
      { ...BASE_SETTINGS, overdueAutoRemindEnabled: false }
    );
    expect(tightRems.some((r) => r.targetId === 't_tight' && r.fireAt.getHours() === 8 && r.fireAt.getMinutes() === 30)).toBe(true);

    // Sleep/offline wake catch-up: overdue todo missed 3 hours ago still schedules catch-up after wake
    const missedTodo: TodoItem = {
      ...tightTodo,
      id: 't_sleep',
      title: '休眠期间逾期待办',
      dueAt: '2026-09-07T10:00',
      reminderAt: '2026-09-07T09:50',
    };
    const wakeRems = computeUpcomingReminders(
      new Date(2026, 8, 7, 13, 0),
      4,
      [],
      [],
      [missedTodo],
      DEFAULT_PERIOD_SLOTS,
      { ...BASE_SETTINGS, overdueMaxRepeats: 2 }
    );
    const catchUps = wakeRems.filter((r) => r.targetId === 't_sleep' && r.isOverdueFollowUp);
    expect(catchUps).toHaveLength(2);
    expect(catchUps[0].fireAt.getHours()).toBe(13);
    expect(catchUps[0].fireAt.getMinutes()).toBe(1);
  });

  it('parses compound weeks, splits cross-column OCR lines by word X, aggregates expanded ICS weeks, and detects exact/peer conflicts', () => {
    expect(extractWeeks('1-8,10-16周')).toMatchObject({ weekStart: 1, weekEnd: 16, customWeeks: '1-8,10-16' });
    expect(extractWeeks('1-4周,6-12周')).toMatchObject({ weekStart: 1, weekEnd: 12, customWeeks: '1-4,6-12' });
    expect(extractWeeks('第8周')).toMatchObject({ weekStart: 8, weekEnd: 8, customWeeks: '' });
    expect(extractWeeks('1-15单周')).toMatchObject({ weekStart: 1, weekEnd: 15, weekParity: 'odd', customWeeks: '' });
    expect(extractWeeks('2-16(双)')).toMatchObject({ weekStart: 2, weekEnd: 16, weekParity: 'even', customWeeks: '' });

    // OCR line spanning Monday & Tuesday columns splits cleanly via word bounding boxes
    const ocrSplit = reconstructCoursesFromOcr({
      imageWidth: 1000,
      imageHeight: 700,
      engineName: 'Windows OCR',
      fullText: '',
      lines: [
        { text: '周一', x: 180, y: 20, width: 40, height: 22, words: [] },
        { text: '周二', x: 380, y: 20, width: 40, height: 22, words: [] },
        { text: '周三', x: 580, y: 20, width: 40, height: 22, words: [] },
        { text: '1', x: 30, y: 100, width: 12, height: 20, words: [] },
        { text: '2', x: 30, y: 180, width: 12, height: 20, words: [] },
        { text: '3', x: 30, y: 260, width: 12, height: 20, words: [] },
        {
          text: '高等数学 线性代数',
          x: 160,
          y: 96,
          width: 280,
          height: 22,
          words: [
            { text: '高等数学', x: 160, y: 96, width: 80, height: 22 },
            { text: '线性代数', x: 360, y: 96, width: 80, height: 22 },
          ],
        },
        {
          text: '理教204 主楼108',
          x: 160,
          y: 124,
          width: 280,
          height: 18,
          words: [
            { text: '理教204', x: 160, y: 124, width: 70, height: 18 },
            { text: '主楼108', x: 360, y: 124, width: 70, height: 18 },
          ],
        },
      ],
    }, DEFAULT_PERIOD_SLOTS);
    expect(ocrSplit.candidates).toHaveLength(2);
    expect(ocrSplit.candidates.some((c) => c.name === '高等数学' && c.dayOfWeek === 1 && c.location === '理教204')).toBe(true);
    expect(ocrSplit.candidates.some((c) => c.name === '线性代数' && c.dayOfWeek === 2 && c.location === '主楼108')).toBe(true);

    // Expanded ICS roundtrip reconstructs odd parity & exact week range
    const oddCourse: Course = { ...SAMPLE_COURSES[0], weekStart: 1, weekEnd: 7, weekParity: 'odd' };
    const icsOut = exportTimetableToIcs([oddCourse], [], DEFAULT_PERIOD_SLOTS, { ...BASE_SETTINGS, totalWeeks: 8 });
    const parsedOdd = parseIcs(icsOut, DEFAULT_PERIOD_SLOTS, BASE_SETTINGS.semesterStartDate);
    expect(parsedOdd.candidates).toHaveLength(1);
    expect(parsedOdd.candidates[0]).toMatchObject({ weekStart: 1, weekEnd: 7, weekParity: 'odd', customWeeks: '' });

    // Conflict detection honors customWeeks non-overlap and flags peer-to-peer overlaps
    const baseExisting: Course[] = [{ ...SAMPLE_COURSES[0], weekStart: 1, weekEnd: 16, customWeeks: '1-4' }];
    const checked = recomputeCandidateConflicts(
      [
        {
          id: 'cand1',
          isSelected: true,
          name: '后半学期课',
          teacher: '',
          location: '',
          dayOfWeek: 1,
          startPeriod: 1,
          endPeriod: 2,
          weekStart: 5,
          weekEnd: 8,
          weekParity: 'all',
          customWeeks: '5-8',
          confidence: 0.9,
          sourceHint: 'test',
          warning: '',
          hasConflict: false,
          colorHex: '#38BDF8',
        },
        {
          id: 'cand2',
          isSelected: true,
          name: '同批冲突课',
          teacher: '',
          location: '',
          dayOfWeek: 1,
          startPeriod: 2,
          endPeriod: 3,
          weekStart: 6,
          weekEnd: 10,
          weekParity: 'all',
          customWeeks: '',
          confidence: 0.9,
          sourceHint: 'test',
          warning: '',
          hasConflict: false,
          colorHex: '#34D399',
        },
      ],
      baseExisting
    );
    expect(checked[0].hasConflict).toBe(true);
    expect(checked[0].warning).toContain('待导入《同批冲突课》');
    expect(checked[0].warning).not.toContain('已有《高等数学');
  });

  it('suppresses original class on same-day reschedule, guards long-gap building warnings & past exams, and excludes snow from rain greetings', () => {
    const monCourse: Course = { ...SAMPLE_COURSES[0], id: 'c_resched', dayOfWeek: 1, startPeriod: 1, endPeriod: 2, location: '理教204' };
    const rescheduleTemp: TempScheduleEntry = {
      id: 'tmp_r1',
      date: '2026-09-07',
      entryType: 'reschedule',
      title: '高等数学 (上)',
      teacher: '陈志远',
      location: '主楼305',
      startPeriod: 5,
      endPeriod: 6,
      relatedCourseId: 'c_resched',
      colorHex: '#A78BFA',
      reminderOverrideMinutes: null,
      notes: '',
    };
    const sessions = getDaySessions('2026-09-07', [monCourse], [rescheduleTemp], DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    const active = sessions.filter((s) => !s.isCancelled);
    expect(active).toHaveLength(1);
    expect(active[0].isTemporary).toBe(true);
    expect(active[0].location).toBe('主楼305');
    expect(sessions.find((s) => !s.isTemporary)?.badgeText).toBe('已调课');

    // Home context: long gap (>35 min) between morning and evening class does NOT warn building change; finished exam today is hidden
    const longGapCourses: Course[] = [
      { ...SAMPLE_COURSES[0], dayOfWeek: 1, startPeriod: 1, endPeriod: 2, location: '理教204' }, // 08:00-09:40
      { ...SAMPLE_COURSES[1], dayOfWeek: 1, startPeriod: 9, endPeriod: 10, location: '实验楼B201' }, // 19:00-20:40
    ];
    const finishedExam: TempScheduleEntry = {
      id: 'ex_done',
      date: '2026-09-07',
      entryType: 'exam',
      title: '早八小测',
      teacher: '',
      location: '理教101',
      startPeriod: 1,
      endPeriod: 2,
      colorHex: '#FBBF24',
      reminderOverrideMinutes: null,
      notes: '',
    };
    const morningCtx = resolveHomeContext(new Date(2026, 8, 7, 8, 30), longGapCourses, [], [], DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(morningCtx.state.kind === 'in_class' && morningCtx.state.isBuildingChange).toBe(false);
    const afternoonCtx = resolveHomeContext(new Date(2026, 8, 7, 13, 0), longGapCourses, [finishedExam], [], DEFAULT_PERIOD_SLOTS, BASE_SETTINGS);
    expect(afternoonCtx.nextExam).toBeNull();

    // Snowfall (WMO 73) must never trigger rain greetings
    for (let offset = 0; offset < 10; offset++) {
      const gAm = buildDynamicGreeting(new Date(2026, 11, 5, 10, 0), '', { weatherCode: 73, temperatureC: -2 }, 1, offset);
      const gPm = buildDynamicGreeting(new Date(2026, 11, 5, 20, 0), '', { weatherCode: 73, temperatureC: -2 }, 0, offset);
      expect(gAm).not.toContain('雨');
      expect(gPm).not.toContain('雨');
    }
  });
});
