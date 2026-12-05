import type { AppSettings, Course, PeriodSlot, TempScheduleEntry, TodoItem } from './types';
import {
  addDaysISO,
  formatDateISO,
  formatHM,
  getCurrentAndNextSession,
  getDaySessions,
  getWeekNumber,
  parseDateISO,
  parseLocalIsoToDate,
  resolvePeriodTimeBounds,
  type ResolvedClassSession,
} from './calendarEngine';
import { isDifferentBuilding } from './smartReminderEngine';

const CN_SHORT_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 } as const;

export interface SemesterProgressInfo {
  weekNum: number;
  totalWeeks: number;
  percent: number;
  remainingWeeks: number;
  isHoliday: boolean;
}

export interface UpcomingExamInfo {
  id: string;
  title: string;
  date: string;
  daysLeft: number;
  location: string;
  startPeriod: number;
  endPeriod: number;
}

export interface RhythmDayStat {
  dateIso: string;
  shortDay: string;
  dateLabel: string;
  isToday: boolean;
  classCount: number;
  dueTodoCount: number;
  hasExam: boolean;
}

export interface NextSchoolDayPreview {
  dateIso: string;
  dayPrefix: string; // 明天 / 后天 / 大后天 / 周一
  shortDay: string;
  classCount: number;
  firstSession: ResolvedClassSession;
  suggestedLeaveTime: string;
}

export type HomeContextState =
  | {
      kind: 'empty_onboarding';
      reason: 'no_courses' | 'holiday';
      pendingTodoCount: number;
    }
  | {
      kind: 'in_class';
      session: ResolvedClassSession;
      remainingMinutes: number;
      elapsedPercent: number;
      nextToday: ResolvedClassSession | null;
      isBuildingChange: boolean;
      breakMinutes: number | null;
      relatedTodos: TodoItem[];
    }
  | {
      kind: 'before_class';
      session: ResolvedClassSession;
      minutesUntil: number;
      countdownProgressPct: number;
      suggestedLeaveTime: string;
      shouldLeaveNow: boolean;
      quickTodos: TodoItem[];
    }
  | {
      kind: 'free_block';
      freeMinutes: number;
      freeHoursLabel: string;
      freeUnit: '小时' | '分钟';
      untilLabel: string;
      nextToday: ResolvedClassSession | null;
      focusTodos: TodoItem[];
    }
  | {
      kind: 'evening_recap';
      attendedClassesCount: number;
      completedTodayCount: number;
      remainingTodayCount: number;
      remainingTodayTodos: TodoItem[];
      completionPercent: number;
    }
  | {
      kind: 'free_day';
      dayLabel: string;
      weekTotalClasses: number;
      weeklyDueTodos: TodoItem[];
    };

export interface HomeContextModel {
  state: HomeContextState;
  semesterProgress: SemesterProgressInfo;
  nextExam: UpcomingExamInfo | null;
  weekRhythm: RhythmDayStat[];
  nextSchoolDay: NextSchoolDayPreview | null;
  tomorrowHasClasses: boolean;
}

function stripParens(s: string): string {
  return (s || '').replace(/[（(].*?[）)]/g, '').trim().toLowerCase();
}

function matchesCourseTag(courseTag: string, sessionTitle: string): boolean {
  const tag = stripParens(courseTag);
  const title = stripParens(sessionTitle);
  if (!tag || !title) return false;
  return tag === title || tag.includes(title) || title.includes(tag);
}

function formatDayPrefix(targetIso: string, todayIso: string): { prefix: string; shortDay: string; diffDays: number } {
  const target = parseDateISO(targetIso);
  const today = parseDateISO(todayIso);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const shortDay = CN_SHORT_DAYS[target.getDay()];
  if (diffDays <= 0) return { prefix: '今天', shortDay, diffDays: 0 };
  if (diffDays === 1) return { prefix: '明天', shortDay, diffDays: 1 };
  if (diffDays === 2) return { prefix: '后天', shortDay, diffDays: 2 };
  if (diffDays === 3) return { prefix: '大后天', shortDay, diffDays: 3 };
  return { prefix: shortDay, shortDay, diffDays };
}

