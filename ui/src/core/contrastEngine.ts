import type { AmbientWallpaper } from './types';

export type BackdropTone = 'dark' | 'mid' | 'light';

export interface AdaptiveContrastResult {
  luminance: number; // 0.0 (black) .. 1.0 (white)
  tone: BackdropTone;
  /** True when theme polarity opposes the live backdrop (e.g. Dark UI over bright wallpaper) */
  isOpposingBackdrop: boolean;
  /** Protective translucent veil CSS color layered over native DWM Acrylic/Mica */
  micaVeil: string;
  /** Glass card background opacity adjusted for contrast */
  cardAlpha: number;
  /** Elevated glass card opacity */
  elevatedAlpha: number;
  /** Optical legibility text-shadow for frameless canvas typography */
  canvasTextShadow: string;
}

export function classifyLuminance(luminance: number): BackdropTone {
  const lum = Math.max(0, Math.min(1, Number.isFinite(luminance) ? luminance : 0.2));
  if (lum < 0.36) return 'dark';
  if (lum > 0.64) return 'light';
  return 'mid';
}

export function estimateStaticWallpaperLuminance(wallpaper: AmbientWallpaper, isDark: boolean): number {
  switch (wallpaper) {
    case 'obsidian':
      return 0.07;
    case 'aurora':
      return 0.13;
    case 'twilight':
      return 0.14;
    case 'ivory':
      return 0.92;
    case 'mica':
      return isDark ? 0.22 : 0.82;
  }
}

/**
 * Computes WCAG-aware adaptive veil, glass density, and optical text halo
 * so typography stays crisp whether Acrylic/Mica sits over a pitch-black IDE,
 * busy colorful wallpaper, or pure white browser window.
 */
export function computeAdaptiveContrast(
  isDark: boolean,
  wallpaper: AmbientWallpaper,
  liveLuminance: number | null,
  isNative: boolean
): AdaptiveContrastResult {
  const lum =
    isNative && wallpaper === 'mica' && liveLuminance !== null && Number.isFinite(liveLuminance)
      ? Math.max(0, Math.min(1, liveLuminance))
      : estimateStaticWallpaperLuminance(wallpaper, isDark);

  const tone = classifyLuminance(lum);

  if (isDark) {
    const isOpposingBackdrop = tone === 'light' || tone === 'mid';
    if (wallpaper !== 'mica' || !isNative) {
      return {
        luminance: lum,
        tone,
        isOpposingBackdrop: false,
        micaVeil: 'transparent',
        cardAlpha: 0.56,
        elevatedAlpha: 0.74,
        canvasTextShadow: '0 1px 2px rgba(0, 0, 0, 0.22)',
      };
    }

    // Native Dark Glass over live desktop/windows:
    // Brighter behind-window luminance -> progressively richer dark smoked veil so white text stays WCAG AA/AAA sharp
    const veilAlpha =
      tone === 'light'
        ? Number((0.54 + (lum - 0.64) * 0.40).toFixed(2)) // 0.54 .. 0.68
        : tone === 'mid'
          ? Number((0.34 + (lum - 0.36) * 0.65).toFixed(2)) // 0.34 .. 0.52
          : Number((0.14 + lum * 0.36).toFixed(2)); // 0.14 .. 0.27

    const cardAlpha = tone === 'light' ? 0.72 : tone === 'mid' ? 0.62 : 0.48;
    const elevatedAlpha = tone === 'light' ? 0.84 : tone === 'mid' ? 0.76 : 0.66;

    const canvasTextShadow =
      tone === 'light'
        ? '0 1px 14px rgba(4, 8, 18, 0.72), 0 1px 2px rgba(4, 8, 18, 0.55)'
        : tone === 'mid'
          ? '0 1px 10px rgba(4, 8, 18, 0.52), 0 1px 2px rgba(4, 8, 18, 0.38)'
          : '0 1px 6px rgba(0, 0, 0, 0.32)';

    return {
      luminance: lum,
      tone,
      isOpposingBackdrop,
      micaVeil: `rgba(8, 13, 24, ${veilAlpha})`,
      cardAlpha,
      elevatedAlpha,
      canvasTextShadow,
    };
  }

  // Light Mode
  const isOpposingBackdrop = tone === 'dark' || tone === 'mid';
  if (wallpaper !== 'mica' || !isNative) {
    return {
      luminance: lum,
      tone,
      isOpposingBackdrop: false,
      micaVeil: 'transparent',
      cardAlpha: 0.72,
      elevatedAlpha: 0.9,
      canvasTextShadow: '0 1px 1px rgba(255, 255, 255, 0.45)',
    };
  }

  // Native Light Glass over live desktop/windows:
  // Darker behind-window luminance -> richer luminous frosted-milk veil so dark-slate ink stays razor sharp
  const veilAlpha =
    tone === 'dark'
      ? Number((0.68 - lum * 0.35).toFixed(2)) // 0.55 .. 0.68
      : tone === 'mid'
        ? Number((0.54 - (lum - 0.36) * 0.55).toFixed(2)) // 0.39 .. 0.54
        : Number((0.28 - (lum - 0.64) * 0.25).toFixed(2)); // 0.19 .. 0.28

  const cardAlpha = tone === 'dark' ? 0.8 : tone === 'mid' ? 0.72 : 0.6;
  const elevatedAlpha = tone === 'dark' ? 0.92 : tone === 'mid' ? 0.86 : 0.8;

  const canvasTextShadow =
    tone === 'dark'
      ? '0 1px 12px rgba(255, 255, 255, 0.9), 0 0 2px rgba(255, 255, 255, 0.8)'
      : tone === 'mid'
        ? '0 1px 8px rgba(255, 255, 255, 0.75)'
        : '0 1px 2px rgba(255, 255, 255, 0.4)';

  return {
    luminance: lum,
    tone,
    isOpposingBackdrop,
    micaVeil: `rgba(244, 248, 255, ${veilAlpha})`,
    cardAlpha,
    elevatedAlpha,
    canvasTextShadow,
  };
}
