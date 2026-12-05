import { useMemo } from 'react';
import type { Transition } from 'framer-motion';
import type { VisualQualityTier } from './types';

/**
 * Apple-inspired smooth deceleration curve (fast response, zero stiff rebound).
 */
export const SMOOTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface MotionTokens {
  isInstant: boolean;
  isSaver: boolean;
  /** Snappy, zero-overshoot layout projection for list items inside popLayout */
  listLayout: Transition;
  /** Ultra-clean fade/slide for list items entering or exiting */
  listItem: Transition;
  /** Segmented pill / dock active indicator spring */
  pill: Transition;
  /** Page route swap */
  page: Transition;
  /** Height auto expand/collapse (cubic-bezier avoids spring jitter on height) */
  collapse: Transition;
  /** Smooth crossfade inside stable shells (e.g. note suggestion content swap) */
  contentSwap: Transition;
  /** Modal / Popover spring entrance */
  modal: Transition;
  /** Subtle interactive button / orb spring */
  micro: Transition;
}

export function createMotionTokens(speedRaw = 1, tier: VisualQualityTier = 'ultra'): MotionTokens {
  const speed = Math.min(2, Math.max(0.4, Number.isFinite(speedRaw) ? speedRaw : 1));
  const dur = (base: number) => Math.max(0.05, Number((base / speed).toFixed(3)));

  if (tier === 'instant') {
    const instant: Transition = { duration: 0.001 };
    return {
      isInstant: true,
      isSaver: false,
      listLayout: instant,
      listItem: instant,
      pill: instant,
      page: instant,
      collapse: instant,
      contentSwap: instant,
      modal: instant,
      micro: instant,
    };
  }

  if (tier === 'saver') {
    const tweenFast: Transition = { duration: dur(0.15), ease: SMOOTH_EASE };
    const tweenMed: Transition = { duration: dur(0.2), ease: SMOOTH_EASE };
    return {
      isInstant: false,
      isSaver: true,
      listLayout: tweenMed,
      listItem: tweenFast,
      pill: tweenFast,
      page: tweenFast,
      collapse: tweenMed,
      contentSwap: { duration: dur(0.11), ease: SMOOTH_EASE },
      modal: tweenMed,
      micro: { duration: dur(0.12), ease: SMOOTH_EASE },
    };
  }

  // Ultra & Balanced: critically-damped responsive springs scaled smoothly by animationSpeed
  // Higher speed -> higher stiffness + proportionally higher damping to preserve zero overshoot
  const kScale = speed * speed;
  const dScale = speed;

  const listLayout: Transition = {
    type: 'spring',
    stiffness: Math.round(460 * kScale),
    damping: Math.round(42 * dScale),
    mass: 0.85,
  };

  const pill: Transition = {
    type: 'spring',
    stiffness: Math.round(520 * kScale),
    damping: Math.round(38 * dScale),
    mass: 0.78,
  };

  const modal: Transition = {
    type: 'spring',
    stiffness: Math.round(440 * kScale),
    damping: Math.round(34 * dScale),
    mass: 0.85,
  };

  const micro: Transition = {
    type: 'spring',
    stiffness: Math.round(500 * kScale),
    damping: Math.round(32 * dScale),
  };

  return {
    isInstant: false,
    isSaver: false,
    listLayout,
    listItem: {
      opacity: { duration: dur(0.16), ease: SMOOTH_EASE },
      scale: { duration: dur(0.18), ease: SMOOTH_EASE },
      y: { duration: dur(0.18), ease: SMOOTH_EASE },
      layout: listLayout,
    },
    pill,
    page: { duration: dur(0.16), ease: SMOOTH_EASE },
    collapse: { duration: dur(0.22), ease: SMOOTH_EASE },
    contentSwap: { duration: dur(0.12), ease: SMOOTH_EASE },
    modal,
    micro,
  };
}

export function useMotionTokens(speed = 1, tier: VisualQualityTier = 'ultra'): MotionTokens {
  return useMemo(() => createMotionTokens(speed, tier), [speed, tier]);
}
