import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarPlus, CornerDownLeft, ListTodo, Maximize2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import { analyzeNoteForSmartSuggestion } from '../core/smartNoteNlu';
import { useMotionTokens } from '../core/motionPresets';
import type { StickyNote } from '../core/types';
import { GlassTooltip } from './ui/GlassPrimitives';
import { SmartConfirmSheet } from './SmartConfirmSheet';

export const InlineQuickNoteBar: React.FC = () => {
  const {
    courses,
    periodSlots,
    settings,
    upsertNote,
    migrateNoteToTodo,
    migrateNoteToTempSchedule,
    setQuickNoteOpen,
  } = useAppStore();

  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  const [text, setText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [draftNote, setDraftNote] = useState<StickyNote | null>(null);

  const liveSuggestion = useMemo(() => {
    if (!text.trim()) return null;
    return analyzeNoteForSmartSuggestion('', text, courses, periodSlots, new Date());
  }, [text, courses, periodSlots]);

  const createNoteFromText = (): StickyNote => ({
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `n_${crypto.randomUUID().slice(0, 8)}`
        : `n_${Math.random().toString(36).slice(2, 9)}`,
    title: text.trim().slice(0, 14),
    content: text.trim(),
    colorTag: liveSuggestion?.intentType === 'tempSchedule' ? 'violet' : 'sky',
    isPinned: false,
    isArchived: false,
    linkedType: 'none',
    linkedSummary: '',
    dismissedSuggestionSignature: '',
    updatedAt: new Date().toISOString(),
  });

  const handleSavePlain = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    const note = createNoteFromText();
    upsertNote(note);
    setText('');
    toast.success('已保存到智能便签', {
      description: liveSuggestion ? `主页已生成智能联动建议：${liveSuggestion.actionChipText}` : note.content,
    });
  };

  const handleOpenMigrate = () => {
    if (!liveSuggestion || !text.trim()) return;
    // Hold draft only in local modal state until confirmed; cancelling creates zero ghost notes
    setDraftNote(createNoteFromText());
    setConfirmOpen(true);
  };

  return (
    <div data-tour="home-quicknote" className="relative h-[48px] shrink-0">
      {/* Live proactive suggestion popup: stable floating shell + smooth inner crossfade */}
      <AnimatePresence initial={false}>
        {liveSuggestion && (
          <motion.div
            key="inline-quick-note-popup-shell"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={mt.modal}
            className="absolute bottom-[56px] left-0 right-0 z-30 rounded-2xl liquid-glass-dock border-[var(--accent)]/55 p-3"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={liveSuggestion.signature}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={mt.contentSwap}
                className="flex items-start justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)]">
                    <Sparkles className="h-3 w-3 shrink-0" />
                    <span className="truncate">{liveSuggestion.reason}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-[var(--text-primary)]">
                    {liveSuggestion.detailPreview}
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={handleOpenMigrate}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--on-accent)] cursor-pointer"
                >
                  {liveSuggestion.intentType === 'tempSchedule' ? (
                    <CalendarPlus className="h-3 w-3" />
                  ) : (
                    <ListTodo className="h-3 w-3" />
                  )}
                  <span>{liveSuggestion.intentType === 'tempSchedule' ? '加补课' : '转待办'}</span>
                </motion.button>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main h-[48px] Inline Quick Smart Note Bar aligned with the bottom floating Menu Orb */}
      <form
        onSubmit={handleSavePlain}
        className="flex h-[48px] w-full items-center gap-2 rounded-full liquid-glass-dock px-3 focus-within:border-[var(--accent)] transition-colors"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          <Sparkles className="h-3.5 w-3.5" />
        </span>

        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="随手智能便签，如：下午补高数课..."
          className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
        />

        {text.trim() ? (
          <GlassTooltip label="回车保存到便签">
            <motion.button
              type="submit"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] cursor-pointer"
            >
              <CornerDownLeft className="h-3.5 w-3.5 stroke-[2.5]" />
            </motion.button>
          </GlassTooltip>
        ) : (
          <GlassTooltip label="展开多行智能便签弹窗">
            <motion.button
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => setQuickNoteOpen(true)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-tertiary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </motion.button>
          </GlassTooltip>
        )}
      </form>

      {confirmOpen && liveSuggestion && (
        <SmartConfirmSheet
          open={confirmOpen}
          onOpenChange={(v) => {
            setConfirmOpen(v);
            if (!v) setDraftNote(null);
          }}
          suggestion={liveSuggestion}
          sourceNote={draftNote}
          policy={settings.noteMigrationMode}
          onConfirmTodo={(todo) => {
            migrateNoteToTodo(draftNote, todo);
            setConfirmOpen(false);
            setDraftNote(null);
            setText('');
          }}
          onConfirmTemp={(entry) => {
            migrateNoteToTempSchedule(draftNote, entry);
            setConfirmOpen(false);
            setDraftNote(null);
            setText('');
          }}
        />
      )}
    </div>
  );
};
