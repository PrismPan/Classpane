export const APP_META = {
  name: 'Classpane',
  displayNameZh: '课窗',
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'alpha_1.0.0',
  license: 'MIT',
  repoUrl:
    (import.meta.env.VITE_APP_REPO_URL as string | undefined)?.trim() ||
    'https://github.com/PrismPan/Classpane',
} as const;
