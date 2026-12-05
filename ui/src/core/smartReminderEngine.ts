import type { AppSettings, Course, PeriodSlot, ReminderEvent, TempScheduleEntry, TodoItem } from './types';
import { addDaysISO, formatDateISO, formatHM, getDaySessions, parseLocalIsoToDate, type ResolvedClassSession } from './calendarEngine';

function parseFlexDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$/.test(trimmed)) {
    const d = parseLocalIsoToDate(trimmed);
    return !d || Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Determines overdue follow-up reminder interval from urgency:
 * - Already past dueAt OR high priority -> 5 minutes
 * - Medium priority -> 10 minutes
 * - Low priority -> 15 minutes
 */
export function resolveOverdueIntervalMinutes(
  todo: Pick<TodoItem, 'priority' | 'dueAt'>,
  atTime: Date
): 5 | 10 | 15 {
  const due = parseFlexDate(todo.dueAt);
  if (due && atTime.getTime() >= due.getTime()) {
    return 5;
  }
  if (todo.priority === 'high') return 5;
  if (todo.priority === 'medium') return 10;
  return 15;
}

function applyTodoAvoidanceAndQuiet(
  initialFireAt: Date,
  now: Date,
  due: Date | null,
  allowPastDueShift: boolean,
  shouldCheckAvoid: boolean,
  shouldCheckQuiet: boolean,
  getActiveSessions: (dateIso: string) => ResolvedClassSession[],
  settings: AppSettings,
  initialReason: string,
  initialSmart: boolean
): { fireAt: Date; reason: string; isSmart: boolean } {
  let fireAt = initialFireAt;
  let reason = initialReason;
  let isSmart = initialSmart;

  // Multi-pass convergence so quiet-hour shifts never land inside morning classes (and vice-versa)
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;

    if (shouldCheckAvoid) {
      const dayClasses = getActiveSessions(formatDateISO(fireAt));
      const conflict = dayClasses.find((s) => fireAt >= s.startAt && fireAt < s.endAt);
      if (conflict) {
        const after = new Date(conflict.endAt.getTime() + 2 * 60000);
        if (allowPastDueShift || !due || after <= due) {
          fireAt = after;
          isSmart = true;
          reason = `智能避开《${conflict.title}》上课中 · 调至下课后`;
          changed = true;
        } else {
          const before = new Date(conflict.startAt.getTime() - 10 * 60000);
          // Only pull before class if that slot has not already passed relative to now
          if (before.getTime() >= now.getTime() - 60000 && before.getTime() !== fireAt.getTime()) {
            fireAt = before;
            isSmart = true;
            reason = `智能避开《${conflict.title}》上课中 · 提前至课前`;
            changed = true;
          }
        }
      }
    }

    if (shouldCheckQuiet && isInQuietHours(fireAt, settings.quietStart, settings.quietEnd)) {
      const shifted = nextQuietEnd(fireAt, settings.quietEnd);
      if (allowPastDueShift || !due || shifted <= due) {
        fireAt = shifted;
        isSmart = true;
        reason = `免打扰时段 · 延后至 ${settings.quietEnd}`;
        changed = true;
      }
    }

    if (!changed) break;
  }

  return { fireAt, reason, isSmart };
}

export function extractBuilding(loc: string): string {
  const cleaned = (loc || '')
    .trim()
    .replace(/^[@＠\s]+/, '')
    .replace(/^(?:教室|地点|课室)[:：\s]*/, '')
    .replace(/\s+/g, '');
  if (!cleaned) return '';

  // Handle patterns like "教2-305" / "教二305" explicitly so building index is preserved
  const indexedTeaching = cleaned.match(/^(教[一二三四五六七八九十\d])(?=[-_\d]|$)/);
  if (indexedTeaching) return indexedTeaching[1];

  // Match full building name up to the last building suffix before room number/letter
  const explicit = cleaned.match(
    /^([\u4e00-\u9fa5A-Za-z0-9]*(?:公共教学楼|教学楼|实验中心|实验楼|综合楼|行政楼|信息楼|外语楼|主楼|副楼|学院楼|体育馆|大礼堂|报告厅|图书馆|工程实训机房|实训中心|中心|楼|教|馆|院|厅|场)(?:[一二三四五六七八九十]+)?)(?=[A-Za-z]?\d|[-_]|$)/
  );
  if (explicit) return explicit[1];

  // Alphanumeric wing/room code like "A305" / "B201"
  const alphaPrefix = cleaned.match(/^([A-Za-z]+)\d+/);
  if (alphaPrefix) return alphaPrefix[1];

  const fallback = cleaned.match(/^([\u4e00-\u9fa5A-Za-z]+)/);
  return fallback ? fallback[1] : '';
}

export function isDifferentBuilding(a: string, b: string): boolean {
  const ba = extractBuilding(a);
  const bb = extractBuilding(b);
  return Boolean(ba && bb && ba.toLowerCase() !== bb.toLowerCase());
}

function parseMinutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function isInQuietHours(d: Date, startStr: string, endStr: string): boolean {
  const t = d.getHours() * 60 + d.getMinutes();
  const s = parseMinutesOfDay(startStr);
  const e = parseMinutesOfDay(endStr);
  if (s === e) return false;
  return s < e ? (t >= s && t < e) : (t >= s || t < e);
}

function nextQuietEnd(d: Date, endStr: string): Date {
  const [h, m] = endStr.split(':').map(Number);
  const cand = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 7, m || 0, 0, 0);
  if (cand <= d) cand.setDate(cand.getDate() + 1);
  return cand;
}

export function computeUpcomingReminders(
  now: Date,
  horizonHours: number,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  todos: TodoItem[],
  slots: PeriodSlot[],
  settings: AppSettings
): ReminderEvent[] {
  const endWindow = new Date(now.getTime() + horizonHours * 3600000);
  const results: ReminderEvent[] = [];
  const sessionsByDate = new Map<string, ResolvedClassSession[]>();
  const todayIso = formatDateISO(now);
  const totalDays = Math.ceil(horizonHours / 24) + 2;

  const getActiveSessions = (dateIso: string): ResolvedClassSession[] => {
    const cached = sessionsByDate.get(dateIso);
    if (cached) return cached;
    const loaded = getDaySessions(dateIso, courses, tempEntries, slots, settings).filter((s) => !s.isCancelled);
    sessionsByDate.set(dateIso, loaded);
    return loaded;
  };

  for (let d = -1; d <= totalDays; d++) {
    const dateIso = addDaysISO(todayIso, d);
    const daySessions = getActiveSessions(dateIso);

    daySessions.forEach((session, i) => {
      if (session.reminderOverrideMinutes === -1) return;

      let lead = settings.normalClassLeadMinutes;
      let isManual = false;
      let isSmart = false;
      let reason = `课前提前 ${lead} 分钟`;

      if (session.reminderOverrideMinutes !== null && session.reminderOverrideMinutes !== undefined) {
        lead = Math.max(0, session.reminderOverrideMinutes);
        isManual = true;
        reason = `自定义提醒 · 提前 ${lead} 分钟`;
      } else if (settings.smartReminderEnabled) {
        if (i === 0) {
          lead = Math.max(5, settings.firstClassLeadMinutes);
          isSmart = true;
          reason = `今日首节课 · 智能提前 ${lead} 分钟`;
        } else {
          const prev = daySessions[i - 1];
          const gap = (session.startAt.getTime() - prev.endAt.getTime()) / 60000;
          if (gap >= 0 && gap <= 35 && isDifferentBuilding(prev.location, session.location)) {
            lead = settings.normalClassLeadMinutes + settings.buildingChangeExtraMinutes;
            isSmart = true;
            reason = `跨教学楼换教室 · 智能提前 ${lead} 分钟`;
          }
        }
        if (session.isTemporary && session.tempType === 'exam') {
          const hasBuildingNote = reason.includes('跨教学楼');
          lead = Math.max(lead, 30);
          isSmart = true;
          reason = hasBuildingNote
            ? `考试重要提醒（需跨教学楼）· 智能提前 ${lead} 分钟`
            : `考试重要提醒 · 智能提前 ${lead} 分钟`;
        }
      }

      const fireAt = new Date(session.startAt.getTime() - lead * 60000);
      if (fireAt.getTime() >= now.getTime() - 120000 && fireAt <= endWindow) {
        const prefix = session.isTemporary ? `[${session.badgeText}] ` : '';
        results.push({
          key: `cls:${session.sessionId}:${fireAt.getTime()}`,
          targetType: session.isTemporary ? 'tempSchedule' : 'course',
          targetId: session.sourceId,
          title: `${prefix}${session.title}`,
          subtitle: `第${session.startPeriod}-${session.endPeriod}节 · ${formatHM(session.startAt)} 上课${session.location ? ` · ${session.location}` : ''}`,
          location: session.location,
          fireAt,
          eventStartAt: session.startAt,
          isSmartAdjusted: isSmart,
          smartReason: reason,
          isManualOverride: isManual,
          iconKind: session.isTemporary ? (session.tempType === 'exam' ? 'exam' : 'tempSchedule') : 'course',
        });
      }
    });
  }

  for (const todo of todos) {
    if (todo.isCompleted) continue;

    let baseFire: Date | null = null;
    let isManual = false;
    let isSmart = false;
    let reason = '';
    let hasActiveSnooze = false;

    if (todo.snoozeUntil) {
      const sn = parseFlexDate(todo.snoozeUntil);
      if (sn && sn.getTime() > now.getTime() - 120000) {
        baseFire = sn;
        reason = '稍后提醒';
        hasActiveSnooze = true;
      }
    }

    if (!hasActiveSnooze) {
      if (todo.reminderAt) {
        baseFire = parseFlexDate(todo.reminderAt);
        isManual = !todo.useSmartReminder;
        reason = isManual ? '自定义提醒时间' : '智能待办提醒';
      } else if (todo.dueAt && todo.useSmartReminder && settings.smartReminderEnabled) {
        const due = parseFlexDate(todo.dueAt);
        if (due) {
          const mins = todo.priority === 'high' ? 60 : todo.priority === 'medium' ? 30 : 15;
          baseFire = new Date(due.getTime() - mins * 60000);
          isSmart = true;
          reason = `按优先级智能提前 ${mins} 分钟`;
        }
      }
    }

    if (!baseFire || Number.isNaN(baseFire.getTime())) continue;

    const shouldCheckAvoid =
      !isManual &&
      todo.useSmartReminder &&
      todo.avoidClassConflict &&
      settings.smartReminderEnabled &&
      settings.todoAvoidClassEnabled &&
      !hasActiveSnooze;
    const shouldCheckQuiet =
      !isManual && todo.useSmartReminder && settings.quietHoursEnabled && !hasActiveSnooze;

    const due = parseFlexDate(todo.dueAt);

    const primaryResolved = applyTodoAvoidanceAndQuiet(
      baseFire,
      now,
      due,
      false,
      shouldCheckAvoid,
      shouldCheckQuiet,
      getActiveSessions,
      settings,
      reason,
      isSmart
    );
    const fireAt = primaryResolved.fireAt;

    if (fireAt.getTime() >= now.getTime() - 120000 && fireAt <= endWindow) {
      results.push({
        key: `todo:${todo.id}:${fireAt.getTime()}`,
        targetType: 'todo',
        targetId: todo.id,
        title: todo.title,
        subtitle: todo.courseTag ? `${todo.courseTag} · 待办提醒` : '待办事项提醒',
        location: '',
        fireAt,
        eventStartAt: due ?? fireAt,
        isSmartAdjusted: primaryResolved.isSmart,
        smartReason: primaryResolved.reason,
        isManualOverride: isManual,
        iconKind: 'todo',
        isOverdueFollowUp: false,
        followUpIndex: 0,
      });
    }

    // Generate urgency-based follow-up reminders (5 / 10 / 15 min) while todo remains incomplete
    const autoFollowEnabled = settings.overdueAutoRemindEnabled !== false;
    const maxRepeats = Math.max(0, Math.min(20, Math.round(settings.overdueMaxRepeats ?? 6)));
    if (autoFollowEnabled && maxRepeats > 0) {
      const alreadyCount = Math.max(0, todo.overdueRemindCount ?? 0);
      const followAvoid = todo.avoidClassConflict && settings.smartReminderEnabled && settings.todoAvoidClassEnabled;
      const followQuiet = settings.quietHoursEnabled;

      let cursor = fireAt;
      let startIndex = alreadyCount + 1;

      if (!hasActiveSnooze) {
        const lastOverdue = parseFlexDate(todo.lastOverdueRemindedAt);
        const initialFired = parseFlexDate(todo.initialRemindedAt);
        if (lastOverdue && lastOverdue.getTime() > fireAt.getTime()) {
          cursor = lastOverdue;
        } else if (initialFired && initialFired.getTime() >= fireAt.getTime() - 120000) {
          cursor = initialFired;
        }
      }

      // Catch-up alignment after PC sleep/offline: if overdue follow-ups fell behind now (within 7 days),
      // fast-forward cursor so remaining repeats still notify promptly after wake instead of staying silent.
      if (!hasActiveSnooze && startIndex <= maxRepeats) {
        const firstInterval = resolveOverdueIntervalMinutes(todo, cursor);
        const firstRawMs = cursor.getTime() + firstInterval * 60000;
        const staleAgeMs = now.getTime() - cursor.getTime();
        if (firstRawMs < now.getTime() - 120000 && staleAgeMs <= 7 * 86400000) {
          cursor = new Date(now.getTime() - firstInterval * 60000 + 60000);
        }
      }

      for (let idx = startIndex; idx <= maxRepeats; idx++) {
        const interval = resolveOverdueIntervalMinutes(todo, cursor);
        const rawCand = new Date(cursor.getTime() + interval * 60000);
        const resolved = applyTodoAvoidanceAndQuiet(
          rawCand,
          now,
          due,
          true,
          followAvoid,
          followQuiet,
          getActiveSessions,
          settings,
          `按紧急度每 ${interval} 分钟自动追催`,
          false
        );
        const cand = resolved.fireAt;
        cursor = cand;

        if (cand > endWindow) break;
        if (cand.getTime() >= now.getTime() - 120000) {
          const isPastDue = !due || cand.getTime() >= due.getTime();
          const statusPrefix = isPastDue ? `逾期提醒 · 第 ${idx} 次` : `未完成跟进 · 第 ${idx} 次`;
          results.push({
            key: `todo:${todo.id}:overdue:${idx}:${cand.getTime()}`,
            targetType: 'todo',
            targetId: todo.id,
            title: todo.title,
            subtitle: `${statusPrefix}（每 ${interval} 分钟）${todo.courseTag ? ` · ${todo.courseTag}` : ''}`,
            location: '',
            fireAt: cand,
            eventStartAt: due ?? fireAt,
            isSmartAdjusted: resolved.isSmart,
            smartReason: resolved.reason,
            isManualOverride: false,
            iconKind: 'overdue',
            isOverdueFollowUp: true,
            followUpIndex: idx,
            intervalMinutes: interval,
          });
        }
      }
    }
  }

  return results.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}
