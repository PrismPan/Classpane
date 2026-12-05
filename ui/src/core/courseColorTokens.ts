function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [56, 189, 248];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export interface CourseVisualStyle {
  cardBg: string;
  cardBorder: string;
  accentBar: string;
  solidBadgeBg: string;
  solidBadgeText: string;
  softBadgeBg: string;
  softBadgeText: string;
}

/**
 * Resolves accessible background, border, and text ink tokens for a course color hex
 * across dark glass and light frosted themes.
 */
export function resolveCourseVisualStyle(colorHex: string, isDark: boolean): CourseVisualStyle {
  const [r, g, b] = parseHexColor(colorHex || '#38bdf8');
  const normalizedHex = toHex(r, g, b);
  const lum = relativeLuminance(r, g, b);

  // Blend vivid pastel hues 38% toward slate-900 (#0f172a) in light mode so text hits WCAG AA
  const lightInkHex = toHex(
    r * 0.62 + 15 * 0.38,
    g * 0.62 + 23 * 0.38,
    b * 0.62 + 42 * 0.38
  );

  // Compare luminance ratio against #0b1120 vs #ffffff for solid badge text legibility
  const darkInkLum = relativeLuminance(11, 17, 32);
  const contrastWithDarkInk = (lum + 0.05) / (darkInkLum + 0.05);
  const contrastWithWhite = 1.05 / (lum + 0.05);
  const solidBadgeText = contrastWithDarkInk >= contrastWithWhite ? '#0b1120' : '#ffffff';

  if (isDark) {
    return {
      cardBg: `rgba(${r}, ${g}, ${b}, 0.14)`,
      cardBorder: `rgba(${r}, ${g}, ${b}, 0.36)`,
      accentBar: normalizedHex,
      solidBadgeBg: normalizedHex,
      solidBadgeText,
      softBadgeBg: `rgba(${r}, ${g}, ${b}, 0.16)`,
      softBadgeText: normalizedHex,
    };
  }

  return {
    cardBg: `rgba(${r}, ${g}, ${b}, 0.12)`,
    cardBorder: `rgba(${r}, ${g}, ${b}, 0.38)`,
    accentBar: lightInkHex,
    solidBadgeBg: normalizedHex,
    solidBadgeText,
    softBadgeBg: `rgba(${r}, ${g}, ${b}, 0.13)`,
    softBadgeText: lightInkHex,
  };
}
