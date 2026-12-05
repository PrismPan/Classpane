import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Archive,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  ListTodo,
  Pin,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore, useMinuteClock } from '../state/AppStore';
import type { NoteColorTag, SmartSuggestion, StickyNote } from '../core/types';
import { getWeekNumber } from '../core/calendarEngine';
import { analyzeNoteForSmartSuggestion } from '../core/smartNoteNlu';
import { SMOOTH_EASE, useMotionTokens } from '../core/motionPresets';
import { cn, ConfirmDeleteButton } from './ui/GlassPrimitives';
import { SmartConfirmSheet } from './SmartConfirmSheet';

const NOTE_PALETTE: Array<{ tag: NoteColorTag; dot: string; tint: string }> = [
  { tag: 'default', dot: '#94A3B8', tint: '' },
  { tag: 'sky', dot: '#38BDF8', tint: 'rgba(56, 189, 248, 0.08)' },
  { tag: 'violet', dot: '#A78BFA', tint: 'rgba(167, 139, 250, 0.09)' },
  { tag: 'mint', dot: '#34D399', tint: 'rgba(52, 211, 153, 0.08)' },
  { tag: 'amber', dot: '#FBBF24', tint: 'rgba(251, 191, 36, 0.08)' },
  { tag: 'rose', dot: '#FB7185', tint: 'rgba(251, 113, 133, 0.08)' },
];

