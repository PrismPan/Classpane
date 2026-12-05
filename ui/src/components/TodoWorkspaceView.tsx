import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  AlarmClock,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flag,
  Inbox,
  ListChecks,
  NotebookPen,
  Pencil,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import type { TodoItem, TodoPriority, TodoRepeatRule } from '../core/types';
import { formatDateISO, formatHM } from '../core/calendarEngine';
import { matchCourse, parseNaturalDateTime } from '../core/smartNoteNlu';
import { resolveOverdueIntervalMinutes } from '../core/smartReminderEngine';
import { SMOOTH_EASE, useMotionTokens, type MotionTokens } from '../core/motionPresets';
import {
  cn,
  ConfirmDeleteButton,
  GlassDialog,
  GlassInput,
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverTrigger,
  GlassSelect,
  GlassSwitch,
  GlassTooltip,
  SpringCheckbox,
} from './ui/GlassPrimitives';

type SmartListId = 'all' | 'today' | 'upcoming' | 'high' | 'unscheduled' | 'fromNotes' | 'done';
type SortMode = 'smart' | 'due' | 'priority' | 'newest';

const PRIORITY_WEIGHT: Record<TodoPriority, number> = { high: 3, medium: 2, low: 1 };
const PRIORITY_META: Record<TodoPriority, { label: string; color: string; pillClass: string }> = {
  high: { label: '高优先级', color: 'var(--danger)', pillClass: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger-border)]' },
  medium: { label: '中优先级', color: 'var(--warning)', pillClass: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning-border)]' },
  low: { label: '低优先级', color: 'var(--info)', pillClass: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info-border)]' },
};

const REPEAT_LABEL: Record<TodoRepeatRule, string> = {
  none: '不重复',
  daily: '每天重复',
  weekly: '每周重复',
};

