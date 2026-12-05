import type { AppSettings, Course, PeriodSlot, TempEntryType, TempScheduleEntry } from './types';
import { DEFAULT_PERIOD_SLOTS } from './types';

export interface ResolvedClassSession {
  sessionId: string;
  sourceId: string;
  isTemporary: boolean;
  isCancelled: boolean;
  tempType?: TempEntryType;
  title: string;
  teacher: string;
  location: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 1..7
  startPeriod: number;
  endPeriod: number;
  startAt: Date;
  endAt: Date;
  colorHex: string;
  reminderOverrideMinutes: number | null;
  badgeText: string;
  notes: string;
}

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function parseLocalIsoToDate(iso?: string | null, defaultHour = 0): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (localMatch) {
    return new Date(
      Number(localMatch[1]),
      Number(localMatch[2]) - 1,
      Number(localMatch[3]),
      Number(localMatch[4] ?? defaultHour),
      Number(localMatch[5] ?? 0),
      Number(localMatch[6] ?? 0),
      0
    );
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function addDaysISO(iso: string, delta: number): string {
  const dt = parseDateISO(iso);
  dt.setDate(dt.getDate() + delta);
  return formatDateISO(dt);
}

export function getIsoDayOfWeek(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1; // 1=Mon .. 7=Sun
}

export function getWeekNumber(dateIso: string, settings: AppSettings): number {
  const target = parseDateISO(dateIso);
  const start = parseDateISO(settings.semesterStartDate);
  const diffDays = Math.round((target.getTime() - start.getTime()) / 86400000);
  if (diffDays < 0) return Math.floor(diffDays / 7);
  return Math.floor(diffDays / 7) + 1;
}

export function getMondayOfWeek(weekNumber: number, settings: AppSettings): string {
  return addDaysISO(settings.semesterStartDate, (weekNumber - 1) * 7);
}

/**
 * Parses custom week expressions such as "1-8,10,12-16" or "1~8，10至16".
 */
export function parseCustomWeeks(raw: string): Set<number> {
  const out = new Set<number>();
  if (!raw || !raw.trim()) return out;
  const normalized = raw
    .replace(/[，、\s]+/g, ',')
    .replace(/[—–~至到]/g, '-')
    .replace(/第|周/g, '');
  for (const token of normalized.split(',')) {
    const t = token.trim();
    if (!t) continue;
    const range = t.match(/^(\d{1,2})-(\d{1,2})$/);
    if (range) {
      const a = Math.max(1, Number(range[1]));
      const b = Math.min(52, Number(range[2]));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let w = lo; w <= hi; w++) out.add(w);
      continue;
    }
    const single = Number(t);
    if (Number.isInteger(single) && single >= 1 && single <= 52) {
      out.add(single);
    }
  }
  return out;
}

export function courseOccursInWeek(course: Course, weekNum: number): boolean {
  if (weekNum < 1) return false;
  if (course.customWeeks && course.customWeeks.trim()) {
    const customSet = parseCustomWeeks(course.customWeeks);
    if (customSet.size > 0) {
      return customSet.has(weekNum);
    }
  }
  if (weekNum < course.weekStart || weekNum > course.weekEnd) return false;
  if (course.weekParity === 'odd') return weekNum % 2 === 1;
  if (course.weekParity === 'even') return weekNum % 2 === 0;
  return true;
}

export function resolvePeriodTimeBounds(
  dateIso: string,
  startPeriod: number,
  endPeriod: number,
  slots: PeriodSlot[]
): { startAt: Date; endAt: Date } {
  const ordered = slots.length > 0 ? slots : DEFAULT_PERIOD_SLOTS;
  const sSlot = ordered.find((s) => s.periodNumber === startPeriod) ?? ordered[0];
  const eSlot = ordered.find((s) => s.periodNumber === endPeriod) ?? ordered[ordered.length - 1];

  const [y, m, d] = dateIso.split('-').map(Number);
  const [sh, sm] = sSlot.startTime.split(':').map(Number);
  const [eh, em] = eSlot.endTime.split(':').map(Number);
  const startAt = new Date(y, m - 1, d, sh, sm, 0, 0);
  let endAt = new Date(y, m - 1, d, eh, em, 0, 0);
  if (endAt <= startAt) endAt = new Date(startAt.getTime() + 45 * 60000);
  return { startAt, endAt };
}

