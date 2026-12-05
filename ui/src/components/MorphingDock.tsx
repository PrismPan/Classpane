import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, LayoutGrid } from 'lucide-react';
import { useAppStore } from '../state/AppStore';
import { useMotionTokens } from '../core/motionPresets';
import { useNavItems } from './navConfig';
import { cn, GlassTooltip } from './ui/GlassPrimitives';

export const MorphingDock: React.FC = () => {
  const { activePage, setActivePage, settings, dockExpanded: expanded, setDockExpanded: setExpanded } = useAppStore();
  const { items: navItems, pendingNoteSuggestionCount } = useNavItems();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  if (activePage !== 'home') {
    return null;
  }

  return (
    <div data-tour="home-dock" className="pointer-events-none fixed bottom-5 left-5 xl:left-6 z-40 flex items-center gap-2.5">
      {/* Signature Floating Circular Menu Orb */}
      <GlassTooltip label={expanded ? '收起悬浮菜单' : '展开悬浮功能菜单'}>
        <motion.button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.92 }}
          className={cn(
            'pointer-events-auto relative flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full liquid-glass-dock cursor-pointer transition-all',
            expanded
              ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/35'
              : 'hover:border-[var(--accent)]'
          )}
        >
          <span className="text-[var(--accent)]">
            {expanded ? <ChevronLeft className="h-5 w-5" /> : <LayoutGrid className="h-5 w-5" />}
          </span>
          {!expanded && pendingNoteSuggestionCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-bold text-[var(--on-accent)]">
              {pendingNoteSuggestionCount}
            </span>
          )}
        </motion.button>
      </GlassTooltip>

      {/* Pure Floating Horizontal Secondary Menu Bar (no layout space stolen) */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.nav
            key="floating-secondary-dock"
            initial={{ opacity: 0, x: -14, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -12, scale: 0.96 }}
            transition={mt.modal}
            style={{ transformOrigin: 'left center' }}
            className="pointer-events-auto"
          >
            <div className="inline-flex h-[48px] items-center gap-0.5 xl:gap-1 rounded-full liquid-glass-dock px-1.5 xl:px-2 whitespace-nowrap">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ y: -1.5 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setActivePage(item.id)}
                    className={cn(
                      'relative flex h-[36px] shrink-0 items-center gap-1.5 xl:gap-2 rounded-full px-2.5 xl:px-3.5 text-[13px] font-medium transition-colors cursor-pointer',
                      isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="morphing-dock-active"
                        transition={mt.pill}
                        className="absolute inset-0 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/40"
                      />
                    )}
                    <Icon className={cn('relative z-10 h-4 w-4 shrink-0', isActive && 'text-[var(--accent)]')} />
                    <span className="relative z-10 hidden xl:inline">{item.label}</span>
                    <span className="relative z-10 xl:hidden">{item.shortLabel}</span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={cn(
                          'relative z-10 ml-0.5 flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums',
                          item.id === 'notes'
                            ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                            : 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] border border-[var(--glass-border-strong)]'
                        )}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </motion.button>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </div>
  );
};