export const TodoWorkspaceView: React.FC = () => {
  const {
    now,
    courses,
    todos,
    settings,
    upcomingReminders,
    focusTarget,
    clearFocusTarget,
    navigateAndFocus,
    clearCompletedTodos,
    upsertTodo,
    toggleTodo,
    deleteTodo,
    snoozeTodo,
    setActivePage,
  } = useAppStore();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  const [activeList, setActiveList] = useState<SmartListId>('all');
  const [selectedCourseTag, setSelectedCourseTag] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('smart');

  // Smart Composer state
  const [composerTitle, setComposerTitle] = useState('');
  const [composerPriority, setComposerPriority] = useState<TodoPriority>('medium');
  const [composerDueAt, setComposerDueAt] = useState('');
  const [composerCourseTag, setComposerCourseTag] = useState('');
  const [composerRepeat, setComposerRepeat] = useState<TodoRepeatRule>('none');

  // Detail Edit Modal state
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);

  useEffect(() => {
    if (focusTarget?.type !== 'todo') return;
    const found = todos.find((t) => t.id === focusTarget.id);
    if (found) {
      setActiveList(found.isCompleted ? 'done' : 'all');
      setSelectedCourseTag('');
      setSearchQuery('');
      if (focusTarget.openEdit !== false) {
        setEditingTodo(found);
      }
    }
    clearFocusTarget();
  }, [focusTarget, todos, clearFocusTarget]);

  const todayIso = formatDateISO(now);

  // Live NLU parsing for composer text (reusing full course alias matcher)
  const parsedQuick = useMemo(() => {
    if (!composerTitle.trim()) return null;
    const p = parseNaturalDateTime(composerTitle, now);
    const { course: matchedCourse, aliasName } = matchCourse(composerTitle, courses);
    const matchedCourseName = matchedCourse?.name || aliasName || '';
    const urgentDetected = /紧急|DDL|重要|马上|立刻/i.test(composerTitle);
    if (!p.hasDate && !p.hasTime && !matchedCourseName && !urgentDetected) return null;
    return {
      dateTime: p.hasDate || p.hasTime ? `${p.date}T${p.time || '18:00'}` : null,
      matchedCourseName,
      urgentDetected,
    };
  }, [composerTitle, courses, todayIso]);

  const todoReminderMap = useMemo(() => {
    const m = new Map<string, (typeof upcomingReminders)[number]>();
    for (const r of upcomingReminders) {
      if (r.targetType === 'todo' && !m.has(r.targetId)) m.set(r.targetId, r);
    }
    return m;
  }, [upcomingReminders]);

  const nextTodoReminder = useMemo(
    () => upcomingReminders.find((r) => r.targetType === 'todo') ?? null,
    [upcomingReminders]
  );

  const courseTagOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.name.trim()) set.add(c.name.trim());
    }
    for (const t of todos) {
      if (t.courseTag.trim()) set.add(t.courseTag.trim());
    }
    return [...set];
  }, [courses, todos]);

  const counts = useMemo(() => {
    const pending = todos.filter((t) => !t.isCompleted);
    const done = todos.filter((t) => t.isCompleted);
    const today = pending.filter((t) => t.dueAt && t.dueAt.slice(0, 10) <= todayIso);
    const upcoming = pending.filter((t) => t.dueAt && t.dueAt.slice(0, 10) > todayIso);
    const high = pending.filter((t) => t.priority === 'high');
    const unscheduled = pending.filter((t) => !t.dueAt && !t.reminderAt);
    const fromNotes = pending.filter((t) => Boolean(t.sourceNoteId));
    return {
      all: pending.length,
      today: today.length,
      upcoming: upcoming.length,
      high: high.length,
      unscheduled: unscheduled.length,
      fromNotes: fromNotes.length,
      done: done.length,
    };
  }, [todos, todayIso]);

  const filteredTodos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = todos.filter((t) => {
      if (activeList === 'done') return t.isCompleted;
      if (t.isCompleted) return false;
      if (activeList === 'today') return Boolean(t.dueAt && t.dueAt.slice(0, 10) <= todayIso);
      if (activeList === 'upcoming') return Boolean(t.dueAt && t.dueAt.slice(0, 10) > todayIso);
      if (activeList === 'high') return t.priority === 'high';
      if (activeList === 'unscheduled') return !t.dueAt && !t.reminderAt;
      if (activeList === 'fromNotes') return Boolean(t.sourceNoteId);
      return true;
    });

    if (selectedCourseTag) {
      list = list.filter((t) => t.courseTag === selectedCourseTag);
    }

    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.courseTag.toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (activeList === 'done') {
        return (b.completedAt || b.createdAt).localeCompare(a.completedAt || a.createdAt);
      }
      if (sortMode === 'due') {
        return (a.dueAt || '9999').localeCompare(b.dueAt || '9999');
      }
      if (sortMode === 'priority') {
        if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
          return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        }
        return (a.dueAt || '9999').localeCompare(b.dueAt || '9999');
      }
      if (sortMode === 'newest') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      const aOverdue = a.dueAt && new Date(a.dueAt).getTime() < now.getTime() ? 0 : 1;
      const bOverdue = b.dueAt && new Date(b.dueAt).getTime() < now.getTime() ? 0 : 1;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      }
      if ((a.dueAt || '9999') !== (b.dueAt || '9999')) {
        return (a.dueAt || '9999').localeCompare(b.dueAt || '9999');
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [todos, activeList, selectedCourseTag, searchQuery, sortMode, todayIso, now.getMinutes()]);

  const handleCreateTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const text = composerTitle.trim();
    if (!text) return;

    const finalDueAt = composerDueAt || parsedQuick?.dateTime || null;
    const finalPriority: TodoPriority =
      composerPriority !== 'medium'
        ? composerPriority
        : parsedQuick?.urgentDetected
          ? 'high'
          : 'medium';
    const finalCourseTag = composerCourseTag || parsedQuick?.matchedCourseName || selectedCourseTag || '';

    const item: TodoItem = {
      id: `t_${Math.random().toString(36).slice(2, 9)}`,
      title: text,
      description: '',
      dueAt: finalDueAt,
      reminderAt: finalDueAt,
      useSmartReminder: true,
      avoidClassConflict: true,
      priority: finalPriority,
      isCompleted: false,
      completedAt: null,
      courseTag: finalCourseTag,
      repeatRule: composerRepeat,
      createdAt: new Date().toISOString(),
    };

    upsertTodo(item);
    setComposerTitle('');
    setComposerDueAt('');
    setComposerPriority('medium');
    setComposerCourseTag('');
    setComposerRepeat('none');
    if (activeList === 'done') setActiveList('all');
    toast.success('已添加待办任务', {
      description: finalDueAt ? `${text} · 截止 ${finalDueAt.replace('T', ' ')}` : text,
    });
  };

  const handleClearCompleted = () => {
    clearCompletedTodos();
  };

  const smartLists: Array<{
    id: SmartListId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
    accent?: string;
  }> = [
    { id: 'all', label: '全部待办', icon: Inbox, count: counts.all },
    { id: 'today', label: '今日聚焦', icon: CalendarClock, count: counts.today, accent: 'text-[var(--accent)]' },
    { id: 'upcoming', label: '即将到来', icon: Clock, count: counts.upcoming },
    { id: 'high', label: '高优先级', icon: Flag, count: counts.high, accent: 'text-[var(--danger)]' },
    { id: 'unscheduled', label: '随时待办', icon: ListChecks, count: counts.unscheduled },
    { id: 'fromNotes', label: '来自便签', icon: NotebookPen, count: counts.fromNotes, accent: 'text-[var(--success)]' },
    { id: 'done', label: '已完成', icon: CheckCircle2, count: counts.done },
  ];

  const activeListLabel = smartLists.find((s) => s.id === activeList)?.label || '全部待办';

  return (
    <div className="flex flex-1 min-h-0 gap-4">
      {/* ==================== Left Smart Views Sidebar (Clears Bottom-Left Floating Menu Orb) ==================== */}
      <aside className="flex w-[224px] xl:w-[252px] shrink-0 flex-col rounded-[26px] liquid-glass-panel p-4 min-h-0">
        <div className="mb-3 px-1">
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
            待办清单
          </h2>
          <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
            自动避开上课 · 同步至主页时间链
          </p>
        </div>

        {/* Smart Filters */}
        <nav className="flex flex-col gap-1">
          {smartLists.map((item) => {
            const Icon = item.icon;
            const active = activeList === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveList(item.id)}
                className={cn(
                  'relative flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="todo-workspace-nav"
                    transition={mt.pill}
                    className="absolute inset-0 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <Icon className={cn('h-3.5 w-3.5', active ? 'text-[var(--accent)]' : item.accent || 'text-[var(--text-tertiary)]')} />
                  <span>{item.label}</span>
                </span>
                <span
                  className={cn(
                    'relative z-10 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                    active ? 'bg-[var(--accent)] text-[var(--on-accent)] font-bold' : 'text-[var(--text-tertiary)]'
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Course Tags Filter */}
        {courseTagOptions.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[var(--glass-border)] flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-tertiary)]">
                <Tag className="h-3 w-3" />
                按课程筛选
              </span>
              {selectedCourseTag && (
                <button
                  type="button"
                  onClick={() => setSelectedCourseTag('')}
                  className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
            <div className="overflow-y-auto flex flex-wrap gap-1.5 content-start pr-0.5 pb-2">
              {courseTagOptions.map((tag) => {
                const selected = selectedCourseTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedCourseTag(selected ? '' : tag)}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[11px] transition-colors cursor-pointer truncate max-w-full',
                      selected
                        ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                        : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Next Smart Todo Reminder Radar */}
        {nextTodoReminder && (
          <div className="mt-2 pt-2.5 border-t border-[var(--glass-border)] shrink-0">
            <div className="rounded-2xl liquid-subtle p-2.5">
              <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--accent)] font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Bell className="h-3 w-3" />
                  下次待办提醒
                </span>
                <span className="tabular-nums">{formatHM(nextTodoReminder.fireAt)}</span>
              </div>
              <p className="mt-1 truncate text-[12px] font-medium text-[var(--text-primary)]">
                {nextTodoReminder.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--text-tertiary)]">
                {nextTodoReminder.smartReason || nextTodoReminder.subtitle}
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* ==================== Right Main Task Workspace ==================== */}
      <section className="flex flex-1 min-w-0 flex-col gap-3 min-h-0">
        {/* Natural Language Smart Composer */}
        <form
          onSubmit={handleCreateTodo}
          className="rounded-[24px] liquid-glass-panel p-4 space-y-3 shrink-0"
        >
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 flex items-center">
              <Sparkles className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--accent)]" />
              <input
                value={composerTitle}
                onChange={(e) => setComposerTitle(e.target.value)}
                placeholder="新建待办（支持自然语言）：如“明晚8点交高数作业 紧急”或“去图书馆还书”..."
                className="h-10 w-full rounded-2xl liquid-subtle pl-10 pr-4 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
            </div>
            <motion.button
              type="submit"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>添加待办</span>
            </motion.button>
          </div>

          {/* Live NLU feedback chips (smooth cubic-bezier collapse) */}
          <AnimatePresence initial={false}>
            {parsedQuick && (
              <motion.div
                key="composer-nlu-chips"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={mt.collapse}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--accent)] pt-0.5">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Sparkles className="h-3 w-3" />
                    智能识别：
                  </span>
                  {parsedQuick.dateTime && (
                    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 tabular-nums">
                      时间 {parsedQuick.dateTime.replace('T', ' ')}
                    </span>
                  )}
                  {parsedQuick.matchedCourseName && (
                    <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5">
                      关联课程 {parsedQuick.matchedCourseName}
                    </span>
                  )}
                  {parsedQuick.urgentDetected && (
                    <span className="rounded-full bg-[var(--danger-soft)] px-2.5 py-0.5 text-[var(--danger)]">
                      自动标为高优先级
                    </span>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Composer Options Row */}
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <div className="flex items-center rounded-full liquid-subtle p-0.5">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setComposerPriority(p)}
                  className={cn(
                    'relative rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                    composerPriority === p
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
                  )}
                >
                  {composerPriority === p && (
                    <motion.span
                      layoutId="todo-composer-priority"
                      transition={mt.pill}
                      className="absolute inset-0 rounded-full bg-[var(--glass-bg-elevated)] border border-[var(--glass-border-strong)]"
                    />
                  )}
                  <span className="relative z-10">
                    {p === 'high' ? '高优先' : p === 'medium' ? '中优先' : '低优先'}
                  </span>
                </button>
              ))}
            </div>

            <input
              type="datetime-local"
              value={composerDueAt}
              onChange={(e) => setComposerDueAt(e.target.value)}
              aria-label="截止时间"
              className="h-7 rounded-full liquid-subtle px-2.5 text-[12px] text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)]"
            />

            <div className="w-[152px]">
              <GlassSelect
                value={composerCourseTag || '__none__'}
                onValueChange={(v) => setComposerCourseTag(v === '__none__' ? '' : v)}
                options={[
                  { value: '__none__', label: '不关联课程' },
                  ...courseTagOptions.map((c) => ({ value: c, label: c })),
                ]}
                className="h-7 rounded-full text-[12px] px-2.5"
              />
            </div>

            <div className="w-[112px]">
              <GlassSelect
                value={composerRepeat}
                onValueChange={(v) => setComposerRepeat(v as TodoRepeatRule)}
                options={[
                  { value: 'none', label: '不重复' },
                  { value: 'daily', label: '每天重复' },
                  { value: 'weekly', label: '每周重复' },
                ]}
                className="h-7 rounded-full text-[12px] px-2.5"
              />
            </div>
          </div>
        </form>

        {/* List Header + Search & Sort */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
              {activeListLabel}
            </h3>
            {selectedCourseTag && (
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                {selectedCourseTag}
              </span>
            )}
            <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
              {filteredTodos.length} 项
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索任务..."
                className="h-8 w-[170px] rounded-full liquid-subtle pl-8 pr-3 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="w-[122px]">
              <GlassSelect
                value={sortMode}
                onValueChange={(v) => setSortMode(v as SortMode)}
                options={[
                  { value: 'smart', label: '智能排序' },
                  { value: 'due', label: '按截止时间' },
                  { value: 'priority', label: '按优先级' },
                  { value: 'newest', label: '按创建时间' },
                ]}
                className="h-8 rounded-full text-[12px] px-3"
              />
            </div>

            {activeList === 'done' && counts.done > 0 && (
              <ConfirmDeleteButton
                label="清空已完成"
                confirmLabel="确认清空？"
                resetKey={`${activeList}:${counts.done}`}
                size="sm"
                className="h-8"
                onConfirm={handleClearCompleted}
              />
            )}
          </div>
        </div>

        {/* Scrollable Task Cards (popLayout + flex gap = zero stall when switching filters!) */}
        <LayoutGroup id="todo-workspace-list">
          <div className="relative flex-1 overflow-y-auto overflow-x-hidden -mx-2 px-2 pb-4 flex flex-col gap-2">
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredTodos.length === 0 ? (
                <motion.div
                  key="empty-todo-workspace"
                  layout="position"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: mt.isInstant ? 0.001 : 0.12 } }}
                  transition={mt.listItem}
                  className="flex flex-col items-center justify-center rounded-[24px] liquid-glass-panel py-16 px-6 text-center"
                >
                  <CheckCircle2 className="h-10 w-10 text-[var(--accent)] opacity-60 mb-3" />
                  <p className="text-[15px] font-medium text-[var(--text-primary)]">
                    {activeList === 'done' ? '暂无已完成的待办记录' : '当前分组下没有待办任务'}
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--text-tertiary)]">
                    {activeList === 'fromNotes'
                      ? '去智能便签写下灵感，Classpane 会自动识别并推荐迁移到这里'
                      : '在上方输入框键入任务（可直接带日期时间）即可秒建待办'}
                  </p>
                  {activeList === 'fromNotes' && (
                    <button
                      type="button"
                      onClick={() => setActivePage('notes')}
                      className="mt-4 rounded-full bg-[var(--accent-soft)] px-4 py-1.5 text-[12px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors cursor-pointer"
                    >
                      前往智能便签
                    </button>
                  )}
                </motion.div>
              ) : (
                filteredTodos.map((todo) => (
                  <TodoTaskRow
                    key={todo.id}
                    todo={todo}
                    now={now}
                    maxOverdueRepeats={settings.overdueMaxRepeats ?? 6}
                    mt={mt}
                    rem={todoReminderMap.get(todo.id)}
                    onToggle={() => toggleTodo(todo.id)}
                    onEdit={() => setEditingTodo(todo)}
                    onSnooze={(mins) => snoozeTodo(todo.id, mins)}
                    onJumpToNote={(noteId) => navigateAndFocus('notes', { type: 'note', id: noteId })}
                    onDelete={() => {
                      deleteTodo(todo.id);
                      toast('已删除待办');
                    }}
                  />
                ))
              )}
            </AnimatePresence>
          </div>
        </LayoutGroup>
      </section>

      {/* ==================== Full Detail Todo Editor Dialog ==================== */}
      {editingTodo && (
        <TodoEditDialog
          todo={editingTodo}
          courseTagOptions={courseTagOptions}
          onClose={() => setEditingTodo(null)}
          onSave={(updated) => {
            upsertTodo(updated);
            setEditingTodo(null);
            toast.success('待办已更新');
          }}
          onDelete={() => {
            deleteTodo(editingTodo.id);
            setEditingTodo(null);
            toast('已删除待办');
          }}
        />
      )}
    </div>
  );
};

