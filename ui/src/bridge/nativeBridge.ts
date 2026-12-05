import type { NativeReminderPayload, NotificationIconKind, OcrImageResult, VisualQualityTier } from '../core/types';

interface PendingCall {
  resolve: (data: any) => void;
  reject: (err: Error) => void;
  timerId: number | null;
}

export interface NativeEnvInfo {
  native: boolean;
  platform: string;
  isWindowsDark: boolean;
  ocrAvailable: boolean;
  maximized: boolean;
  dbOpen?: boolean;
}

export interface PickedTimetableFile {
  cancelled: boolean;
  path?: string;
  name?: string;
  ext?: string;
  isImage?: boolean;
  textContent?: string;
  base64Content?: string;
  error?: string;
}

export interface SaveTextResult {
  cancelled: boolean;
  saved?: boolean;
  path?: string;
  error?: string;
}

export interface BackupImportResult {
  cancelled: boolean;
  imported?: boolean;
  error?: string;
  data?: Record<string, any>;
}

declare global {
  interface Window {
    chrome?: {
      webview?: {
        postMessage: (msg: unknown) => void;
        addEventListener: (event: string, listener: (e: { data: any }) => void) => void;
      };
    };
  }
}

function triggerBrowserDownload(filename: string, content: string, mime = 'application/octet-stream') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

class NativeBridgeClient {
  private pending = new Map<string, PendingCall>();
  private listeners = new Map<string, Set<(payload: any) => void>>();
  private seq = 0;

  constructor() {
    if (this.isNative) {
      window.chrome!.webview!.addEventListener('message', (event) => {
        let msg: any;
        try {
          msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        } catch {
          return;
        }
        if (msg?.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (p.timerId !== null) window.clearTimeout(p.timerId);
          if (msg.ok === false) p.reject(new Error(msg.error || 'Native RPC failed'));
          else p.resolve(msg.data);
          return;
        }
        if (msg?.event) {
          this.listeners.get(msg.event)?.forEach((cb) => cb(msg));
        }
      });
    }
  }

  get isNative(): boolean {
    return typeof window !== 'undefined' && Boolean(window.chrome?.webview?.postMessage);
  }

  on(eventName: string, handler: (payload: any) => void): () => void {
    if (!this.listeners.has(eventName)) this.listeners.set(eventName, new Set());
    this.listeners.get(eventName)!.add(handler);
    return () => this.listeners.get(eventName)?.delete(handler);
  }

  private call<T = any>(method: string, params: Record<string, any> = {}, timeoutMs = 10000): Promise<T> {
    if (!this.isNative) {
      return Promise.resolve(this.browserFallback(method, params) as T);
    }
    const id = `rpc_${++this.seq}_${Date.now()}`;
    return new Promise<T>((resolve, reject) => {
      const timerId =
        timeoutMs > 0
          ? window.setTimeout(() => {
              if (this.pending.has(id)) {
                this.pending.delete(id);
                reject(new Error(`Native RPC timeout: ${method}`));
              }
            }, timeoutMs)
          : null;
      this.pending.set(id, { resolve, reject, timerId });
      window.chrome!.webview!.postMessage({ id, method, params });
    });
  }

  private browserFallback(method: string, params: Record<string, any>): any {
    if (method === 'system.getEnv') {
      const dark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      return { native: false, platform: 'Web Preview', isWindowsDark: dark, ocrAvailable: false, maximized: false, dbOpen: true };
    }
    if (method === 'db.loadAll') {
      const out: Record<string, any> = {};
      for (const k of ['courses', 'tempEntries', 'periodSlots', 'todos', 'notes', 'settings', 'firedReminders', 'scheduledReminders', 'initialized']) {
        const raw = localStorage.getItem(`classpane_v1_${k}`) ?? localStorage.getItem(`unitime_v2_${k}`);
        if (raw) {
          try { out[k] = JSON.parse(raw); } catch { /* ignore */ }
        }
      }
      return out;
    }
    if (method === 'db.saveKey') {
      localStorage.setItem(`classpane_v1_${params.key}`, JSON.stringify(params.value));
      return { saved: true };
    }
    if (method === 'reminders.syncSchedule') {
      return { count: Array.isArray(params.items) ? params.items.length : 0 };
    }
    if (method === 'file.pickTimetable') return { cancelled: true };
    if (method === 'file.saveText') {
      if (typeof document !== 'undefined') {
        triggerBrowserDownload(params.defaultName || 'export.txt', String(params.content || ''), 'text/plain;charset=utf-8');
        return { cancelled: false, saved: true };
      }
      return { cancelled: true };
    }
    if (method === 'backup.exportJson') {
      if (typeof document !== 'undefined') {
        const out: Record<string, any> = { backupVersion: 1, appVersion: 'alpha_1.0.0' };
        for (const k of ['courses', 'tempEntries', 'periodSlots', 'todos', 'notes', 'settings', 'initialized']) {
          const raw = localStorage.getItem(`classpane_v1_${k}`) ?? localStorage.getItem(`unitime_v2_${k}`);
          if (raw) {
            try { out[k] = JSON.parse(raw); } catch { /* ignore */ }
          }
        }
        if (out.settings && typeof out.settings === 'object') {
          out.settings = { ...out.settings, visionApiKey: '' };
        }
        triggerBrowserDownload('Classpane_Backup.json', JSON.stringify(out, null, 2), 'application/json;charset=utf-8');
        return { cancelled: false, saved: true };
      }
      return { cancelled: true };
    }
    if (method === 'backup.importJson') {
      return { cancelled: false, imported: false, error: '浏览器预览模式暂不支持原生文件恢复，请在 Windows 原生客户端中使用。' };
    }
    if (method === 'backdrop.getLuminance') return null;
    if (method === 'ocr.recognizeBase64' || method === 'ocr.recognizeFile') {
      return { imageWidth: 0, imageHeight: 0, engineName: 'Web Preview', fullText: '', lines: [], errorMessage: '请在 Windows 原生客户端内使用离线 OCR 识别图片。' };
    }
    if (method === 'app.openExternal') {
      const url = String(params.url || '');
      if (typeof window !== 'undefined' && /^https:\/\//i.test(url)) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return true;
      }
      return false;
    }
    return true;
  }

