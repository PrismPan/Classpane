import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type ActivePage = 'home' | 'timetable' | 'todo' | 'notes' | 'settings' | 'about';
export type OnboardingPhase = 'wizard' | 'spotlight';

export type NavigationFocusTarget =
  | { type: 'note'; id: string }
  | { type: 'todo'; id: string; openEdit?: boolean }
  | { type: 'timetable'; week?: number }
  | null;

interface UiNavigationContextValue {
  activePage: ActivePage;
  setActivePage: (page: ActivePage) => void;
  focusTarget: NavigationFocusTarget;
  navigateAndFocus: (page: ActivePage, target?: NavigationFocusTarget) => void;
  clearFocusTarget: () => void;
  importModalOpen: boolean;
  setImportModalOpen: (v: boolean) => void;
  quickNoteOpen: boolean;
  setQuickNoteOpen: (v: boolean) => void;
  dockExpanded: boolean;
  setDockExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  onboardingOpen: boolean;
  onboardingInitialPhase: OnboardingPhase;
  onboardingSessionKey: number;
  openOnboarding: (phase?: OnboardingPhase) => void;
  closeOnboarding: () => void;
}

const UiNavigationContext = createContext<UiNavigationContextValue | null>(null);

export const UiNavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePageState] = useState<ActivePage>('home');
  const [focusTarget, setFocusTarget] = useState<NavigationFocusTarget>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [quickNoteOpen, setQuickNoteOpen] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingInitialPhase, setOnboardingInitialPhase] = useState<OnboardingPhase>('wizard');
  const [onboardingSessionKey, setOnboardingSessionKey] = useState(0);

  const setActivePage = useCallback((page: ActivePage) => {
    setFocusTarget(null);
    setActivePageState(page);
  }, []);

  const navigateAndFocus = useCallback((page: ActivePage, target: NavigationFocusTarget = null) => {
    setFocusTarget(target);
    setActivePageState(page);
  }, []);

  const clearFocusTarget = useCallback(() => {
    setFocusTarget(null);
  }, []);

  const openOnboarding = useCallback((phase: OnboardingPhase = 'wizard') => {
    setFocusTarget(null);
    setImportModalOpen(false);
    setQuickNoteOpen(false);
    setActivePageState('home');
    setDockExpanded(true);
    setOnboardingInitialPhase(phase);
    setOnboardingSessionKey((k) => k + 1);
    setOnboardingOpen(true);
  }, []);

  const closeOnboarding = useCallback(() => {
    setOnboardingOpen(false);
  }, []);

  const value = useMemo<UiNavigationContextValue>(
    () => ({
      activePage,
      setActivePage,
      focusTarget,
      navigateAndFocus,
      clearFocusTarget,
      importModalOpen,
      setImportModalOpen,
      quickNoteOpen,
      setQuickNoteOpen,
      dockExpanded,
      setDockExpanded,
      onboardingOpen,
      onboardingInitialPhase,
      onboardingSessionKey,
      openOnboarding,
      closeOnboarding,
    }),
    [
      activePage,
      setActivePage,
      focusTarget,
      navigateAndFocus,
      clearFocusTarget,
      importModalOpen,
      quickNoteOpen,
      dockExpanded,
      onboardingOpen,
      onboardingInitialPhase,
      onboardingSessionKey,
      openOnboarding,
      closeOnboarding,
    ]
  );

  return <UiNavigationContext.Provider value={value}>{children}</UiNavigationContext.Provider>;
};

export function useUiNavigation(): UiNavigationContextValue {
  const ctx = useContext(UiNavigationContext);
  if (!ctx) throw new Error('useUiNavigation must be used inside UiNavigationProvider');
  return ctx;
}
