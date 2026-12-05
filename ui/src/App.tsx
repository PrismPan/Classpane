import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { AppStoreProvider, useAppStore } from './state/AppStore';
import type { ResolvedClassSession } from './core/calendarEngine';
import { useMotionTokens } from './core/motionPresets';
import { cn, GlassTooltipProvider } from './components/ui/GlassPrimitives';
import { TitleBar } from './components/TitleBar';
import { EditorialHome } from './components/EditorialHome';
import { HomeTimelineRail } from './components/HomeTimelineRail';
import { InlineQuickNoteBar } from './components/InlineQuickNoteBar';
import { MorphingDock } from './components/MorphingDock';
import { OnboardingTour } from './components/OnboardingTour';
import { QuickNoteModal } from './components/QuickNoteModal';
import { CourseEditModal, type CourseEditorTarget } from './components/CourseEditModal';

const TimetableFullView = lazy(() =>
  import('./components/TimetableFullView').then((m) => ({ default: m.TimetableFullView }))
);
const TodoWorkspaceView = lazy(() =>
  import('./components/TodoWorkspaceView').then((m) => ({ default: m.TodoWorkspaceView }))
);
const SmartNotesStudio = lazy(() =>
  import('./components/SmartNotesStudio').then((m) => ({ default: m.SmartNotesStudio }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AboutView = lazy(() =>
  import('./components/AboutView').then((m) => ({ default: m.AboutView }))
);
const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal }))
);