const TodoTaskRow: React.FC<{
  todo: TodoItem;
  now: Date;
  maxOverdueRepeats: number;
  mt: MotionTokens;
  rem?: { fireAt: Date; isSmartAdjusted: boolean; smartReason: string; isOverdueFollowUp?: boolean };
  onToggle: () => void;
  onEdit: () => void;
  onSnooze: (mins: number) => void;
  onJumpToNote?: (noteId: string) => void;
  onDelete: () => void;
}> = ({ todo, now, maxOverdueRepeats, mt, rem, onToggle, onEdit, onSnooze, onJumpToNote, onDelete }) => {
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);

  const isOverdue = !todo.isCompleted && Boolean(todo.dueAt && new Date(todo.dueAt).getTime() < now.getTime());
  const dueDisplay = todo.dueAt ? `${todo.dueAt.slice(5, 10)} ${todo.dueAt.slice(11, 16)}` : '';
  const pMeta = PRIORITY_META[todo.priority];

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: mt.isInstant ? 0.001 : 0.13, ease: SMOOTH_EASE } }}
      transition={mt.listItem}
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onEdit();
        }
      }}
      className={cn(
        'group relative flex w-full items-start gap-3 rounded-[20px] liquid-glass-panel p-3.5 pl-4 hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
        todo.isCompleted && 'opacity-60'
      )}
    >
      {/* Left Priority Hairline */}
      <span
        className="absolute left-0 top-3.5 bottom-3.5 w-[3px] rounded-r-full"
        style={{ backgroundColor: todo.isCompleted ? 'rgba(148,163,184,0.4)' : pMeta.color }}
      />

      <SpringCheckbox
        checked={todo.isCompleted}
        onChange={onToggle}
        priority={todo.priority}
        className="mt-0.5"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p
            className={cn(
              'text-[14px] font-semibold leading-snug text-[var(--text-primary)]',
              todo.isCompleted && 'line-through text-[var(--text-tertiary)]'
            )}
          >
            {todo.title}
          </p>

          {/* Hover Quick Actions (stays fully visible when ConfirmDeleteButton is armed) */}
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'flex shrink-0 items-center gap-1 transition-opacity',
              deleteArmed ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
            )}
          >
            {!todo.isCompleted && (
              <GlassPopover open={snoozeOpen} onOpenChange={setSnoozeOpen}>
                <GlassPopoverTrigger asChild>
                  <button
                    type="button"
                    title="推迟提醒"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <AlarmClock className="h-3.5 w-3.5" />
                  </button>
                </GlassPopoverTrigger>
                <GlassPopoverContent align="end" className="w-[164px] p-2 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                    稍后提醒
                  </p>
                  {[
                    { label: '推迟 15 分钟', mins: 15 },
                    { label: '推迟 1 小时', mins: 60 },
                    { label: '推迟 3 小时', mins: 180 },
                  ].map((opt) => (
                    <button
                      key={opt.mins}
                      type="button"
                      onClick={() => {
                        onSnooze(opt.mins);
                        setSnoozeOpen(false);
                      }}
                      className="flex w-full items-center rounded-xl px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </GlassPopoverContent>
              </GlassPopover>
            )}

            <GlassTooltip label="编辑详情与提醒规则">
              <button
                type="button"
                onClick={onEdit}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </GlassTooltip>

            <ConfirmDeleteButton
              iconOnly
              size="xs"
              variant="rounded"
              title="删除待办"
              confirmLabel="确认删除？"
              resetKey={todo.id}
              onArmedChange={setDeleteArmed}
              onConfirm={onDelete}
            />
          </div>
        </div>

        {todo.description && (
          <p className="mt-1 text-[12px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
            {todo.description}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={cn('rounded-full border px-2 py-0.5 font-medium', pMeta.pillClass)}>
            {pMeta.label}
          </span>

          {dueDisplay ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 tabular-nums',
                isOverdue
                  ? 'bg-[var(--danger-soft)] text-[var(--danger)] font-semibold'
                  : 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]'
              )}
            >
              <Clock className="h-3 w-3" />
              {isOverdue ? `已逾期 · ${dueDisplay}` : `截止 ${dueDisplay}`}
            </span>
          ) : (
            <span className="rounded-full bg-[var(--glass-bg-subtle)] px-2 py-0.5 text-[var(--text-tertiary)]">
              未定时（随时待办）
            </span>
          )}

          {rem && !todo.isCompleted && (
            <GlassTooltip label={rem.smartReason || '智能提醒已安排'}>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent)] tabular-nums">
                <Bell className="h-3 w-3" />
                {formatHM(rem.fireAt)} {rem.isOverdueFollowUp ? '追催' : '提醒'}{rem.isSmartAdjusted ? '（已避课）' : ''}
              </span>
            </GlassTooltip>
          )}

          {!todo.isCompleted && (todo.overdueRemindCount ?? 0) > 0 && (
            <GlassTooltip
              label={`按紧急度每 ${resolveOverdueIntervalMinutes(todo, now)} 分钟自动追催（上限 ${maxOverdueRepeats} 次，标为完成后停止）`}
            >
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold tabular-nums',
                  isOverdue
                    ? 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger-border)]'
                    : 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning-border)]'
                )}
              >
                <Bell className="h-3 w-3" />
                {isOverdue ? `已逾期提醒 ${todo.overdueRemindCount} 次` : `已追催 ${todo.overdueRemindCount} 次`}
              </span>
            </GlassTooltip>
          )}

          {todo.courseTag && (
            <span className="rounded-full bg-[var(--glass-bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
              {todo.courseTag}
            </span>
          )}

          {todo.repeatRule !== 'none' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--glass-bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
              <Repeat className="h-3 w-3" />
              {REPEAT_LABEL[todo.repeatRule]}
            </span>
          )}

          {todo.sourceNoteId && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (todo.sourceNoteId) onJumpToNote?.(todo.sourceNoteId);
              }}
              title="点击前往查看关联智能便签"
              className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-medium text-[var(--success)] hover:brightness-110 transition cursor-pointer"
            >
              来自智能便签 ↗
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

