import { useMemo } from 'react';
import type React from 'react';
import {
  CalendarDays,
  Home,
  Info,
  ListTodo,
  NotebookPen,
  SlidersHorizontal,
} from 'lucide-react';
import { analyzeNoteForSmartSuggestion } from '../core/smartNoteNlu';
import { useAppStore, type ActivePage } from '../state/AppStore';
import { useMinuteClock } from '../state/ClockContext';

export interface NavItemConfig {
  id: ActivePage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

/**
 * Shared navigation config consumed by homepage MorphingDock and sub-page TitleBar switcher.
 */
export function useNavItems(): {
  items: NavItemConfig[];
  pendingNoteSuggestionCount: number;
  pendingTodoCount: number;
} {
  const { notes, todos, courses, periodSlots } = useAppStore();
  const { minuteNow, minuteKey } = useMinuteClock();

  const pendingNoteSuggestionCount = useMemo(
    () =>
      notes.filter((n) => {
        if (n.isArchived || n.linkedType !== 'none') return false;
        return Boolean(
          analyzeNoteForSmartSuggestion(n.title, n.content, courses, periodSlots, minuteNow, n.dismissedSuggestionSignature)
        );
      }).length,
    [notes, courses, periodSlots, minuteKey]
  );

  const pendingTodoCount = useMemo(() => todos.filter((t) => !t.isCompleted).length, [todos]);

  const items = useMemo<NavItemConfig[]>(
    () => [
      { id: 'home', label: '主页', shortLabel: '主页', icon: Home },
      { id: 'timetable', label: '完整课表', shortLabel: '课表', icon: CalendarDays },
      { id: 'todo', label: '待办清单', shortLabel: '待办', icon: ListTodo, badge: pendingTodoCount },
      { id: 'notes', label: '智能便签', shortLabel: '便签', icon: NotebookPen, badge: pendingNoteSuggestionCount },
      { id: 'settings', label: '软件设置', shortLabel: '设置', icon: SlidersHorizontal },
      { id: 'about', label: '关于软件', shortLabel: '关于', icon: Info },
    ],
    [pendingTodoCount, pendingNoteSuggestionCount]
  );

  return { items, pendingNoteSuggestionCount, pendingTodoCount };
}