function computeLeaveTime(session: ResolvedClassSession, isFirstOfDay: boolean, settings: AppSettings): { leadMins: number; label: string } {
  const leadMins =
    session.reminderOverrideMinutes !== null &&
    session.reminderOverrideMinutes !== undefined &&
    session.reminderOverrideMinutes >= 0
      ? session.reminderOverrideMinutes
      : isFirstOfDay
        ? Math.max(5, settings.firstClassLeadMinutes)
        : Math.max(1, settings.normalClassLeadMinutes);
  const leaveAt = new Date(session.startAt.getTime() - leadMins * 60000);
  return { leadMins, label: formatHM(leaveAt) };
}

function sortTodosByUrgency(todos: TodoItem[], nowMs: number): TodoItem[] {
  return [...todos].sort((a, b) => {
    const aDueDt = parseLocalIsoToDate(a.dueAt, 18);
    const bDueDt = parseLocalIsoToDate(b.dueAt, 18);
    const aOverdue = aDueDt && aDueDt.getTime() < nowMs ? 0 : 1;
    const bOverdue = bDueDt && bDueDt.getTime() < nowMs ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;
    if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    }
    const aDue = a.dueAt || '9999';
    const bDue = b.dueAt || '9999';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function formatFreeHours(minutes: number): string {
  const hrs = minutes / 60;
  if (hrs < 1) return `${Math.max(15, Math.round(minutes))}`;
  const roundedHalf = Math.round(hrs * 2) / 2;
  return Number.isInteger(roundedHalf) ? String(roundedHalf) : roundedHalf.toFixed(1);
}

/**
 * Pure state-machine resolver for the homepage Context Stage.
 * Uses only existing local schedule, To-Do, and semester settings data.
 */
export function resolveHomeContext(
  now: Date,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  todos: TodoItem[],
  periodSlots: PeriodSlot[],
  settings: AppSettings
): HomeContextModel {
  const todayIso = formatDateISO(now);
  const nowMs = now.getTime();
  const weekNum = getWeekNumber(todayIso, settings);
  const totalWeeks = Math.max(1, settings.totalWeeks || 20);
  const isHoliday = weekNum < 1 || weekNum > totalWeeks;
  const clampedWeek = Math.max(0, Math.min(totalWeeks, weekNum));
  const semesterProgress: SemesterProgressInfo = {
    weekNum,
    totalWeeks,
    percent: isHoliday ? (weekNum > totalWeeks ? 100 : 0) : Math.round((clampedWeek / totalWeeks) * 100),
    remainingWeeks: isHoliday ? 0 : Math.max(0, totalWeeks - weekNum),
    isHoliday,
  };

  // Next upcoming exam from temp schedule entries (exclude today's already-finished exams)
  const nextExamEntry = tempEntries
    .filter((t) => {
      if (t.entryType !== 'exam' || t.date < todayIso) return false;
      if (t.date > todayIso) return true;
      const { endAt } = resolvePeriodTimeBounds(t.date, t.startPeriod, t.endPeriod, periodSlots);
      return endAt.getTime() > nowMs;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.startPeriod - b.startPeriod)[0];

  const nextExam: UpcomingExamInfo | null = nextExamEntry
    ? {
        id: nextExamEntry.id,
        title: nextExamEntry.title,
        date: nextExamEntry.date,
        daysLeft: Math.max(0, Math.round((parseDateISO(nextExamEntry.date).getTime() - parseDateISO(todayIso).getTime()) / 86400000)),
        location: nextExamEntry.location,
        startPeriod: nextExamEntry.startPeriod,
        endPeriod: nextExamEntry.endPeriod,
      }
    : null;

  const incompleteTodos = todos.filter((t) => !t.isCompleted);
  const completedTodayCount = todos.filter((t) => {
    if (!t.isCompleted || !t.completedAt) return false;
    const d = new Date(t.completedAt);
    return !Number.isNaN(d.getTime()) && formatDateISO(d) === todayIso;
  }).length;

  const remainingTodayTodos = sortTodosByUrgency(
    incompleteTodos.filter((t) => Boolean(t.dueAt && t.dueAt.slice(0, 10) <= todayIso)),
    nowMs
  );

  const unscheduledTodos = sortTodosByUrgency(
    incompleteTodos.filter((t) => !t.dueAt && !t.reminderAt),
    nowMs
  );

  const weekEndIso = addDaysISO(todayIso, 6);
  const weeklyUpcomingTodos = sortTodosByUrgency(
    incompleteTodos.filter((t) => Boolean(t.dueAt && t.dueAt.slice(0, 10) <= weekEndIso)),
    nowMs
  );

  // Build 7-day rhythm strip + next school day preview
  const weekRhythm: RhythmDayStat[] = [];
  let nextSchoolDay: NextSchoolDayPreview | null = null;
  let tomorrowHasClasses = false;
  let todaySessions: ResolvedClassSession[] = [];

  for (let d = 0; d < 7; d++) {
    const iso = addDaysISO(todayIso, d);
    const dt = parseDateISO(iso);
    const activeSessions = getDaySessions(iso, courses, tempEntries, periodSlots, settings).filter((s) => !s.isCancelled);
    if (d === 0) todaySessions = activeSessions;
    if (d === 1) tomorrowHasClasses = activeSessions.length > 0;

    if (d > 0 && !nextSchoolDay && activeSessions.length > 0) {
      const firstSession = activeSessions[0];
      const { prefix, shortDay } = formatDayPrefix(iso, todayIso);
      const { label } = computeLeaveTime(firstSession, true, settings);
      nextSchoolDay = {
        dateIso: iso,
        dayPrefix: prefix,
        shortDay,
        classCount: activeSessions.length,
        firstSession,
        suggestedLeaveTime: label,
      };
    }

    const dueCount = incompleteTodos.filter((t) => t.dueAt && t.dueAt.slice(0, 10) === iso).length;
    const hasExam = activeSessions.some((s) => s.isTemporary && s.tempType === 'exam');

    weekRhythm.push({
      dateIso: iso,
      shortDay: CN_SHORT_DAYS[dt.getDay()],
      dateLabel: `${dt.getMonth() + 1}/${dt.getDate()}`,
      isToday: d === 0,
      classCount: activeSessions.length,
      dueTodoCount: dueCount,
      hasExam,
    });
  }

  const { current, next, remainingTodayCount } = getCurrentAndNextSession(
    now,
    courses,
    tempEntries,
    periodSlots,
    settings
  );

  const shared = {
    semesterProgress,
    nextExam,
    weekRhythm,
    nextSchoolDay,
    tomorrowHasClasses,
  };

  // Priority 0 / State 6: Empty timetable or holiday with no upcoming sessions
  if ((courses.length === 0 && tempEntries.length === 0) || (isHoliday && !current && !next)) {
    return {
      ...shared,
      state: {
        kind: 'empty_onboarding',
        reason: courses.length === 0 && tempEntries.length === 0 ? 'no_courses' : 'holiday',
        pendingTodoCount: incompleteTodos.length,
      },
    };
  }

  // Priority 1: Currently in class
  if (current) {
    const totalMs = Math.max(60000, current.endAt.getTime() - current.startAt.getTime());
    const elapsedMs = Math.max(0, nowMs - current.startAt.getTime());
    const remainingMinutes = Math.max(1, Math.ceil((current.endAt.getTime() - nowMs) / 60000));
    const elapsedPercent = Math.min(100, Math.max(3, Math.round((elapsedMs / totalMs) * 100)));
    const nextToday = todaySessions.find((s) => s.sessionId !== current.sessionId && s.startAt >= current.endAt) ?? null;
    const breakMinutes = nextToday ? Math.max(0, Math.round((nextToday.startAt.getTime() - current.endAt.getTime()) / 60000)) : null;
    const isBuildingChange =
      nextToday && breakMinutes !== null && breakMinutes <= 35
        ? isDifferentBuilding(current.location, nextToday.location)
        : false;
    const relatedTodos = sortTodosByUrgency(
      incompleteTodos.filter((t) => matchesCourseTag(t.courseTag, current.title)),
      nowMs
    ).slice(0, 3);

    return {
      ...shared,
      state: {
        kind: 'in_class',
        session: current,
        remainingMinutes,
        elapsedPercent,
        nextToday,
        isBuildingChange,
        breakMinutes,
        relatedTodos,
      },
    };
  }

  // Priority 2: Class starting soon (<= 90 min today)
  if (next && next.date === todayIso) {
    const minutesUntil = Math.max(1, Math.ceil((next.startAt.getTime() - nowMs) / 60000));
    if (minutesUntil <= 90) {
      const isFirstOfDay = todaySessions[0]?.sessionId === next.sessionId;
      const { leadMins, label } = computeLeaveTime(next, isFirstOfDay, settings);
      // Prioritize todos tied to the upcoming class, then today's due todos, then unscheduled quick tasks
      const nextClassRelated = sortTodosByUrgency(
        incompleteTodos.filter((t) => matchesCourseTag(t.courseTag, next.title)),
        nowMs
      );
      const seenIds = new Set<string>();
      const quickPool: TodoItem[] = [];
      for (const list of [nextClassRelated, remainingTodayTodos, unscheduledTodos]) {
        for (const item of list) {
          if (seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          quickPool.push(item);
        }
      }
      return {
        ...shared,
        state: {
          kind: 'before_class',
          session: next,
          minutesUntil,
          countdownProgressPct: Math.min(100, Math.max(5, Math.round(((90 - minutesUntil) / 90) * 100))),
          suggestedLeaveTime: label,
          shouldLeaveNow: minutesUntil <= leadMins,
          quickTodos: quickPool.slice(0, 3),
        },
      };
    }
  }

  // Priority 3: Evening recap on zero-class day if >= 19:00 with todo activity
  const isLateEvening = now.getHours() >= 19;
  if (todaySessions.length === 0 && isLateEvening && (completedTodayCount > 0 || remainingTodayTodos.length > 0)) {
    const totalTrackable = completedTodayCount + remainingTodayTodos.length;
    const completionPercent =
      totalTrackable > 0
        ? Math.min(100, Math.round((completedTodayCount / totalTrackable) * 100))
        : 100;
    return {
      ...shared,
      state: {
        kind: 'evening_recap',
        attendedClassesCount: 0,
        completedTodayCount,
        remainingTodayCount: remainingTodayTodos.length,
        remainingTodayTodos: remainingTodayTodos.slice(0, 3),
        completionPercent,
      },
    };
  }

  // Priority 3b: Zero-class day / Weekend
  if (todaySessions.length === 0) {
    const weekTotalClasses = weekRhythm.reduce((acc, d) => acc + d.classCount, 0);
    const dow = now.getDay();
    const dayLabel = dow === 0 || dow === 6 ? `${CN_SHORT_DAYS[dow]} · 周末自由日` : `${CN_SHORT_DAYS[dow]} · 今日无课`;
    return {
      ...shared,
      state: {
        kind: 'free_day',
        dayLabel,
        weekTotalClasses,
        weeklyDueTodos: (weeklyUpcomingTodos.length > 0 ? weeklyUpcomingTodos : unscheduledTodos).slice(0, 3),
      },
    };
  }

  // Priority 4: Evening recap (all today's classes finished & >= 17:30)
  const isEvening = now.getHours() > 17 || (now.getHours() === 17 && now.getMinutes() >= 30);
  if (remainingTodayCount === 0 && isEvening) {
    const attendedClassesCount = todaySessions.length;
    const totalTrackable = attendedClassesCount + completedTodayCount + remainingTodayTodos.length;
    const completionPercent =
      totalTrackable > 0
        ? Math.min(100, Math.round(((attendedClassesCount + completedTodayCount) / totalTrackable) * 100))
        : 100;

    return {
      ...shared,
      state: {
        kind: 'evening_recap',
        attendedClassesCount,
        completedTodayCount,
        remainingTodayCount: remainingTodayTodos.length,
        remainingTodayTodos: remainingTodayTodos.slice(0, 3),
        completionPercent,
      },
    };
  }

  // Priority 5: Large daytime free block (> 90 min until next class, or finished early before 17:30)
  const nextToday = next && next.date === todayIso ? next : null;
  const eveningAnchor = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 22, 0, 0, 0);
  const freeMinutes = nextToday
    ? Math.max(91, Math.round((nextToday.startAt.getTime() - nowMs) / 60000))
    : Math.max(60, Math.round((eveningAnchor.getTime() - nowMs) / 60000));

  const focusPool =
    remainingTodayTodos.length > 0
      ? remainingTodayTodos
      : unscheduledTodos.length > 0
        ? unscheduledTodos
        : sortTodosByUrgency(incompleteTodos, nowMs);

  return {
    ...shared,
    state: {
      kind: 'free_block',
      freeMinutes,
      freeHoursLabel: formatFreeHours(freeMinutes),
      freeUnit: freeMinutes >= 60 ? '小时' : '分钟',
      untilLabel: nextToday
        ? `距下节 ${formatHM(nextToday.startAt)} ${nextToday.title}`
        : '今日课程已结束 · 自由支配时间',
      nextToday,
      focusTodos: focusPool.slice(0, 3),
    },
  };
}