export function buildPeriodSelectOptions(
  slots: PeriodSlot[],
  boundary: 'start' | 'end'
): Array<{ value: string; label: string }> {
  const ordered = slots.length > 0 ? slots : DEFAULT_PERIOD_SLOTS;
  return ordered.map((slot) => ({
    value: String(slot.periodNumber),
    label: `第 ${slot.periodNumber} 节 (${boundary === 'start' ? slot.startTime : slot.endTime})`,
  }));
}

export function mapTimeToPeriods(hhmm: string, slots: PeriodSlot[]): { startPeriod: number; endPeriod: number } {
  const ordered = slots.length > 0 ? slots : DEFAULT_PERIOD_SLOTS;
  const [h, m] = hhmm.split(':').map(Number);
  const targetMins = (h || 14) * 60 + (m || 0);
  let best = ordered[0];
  let bestDist = Infinity;
  for (const s of ordered) {
    const [sh, sm] = s.startTime.split(':').map(Number);
    const dist = Math.abs(sh * 60 + sm - targetMins);
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  const sp = best.periodNumber;
  const ep = Math.min(ordered[ordered.length - 1].periodNumber, sp + 1);
  return { startPeriod: sp, endPeriod: ep };
}

export function tempTypeBadge(t: TempEntryType): string {
  switch (t) {
    case 'makeup': return '补课';
    case 'exam': return '考试';
    case 'reschedule': return '调课';
    case 'cancel': return '停课';
    default: return '临时';
  }
}

export function getDaySessions(
  dateIso: string,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  slots: PeriodSlot[],
  settings: AppSettings
): ResolvedClassSession[] {
  const weekNum = getWeekNumber(dateIso, settings);
  const dow = getIsoDayOfWeek(parseDateISO(dateIso));
  const dayTemps = tempEntries.filter((t) => t.date === dateIso);
  const cancelledIds = new Set(
    dayTemps.filter((t) => t.entryType === 'cancel' && t.relatedCourseId).map((t) => t.relatedCourseId!)
  );
  const rescheduledIds = new Set(
    dayTemps.filter((t) => t.entryType === 'reschedule' && t.relatedCourseId).map((t) => t.relatedCourseId!)
  );

  const list: ResolvedClassSession[] = [];

  for (const c of courses) {
    if (c.dayOfWeek !== dow || !courseOccursInWeek(c, weekNum)) continue;
    const isRescheduledAway = rescheduledIds.has(c.id);
    const isCancelled = cancelledIds.has(c.id) || isRescheduledAway;
    const { startAt, endAt } = resolvePeriodTimeBounds(dateIso, c.startPeriod, c.endPeriod, slots);
    list.push({
      sessionId: `course:${c.id}:${dateIso}`,
      sourceId: c.id,
      isTemporary: false,
      isCancelled,
      title: c.name,
      teacher: c.teacher,
      location: c.location,
      date: dateIso,
      dayOfWeek: dow,
      startPeriod: c.startPeriod,
      endPeriod: c.endPeriod,
      startAt,
      endAt,
      colorHex: c.colorHex || '#38BDF8',
      reminderOverrideMinutes: c.reminderOverrideMinutes,
      badgeText: isRescheduledAway
        ? '已调课'
        : isCancelled
          ? '已停课'
          : c.weekParity === 'odd'
            ? '单周'
            : c.weekParity === 'even'
              ? '双周'
              : '',
      notes: c.notes,
    });
  }

  for (const t of dayTemps) {
    if (t.entryType === 'cancel' && t.relatedCourseId) continue;
    const { startAt, endAt } = resolvePeriodTimeBounds(dateIso, t.startPeriod, t.endPeriod, slots);
    list.push({
      sessionId: `temp:${t.id}`,
      sourceId: t.id,
      isTemporary: true,
      isCancelled: t.entryType === 'cancel',
      tempType: t.entryType,
      title: t.title,
      teacher: t.teacher,
      location: t.location,
      date: dateIso,
      dayOfWeek: dow,
      startPeriod: t.startPeriod,
      endPeriod: t.endPeriod,
      startAt,
      endAt,
      colorHex: t.colorHex || '#A78BFA',
      reminderOverrideMinutes: t.reminderOverrideMinutes,
      badgeText: tempTypeBadge(t.entryType),
      notes: t.notes,
    });
  }

  return list.sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.startPeriod - b.startPeriod);
}

