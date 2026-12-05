import type { AppSettings, Course, PeriodSlot, TempScheduleEntry, TodoItem } from './types';
import {
  addDaysISO,
  formatDateISO,
  formatHM,
  getDaySessions,
  parseLocalIsoToDate,
  type ResolvedClassSession,
} from './calendarEngine';

export type TimelineRange = 'today' | '3days' | 'week';
export type TimelineFilter = 'all' | 'course' | 'todo';

export type TimelineEntry =
  | {
      kind: 'course';
      id: string;
      dateIso: string;
      sortMs: number;
      timeLabel: string;
      session: ResolvedClassSession;
    }
  | {
      kind: 'todo';
      id: string;
      dateIso: string;
      sortMs: number;
      timeLabel: string;
      isOverdue: boolean;
      todo: TodoItem;
    };

export interface TimelineDayGroup {
  dateIso: string;
  dayTitle: string;
  weekdayLabel: string;
  isToday: boolean;
  entries: TimelineEntry[];
}

export interface BuiltHomeTimeline {
  groups: TimelineDayGroup[];
  unscheduledTodos: TodoItem[];
  totalCourses: number;
  totalTimedTodos: number;
}

const CN_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 } as const;

function getTodoScheduleIso(todo: TodoItem): string | null {
  return todo.dueAt || todo.reminderAt || null;
}

export function buildHomeTimeline(
  now: Date,
  range: TimelineRange,
  filter: TimelineFilter,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  todos: TodoItem[],
  periodSlots: PeriodSlot[],
  settings: AppSettings
): BuiltHomeTimeline {
  const todayIso = formatDateISO(now);
  const days = range === 'today' ? 1 : range === '3days' ? 3 : 7;
  const rangeDates: string[] = [];
  for (let d = 0; d < days; d++) {
    rangeDates.push(addDaysISO(todayIso, d));
  }
  const rangeDateSet = new Set(rangeDates);

  const dayEntriesMap = new Map<string, TimelineEntry[]>();
  for (const iso of rangeDates) {
    dayEntriesMap.set(iso, []);
  }

  let totalCourses = 0;
  let totalTimedTodos = 0;

  // 1. Add course sessions into each day bucket
  if (filter === 'all' || filter === 'course') {
    for (const iso of rangeDates) {
      const sessions = getDaySessions(iso, courses, tempEntries, periodSlots, settings);
      const bucket = dayEntriesMap.get(iso)!;
      for (const s of sessions) {
        if (!s.isCancelled) totalCourses++;
        bucket.push({
          kind: 'course',
          id: `course:${s.sessionId}`,
          dateIso: iso,
          sortMs: s.startAt.getTime(),
          timeLabel: formatHM(s.startAt),
          session: s,
        });
      }
    }
  }

  // 2. Partition timed vs unscheduled To-Dos
  const unscheduledTodos: TodoItem[] = [];
  if (filter === 'all' || filter === 'todo') {
    for (const todo of todos) {
      const schedIso = getTodoScheduleIso(todo);
      const schedDate = parseLocalIsoToDate(schedIso, 18);

      if (!schedDate) {
        if (!todo.isCompleted) {
          unscheduledTodos.push(todo);
        }
        continue;
      }

      const todoDateIso = formatDateISO(schedDate);
      const isBeforeToday = todoDateIso < todayIso;

      // Completed todos from past days stay archived in dedicated To-Do view
      if (todo.isCompleted && todoDateIso !== todayIso) {
        continue;
      }

      if (isBeforeToday && !todo.isCompleted) {
        // Surface overdue pending tasks at the top of Today so nothing slips through the cracks
        const bucket = dayEntriesMap.get(todayIso)!;
        totalTimedTodos++;
        bucket.push({
          kind: 'todo',
          id: `todo:${todo.id}`,
          dateIso: todayIso,
          sortMs: schedDate.getTime(),
          timeLabel: '逾期',
          isOverdue: true,
          todo,
        });
        continue;
      }

      if (rangeDateSet.has(todoDateIso)) {
        const bucket = dayEntriesMap.get(todoDateIso)!;
        if (!todo.isCompleted) totalTimedTodos++;
        bucket.push({
          kind: 'todo',
          id: `todo:${todo.id}`,
          dateIso: todoDateIso,
          sortMs: schedDate.getTime(),
          timeLabel: formatHM(schedDate),
          isOverdue: !todo.isCompleted && schedDate.getTime() < now.getTime(),
          todo,
        });
      }
    }
  }

  // 3. Sort each day strictly chronologically (courses before same-minute todos for readability)
  const groups: TimelineDayGroup[] = [];
  rangeDates.forEach((iso, idx) => {
    const entries = dayEntriesMap.get(iso)!;
    entries.sort((a, b) => {
      // Pin overdue-from-previous-day items at the very top of Today
      const aPastDay = a.kind === 'todo' && a.timeLabel === '逾期' ? 0 : 1;
      const bPastDay = b.kind === 'todo' && b.timeLabel === '逾期' ? 0 : 1;
      if (aPastDay !== bPastDay) return aPastDay - bPastDay;

      if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs;
      if (a.kind !== b.kind) return a.kind === 'course' ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

    if (entries.length === 0 && idx > 0) return;

    const [y, m, d] = iso.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const prefix = idx === 0 ? '今天' : idx === 1 ? '明天' : idx === 2 ? '后天' : `${m}月${d}日`;
    const dayTitle = idx <= 2 ? `${prefix} · ${m}月${d}日` : prefix;

    groups.push({
      dateIso: iso,
      dayTitle,
      weekdayLabel: CN_WEEKDAYS[dateObj.getDay()],
      isToday: idx === 0,
      entries,
    });
  });

  unscheduledTodos.sort((a, b) => {
    if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    groups,
    unscheduledTodos,
    totalCourses,
    totalTimedTodos,
  };
}