export const SmartNotesStudio: React.FC = () => {
  const {
    notes,
    courses,
    tempEntries,
    periodSlots,
    settings,
    focusTarget,
    clearFocusTarget,
    navigateAndFocus,
    upsertNote,
    deleteNote,
    migrateNoteToTodo,
    migrateNoteToTempSchedule,
    setActivePage,
  } = useAppStore();
  const { minuteKey } = useMinuteClock();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  const [filter, setFilter] = useState<'active' | 'pinned' | 'archived'>('active');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmSuggestion, setConfirmSuggestion] = useState<SmartSuggestion | null>(null);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (filter === 'pinned' && (n.isArchived || !n.isPinned)) return false;
        if (filter === 'archived' && !n.isArchived) return false;
        if (filter === 'active' && n.isArchived) return false;
        if (!q) return true;
        return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, filter, query]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? filteredNotes[0] ?? null,
    [notes, selectedId, filteredNotes]
  );

  useEffect(() => {
    if (focusTarget?.type === 'note') {
      const target = notes.find((n) => n.id === focusTarget.id);
      if (target) {
        if (target.isArchived) setFilter('archived');
        else setFilter('active');
        setQuery('');
        setSelectedId(target.id);
      }
      clearFocusTarget();
    }
  }, [focusTarget, notes, clearFocusTarget]);

  useEffect(() => {
    if (!selectedId && filteredNotes.length > 0) setSelectedId(filteredNotes[0].id);
  }, [selectedId, filteredNotes]);

  const noteSuggestionsMap = useMemo(() => {
    const map = new Map<string, SmartSuggestion | null>();
    const refNow = new Date();
    for (const n of notes) {
      if (n.linkedType !== 'none') {
        map.set(n.id, null);
      } else {
        map.set(
          n.id,
          analyzeNoteForSmartSuggestion(n.title, n.content, courses, periodSlots, refNow, n.dismissedSuggestionSignature)
        );
      }
    }
    return map;
  }, [notes, courses, periodSlots, minuteKey]);

  const liveSuggestion = selectedNote ? (noteSuggestionsMap.get(selectedNote.id) ?? null) : null;

  const createNewNote = () => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `n_${crypto.randomUUID().slice(0, 8)}`
        : `n_${Math.random().toString(36).slice(2, 9)}`;
    const n: StickyNote = {
      id,
      title: '',
      content: '',
      colorTag: 'default',
      isPinned: false,
      isArchived: false,
      linkedType: 'none',
      linkedSummary: '',
      dismissedSuggestionSignature: '',
      updatedAt: new Date().toISOString(),
    };
    upsertNote(n);
    setFilter('active');
    setSelectedId(n.id);
  };

  const selectedTint = NOTE_PALETTE.find((p) => p.tag === (selectedNote?.colorTag ?? 'default'))?.tint || '';

  return (
    <div className="flex flex-1 min-h-0 gap-4">
      {/* Left Notes List Rail */}
      <div className="flex w-[320px] shrink-0 flex-col rounded-[26px] liquid-glass-panel p-4 min-h-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">智能便签</h2>
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={createNewNote}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>新建</span>
          </motion.button>
        </div>

        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索便签内容..."
            className="h-9 w-full rounded-xl liquid-subtle pl-8 pr-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex items-center gap-1 mb-3">
          {([
            ['active', '活跃'],
            ['pinned', '置顶'],
            ['archived', '归档'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                'relative rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                filter === key
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)]'
              )}
            >
              {filter === key && (
                <motion.span
                  layoutId="notes-filter-pill"
                  transition={mt.pill}
                  className="absolute inset-0 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/35"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        <LayoutGroup id="notes-list-rail">
          <div className="relative flex-1 overflow-y-auto overflow-x-hidden flex flex-col gap-2 pr-0.5 pb-2">
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredNotes.map((note) => {
                const isSelected = selectedNote?.id === note.id;
                const tint = NOTE_PALETTE.find((p) => p.tag === note.colorTag)?.tint || '';
                const sug = noteSuggestionsMap.get(note.id) ?? null;

                return (
                  <motion.button
                    key={note.id}
                    type="button"
                    layout="position"
                    initial={{ opacity: 0, y: 5, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96, transition: { duration: mt.isInstant ? 0.001 : 0.12, ease: SMOOTH_EASE } }}
                    transition={mt.listItem}
                    onClick={() => setSelectedId(note.id)}
                    style={{ backgroundColor: tint || undefined }}
                    className={cn(
                      'w-full shrink-0 rounded-2xl p-3 text-left liquid-subtle transition-colors cursor-pointer',
                      isSelected ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/35' : 'hover:border-[var(--glass-border-strong)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {note.title || '无标题便签'}
                      </span>
                      {note.isPinned && (
                        <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                          置顶
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12px] text-[var(--text-secondary)]">
                      {note.content || '空白便签，点击开始记录...'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {note.linkedType !== 'none' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {note.linkedType === 'todo' ? '已关联待办' : '已关联临时课表'}
                        </span>
                      ) : sug ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                          <Sparkles className="h-2.5 w-2.5" />
                          {sug.intentType === 'tempSchedule' ? '可加入临时课表' : '可迁移到待办'}
                        </span>
                      ) : null}
                    </div>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </LayoutGroup>
      </div>

      {/* Right Spacious Glass Studio Editor */}
      <div
        style={{ backgroundImage: selectedTint ? `linear-gradient(180deg, ${selectedTint}, transparent 45%)` : undefined }}
        className="flex flex-1 flex-col min-w-0 rounded-[26px] liquid-glass-panel p-6 overflow-hidden"
      >
        {!selectedNote ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="text-[15px] text-[var(--text-secondary)]">选择左侧便签或新建一条记录</p>
          </div>
        ) : (
          <>
            {/* Top Editor Toolbar */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                {NOTE_PALETTE.map((p) => (
                  <button
                    key={p.tag}
                    type="button"
                    onClick={() => upsertNote({ ...selectedNote, colorTag: p.tag })}
                    className={cn(
                      'h-4 w-4 rounded-full transition-transform hover:scale-125 cursor-pointer',
                      selectedNote.colorTag === p.tag && 'ring-2 ring-offset-2 ring-offset-transparent ring-[var(--text-primary)] scale-110'
                    )}
                    style={{ backgroundColor: p.dot }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => upsertNote({ ...selectedNote, isPinned: !selectedNote.isPinned })}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] transition-colors cursor-pointer',
                    selectedNote.isPinned
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Pin className="h-3.5 w-3.5" />
                  <span>{selectedNote.isPinned ? '已置顶' : '置顶'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => upsertNote({ ...selectedNote, isArchived: !selectedNote.isArchived })}
                  className="inline-flex items-center gap-1 rounded-full liquid-subtle px-3 py-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>{selectedNote.isArchived ? '恢复' : '归档'}</span>
                </button>
                <ConfirmDeleteButton
                  label="删除"
                  confirmLabel="确认删除？"
                  resetKey={selectedNote.id}
                  size="sm"
                  className="py-1"
                  onConfirm={() => {
                    deleteNote(selectedNote.id);
                    setSelectedId(null);
                    toast('已删除便签');
                  }}
                />
              </div>
            </div>

            <input
              value={selectedNote.title}
              onChange={(e) => upsertNote({ ...selectedNote, title: e.target.value })}
              placeholder="便签标题..."
              className="w-full bg-transparent font-display text-[22px] font-semibold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none mb-3"
            />

            <textarea
              value={selectedNote.content}
              onChange={(e) => upsertNote({ ...selectedNote, content: e.target.value })}
              placeholder={'自由记录校园灵感、临时补课或待办计划...\n试试输入：“今天下午去外面看看” 或 “下午要补高数课”，下方将自动滑出智能联动胶囊。'}
              className="flex-1 w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
            />

            {/* Linked Status Banner */}
            <AnimatePresence initial={false}>
              {selectedNote.linkedType !== 'none' && (
                <motion.div
                  key="linked-status-banner"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={mt.collapse}
                  className="overflow-hidden shrink-0"
                >
                  <div className="mt-3 flex items-center justify-between rounded-2xl bg-[var(--success-soft)] border border-[var(--success-border)] px-4 py-2.5">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--success)]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{selectedNote.linkedSummary || '已成功关联同步'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedNote.linkedType === 'todo' && selectedNote.linkedId) {
                          navigateAndFocus('todo', { type: 'todo', id: selectedNote.linkedId, openEdit: true });
                        } else if (selectedNote.linkedType === 'tempSchedule' && selectedNote.linkedId) {
                          const entry = tempEntries.find((t) => t.id === selectedNote.linkedId);
                          if (entry) {
                            const week = Math.max(1, getWeekNumber(entry.date, settings));
                            navigateAndFocus('timetable', { type: 'timetable', week });
                          } else {
                            setActivePage('timetable');
                          }
                        } else {
                          setActivePage(selectedNote.linkedType === 'todo' ? 'todo' : 'timetable');
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--success)] hover:underline cursor-pointer"
                    >
                      <span>前往查看</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Proactive Smart Suggestion Capsule: Stable Outer Shell + Smooth Inner Crossfade (Zero Stumble/Jump!) */}
            <AnimatePresence initial={false}>
              {liveSuggestion && (
                <motion.div
                  key="note-suggestion-shell"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={mt.collapse}
                  className="overflow-hidden shrink-0"
                >
                  <div className="mt-4 rounded-2xl liquid-glass-elevated border-[var(--accent)]/55 px-4 py-3 ring-1 ring-[var(--accent)]/25">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={liveSuggestion.signature}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -3 }}
                        transition={mt.contentSwap}
                        className="flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--on-accent)]">
                              <Sparkles className="h-3 w-3" />
                              {liveSuggestion.intentType === 'tempSchedule' ? '智能识别临时课表' : '智能识别待办事项'}
                            </span>
                            <span className="text-[12px] text-[var(--accent)] font-medium">{liveSuggestion.reason}</span>
                          </div>
                          <p className="mt-1.5 text-[13px] text-[var(--text-primary)]">{liveSuggestion.detailPreview}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => setConfirmSuggestion(liveSuggestion)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_18px_var(--accent-glow)] cursor-pointer"
                          >
                            {liveSuggestion.intentType === 'tempSchedule' ? (
                              <CalendarPlus className="h-3.5 w-3.5" />
                            ) : (
                              <ListTodo className="h-3.5 w-3.5" />
                            )}
                            <span>{liveSuggestion.intentType === 'tempSchedule' ? '添加到临时课表' : '迁移到 To-Do'}</span>
                          </motion.button>
                          <button
                            type="button"
                            onClick={() => upsertNote({ ...selectedNote, dismissedSuggestionSignature: liveSuggestion.signature })}
                            className="rounded-full px-3 py-2 text-[12px] text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            忽略
                          </button>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>

      {/* Confirmation Sheet Dialog */}
      {confirmSuggestion && selectedNote && (
        <SmartConfirmSheet
          open={Boolean(confirmSuggestion)}
          onOpenChange={(v) => !v && setConfirmSuggestion(null)}
          suggestion={confirmSuggestion}
          sourceNote={selectedNote}
          policy={settings.noteMigrationMode}
          onConfirmTodo={(todo) => {
            migrateNoteToTodo(selectedNote, todo);
            setConfirmSuggestion(null);
          }}
          onConfirmTemp={(entry) => {
            migrateNoteToTempSchedule(selectedNote, entry);
            setConfirmSuggestion(null);
          }}
        />
      )}
    </div>
  );
};
