export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export type SpotlightPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface SpotlightCutout {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface SpotlightCardPosition {
  left: number;
  top: number;
  placement: SpotlightPlacement;
}

const FALLBACK_PLACEMENTS: Record<SpotlightPlacement, SpotlightPlacement[]> = {
  bottom: ['bottom', 'top', 'right', 'left'],
  top: ['top', 'bottom', 'right', 'left'],
  left: ['left', 'right', 'bottom', 'top'],
  right: ['right', 'left', 'bottom', 'top'],
};

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Determine whether the first-time onboarding flow should auto-launch.
 * - Brand-new install (!dbAll.initialized): auto-launch.
 * - Legacy upgrade (initialized === true, settings.onboardingCompleted undefined): do NOT interrupt.
 * - Interrupted first launch (initialized === true, settings.onboardingCompleted === false): resume onboarding.
 */
export function shouldAutoLaunchOnboarding(dbAll: Record<string, unknown> | null | undefined): boolean {
  if (!dbAll || !dbAll.initialized) return true;
  const settings = dbAll.settings;
  if (settings && typeof settings === 'object' && 'onboardingCompleted' in settings) {
    return (settings as { onboardingCompleted?: unknown }).onboardingCompleted === false;
  }
  return false;
}

/**
 * Compute an inset-clamped rounded cutout rectangle around a measured DOM element.
 */
export function computeSpotlightCutout(
  targetRect: RectBox,
  viewport: ViewportSize,
  padding = 10,
  radius = 20,
  edgeInset = 8
): SpotlightCutout {
  const safeW = Math.max(1, viewport.width);
  const safeH = Math.max(1, viewport.height);

  const rawX = targetRect.left - padding;
  const rawY = targetRect.top - padding;
  const rawRight = targetRect.left + targetRect.width + padding;
  const rawBottom = targetRect.top + targetRect.height + padding;

  const x = clamp(rawX, edgeInset, Math.max(edgeInset, safeW - edgeInset));
  const y = clamp(rawY, edgeInset, Math.max(edgeInset, safeH - edgeInset));
  const right = clamp(rawRight, x, Math.max(x, safeW - edgeInset));
  const bottom = clamp(rawBottom, y, Math.max(y, safeH - edgeInset));

  const width = Math.max(0, right - x);
  const height = Math.max(0, bottom - y);
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));

  return { x, y, width, height, radius: safeRadius };
}

/**
 * Place the floating spotlight popover card near the cutout while avoiding overlap
 * and clamping strictly inside the visible window bounds.
 */
export function computeSpotlightCardPosition(
  cutout: SpotlightCutout,
  cardSize: { width: number; height: number },
  viewport: ViewportSize,
  preferred: SpotlightPlacement,
  gap = 16,
  margin = 16
): SpotlightCardPosition {
  const cardW = Math.max(1, cardSize.width);
  const cardH = Math.max(1, cardSize.height);
  const maxLeft = Math.max(margin, viewport.width - cardW - margin);
  const maxTop = Math.max(margin, viewport.height - cardH - margin);

  const availableSpace: Record<SpotlightPlacement, number> = {
    right: viewport.width - (cutout.x + cutout.width) - gap - margin,
    left: cutout.x - gap - margin,
    bottom: viewport.height - (cutout.y + cutout.height) - gap - margin,
    top: cutout.y - gap - margin,
  };

  const requiredSpace: Record<SpotlightPlacement, number> = {
    right: cardW,
    left: cardW,
    bottom: cardH,
    top: cardH,
  };

  const candidates = FALLBACK_PLACEMENTS[preferred];
  let chosen: SpotlightPlacement | null = null;
  for (const side of candidates) {
    if (availableSpace[side] >= requiredSpace[side]) {
      chosen = side;
      break;
    }
  }

  if (!chosen) {
    chosen = candidates.reduce((best, side) => {
      const bestRatio = availableSpace[best] / requiredSpace[best];
      const sideRatio = availableSpace[side] / requiredSpace[side];
      return sideRatio > bestRatio ? side : best;
    }, candidates[0]);
  }

  let left = margin;
  let top = margin;

  if (chosen === 'right') {
    left = cutout.x + cutout.width + gap;
    const idealTop =
      cutout.height > cardH * 1.6
        ? cutout.y + Math.min(cutout.height * 0.28, 140)
        : cutout.y + (cutout.height - cardH) / 2;
    top = clamp(idealTop, margin, maxTop);
  } else if (chosen === 'left') {
    left = cutout.x - gap - cardW;
    const idealTop =
      cutout.height > cardH * 1.6
        ? cutout.y + Math.min(cutout.height * 0.28, 140)
        : cutout.y + (cutout.height - cardH) / 2;
    top = clamp(idealTop, margin, maxTop);
  } else if (chosen === 'bottom') {
    top = cutout.y + cutout.height + gap;
    const idealLeft = cutout.x + (cutout.width - cardW) / 2;
    left = clamp(idealLeft, margin, maxLeft);
  } else {
    top = cutout.y - gap - cardH;
    const idealLeft = cutout.x + (cutout.width - cardW) / 2;
    left = clamp(idealLeft, margin, maxLeft);
  }

  return {
    left: Math.round(clamp(left, margin, maxLeft)),
    top: Math.round(clamp(top, margin, maxTop)),
    placement: chosen,
  };
}
