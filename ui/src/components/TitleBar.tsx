import React from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { nativeBridge } from '../bridge/nativeBridge';
import { useAppStore } from '../state/AppStore';
import { useMotionTokens } from '../core/motionPresets';
import { useNavItems } from './navConfig';
import { BrandMark } from './ui/BrandMark';
import { cn } from './ui/GlassPrimitives';

export const TitleBar: React.FC = () => {
  const { activePage, setActivePage, env, settings } = useAppStore();
  const { items: navItems } = useNavItems();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);

  return (
    <header
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button, nav')) return;
        if (e.button === 0) nativeBridge.dragWindow();
      }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, nav')) return;
        nativeBridge.toggleMaximizeWindow();
      }}
      className="relative z-30 grid h-11 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-5 xl:px-6 select-none"
    >
      {/* Left subtle identity (clickable to return home on sub-pages) */}
      <div className="flex min-w-0 items-center justify-self-start">
        {activePage !== 'home' ? (
          <button
            type="button"
            onClick={() => setActivePage('home')}
            title="返回编辑式主页 (Ctrl+1)"
            className="inline-flex min-w-0 items-center gap-2 rounded-full px-2 py-1 opacity-85 hover:opacity-100 hover:bg-[var(--glass-bg-subtle)] transition-all cursor-pointer"
          >
            <BrandMark size="sm" />
            <span className="font-display text-[13px] font-semibold tracking-wide text-[var(--text-primary)]">
              Classpane
            </span>
            <span className="truncate text-[11px] text-[var(--text-tertiary)] hidden lg:inline">
              · {settings.semesterName}
            </span>
          </button>
        ) : (
          <div className="inline-flex min-w-0 items-center gap-2 rounded-full px-2 py-1 opacity-85 hover:opacity-100 transition-opacity">
            <BrandMark size="sm" />
            <span className="font-display text-[13px] font-semibold tracking-wide text-[var(--text-primary)]">
              Classpane
            </span>
            <span className="truncate text-[11px] text-[var(--text-tertiary)] hidden sm:inline">
              · {settings.semesterName}
            </span>
          </div>
        )}
      </div>

      {/* Centered Liquid Glass Segmented Switcher on sub-pages */}
      {activePage !== 'home' ? (
        <nav
          aria-label="页面导航"
          className="justify-self-center inline-flex h-[32px] items-center gap-0.5 rounded-full liquid-glass px-1 whitespace-nowrap"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                title={item.label}
                className={cn(
                  'relative flex h-[24px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors cursor-pointer',
                  isActive
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="titlebar-nav-active"
                    transition={mt.pill}
                    className="absolute inset-0 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/40"
                  />
                )}
                <Icon className={cn('relative z-10 h-3.5 w-3.5 shrink-0', isActive && 'text-[var(--accent)]')} />
                <span className="relative z-10">{item.shortLabel}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={cn(
                      'relative z-10 flex h-3.5 min-w-3.5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums',
                      item.id === 'notes'
                        ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                        : 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] border border-[var(--glass-border-strong)]'
                    )}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      ) : (
        <div />
      )}

      {/* Right minimal Windows 11 window controls */}
      <div className="flex items-center gap-1 justify-self-end">
        <button
          type="button"
          onClick={() => nativeBridge.minimizeWindow()}
          aria-label="最小化"
          className="flex h-7 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => nativeBridge.toggleMaximizeWindow()}
          aria-label="最大化"
          className="flex h-7 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          {env.maximized ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={() => nativeBridge.closeWindow()}
          aria-label="关闭"
          className="flex h-7 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-rose-500/85 hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
