import React, { useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Clock,
  FileUp,
  ListTodo,
  MapPin,
} from 'lucide-react';
import { useAppStore } from '../state/AppStore';
import { formatHM, type ResolvedClassSession } from '../core/calendarEngine';
import { resolveCourseVisualStyle } from '../core/courseColorTokens';
import {
  buildHomeTimeline,
  type TimelineEntry,
  type TimelineFilter,
  type TimelineRange,
} from '../core/timelineEngine';
import { SMOOTH_EASE, useMotionTokens, type MotionTokens } from '../core/motionPresets';
import { cn, GlassTooltip, SpringCheckbox } from './ui/GlassPrimitives';

type RenderTimelineRow =
  | { kind: 'now'; id: string }
  | TimelineEntry;

export const HomeTimelineRail: React.FC<{
  onEditSession: (session: ResolvedClassSession) => void;
  onOpenNewTemp: () => void;
}> = ({ onEditSession, onOpenNewTemp }) => {
  const {
    now,
    isDark,
    courses,
    tempEntries,
    todos,
    periodSlots,
    settings,
    upcomingReminders,
    toggleTodo,
    setActivePage,
    navigateAndFocus,
    setImportModalOpen,
  } = useAppStore();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const [range, setRange] = useState<TimelineRange>('today');
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [unscheduledOpen, setUnscheduledOpen] = useState(true);

  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}:${now.getMinutes()}`;

  const timeline = useMemo(
    () => buildHomeTimeline(now, range, filter, courses, tempEntries, todos, periodSlots, settings),
    [minuteKey, range, filter, courses, tempEntries, todos, periodSlots, settings]
  );

  const todoReminderMap = useMemo(() => {
    const m = new Map<string, (typeof upcomingReminders)[number]>();
    for (const r of upcomingReminders) {
      if (r.targetType === 'todo' && !m.has(r.targetId)) m.set(r.targetId, r);
    }
    return m;
  }, [upcomingReminders]);

  const nextReminder = upcomingReminders[0] ?? null;
  const hasAnyTimelineEntries = timeline.groups.some((g) => g.entries.length > 0);
  const nowMs = now.getTime();
  const nowLabel = formatHM(now);

  return (
    <aside data-tour="home-timeline" className="flex flex-1 min-h-0 w-full flex-col rounded-[28px] liquid-glass p-4 xl:p-5 overflow-hidden">
      {/* Header Row 1: Title, live summary counters & quick jumps */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
            日程时间链
          </h2>
          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] tabular-nums shrink-0">
            {timeline.totalCourses} 课 · {timeline.totalTimedTodos + timeline.unscheduledTodos.length} 待办
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <GlassTooltip label="添加临时补/调课">
            <button
              type="button"
              onClick={onOpenNewTemp}
              className="flex h-7 w-7 items-center justify-center rounded-full liquid-subtle text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
            </button>
          </GlassTooltip>
          <GlassTooltip label="查看完整周课表">
            <button
              type="button"
              onClick={() => setActivePage('timetable')}
              className="flex h-7 w-7 items-center justify-center rounded-full liquid-subtle text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
            >
              <CalendarDays className="h-3.5 w-3.5" />
            </button>
          </GlassTooltip>
          <GlassTooltip label="前往独立 To-Do 工作区">
            <button
              type="button"
              onClick={() => setActivePage('todo')}
              className="flex h-7 w-7 items-center justify-center rounded-full liquid-subtle text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
            >
              <ListTodo className="h-3.5 w-3.5" />
            </button>
          </GlassTooltip>
        </div>
      </div>

      {/* Header Row 2: Range segmented pill + Type filter (both with fluid spring indicators) */}
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center rounded-full liquid-subtle p-0.5 text-[12px]">
          {([
            ['today', '今日'],
            ['3days', '3 天'],
            ['week', '近一周'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={cn(
                'relative rounded-full px-2.5 py-1 font-medium transition-colors cursor-pointer',
                range === key
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
              )}
            >
              {range === key && (
                <motion.span
                  layoutId="home-timeline-range"
                  transition={mt.pill}
                  className="absolute inset-0 rounded-full bg-[var(--glass-bg-elevated)] border border-[var(--glass-border-strong)]"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center rounded-full liquid-subtle p-0.5 text-[11px]">
          {([
            ['all', '全部'],
            ['course', '课表'],
            ['todo', '待办'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'relative rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer',
                filter === key
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
              )}
            >
              {filter === key && (
                <motion.span
                  layoutId="home-timeline-filter"
                  transition={mt.pill}
                  className="absolute inset-0 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/35"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Vertical Chronological Timeline */}
      <LayoutGroup id="home-timeline-stage">
        <div className="relative flex-1 overflow-y-auto overflow-x-hidden pr-1 flex flex-col gap-4">
          {!hasAnyTimelineEntries && timeline.unscheduledTodos.length === 0 ? (
            <motion.div
              key="timeline-empty"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={mt.page}
              className="flex flex-col items-center justify-center py-12 px-4 text-center"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl liquid-subtle text-[var(--accent)] mb-3">
                <CalendarDays className="h-5 w-5" />
              </div>
              <p className="text-[13px] font-medium text-[var(--text-primary)]">
                当前时段暂无日程安排
              </p>
              <p className="mt-1 text-[12px] text-[var(--text-tertiary)] leading-relaxed">
                你可以导入学期课表、添加临时补课，或在下方随手记一条便签自动生成待办
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] hover:brightness-110 transition-all cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>导入课表</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActivePage('todo')}
                  className="inline-flex items-center gap-1 rounded-full liquid-subtle px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>管理待办</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
            </motion.div>
          ) : (
            <>
              <div className="relative flex flex-col gap-4">
                <AnimatePresence mode="popLayout" initial={false}>
                  {timeline.groups.map((group) => {
                    // Build flat keyed rows (so NowIndicatorLine participates smoothly in popLayout without Fragment)
                    const rows: RenderTimelineRow[] = [];
                    if (group.entries.length > 0) {
                      let nowInsertIdx = -1;
                      if (group.isToday) {
                        const firstAfterNow = group.entries.findIndex((entry) => {
                          if (entry.kind === 'todo' && entry.timeLabel === '逾期') return false;
                          return entry.sortMs > nowMs;
                        });
                        nowInsertIdx = firstAfterNow === -1 ? group.entries.length : firstAfterNow;
                      }
                      group.entries.forEach((entry, idx) => {
                        if (group.isToday && nowInsertIdx === idx) {
                          rows.push({ kind: 'now', id: `__now__:${group.dateIso}` });
                        }
                        rows.push(entry);
                      });
                      if (group.isToday && nowInsertIdx === group.entries.length) {
                        rows.push({ kind: 'now', id: `__now__:${group.dateIso}` });
                      }
                    }

                    return (
                      <motion.section
                        key={group.dateIso}
                        layout="position"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: mt.isInstant ? 0.001 : 0.12, ease: SMOOTH_EASE } }}
                        transition={mt.listItem}
                        className="flex flex-col gap-2"
                      >
                        {/* Day Divider Header */}
                        <div className="flex items-center justify-between px-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                group.isToday ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]' : 'bg-[var(--text-tertiary)]/50'
                              )}
                            />
                            <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                              {group.dayTitle}
                            </span>
                            <span className="text-[11px] text-[var(--text-tertiary)]">{group.weekdayLabel}</span>
                          </div>
                          <span className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                            {group.entries.length} 项
                          </span>
                        </div>

                        {rows.length === 0 ? (
                          <motion.div
                            layout="position"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={mt.page}
                            className="rounded-2xl liquid-subtle px-3.5 py-3 text-[12px] text-[var(--text-tertiary)]"
                          >
                            {filter === 'course'
                              ? '今日暂无课程安排'
                              : filter === 'todo'
                                ? '今日暂无定时待办'
                                : '今日暂无定时课程或待办'}
                          </motion.div>
                        ) : (
                          /* Vertical Chronological Rail (flex-col gap prevents popLayout margin jumps!) */
                          <div className="relative pl-1">
                            {/* Continuous subtle vertical timeline spine */}
                            <div
                              aria-hidden
                              className="pointer-events-none absolute left-[48px] top-2 bottom-2 w-[1.5px] bg-gradient-to-b from-[var(--accent)]/40 via-[var(--glass-border-strong)] to-transparent"
                            />

                            <div className="relative flex flex-col gap-2.5">
                              <AnimatePresence mode="popLayout" initial={false}>
                                {rows.map((row) =>
                                  row.kind === 'now' ? (
                                    <NowIndicatorLine key={row.id} timeLabel={nowLabel} mt={mt} />
                                  ) : (
                                    <TimelineNodeRow
                                      key={row.id}
                                      entry={row}
                                      now={now}
                                      isDark={isDark}
                                      mt={mt}
                                      reminder={row.kind === 'todo' ? todoReminderMap.get(row.todo.id) : undefined}
                                      onEditSession={onEditSession}
                                      onToggleTodo={toggleTodo}
                                      onOpenTodo={(todoId) =>
                                        navigateAndFocus('todo', { type: 'todo', id: todoId, openEdit: true })
                                      }
                                    />
                                  )
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        )}
                      </motion.section>
                    );
                  })}
                </AnimatePresence>
              </div>

              {/* Unscheduled / Anytime To-Dos Collapsible Section */}
              <AnimatePresence initial={false}>
                {timeline.unscheduledTodos.length > 0 && (
                  <motion.section
                    key="unscheduled-todos-section"
                    layout="position"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: mt.isInstant ? 0.001 : 0.12 } }}
                    transition={mt.listItem}
                    className="pt-2 border-t border-[var(--glass-border)]"
                  >
                    <button
                      type="button"
                      onClick={() => setUnscheduledOpen((v) => !v)}
                      className="flex w-full items-center justify-between px-0.5 py-1 text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-1.5">
                        {unscheduledOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                        )}
                        <span className="text-[12px] font-semibold text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                          随时待办（未定时）
                        </span>
                        <span className="rounded-full bg-[var(--glass-bg-subtle)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-tertiary)] tabular-nums">
                          {timeline.unscheduledTodos.length}
                        </span>
                      </div>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePage('todo');
                        }}
                        className="text-[11px] text-[var(--accent)] hover:underline"
                      >
                        全部管理
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {unscheduledOpen && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={mt.collapse}
                          className="overflow-hidden"
                        >
                          <div className="relative mt-2 flex flex-col gap-1.5">
                            <AnimatePresence mode="popLayout" initial={false}>
                              {timeline.unscheduledTodos.map((todo) => (
                                <motion.div
                                  key={todo.id}
                                  layout="position"
                                  role="button"
                                  tabIndex={0}
                                  initial={{ opacity: 0, y: 4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.96, transition: { duration: mt.isInstant ? 0.001 : 0.12 } }}
                                  transition={mt.listItem}
                                  onClick={() => navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })}
                                  onKeyDown={(e) => {
                                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                      e.preventDefault();
                                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true });
                                    }
                                  }}
                                  className="flex items-start gap-2.5 rounded-2xl liquid-subtle px-3 py-2.5 hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
                                >
                                  <SpringCheckbox
                                    checked={todo.isCompleted}
                                    onChange={() => toggleTodo(todo.id)}
                                    priority={todo.priority}
                                    className="mt-0.5"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[13px] font-medium leading-snug text-[var(--text-primary)] truncate">
                                      {todo.title}
                                    </p>
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                      {todo.courseTag && (
                                        <span className="rounded-md bg-[var(--glass-bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                                          {todo.courseTag}
                                        </span>
                                      )}
                                      {todo.sourceNoteId && (
                                        <span className="rounded-md bg-[var(--success-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
                                          来自便签
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </motion.div>
                              ))}
                            </AnimatePresence>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.section>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      </LayoutGroup>

      {/* Bottom Whisper Banner: Next Smart Reminder */}
      {nextReminder && (
        <div className="mt-3 pt-2.5 border-t border-[var(--glass-border)] shrink-0">
          <div className="flex items-center gap-2.5 rounded-2xl liquid-subtle px-3 py-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Bell className="h-3 w-3" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                  下一次提醒 · {nextReminder.title}
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                  {formatHM(nextReminder.fireAt)}
                </span>
              </div>
              <p className="truncate text-[11px] text-[var(--text-tertiary)] mt-0.5">
                {nextReminder.smartReason || nextReminder.subtitle}
              </p>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};

const NowIndicatorLine: React.FC<{ timeLabel: string; mt: MotionTokens }> = ({ timeLabel, mt }) => (
  <motion.div
    layout="position"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0, transition: { duration: mt.isInstant ? 0.001 : 0.1 } }}
    transition={mt.listItem}
    className="relative flex w-full items-center gap-2 py-0.5 select-none"
  >
    <span className="w-[38px] text-right text-[11px] font-bold text-[var(--accent)] tabular-nums shrink-0">
      {timeLabel}
    </span>
    <span className="relative z-10 flex h-2.5 w-2.5 shrink-0 items-center justify-center">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-55" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]" />
    </span>
    <div className="h-[1.5px] flex-1 rounded-full bg-gradient-to-r from-[var(--accent)]/80 via-[var(--accent)]/25 to-transparent" />
    <span className="text-[11px] font-semibold tracking-wide text-[var(--accent)] shrink-0">此刻</span>
  </motion.div>
);

const TimelineNodeRow: React.FC<{
  entry: TimelineEntry;
  now: Date;
  isDark: boolean;
  mt: MotionTokens;
  reminder?: { fireAt: Date; smartReason: string; isOverdueFollowUp?: boolean };
  onEditSession: (session: ResolvedClassSession) => void;
  onToggleTodo: (id: string) => void;
  onOpenTodo: (todoId: string) => void;
}> = ({ entry, now, isDark, mt, reminder, onEditSession, onToggleTodo, onOpenTodo }) => {
  const exitAnim = {
    opacity: 0,
    scale: 0.96,
    transition: { duration: mt.isInstant ? 0.001 : 0.13, ease: SMOOTH_EASE },
  };

  if (entry.kind === 'course') {
    const s = entry.session;
    const cv = resolveCourseVisualStyle(s.colorHex, isDark);
    const isNow = !s.isCancelled && now >= s.startAt && now <= s.endAt;
    const isPast = !s.isCancelled && now > s.endAt;
    const totalMs = Math.max(1, s.endAt.getTime() - s.startAt.getTime());
    const progressPct = isNow
      ? Math.min(100, Math.max(6, ((now.getTime() - s.startAt.getTime()) / totalMs) * 100))
      : 0;

    return (
      <motion.div
        layout="position"
        initial={{ opacity: 0, y: 6, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={exitAnim}
        transition={mt.listItem}
        className="relative flex w-full items-start gap-2.5"
      >
        {/* Left time column */}
        <div className="w-[38px] shrink-0 pt-2.5 text-right">
          <span
            className={cn(
              'block text-[11px] font-semibold tabular-nums leading-none',
              isNow ? 'text-[var(--accent)]' : isPast ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-secondary)]'
            )}
          >
            {entry.timeLabel}
          </span>
          <span className="mt-1 block text-[11px] text-[var(--text-tertiary)] tabular-nums leading-none">
            {formatHM(s.endAt)}
          </span>
        </div>

        {/* Spine node (translucent ring avoids opaque canvas-bg halo over native Win11 Mica/Acrylic) */}
        <div className="relative z-10 flex w-2.5 shrink-0 justify-center pt-3">
          <span
            className={cn(
              'h-2.5 w-2.5 rounded-full ring-2 ring-[var(--glass-border)] transition-transform',
              isNow && 'scale-110'
            )}
            style={{
              backgroundColor: cv.accentBar,
              boxShadow: isNow ? `0 0 12px ${cv.accentBar}` : undefined,
            }}
          />
        </div>

        {/* Course Card */}
        <motion.button
          type="button"
          whileHover={{ x: 2 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => onEditSession(s)}
          style={{
            borderColor: isNow ? cv.accentBar : undefined,
          }}
          className={cn(
            'relative flex-1 min-w-0 rounded-2xl p-2.5 pl-3.5 text-left liquid-subtle hover:border-[var(--glass-border-strong)] transition-colors overflow-hidden cursor-pointer',
            (isPast || s.isCancelled) && 'opacity-65'
          )}
        >
          <span
            className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full"
            style={{ backgroundColor: cv.accentBar }}
          />
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={cn(
                'truncate text-[13px] font-semibold text-[var(--text-primary)]',
                s.isCancelled && 'line-through'
              )}
            >
              {s.title}
            </span>
            {isNow ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                上课中
              </span>
            ) : s.badgeText ? (
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: cv.softBadgeBg, color: cv.softBadgeText }}
              >
                {s.badgeText}
              </span>
            ) : (
              <span className="shrink-0 text-[11px] text-[var(--text-tertiary)] tabular-nums">
                {s.startPeriod}-{s.endPeriod}节
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
            <MapPin className="h-3 w-3 shrink-0 text-[var(--text-tertiary)]" />
            <span className="truncate">
              {s.location || '地点未填'}
              {s.teacher ? ` · ${s.teacher}` : ''}
            </span>
          </div>

          {isNow && (
            <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[var(--surface-progress-track)]">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: `${progressPct}%`, backgroundColor: s.colorHex }}
              />
            </div>
          )}
        </motion.button>
      </motion.div>
    );
  }

  // To-Do Timeline Node
  const { todo, isOverdue } = entry;
  const priorityColor =
    todo.priority === 'high'
      ? 'var(--danger)'
      : todo.priority === 'medium'
        ? 'var(--warning)'
        : 'var(--info)';

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={exitAnim}
      transition={mt.listItem}
      className="relative flex w-full items-start gap-2.5"
    >
      {/* Left time column */}
      <div className="w-[38px] shrink-0 pt-2.5 text-right">
        <span
          className={cn(
            'block text-[11px] font-semibold tabular-nums leading-none',
            todo.isCompleted
              ? 'text-[var(--text-tertiary)]'
              : isOverdue
                ? 'text-[var(--danger)]'
                : 'text-[var(--text-secondary)]'
          )}
        >
          {entry.timeLabel}
        </span>
        <span className="mt-1 block text-[11px] text-[var(--text-tertiary)] leading-none">
          待办
        </span>
      </div>

      {/* Spine node (hollow diamond blends cleanly with glass panel surface over Mica/Acrylic) */}
      <div className="relative z-10 flex w-2.5 shrink-0 justify-center pt-3">
        <span
          className="h-2.5 w-2.5 rotate-45 rounded-[3px] border-[1.5px] bg-[var(--glass-bg-elevated)]"
          style={{ borderColor: todo.isCompleted ? 'rgba(148,163,184,0.45)' : priorityColor }}
        />
      </div>

      {/* To-Do Card */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenTodo(todo.id)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpenTodo(todo.id);
          }
        }}
        className={cn(
          'group flex flex-1 min-w-0 items-start gap-2.5 rounded-2xl p-2.5 liquid-subtle hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer',
          todo.isCompleted && 'opacity-55'
        )}
      >
        <SpringCheckbox
          checked={todo.isCompleted}
          onChange={() => onToggleTodo(todo.id)}
          priority={todo.priority}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <p
              className={cn(
                'text-[13px] font-medium leading-snug text-[var(--text-primary)]',
                todo.isCompleted && 'line-through text-[var(--text-tertiary)]'
              )}
            >
              {todo.title}
            </p>
            {isOverdue && !todo.isCompleted && (
              <span className="shrink-0 rounded-md bg-[var(--danger-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--danger)]">
                已逾期
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {todo.courseTag && (
              <span className="rounded-md bg-[var(--glass-bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                {todo.courseTag}
              </span>
            )}
            {entry.timeLabel === '逾期' && todo.dueAt && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-[var(--danger)] tabular-nums">
                <Clock className="h-2.5 w-2.5" />
                {todo.dueAt.slice(5, 10)} {todo.dueAt.slice(11, 16)}
              </span>
            )}
            {reminder && !todo.isCompleted && (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)] tabular-nums">
                <Bell className="h-2.5 w-2.5" />
                {formatHM(reminder.fireAt)}{reminder.isOverdueFollowUp ? '追催' : '提醒'}
              </span>
            )}
            {!todo.isCompleted && (todo.overdueRemindCount ?? 0) > 0 && (
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                  isOverdue
                    ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                    : 'bg-[var(--warning-soft)] text-[var(--warning)]'
                )}
              >
                <Bell className="h-2.5 w-2.5" />
                {isOverdue ? `已逾期提醒 ${todo.overdueRemindCount} 次` : `已追催 ${todo.overdueRemindCount} 次`}
              </span>
            )}
            {todo.sourceNoteId && (
              <span className="rounded-md bg-[var(--success-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
                来自便签
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