const TodoEditDialog: React.FC<{
  todo: TodoItem;
  courseTagOptions: string[];
  onClose: () => void;
  onSave: (todo: TodoItem) => void;
  onDelete: () => void;
}> = ({ todo, courseTagOptions, onClose, onSave, onDelete }) => {
  const [draft, setDraft] = useState<TodoItem>(todo);

  return (
    <GlassDialog
      open={true}
      onOpenChange={(v) => !v && onClose()}
      title="编辑待办与智能提醒"
      subtitle="支持自定义时间、课程关联、周期重复以及智能避开上课提醒"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <div>
          <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">任务标题</label>
          <GlassInput
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="输入待办标题"
          />
        </div>

        <div>
          <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">备注说明</label>
          <textarea
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            rows={3}
            placeholder="补充任务细节、提交链接或参考资料..."
            className="w-full rounded-xl liquid-subtle px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] resize-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="min-w-0">
            <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">优先级</label>
            <GlassSelect
              value={draft.priority}
              onValueChange={(v) => setDraft({ ...draft, priority: v as TodoPriority })}
              options={[
                { value: 'low', label: '低优先级' },
                { value: 'medium', label: '中优先级' },
                { value: 'high', label: '高优先级' },
              ]}
            />
          </div>
          <div className="min-w-0">
            <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">重复周期</label>
            <GlassSelect
              value={draft.repeatRule}
              onValueChange={(v) => setDraft({ ...draft, repeatRule: v as TodoRepeatRule })}
              options={[
                { value: 'none', label: '不重复' },
                { value: 'daily', label: '每天' },
                { value: 'weekly', label: '每周' },
              ]}
            />
          </div>
          <div className="min-w-0">
            <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">关联课程</label>
            <GlassSelect
              value={draft.courseTag || '__none__'}
              onValueChange={(v) => setDraft({ ...draft, courseTag: v === '__none__' ? '' : v })}
              options={[
                { value: '__none__', label: '无关联' },
                ...courseTagOptions.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">截止时间</label>
            <GlassInput
              type="datetime-local"
              value={draft.dueAt || ''}
              onChange={(e) => setDraft({ ...draft, dueAt: e.target.value || null })}
              className="text-[12px]"
            />
          </div>
          <div>
            <label className="text-[12px] font-medium text-[var(--text-secondary)] mb-1 block">自主提醒时间</label>
            <GlassInput
              type="datetime-local"
              value={draft.reminderAt || ''}
              onChange={(e) => setDraft({ ...draft, reminderAt: e.target.value || null })}
              className="text-[12px]"
            />
          </div>
        </div>

        <div className="rounded-2xl liquid-subtle p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-medium text-[var(--text-primary)]">启用智能提醒</p>
              <p className="text-[11px] text-[var(--text-tertiary)]">未设置自主提醒时，自动在截止前适时推送通知</p>
            </div>
            <GlassSwitch
              checked={draft.useSmartReminder}
              onCheckedChange={(v) => setDraft({ ...draft, useSmartReminder: v })}
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--glass-border)]">
            <div>
              <p className="text-[13px] font-medium text-[var(--text-primary)]">智能避开上课时间</p>
              <p className="text-[11px] text-[var(--text-tertiary)]">若提醒恰好落正在上课期间，自动顺延至下课后</p>
            </div>
            <GlassSwitch
              checked={draft.avoidClassConflict}
              onCheckedChange={(v) => setDraft({ ...draft, avoidClassConflict: v })}
            />
          </div>
        </div>

        {!draft.isCompleted && (draft.overdueRemindCount ?? 0) > 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] px-3.5 py-2 text-[12px] text-[var(--danger)]">
            <Bell className="h-3.5 w-3.5 shrink-0" />
            <span>
              已触发逾期自动追催 {draft.overdueRemindCount} 次（调整截止/提醒时间或标记完成后计数将自动清零）
            </span>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <ConfirmDeleteButton
            label="删除此待办"
            confirmLabel="确认删除？"
            resetKey={todo.id}
            variant="pill"
            size="md"
            onConfirm={onDelete}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => draft.title.trim() && onSave({ ...draft, title: draft.title.trim() })}
              className="rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-[var(--on-accent)] hover:brightness-110 cursor-pointer"
            >
              保存修改
            </button>
          </div>
        </div>
      </div>
    </GlassDialog>
  );
};