const ShellContent: React.FC = () => {
  const {
    ready,
    env,
    isDark,
    effectiveWallpaper,
    adaptiveContrast,
    settings,
    activePage,
    onboardingOpen,
    courses,
    tempEntries,
    setActivePage,
    setQuickNoteOpen,
    setImportModalOpen,
  } = useAppStore();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const [editorTarget, setEditorTarget] = useState<CourseEditorTarget | null>(null);

  useEffect(() => {
    const pageOrder = ['home', 'timetable', 'todo', 'notes', 'settings', 'about'] as const;
    const onKeyDown = (e: KeyboardEvent) => {
      if (onboardingOpen) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key >= '1' && key <= '6') {
        e.preventDefault();
        setActivePage(pageOrder[Number(key) - 1]);
      } else if (key === 'n') {
        e.preventDefault();
        setQuickNoteOpen(true);
      } else if (key === 'i') {
        e.preventDefault();
        setImportModalOpen(true);
      } else if (key === ',') {
        e.preventDefault();
        setActivePage('settings');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onboardingOpen, setActivePage, setQuickNoteOpen, setImportModalOpen]);

  const handleEditSession = (session: ResolvedClassSession) => {
    if (session.isTemporary) {
      const temp = tempEntries.find((t) => t.id === session.sourceId);
      if (temp) setEditorTarget({ mode: 'temp', temp });
    } else {
      const course = courses.find((c) => c.id === session.sourceId);
      if (course) setEditorTarget({ mode: 'course', course });
    }
  };

  const wallpaperClass = `canvas-${effectiveWallpaper}`;
  const tierClass = `tier-${settings.visualTier}`;
  const accentClass = `accent-${settings.accentPreset}`;
  const backdropToneClass = `backdrop-${adaptiveContrast.tone}`;

  // Modulate glass opacity & blur smoothly with user's glassIntensity setting (0.40 .. 1.00, baseline 0.85)
  const glassIntensity = Math.max(0.4, Math.min(1.0, settings.glassIntensity ?? 0.85));
  const intensityScale = glassIntensity / 0.85;
  const staticCardAlpha = Number(Math.min(0.94, Math.max(0.32, (isDark ? 0.58 : 0.74) * intensityScale)).toFixed(2));
  const staticElevatedAlpha = Number(Math.min(0.97, Math.max(0.48, (isDark ? 0.76 : 0.90) * intensityScale)).toFixed(2));
  const micaCardAlpha = Number(Math.min(0.92, Math.max(0.30, adaptiveContrast.cardAlpha * intensityScale)).toFixed(2));
  const micaElevatedAlpha = Number(Math.min(0.96, Math.max(0.46, adaptiveContrast.elevatedAlpha * intensityScale)).toFixed(2));
  const blurScale = Number(Math.min(1.18, Math.max(0.55, 0.55 + (glassIntensity - 0.4) * 1.05)).toFixed(2));

  const userGlassBg = isDark ? `rgba(18, 24, 39, ${staticCardAlpha})` : `rgba(255, 255, 255, ${staticCardAlpha})`;
  const userGlassElevatedBg = isDark ? `rgba(24, 32, 52, ${staticElevatedAlpha})` : `rgba(255, 255, 255, ${staticElevatedAlpha})`;
  const micaCardBg = isDark ? `rgba(14, 20, 34, ${micaCardAlpha})` : `rgba(255, 255, 255, ${micaCardAlpha})`;
  const micaElevatedBg = isDark ? `rgba(18, 26, 44, ${micaElevatedAlpha})` : `rgba(255, 255, 255, ${micaElevatedAlpha})`;

  const adaptiveVars = {
    '--mica-veil': adaptiveContrast.micaVeil,
    '--mica-card-bg': micaCardBg,
    '--mica-elevated-bg': micaElevatedBg,
    '--user-glass-bg': userGlassBg,
    '--user-glass-elevated-bg': userGlassElevatedBg,
    '--glass-blur-scale': String(blurScale),
    '--glass-text-shadow': adaptiveContrast.canvasTextShadow,
  } as React.CSSProperties;

  // Sync theme/native/wallpaper/accent/tier/backdrop tokens to <html> so Radix Portals inherit them cleanly
  useEffect(() => {
    const root = document.documentElement;
    root.className = cn(
      env.native && 'is-native',
      isDark ? 'theme-dark' : 'theme-light',
      wallpaperClass,
      tierClass,
      accentClass,
      backdropToneClass
    );
    root.style.setProperty('--mica-veil', adaptiveContrast.micaVeil);
    root.style.setProperty('--mica-card-bg', micaCardBg);
    root.style.setProperty('--mica-elevated-bg', micaElevatedBg);
    root.style.setProperty('--user-glass-bg', userGlassBg);
    root.style.setProperty('--user-glass-elevated-bg', userGlassElevatedBg);
    root.style.setProperty('--glass-blur-scale', String(blurScale));
    root.style.setProperty('--glass-text-shadow', adaptiveContrast.canvasTextShadow);
  }, [
    env.native,
    isDark,
    wallpaperClass,
    tierClass,
    accentClass,
    backdropToneClass,
    adaptiveContrast,
    micaCardBg,
    micaElevatedBg,
    userGlassBg,
    userGlassElevatedBg,
    blurScale,
  ]);

  return (
    <MotionConfig
      reducedMotion={settings.visualTier === 'instant' ? 'always' : 'user'}
      transition={{ duration: Math.max(0.05, 0.28 / settings.animationSpeed) }}
    >
      <GlassTooltipProvider>
        <div
          style={adaptiveVars}
          className={cn(
            'relative flex h-full w-full flex-col overflow-hidden transition-colors duration-300',
            env.native && 'is-native',
            !env.maximized && 'shadow-[inset_0_0_0_1px_var(--glass-border)]',
            isDark ? 'theme-dark' : 'theme-light',
            wallpaperClass,
            tierClass,
            accentClass,
            backdropToneClass
          )}
        >
          {/* Ultra-tier slow breathing ambient glass light pools */}
          {settings.visualTier === 'ultra' && effectiveWallpaper !== 'mica' && (
            <>
              <div
                className="ambient-orb pointer-events-none absolute -top-28 -left-24 h-[420px] w-[420px] rounded-full blur-[110px] opacity-30"
                style={{ background: 'var(--accent)' }}
              />
              <div
                className="ambient-orb pointer-events-none absolute -bottom-32 right-24 h-[380px] w-[380px] rounded-full blur-[120px] opacity-20"
                style={{ background: 'color-mix(in srgb, var(--accent) 55%, #818cf8)', animationDelay: '-6s' }}
              />
            </>
          )}

          {/* Custom Frameless Windows 11 Titlebar */}
          <TitleBar />

          {/* Main Application Stage */}
          {ready && (
            <main className="relative z-10 flex flex-1 min-h-0 px-5 xl:px-6 pb-5 pt-1">
              <AnimatePresence mode="wait" initial={false}>
                {activePage === 'home' ? (
                  <motion.div
                    key="home-stage"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={mt.page}
                    className="flex flex-1 min-w-0 min-h-0 gap-5 xl:gap-6"
                  >
                    {/* Left Editorial Canvas + Context Stage + Frameless Smart Suggestions directly above the 62px bottom floating dock */}
                    <div className="flex flex-1 flex-col min-w-0 min-h-0 pb-[62px]">
                      <EditorialHome
                        onEditSession={handleEditSession}
                        onAddCourse={() => setEditorTarget({ mode: 'course', defaultDay: 1, defaultStartPeriod: 1 })}
                      />
                    </div>

                    {/* Right Column: Unified Vertical Chronological Timeline (Courses + To-Dos) + Inline Quick Smart Note below */}
                    <div className="flex h-full w-[348px] xl:w-[388px] 2xl:w-[424px] shrink-0 flex-col gap-3.5 min-h-0">
                      <HomeTimelineRail
                        onEditSession={handleEditSession}
                        onOpenNewTemp={() => setEditorTarget({ mode: 'temp' })}
                      />
                      <InlineQuickNoteBar />
                    </div>
                  </motion.div>
                ) : (
                  /* Sub-pages use full window height; navigation moves into the centered TitleBar segmented pill */
                  <motion.div
                    key={`subpage-${activePage}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={mt.page}
                    className="flex flex-1 flex-col min-w-0 min-h-0"
                  >
                    <Suspense
                      fallback={
                        <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--text-tertiary)]">
                          正在加载工作区...
                        </div>
                      }
                    >
                      {activePage === 'timetable' && (
                        <TimetableFullView
                          onEditSession={handleEditSession}
                          onAddCourseAt={(dayOfWeek, startPeriod) =>
                            setEditorTarget({ mode: 'course', defaultDay: dayOfWeek, defaultStartPeriod: startPeriod })
                          }
                          onOpenNewTemp={() => setEditorTarget({ mode: 'temp' })}
                        />
                      )}
                      {activePage === 'todo' && <TodoWorkspaceView />}
                      {activePage === 'notes' && <SmartNotesStudio />}
                      {activePage === 'settings' && <SettingsView />}
                      {activePage === 'about' && <AboutView />}
                    </Suspense>
                  </motion.div>
                )}
              </AnimatePresence>
            </main>
          )}

          {/* Floating Overlay Morphing Menu Dock (never forces layout space on sub-pages) */}
          {ready && <MorphingDock />}

          {/* Hybrid First-Time Onboarding Wizard & Homepage Spotlight Tour */}
          {ready && <OnboardingTour />}

          {/* Modals */}
          <Suspense fallback={null}>
            <ImportModal />
          </Suspense>
          <QuickNoteModal />
          <CourseEditModal target={editorTarget} onClose={() => setEditorTarget(null)} />

          {/* Sonner Liquid Glass Toast Host */}
          <Toaster
            position="top-center"
            theme={isDark ? 'dark' : 'light'}
            toastOptions={{
              className: 'liquid-glass-elevated !rounded-2xl !text-[var(--text-primary)] !border-[var(--glass-border-strong)]',
            }}
          />
        </div>
      </GlassTooltipProvider>
    </MotionConfig>
  );
};

export const App: React.FC = () => (
  <AppStoreProvider>
    <ShellContent />
  </AppStoreProvider>
);

export default App;
