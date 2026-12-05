import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  FileUp,
  Flag,
  Footprints,
  GraduationCap,
  MapPin,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { ResolvedClassSession } from '../../core/calendarEngine';
import { formatHM, parseLocalIsoToDate } from '../../core/calendarEngine';
import type { HomeContextModel, RhythmDayStat } from '../../core/homeContextEngine';
import type { TodoItem } from '../../core/types';
import { useAppStore } from '../../state/AppStore';
import { useMotionTokens } from '../../core/motionPresets';
import { cn, GlassTooltip, SpringCheckbox } from '../ui/GlassPrimitives';

interface ContextStageProps {
  context: HomeContextModel;
  compact: boolean;
  onEditSession: (session: ResolvedClassSession) => void;
  onAddCourse: () => void;
}

/**
 * Frameless, typography-led Context Stage anchored cleanly in the homepage's
 * lower-left editorial space. Answers "What should I focus on right now?" without
 * turning the canvas into a multi-card dashboard.
 */
export const ContextStage: React.FC<ContextStageProps> = ({
  context,
  compact,
  onEditSession,
  onAddCourse,
}) => {
  const { settings, toggleTodo, setActivePage, navigateAndFocus, setImportModalOpen, loadDemoData } = useAppStore();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const { state, nextExam, weekRhythm, nextSchoolDay, tomorrowHasClasses } = context;

  // Compact single-row fallback when vertical space is tight (e.g. minimum 660px window height)
  if (compact) {
    return (
      <section data-tour="home-stage" aria-label="此刻焦点" className="glass-legible-text shrink-0 pb-2 pr-4">
        <CompactStageStrip
          context={context}
          onEditSession={onEditSession}
          onOpenImport={() => setImportModalOpen(true)}
          onOpenTodo={() => setActivePage('todo')}
        />
      </section>
    );
  }

  return (
    <section
      data-tour="home-stage"
      aria-label="此刻焦点"
      className="glass-legible-text shrink-0 w-full max-w-[980px] pb-2.5 pr-4"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={state.kind}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={mt.contentSwap}
          className="grid grid-cols-1 @[1020px]/stage:grid-cols-[minmax(0,1.12fr)_minmax(280px,0.88fr)] gap-6 @[1020px]/stage:gap-8 items-end"
        >
          {/* ==================== Primary Editorial Stage (Left) ==================== */}
          <div className="min-w-0 max-w-[560px]">
            {state.kind === 'empty_onboarding' && (
              <div className="space-y-3">
                <StageEyebrow
                  label={state.reason === 'holiday' ? '假期模式 · 自由安排' : '快速开始 · 学期课表'}
                />
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-[clamp(36px,3.6vw,54px)] font-semibold leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                    {state.reason === 'holiday' ? '假期愉快' : '导入课表'}
                  </span>
                  {state.pendingTodoCount > 0 && (
                    <span className="text-[13px] text-[var(--text-tertiary)] tabular-nums">
                      · {state.pendingTodoCount} 项待办跟进中
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-[460px]">
                  {state.reason === 'holiday'
                    ? '当前日期不在本学期教学周范围内，你可以前往设置调整第一周起始日期，或提前整理假期待办。'
                    : '拖拽课表截图即可通过本机 Windows 离线 OCR 重建网格，也支持 Excel、ICS、教务 HTML 与 WakeUp。'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {state.reason === 'no_courses' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setImportModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        <span>智能导入课表</span>
                      </button>
                      <button
                        type="button"
                        onClick={onAddCourse}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>手动添加课程</span>
                      </button>
                      <button
                        type="button"
                        onClick={loadDemoData}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>加载示例课表体验</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setActivePage('settings')}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-1.5 text-[13px] text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                      >
                        <span>调整学期起始周</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--accent)]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePage('timetable')}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                        <span>浏览完整课表</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {state.kind === 'in_class' && (
              <div className="space-y-3">
                <StageEyebrow
                  pulse
                  label={`正在上课 · 第 ${state.session.startPeriod}-${state.session.endPeriod} 节`}
                  badge={
                    state.isBuildingChange
                      ? { text: '下节需跨楼换教室', tone: 'warning' }
                      : undefined
                  }
                />
                <StageHeroMetric
                  value={state.remainingMinutes}
                  title={
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-[13px] font-normal text-[var(--text-tertiary)]">分钟后下课</span>
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <button
                        type="button"
                        onClick={() => onEditSession(state.session)}
                        className="font-display text-[17px] font-semibold text-[var(--accent)] hover:underline truncate cursor-pointer"
                      >
                        {state.session.title}
                      </button>
                    </div>
                  }
                  subtitle={
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                        {state.session.location || '教室待定'}
                      </span>
                      {state.session.teacher && (
                        <>
                          <span className="text-[var(--text-tertiary)]">·</span>
                          <span>{state.session.teacher}</span>
                        </>
                      )}
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <span className="tabular-nums text-[var(--text-tertiary)]">
                        {formatHM(state.session.startAt)}–{formatHM(state.session.endAt)}
                      </span>
                    </span>
                  }
                />

                <ProgressHairline percent={state.elapsedPercent} color={state.session.colorHex} />

                {state.nextToday && (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                    <span className="text-[var(--text-tertiary)]">下节衔接</span>
                    <button
                      type="button"
                      onClick={() => onEditSession(state.nextToday!)}
                      className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                    >
                      {formatHM(state.nextToday.startAt)} {state.nextToday.title}
                    </button>
                    <span className="text-[var(--text-tertiary)]">
                      （{state.nextToday.location || '地点待定'}
                      {state.breakMinutes !== null ? ` · 课间 ${state.breakMinutes} 分钟` : ''}）
                    </span>
                  </div>
                )}

                {state.relatedTodos.length > 0 && (
                  <StageTodoList
                    heading="本课相关待办"
                    todos={state.relatedTodos}
                    onToggle={toggleTodo}
                    onOpenAll={() => setActivePage('todo')}
                    onSelectTodo={(todo) =>
                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                    }
                  />
                )}
              </div>
            )}

            {state.kind === 'before_class' && (
              <div className="space-y-3">
                <StageEyebrow
                  label={`即将上课 · 第 ${state.session.startPeriod}-${state.session.endPeriod} 节`}
                  badge={{
                    text: state.shouldLeaveNow ? '建议现在出发' : `建议 ${state.suggestedLeaveTime} 出门`,
                    tone: state.shouldLeaveNow ? 'warning' : 'accent',
                  }}
                />
                <StageHeroMetric
                  value={state.minutesUntil}
                  title={
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-[13px] font-normal text-[var(--text-tertiary)]">分钟后</span>
                      <button
                        type="button"
                        onClick={() => onEditSession(state.session)}
                        className="font-display text-[17px] font-semibold text-[var(--accent)] hover:underline truncate cursor-pointer"
                      >
                        {state.session.title}
                      </button>
                    </div>
                  }
                  subtitle={
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                        {state.session.location || '教室待定'}
                      </span>
                      {state.session.teacher && (
                        <>
                          <span className="text-[var(--text-tertiary)]">·</span>
                          <span>{state.session.teacher}</span>
                        </>
                      )}
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <span className="tabular-nums text-[var(--text-tertiary)]">
                        {formatHM(state.session.startAt)} 开始
                      </span>
                    </span>
                  }
                />

                <ProgressHairline percent={state.countdownProgressPct} color={state.session.colorHex} />

                {state.quickTodos.length > 0 && (
                  <StageTodoList
                    heading="课前可顺手完成"
                    todos={state.quickTodos}
                    onToggle={toggleTodo}
                    onOpenAll={() => setActivePage('todo')}
                    onSelectTodo={(todo) =>
                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                    }
                  />
                )}
              </div>
            )}

            {state.kind === 'free_block' && (
              <div className="space-y-3">
                <StageEyebrow label="大段空闲 · 深度专注窗口" />
                <StageHeroMetric
                  value={state.freeHoursLabel}
                  title={state.freeUnit === '小时' ? '小时自由支配' : '分钟空闲'}
                  subtitle={
                    state.nextToday ? (
                      <button
                        type="button"
                        onClick={() => onEditSession(state.nextToday!)}
                        className="hover:text-[var(--accent)] transition-colors cursor-pointer"
                      >
                        {state.untilLabel}（{state.nextToday.location || '教室待定'}）
                      </button>
                    ) : (
                      state.untilLabel
                    )
                  }
                />

                <ProgressHairline percent={Math.min(100, Math.round((state.freeMinutes / 240) * 100))} />

                {state.focusTodos.length > 0 ? (
                  <StageTodoList
                    heading="建议优先推进"
                    todos={state.focusTodos}
                    onToggle={toggleTodo}
                    onOpenAll={() => setActivePage('todo')}
                    onSelectTodo={(todo) =>
                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                    }
                  />
                ) : (
                  <p className="text-[13px] text-[var(--text-tertiary)]">
                    当前没有积压待办，安心阅读、复习或彻底放松一下。
                  </p>
                )}
              </div>
            )}

            {state.kind === 'evening_recap' && (
              <div className="space-y-3">
                <StageEyebrow
                  label="晚间复盘 · 今日日程小结"
                  badge={
                    state.remainingTodayCount === 0
                      ? { text: '今日全部收官', tone: 'success' }
                      : undefined
                  }
                />
                <StageHeroMetric
                  value={state.remainingTodayCount > 0 ? state.remainingTodayCount : state.attendedClassesCount}
                  title={state.remainingTodayCount > 0 ? '项待办今晚截止' : '节课全部收官'}
                  subtitle={
                    <span className="tabular-nums">
                      今日已上 <span className="font-semibold text-[var(--text-primary)]">{state.attendedClassesCount}</span> 节 · 完成{' '}
                      <span className="font-semibold text-[var(--text-primary)]">{state.completedTodayCount}</span> 项待办
                      {state.remainingTodayCount > 0 ? (
                        <> · 完成度 {state.completionPercent}%</>
                      ) : (
                        <> · 今晚无剩余截止事项</>
                      )}
                    </span>
                  }
                />

                <ProgressHairline percent={state.completionPercent} />

                {state.remainingTodayTodos.length > 0 && (
                  <StageTodoList
                    heading="今晚待收尾"
                    todos={state.remainingTodayTodos}
                    onToggle={toggleTodo}
                    onOpenAll={() => setActivePage('todo')}
                    onSelectTodo={(todo) =>
                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                    }
                  />
                )}

                {/* Single-column inline next-class departure preview (hidden when 2-column companion already renders it) */}
                {nextSchoolDay && (
                  <div className="@[1020px]/stage:hidden pt-0.5">
                    <NextSchoolDayLine
                      preview={nextSchoolDay}
                      tomorrowHasClasses={tomorrowHasClasses}
                      onEditSession={onEditSession}
                    />
                  </div>
                )}
              </div>
            )}

            {state.kind === 'free_day' && (
              <div className="space-y-3">
                <StageEyebrow
                  label={state.dayLabel}
                  badge={
                    nextExam
                      ? { text: `${nextExam.title} · ${nextExam.daysLeft === 0 ? '今天' : `${nextExam.daysLeft} 天后`}`, tone: 'warning' }
                      : undefined
                  }
                />
                <StageHeroMetric
                  value={state.weekTotalClasses}
                  title="节未来 7 天课程"
                  subtitle="今日无课，按自己的节奏安排学习与休息"
                />

                <WeekRhythmStrip
                  days={weekRhythm}
                  onOpenTimetable={() => setActivePage('timetable')}
                />

                {state.weeklyDueTodos.length > 0 && (
                  <div className="@[1020px]/stage:hidden">
                    <StageTodoList
                      heading="近期截止待办"
                      todos={state.weeklyDueTodos}
                      onToggle={toggleTodo}
                      onOpenAll={() => setActivePage('todo')}
                      onSelectTodo={(todo) =>
                        navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ==================== Secondary Companion Column (Wide Screens >= 1600px / Container >= 1020px) ==================== */}
          <div className="hidden @[1020px]/stage:flex flex-col justify-end gap-4 border-l border-[var(--glass-border)] pl-7 min-w-0">
            {state.kind === 'empty_onboarding' ? (
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold tracking-wider text-[var(--text-tertiary)]">
                  支持的离线导入格式
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {['课表截图 OCR', 'Excel (.xlsx)', 'ICS 日历', '教务 HTML', 'WakeUp JSON', 'CSV / 文本'].map((fmt) => (
                    <span
                      key={fmt}
                      className="rounded-full liquid-subtle px-2.5 py-1 text-[12px] text-[var(--text-secondary)]"
                    >
                      {fmt}
                    </span>
                  ))}
                </div>
              </div>
            ) : state.kind === 'free_day' ? (
              <>
                {nextSchoolDay && (
                  <NextSchoolDayBlock
                    preview={nextSchoolDay}
                    tomorrowHasClasses={tomorrowHasClasses}
                    onEditSession={onEditSession}
                  />
                )}
                {state.weeklyDueTodos.length > 0 && (
                  <StageTodoList
                    heading="近 7 天待办"
                    todos={state.weeklyDueTodos}
                    onToggle={toggleTodo}
                    onOpenAll={() => setActivePage('todo')}
                    onSelectTodo={(todo) =>
                      navigateAndFocus('todo', { type: 'todo', id: todo.id, openEdit: true })
                    }
                  />
                )}
              </>
            ) : (
              <>
                {nextSchoolDay && (
                  <NextSchoolDayBlock
                    preview={nextSchoolDay}
                    tomorrowHasClasses={tomorrowHasClasses}
                    onEditSession={onEditSession}
                  />
                )}

                {nextExam && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl liquid-subtle px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <GraduationCap className="h-4 w-4 shrink-0 text-[var(--warning)]" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {nextExam.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                          {nextExam.date.slice(5)} · 第{nextExam.startPeriod}-{nextExam.endPeriod}节
                          {nextExam.location ? ` · ${nextExam.location}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--warning)] tabular-nums">
                      {nextExam.daysLeft === 0 ? '今天' : `${nextExam.daysLeft} 天后`}
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[var(--text-tertiary)]">
                      未来 7 天课表节律
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePage('timetable')}
                      className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      完整课表
                    </button>
                  </div>
                  <WeekRhythmStrip
                    days={weekRhythm}
                    onOpenTimetable={() => setActivePage('timetable')}
                  />
                </div>
              </>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
};

/* ==================== Sub-Primitives (Strictly Frameless & Restrained) ==================== */

/**
 * Optically locked numeral + 2-line editorial headline pair:
 * - Big numeral trims its ascender/descender box (`stage-hero-numeral`) to cap-to-baseline
 * - Sized so its optical cap-height (~36–41px) matches the 2-line CJK text block top-to-bottom
 * - Centered vertically so top of numeral aligns with Line 1 cap and bottom aligns with Line 2 baseline
 */
const StageHeroMetric: React.FC<{
  value: string | number;
  title: React.ReactNode;
  subtitle: React.ReactNode;
}> = ({ value, title, subtitle }) => (
  <div className="flex items-center gap-3.5">
    <span className="stage-hero-numeral shrink-0 font-display text-[clamp(48px,3.7vw,56px)] font-semibold tracking-[-0.04em] text-[var(--text-primary)] tabular-nums">
      {value}
    </span>
    <div className="flex min-w-0 flex-col justify-center gap-1.5">
      <div className="font-display text-[17px] font-semibold leading-[1.2] text-[var(--text-primary)]">
        {title}
      </div>
      <div className="text-[13px] leading-[1.3] text-[var(--text-secondary)]">
        {subtitle}
      </div>
    </div>
  </div>
);

const StageEyebrow: React.FC<{
  label: string;
  pulse?: boolean;
  badge?: { text: string; tone: 'accent' | 'warning' | 'success' };
}> = ({ label, pulse, badge }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="relative flex h-2 w-2 shrink-0 items-center justify-center">
      {pulse && (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-60" />
      )}
      <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
    </span>
    <span className="text-[12px] font-medium tracking-wide text-[var(--text-tertiary)]">
      {label}
    </span>
    {badge && (
      <span
        className={cn(
          'rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
          badge.tone === 'warning'
            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
            : badge.tone === 'success'
              ? 'bg-[var(--success-soft)] text-[var(--success)]'
              : 'bg-[var(--accent-soft)] text-[var(--accent)]'
        )}
      >
        {badge.text}
      </span>
    )}
  </div>
);

const ProgressHairline: React.FC<{ percent: number; color?: string }> = ({ percent, color }) => (
  <div className="h-[2.5px] w-full max-w-[460px] overflow-hidden rounded-full bg-[var(--surface-progress-track)]">
    <motion.div
      initial={{ width: 0 }}
      animate={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="h-full rounded-full"
      style={{ backgroundColor: color || 'var(--accent)' }}
    />
  </div>
);

const StageTodoList: React.FC<{
  heading: string;
  todos: TodoItem[];
  onToggle: (id: string) => void;
  onOpenAll: () => void;
  onSelectTodo: (todo: TodoItem) => void;
}> = ({ heading, todos, onToggle, onOpenAll, onSelectTodo }) => (
  <div className="space-y-1.5 pt-0.5 max-w-[480px]">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold tracking-wide text-[var(--text-tertiary)]">
        {heading}
      </span>
      <button
        type="button"
        onClick={onOpenAll}
        className="text-[11px] text-[var(--text-tertiary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
      >
        全部待办
      </button>
    </div>
    <div className="flex flex-col gap-1">
      {todos.map((todo) => {
        const dueDt = parseLocalIsoToDate(todo.dueAt, 18);
        const isOverdue = !todo.isCompleted && Boolean(dueDt && dueDt.getTime() < Date.now());
        return (
          <div
            key={todo.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelectTodo(todo)}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onSelectTodo(todo);
              }
            }}
            className="group flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 -mx-2.5 hover:bg-[var(--glass-bg-subtle)] transition-colors cursor-pointer"
          >
            <SpringCheckbox
              checked={todo.isCompleted}
              onChange={() => onToggle(todo.id)}
              priority={todo.priority}
            />
            <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
              {todo.title}
            </span>
            {todo.priority === 'high' && (
              <Flag className="h-3 w-3 shrink-0 text-[var(--danger)]" />
            )}
            {todo.dueAt && (
              <span
                className={cn(
                  'shrink-0 text-[11px] tabular-nums',
                  isOverdue ? 'font-medium text-[var(--danger)]' : 'text-[var(--text-tertiary)]'
                )}
              >
                {isOverdue ? `已逾期 ${todo.dueAt.slice(11, 16)}` : todo.dueAt.slice(11, 16)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  </div>
);

const NextSchoolDayLine: React.FC<{
  preview: NonNullable<HomeContextModel['nextSchoolDay']>;
  tomorrowHasClasses: boolean;
  onEditSession: (session: ResolvedClassSession) => void;
}> = ({ preview, tomorrowHasClasses, onEditSession }) => (
  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--text-secondary)]">
    <Footprints className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
    {!tomorrowHasClasses && (
      <span className="text-[var(--text-tertiary)]">明天无课 ·</span>
    )}
    <span className="text-[var(--text-tertiary)]">
      {preview.dayPrefix}首节
    </span>
    <button
      type="button"
      onClick={() => onEditSession(preview.firstSession)}
      className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer tabular-nums"
    >
      {formatHM(preview.firstSession.startAt)} {preview.firstSession.title}
    </button>
    <span className="text-[var(--text-tertiary)]">
      （{preview.firstSession.location || '地点待定'}）
    </span>
    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
      建议 {preview.suggestedLeaveTime} 出门
    </span>
  </div>
);

const NextSchoolDayBlock: React.FC<{
  preview: NonNullable<HomeContextModel['nextSchoolDay']>;
  tomorrowHasClasses: boolean;
  onEditSession: (session: ResolvedClassSession) => void;
}> = ({ preview, tomorrowHasClasses, onEditSession }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold tracking-wide text-[var(--text-tertiary)]">
        {tomorrowHasClasses ? '明日首课预告' : `明天无课 · 下个上课日 (${preview.dayPrefix})`}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
        <Footprints className="h-3 w-3" />
        建议 {preview.suggestedLeaveTime} 出门
      </span>
    </div>
    <button
      type="button"
      onClick={() => onEditSession(preview.firstSession)}
      className="group block w-full text-left rounded-2xl liquid-subtle px-3.5 py-2.5 hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
          {preview.firstSession.title}
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-[var(--text-secondary)] tabular-nums">
          {formatHM(preview.firstSession.startAt)}
        </span>
      </div>
      <p className="mt-0.5 truncate text-[12px] text-[var(--text-tertiary)]">
        {preview.firstSession.location || '教室待定'} · 当日共 {preview.classCount} 节课
      </p>
    </button>
  </div>
);

const WeekRhythmStrip: React.FC<{
  days: RhythmDayStat[];
  onOpenTimetable: () => void;
}> = ({ days, onOpenTimetable }) => {
  const maxClasses = Math.max(3, ...days.map((d) => d.classCount));
  return (
    <div className="grid grid-cols-7 gap-2 max-w-[420px] pt-1">
      {days.map((day) => {
        const barPct = day.classCount > 0 ? Math.max(24, Math.round((day.classCount / maxClasses) * 100)) : 8;
        return (
          <GlassTooltip
            key={day.dateIso}
            label={`${day.dateLabel} ${day.shortDay} · ${day.classCount} 节课${day.dueTodoCount > 0 ? ` · ${day.dueTodoCount} 项截止待办` : ''}${day.hasExam ? ' · 含考试' : ''}`}
          >
            <button
              type="button"
              onClick={onOpenTimetable}
              className="group flex flex-col items-center gap-1.5 rounded-xl py-1.5 px-1 hover:bg-[var(--glass-bg-subtle)] transition-colors cursor-pointer"
            >
              {/* Proportional vertical bar */}
              <div className="flex h-11 w-full items-end justify-center">
                <span
                  style={{ height: `${barPct}%` }}
                  className={cn(
                    'w-2.5 rounded-full transition-all',
                    day.hasExam
                      ? 'bg-[var(--warning)]'
                      : day.isToday
                        ? 'bg-[var(--accent)] shadow-[0_0_10px_var(--accent-glow)]'
                        : day.classCount > 0
                          ? 'bg-[var(--text-secondary)]/45 group-hover:bg-[var(--accent)]/80'
                          : 'bg-[var(--surface-progress-track)]'
                  )}
                />
              </div>

              {/* Tiny diamond indicator for due todos */}
              <span className="flex h-2 items-center justify-center">
                {day.dueTodoCount > 0 && (
                  <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] bg-[var(--accent)]" />
                )}
              </span>

              <span
                className={cn(
                  'text-[11px] tabular-nums leading-none',
                  day.isToday ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
                )}
              >
                {day.isToday ? '今天' : day.shortDay.replace('周', '')}
              </span>
            </button>
          </GlassTooltip>
        );
      })}
    </div>
  );
};

const CompactStageStrip: React.FC<{
  context: HomeContextModel;
  onEditSession: (session: ResolvedClassSession) => void;
  onOpenImport: () => void;
  onOpenTodo: () => void;
}> = ({ context, onEditSession, onOpenImport, onOpenTodo }) => {
  const { state, nextSchoolDay } = context;

  if (state.kind === 'in_class') {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 text-[13px]">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
        <span className="font-display text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
          {state.remainingMinutes}m
        </span>
        <button
          type="button"
          onClick={() => onEditSession(state.session)}
          className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
        >
          {state.session.title}
        </button>
        <span className="text-[var(--text-tertiary)]">下课 · {state.session.location}</span>
      </div>
    );
  }

  if (state.kind === 'before_class') {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 text-[13px]">
        <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
        <span className="font-display text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
          {state.minutesUntil}m
        </span>
        <span className="text-[var(--text-tertiary)]">后</span>
        <button
          type="button"
          onClick={() => onEditSession(state.session)}
          className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
        >
          {state.session.title}
        </button>
        <span className="text-[var(--text-tertiary)]">· 建议 {state.suggestedLeaveTime} 出门</span>
      </div>
    );
  }

  if (state.kind === 'evening_recap') {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
        <span>
          今日已上 {state.attendedClassesCount} 节 · 剩余 {state.remainingTodayCount} 项截止
        </span>
        {nextSchoolDay && (
          <span className="text-[var(--text-tertiary)]">
            · {nextSchoolDay.dayPrefix}首节 {formatHM(nextSchoolDay.firstSession.startAt)}（建议 {nextSchoolDay.suggestedLeaveTime} 出门）
          </span>
        )}
      </div>
    );
  }

  if (state.kind === 'free_block') {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        <span className="font-display text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
          {state.freeHoursLabel}
          {state.freeUnit === '分钟' ? 'm' : 'h'}
        </span>
        <span>空闲 · {state.untilLabel}</span>
        {state.focusTodos[0] && (
          <button type="button" onClick={onOpenTodo} className="text-[var(--accent)] hover:underline cursor-pointer">
            优先：{state.focusTodos[0].title}
          </button>
        )}
      </div>
    );
  }

  if (state.kind === 'free_day') {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
        <span>{state.dayLabel} · 未来 7 天共 {state.weekTotalClasses} 节课</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenImport}
      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] cursor-pointer"
    >
      <FileUp className="h-3.5 w-3.5" />
      <span>智能导入学期课表</span>
    </button>
  );
};