export function getWeekSessions(
  weekNumber: number,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  slots: PeriodSlot[],
  settings: AppSettings
): ResolvedClassSession[] {
  const monday = getMondayOfWeek(weekNumber, settings);
  const out: ResolvedClassSession[] = [];
  for (let i = 0; i < 7; i++) {
    out.push(...getDaySessions(addDaysISO(monday, i), courses, tempEntries, slots, settings));
  }
  return out;
}

export function getCurrentAndNextSession(
  now: Date,
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  slots: PeriodSlot[],
  settings: AppSettings
): { current: ResolvedClassSession | null; next: ResolvedClassSession | null; remainingTodayCount: number } {
  const todayIso = formatDateISO(now);
  let current: ResolvedClassSession | null = null;
  let next: ResolvedClassSession | null = null;
  let remainingTodayCount = 0;

  for (let d = 0; d < 7; d++) {
    const dayIso = addDaysISO(todayIso, d);
    const sessions = getDaySessions(dayIso, courses, tempEntries, slots, settings).filter((s) => !s.isCancelled);

    for (const s of sessions) {
      if (d === 0 && s.endAt > now) remainingTodayCount++;
      if (!current && now >= s.startAt && now <= s.endAt) current = s;
      else if (!next && s.startAt > now) next = s;
    }
    if (d > 0 && (current || next)) break;
  }

  return { current, next, remainingTodayCount };
}

export function formatHM(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function escapeIcsText(val: string): string {
  return (val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsLocalDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function exportTimetableToIcs(
  courses: Course[],
  tempEntries: TempScheduleEntry[],
  slots: PeriodSlot[],
  settings: AppSettings
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Classpane//Campus Schedule alpha_1.0.0//CN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + escapeIcsText(settings.semesterName || 'Classpane 课程表'),
  ];

  const totalWeeks = Math.max(1, settings.totalWeeks || 20);
  const stamp = formatIcsLocalDateTime(new Date());

  for (let week = 1; week <= totalWeeks; week++) {
    const monday = getMondayOfWeek(week, settings);
    for (let d = 0; d < 7; d++) {
      const dateIso = addDaysISO(monday, d);
      const sessions = getDaySessions(dateIso, courses, tempEntries, slots, settings);
      for (const s of sessions) {
        if (s.isCancelled) continue;
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:${s.sessionId.replace(/[^A-Za-z0-9:_-]/g, '_')}@classpane.local`);
        lines.push(`DTSTAMP:${stamp}`);
        lines.push(`DTSTART:${formatIcsLocalDateTime(s.startAt)}`);
        lines.push(`DTEND:${formatIcsLocalDateTime(s.endAt)}`);
        lines.push(`SUMMARY:${escapeIcsText(s.isTemporary ? `[${s.badgeText}] ${s.title}` : s.title)}`);
        if (s.location) lines.push(`LOCATION:${escapeIcsText(s.location)}`);
        const descParts = [
          s.teacher ? `教师: ${s.teacher}` : '',
          `第 ${week} 周 · 第${s.startPeriod}-${s.endPeriod}节`,
          s.notes || '',
        ].filter(Boolean);
        if (descParts.length > 0) lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
        lines.push('END:VEVENT');
      }
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