  getEnv(): Promise<NativeEnvInfo> {
    return this.call<NativeEnvInfo>('system.getEnv');
  }

  notifyHydrated(): Promise<void> {
    return this.call('app.hydrated', {}, 5000);
  }

  dragWindow(): Promise<void> {
    return this.call('window.drag');
  }

  minimizeWindow(): Promise<void> {
    return this.call('window.minimize');
  }

  toggleMaximizeWindow(): Promise<{ maximized: boolean }> {
    return this.call('window.maximize');
  }

  closeWindow(): Promise<void> {
    return this.call('window.close');
  }

  setBackdrop(isDark: boolean, tier: VisualQualityTier, minimizeToTray: boolean, useMicaCanvas: boolean): Promise<void> {
    const tierNum = tier === 'ultra' ? 0 : tier === 'balanced' ? 1 : tier === 'saver' ? 2 : 3;
    return this.call('window.setBackdrop', { isDark, visualTier: tierNum, minimizeToTray, useMicaCanvas });
  }

  getBackdropLuminance(): Promise<{ luminance: number; tone: 'dark' | 'mid' | 'light' } | null> {
    return this.call('backdrop.getLuminance');
  }

  setAutoStart(enabled: boolean): Promise<void> {
    return this.call('system.setAutoStart', { enabled });
  }

  loadAllDb(): Promise<Record<string, any>> {
    return this.call('db.loadAll');
  }

  saveDbKey(key: string, value: unknown): Promise<{ saved: boolean }> {
    return this.call('db.saveKey', { key, value });
  }

  syncReminderSchedule(items: NativeReminderPayload[]): Promise<{ count: number }> {
    return this.call('reminders.syncSchedule', { items }, 5000);
  }

  sendNotification(
    title: string,
    body: string,
    playSound: boolean,
    options?: {
      targetType?: 'course' | 'tempSchedule' | 'todo' | 'system';
      targetId?: string;
      iconKind?: NotificationIconKind;
      includeTodoActions?: boolean;
      tag?: string;
      isOverdueFollowUp?: boolean;
    }
  ): Promise<void> {
    return this.call('notify.send', { title, body, playSound, ...(options || {}) });
  }

  pickTimetableFile(): Promise<PickedTimetableFile> {
    return this.call('file.pickTimetable', {}, 0);
  }

  saveTextFile(params: {
    title: string;
    defaultName: string;
    filterLabel: string;
    filterSpec: string;
    content: string;
  }): Promise<SaveTextResult> {
    return this.call('file.saveText', params, 0);
  }

  exportBackupJson(): Promise<SaveTextResult> {
    return this.call('backup.exportJson', {}, 0);
  }

  importBackupJson(): Promise<BackupImportResult> {
    return this.call('backup.importJson', {}, 0);
  }

  recognizeOcrFile(path: string): Promise<OcrImageResult> {
    return this.call('ocr.recognizeFile', { path }, 60000);
  }

  recognizeOcrBase64(base64: string, ext: string): Promise<OcrImageResult> {
    return this.call('ocr.recognizeBase64', { base64, ext }, 60000);
  }

  openExternal(url: string): Promise<boolean> {
    return this.call<boolean>('app.openExternal', { url }, 5000);
  }
}

export const nativeBridge = new NativeBridgeClient();
