import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarPlus, ListTodo, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import { analyzeNoteForSmartSuggestion } from '../core/smartNoteNlu';
import { useMotionTokens } from '../core/motionPresets';
import type { StickyNote } from '../core/types';
import { GlassDialog } from './ui/GlassPrimitives';
import { SmartConfirmSheet } from './SmartConfirmSheet';

export const QuickNoteModal: React.FC = () => {
  const {
    quickNoteOpen,
    setQuickNoteOpen,
    courses,
    periodSlots,
    settings,
    upsertNote,
    migrateNoteToTodo,
    migrateNoteToTempSchedule,
  } = useAppStore();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  const [text, setText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [savedDraftNote, setSavedDraftNote] = useState<StickyNote | null>(null);

  const suggestion = useMemo(
    () => analyzeNoteForSmartSuggestion('', text, courses, periodSlots, new Date()),
    [text, courses, periodSlots]
  );

  const buildDraftNote = (): StickyNote => ({
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `n_${crypto.randomUUID().slice(0, 8)}`
        : `n_${Math.random().toString(36).slice(2, 9)}`,
    title: text.trim().slice(0, 12),
    content: text.trim(),
    colorTag: suggestion?.intentType === 'tempSchedule' ? 'violet' : 'sky',
    isPinned: false,
    isArchived: false,
    linkedType: 'none',
    linkedSummary: '',
    dismissedSuggestionSignature: '',
    updatedAt: new Date().toISOString(),
  });

  const savePlainNote = () => {
    if (!text.trim()) return;
    upsertNote(buildDraftNote());
    setText('');
    setQuickNoteOpen(false);
    toast.success('已保存到智能便签');
  };

  const triggerMigrate = () => {
    if (!suggestion || !text.trim()) return;
    // Keep note in draft state until user confirms migration
    setSavedDraftNote(buildDraftNote());
    setConfirmOpen(true);
  };

  return (
    <>
      <GlassDialog
        open={quickNoteOpen}
        onOpenChange={setQuickNoteOpen}
        title="随手智能便签"
        subtitle="实时离线意图识别：输入「今天下午去外面看看」或「下午要补高数课」体验自动联动"
      >
        <div className="space-y-3.5">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="记下你的想法、临时补课通知或出门计划..."
            className="w-full rounded-2xl liquid-subtle p-3.5 text-[14px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] resize-none"
          />

          {/* Stable outer shell + snappy inner content crossfade (prevents double-stack jump while typing) */}
          <AnimatePresence initial={false}>
            {suggestion && (
              <motion.div
                key="quick-note-suggestion-shell"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={mt.collapse}
                className="overflow-hidden"
              >
                <div className="rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/50 px-3.5 py-2.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={suggestion.signature}
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={mt.contentSwap}
                      className="flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent)]">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>{suggestion.reason}</span>
                        </div>
                        <p className="text-[13px] text-[var(--text-primary)] mt-0.5">{suggestion.detailPreview}</p>
                      </div>
                      <button
                        type="button"
                        onClick={triggerMigrate}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] cursor-pointer"
                      >
                        {suggestion.intentType === 'tempSchedule' ? <CalendarPlus className="h-3.5 w-3.5" /> : <ListTodo className="h-3.5 w-3.5" />}
                        <span>{suggestion.intentType === 'tempSchedule' ? '加入临时课表' : '迁移到 To-Do'}</span>
                      </button>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setQuickNoteOpen(false)}
              className="rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] cursor-pointer"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={savePlainNote}
              className="rounded-full liquid-subtle border-[var(--glass-border-strong)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
            >
              仅保存便签
            </button>
          </div>
        </div>
      </GlassDialog>

      {confirmOpen && suggestion && (
        <SmartConfirmSheet
          open={confirmOpen}
          onOpenChange={(v) => {
            setConfirmOpen(v);
            if (!v) setSavedDraftNote(null);
          }}
          suggestion={suggestion}
          sourceNote={savedDraftNote}
          policy={settings.noteMigrationMode}
          onConfirmTodo={(todo) => {
            migrateNoteToTodo(savedDraftNote, todo);
            setConfirmOpen(false);
            setSavedDraftNote(null);
            setQuickNoteOpen(false);
            setText('');
          }}
          onConfirmTemp={(entry) => {
            migrateNoteToTempSchedule(savedDraftNote, entry);
            setConfirmOpen(false);
            setSavedDraftNote(null);
            setQuickNoteOpen(false);
            setText('');
          }}
        />
      )}
    </>
  );
};
