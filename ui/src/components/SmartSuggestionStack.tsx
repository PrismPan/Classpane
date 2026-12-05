import React, { useEffect, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  ArrowUpRight,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Layers,
  ListTodo,
  Sparkles,
  X,
} from 'lucide-react';
import type { SmartSuggestion, StickyNote } from '../core/types';
import { useAppStore } from '../state/AppStore';
import { SMOOTH_EASE, useMotionTokens } from '../core/motionPresets';
import { cn, GlassTooltip } from './ui/GlassPrimitives';
import { SmartConfirmSheet } from './SmartConfirmSheet';

export interface NoteSuggestionItem {
  note: StickyNote;
  suggestion: SmartSuggestion;
}

/**
 * Frameless, zero-background editorial smart suggestion stack anchored cleanly below the Hero weather block.
 * - 0 items: renders nothing (0px footprint)
 * - 1 item: renders a clean frameless inline row hugging its own content
 * - >1 items: stacks cleanly into 1 primary row + compact "+N 条展开 ▾" capsule, dynamically expanding downward into breathing space
 */
export const SmartSuggestionStack: React.FC<{
  items: NoteSuggestionItem[];
}> = ({ items }) => {
  const { settings, upsertNote, migrateNoteToTodo, migrateNoteToTempSchedule, navigateAndFocus } = useAppStore();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const [expanded, setExpanded] = useState(false);
  const [activeConfirm, setActiveConfirm] = useState<NoteSuggestionItem | null>(null);

  useEffect(() => {
    if (items.length <= 1 && expanded) {
      setExpanded(false);
    }
  }, [items.length, expanded]);

  if (items.length === 0) {
    return null;
  }

  const hasMultiple = items.length > 1;
  const primaryItem = items[0];
  const extraItems = items.slice(1);

  const dismissItem = (item: NoteSuggestionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    upsertNote({
      ...item.note,
      dismissedSuggestionSignature: item.suggestion.signature,
    });
  };

  const renderFramelessRow = (item: NoteSuggestionItem, isPrimary: boolean) => {
    const isTemp = item.suggestion.intentType === 'tempSchedule';
    return (
      <motion.div
        key={`${item.note.id}:${item.suggestion.signature}`}
        layout="position"
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, transition: { duration: mt.isInstant ? 0.001 : 0.12, ease: SMOOTH_EASE } }}
        transition={mt.listItem}
        className="group flex flex-wrap items-center gap-x-2.5 gap-y-1 py-1 text-[13px] max-w-full"
      >
        <button
          type="button"
          onClick={() => navigateAndFocus('notes', { type: 'note', id: item.note.id })}
          className="inline-flex min-w-0 max-w-full items-center gap-2 text-left cursor-pointer"
        >
          <span
            className={cn(
              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
              isTemp ? 'bg-[var(--schedule-soft)] text-[var(--schedule)]' : 'bg-[var(--accent-soft)] text-[var(--accent)]'
            )}
          >
            {isTemp ? <CalendarPlus className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
          </span>
          {isPrimary && (
            <span className="shrink-0 text-[12px] font-medium text-[var(--text-tertiary)]">
              智能建议
            </span>
          )}
          <span className="truncate font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
            {item.suggestion.actionChipText}
          </span>
          {item.note.title && (
            <span className="hidden md:inline truncate max-w-[140px] text-[12px] text-[var(--text-tertiary)]">
              · {item.note.title}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={(e) => {
              e.stopPropagation();
              setActiveConfirm(item);
            }}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer',
              isTemp
                ? 'bg-[var(--schedule-soft)] text-[var(--schedule)] hover:bg-[var(--schedule)] hover:text-white'
                : 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)]'
            )}
          >
            {isTemp ? <CalendarPlus className="h-3 w-3" /> : <ListTodo className="h-3 w-3" />}
            <span>{isTemp ? '加补课' : '转待办'}</span>
          </motion.button>

          <GlassTooltip label="前往便签查看详情">
            <button
              type="button"
              onClick={() => navigateAndFocus('notes', { type: 'note', id: item.note.id })}
              className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-tertiary)] opacity-55 hover:opacity-100 hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </GlassTooltip>

          <GlassTooltip label="忽略此条建议">
            <button
              type="button"
              onClick={(e) => dismissItem(item, e)}
              className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-tertiary)] opacity-45 group-hover:opacity-90 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] transition-all cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </GlassTooltip>

          {isPrimary && hasMultiple && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setExpanded((v) => !v)}
              className="ml-1 inline-flex items-center gap-1 rounded-full border border-[var(--glass-border-strong)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <Layers className="h-3 w-3 text-[var(--accent)]" />
              <span>{expanded ? '收起堆叠' : `+${extraItems.length} 条展开`}</span>
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </motion.button>
          )}
        </div>
      </motion.div>
    );
  };

  return (
    <LayoutGroup id="home-smart-suggestions">
      <section aria-label="智能建议" className="glass-legible-text shrink-0 w-fit max-w-full mt-2.5 pr-4">
        {/* Primary frameless suggestion row directly below the Hero weather line */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${primaryItem.note.id}:${primaryItem.suggestion.signature}`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 3 }}
            transition={mt.contentSwap}
          >
            {renderFramelessRow(primaryItem, true)}
          </motion.div>
        </AnimatePresence>

        {/* Smooth cubic-bezier downward expansion for stacked extra suggestions */}
        <AnimatePresence initial={false}>
          {hasMultiple && expanded && (
            <motion.div
              key="expanded-extra-suggestions"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={mt.collapse}
              className="overflow-hidden"
            >
              <div className="relative mt-1.5 ml-2.5 max-h-[190px] overflow-y-auto border-l-2 border-[var(--accent)]/35 pl-3 flex flex-col gap-1">
                <AnimatePresence mode="popLayout" initial={false}>
                  {extraItems.map((item) => renderFramelessRow(item, false))}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {activeConfirm && (
          <SmartConfirmSheet
            open={Boolean(activeConfirm)}
            onOpenChange={(v) => !v && setActiveConfirm(null)}
            suggestion={activeConfirm.suggestion}
            sourceNote={activeConfirm.note}
            policy={settings.noteMigrationMode}
            onConfirmTodo={(todo) => {
              migrateNoteToTodo(activeConfirm.note, todo);
              setActiveConfirm(null);
            }}
            onConfirmTemp={(entry) => {
              migrateNoteToTempSchedule(activeConfirm.note, entry);
              setActiveConfirm(null);
            }}
          />
        )}
      </section>
    </LayoutGroup>
  );
};
