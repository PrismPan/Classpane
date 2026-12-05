import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BatteryCharging,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Compass,
  Cpu,
  Database,
  Download,
  FolderUp,
  Layers,
  Palette,
  RotateCcw,
  Sparkles,
  Sunrise,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import type {
  AccentPreset,
  AmbientWallpaper,
  AppThemeMode,
  AutoThemeStrategy,
  NoteMigrationMode,
  VisualQualityTier,
} from '../core/types';
import { DEFAULT_PERIOD_SLOTS } from '../core/types';
import { computeSunTimes } from '../core/greetingAndSun';
import { useMotionTokens } from '../core/motionPresets';
import { cn, GlassInput, GlassSelect, GlassSlider, GlassSwitch } from './ui/GlassPrimitives';

const WALLPAPERS: Array<{ id: AmbientWallpaper; label: string; preview: string }> = [
  { id: 'obsidian', label: '曜石深空', preview: 'radial-gradient(circle at 20% 20%, #0ea5e955, #070b14 75%)' },
  { id: 'aurora', label: '北欧极光', preview: 'radial-gradient(circle at 20% 20%, #2dd4bf66, #061019 75%)' },
  { id: 'twilight', label: '暮色星云', preview: 'radial-gradient(circle at 20% 20%, #a78bfa66, #0e0a18 75%)' },
  { id: 'ivory', label: '象牙琉璃', preview: 'radial-gradient(circle at 20% 20%, #38bdf844, #edf2fa 75%)' },
  { id: 'mica', label: 'Win11 Mica 毛玻璃', preview: 'linear-gradient(135deg, rgba(148,163,184,0.45), rgba(15,23,42,0.85))' },
];

const ACCENTS: Array<{ id: AccentPreset; label: string; hex: string }> = [
  { id: 'azure', label: '天际蓝', hex: '#38bdf8' },
  { id: 'violet', label: '鸢尾紫', hex: '#a78bfa' },
  { id: 'emerald', label: '翡翠绿', hex: '#34d399' },
  { id: 'rose', label: '珊瑚粉', hex: '#fb7185' },
  { id: 'amber', label: '琥珀金', hex: '#fbbf24' },
];

const TIERS: Array<{
  id: VisualQualityTier;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'ultra', title: '极致琉璃', desc: 'Acrylic 折射磨砂 · 呼吸光斑 · 完整弹簧物理动效', icon: Sparkles },
  { id: 'balanced', title: '均衡流畅', desc: 'Win11 Mica · 柔和玻璃质感 · 顺滑过渡动效', icon: Layers },
  { id: 'saver', title: '轻享省电', desc: '关闭实时背景模糊 · Material 3 纯色分层 · 核显友好', icon: BatteryCharging },
  { id: 'instant', title: '极速无动效', desc: '零动效延迟 · 零模糊开销 · 极致响应速度', icon: Zap },
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    courses,
    todos,
    notes,
    isDark,
    effectiveWallpaper,
    adaptiveContrast,
    now,
    env,
    periodSlots,
    updateSettings,
    savePeriodSlots,
    triggerTestReminder,
    triggerTestTodoReminder,
    exportBackup,
    importBackup,
    exportTimetableIcs,
    loadDemoData,
    openOnboarding,
  } = useAppStore();
  const mt = useMotionTokens(settings.animationSpeed, settings.visualTier);
  const [showPeriodEditor, setShowPeriodEditor] = useState(false);
  const [importArmed, setImportArmed] = useState(false);
  const [demoArmed, setDemoArmed] = useState(false);

  const [numericDrafts, setNumericDrafts] = useState({
    firstClassLeadMinutes: String(settings.firstClassLeadMinutes),
    normalClassLeadMinutes: String(settings.normalClassLeadMinutes),
    buildingChangeExtraMinutes: String(settings.buildingChangeExtraMinutes),
    overdueMaxRepeats: String(settings.overdueMaxRepeats ?? 6),
    totalWeeks: String(settings.totalWeeks),
  });

  useEffect(() => {
    setNumericDrafts({
      firstClassLeadMinutes: String(settings.firstClassLeadMinutes),
      normalClassLeadMinutes: String(settings.normalClassLeadMinutes),
      buildingChangeExtraMinutes: String(settings.buildingChangeExtraMinutes),
      overdueMaxRepeats: String(settings.overdueMaxRepeats ?? 6),
      totalWeeks: String(settings.totalWeeks),
    });
  }, [
    settings.firstClassLeadMinutes,
    settings.normalClassLeadMinutes,
    settings.buildingChangeExtraMinutes,
    settings.overdueMaxRepeats,
    settings.totalWeeks,
  ]);

  useEffect(() => {
    if (!importArmed) return;
    const t = window.setTimeout(() => setImportArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [importArmed]);

  useEffect(() => {
    if (!demoArmed) return;
    const t = window.setTimeout(() => setDemoArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [demoArmed]);

  type NumericSettingKey =
    | 'firstClassLeadMinutes'
    | 'normalClassLeadMinutes'
    | 'buildingChangeExtraMinutes'
    | 'overdueMaxRepeats'
    | 'totalWeeks';

  const handleNumericDraftChange = (key: NumericSettingKey, raw: string, min: number, max: number) => {
    setNumericDrafts((prev) => ({ ...prev, [key]: raw }));
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return;
    const parsed = Number(trimmed);
    if (parsed >= min && parsed <= max) {
      updateSettings({ [key]: parsed });
    }
  };

  const handleNumericDraftBlur = (key: NumericSettingKey, min: number, max: number) => {
    const trimmed = numericDrafts[key].trim();
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed)) {
      setNumericDrafts((prev) => ({ ...prev, [key]: String(settings[key]) }));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    setNumericDrafts((prev) => ({ ...prev, [key]: String(clamped) }));
    if (clamped !== settings[key]) {
      updateSettings({ [key]: clamped });
    }
  };

  const backdropToneLabel =
    adaptiveContrast.tone === 'light'
      ? '亮色背景'
      : adaptiveContrast.tone === 'mid'
        ? '中灰背景'
        : '暗色背景';

  const sunTimes = useMemo(
    () => computeSunTimes(now, settings.weatherLatitude || 31.2304, settings.weatherLongitude || 121.4737),
    [now.getDate(), settings.weatherLatitude, settings.weatherLongitude]
  );

  return (
    <div className="flex-1 overflow-y-auto -mx-4 px-4 pt-1 pb-6 space-y-4">
      {/* Card 1: Liquid Glass Appearance & 4-Tier Performance */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Palette className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">视觉美学与硬件性能调节</h2>
              <p className="text-[12px] text-[var(--text-tertiary)]">实时调节日夜外观、画质与动效，适配独立显卡高刷屏到轻薄核显本</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveWallpaper === 'mica' && (
              <span className="rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/35 px-3 py-1 text-[12px] font-medium text-[var(--accent)]">
                毛玻璃对比度自动适配 · {backdropToneLabel}
              </span>
            )}
            <span className="rounded-full liquid-subtle px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
              当前生效：{isDark ? '深色模式' : '浅色模式'}
            </span>
          </div>
        </div>

        {/* Theme Mode (with Auto Day/Night!) & Accent */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-2 block">明暗与自动日夜切换</label>
            <div className="grid grid-cols-4 gap-2">
              {([
                ['system', '跟随系统'],
                ['auto', '自动日夜'],
                ['dark', '曜石深色'],
                ['light', '清透浅色'],
              ] as Array<[AppThemeMode, string]>).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateSettings({ themeMode: mode })}
                  className={cn(
                    'rounded-xl py-2 text-[13px] font-medium transition-all cursor-pointer',
                    settings.themeMode === mode
                      ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold ring-1 ring-[var(--accent)]/40'
                      : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-2 block">主题强调色</label>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => updateSettings({ accentPreset: a.id })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] border transition-all cursor-pointer',
                    settings.accentPreset === a.id
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-semibold ring-1 ring-[var(--accent)]/35'
                      : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: a.hex }} />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Auto Day/Night Detailed Schedule Panel */}
        <AnimatePresence initial={false}>
          {settings.themeMode === 'auto' && (
            <motion.div
              key="auto-theme-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={mt.collapse}
              className="overflow-hidden"
            >
              <div className="rounded-2xl liquid-subtle p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sunrise className="h-4 w-4 text-[var(--accent)]" />
                    <span className="text-[13px] font-medium text-[var(--text-primary)]">自动日夜切换策略</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {([
                      ['sun', '跟随校区日出日落'],
                      ['schedule', '自定义时间段'],
                    ] as Array<[AutoThemeStrategy, string]>).map(([strat, label]) => (
                      <button
                        key={strat}
                        type="button"
                        onClick={() => updateSettings({ autoThemeStrategy: strat })}
                        className={cn(
                          'rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                          settings.autoThemeStrategy === strat
                            ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                            : 'bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {settings.autoThemeStrategy === 'sun' ? (
                  <p className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                    已根据当前校区（{settings.weatherCity}）经纬度离线推算：今日日出{' '}
                    <span className="font-semibold text-[var(--text-primary)]">{sunTimes.sunriseLabel}</span> 自动切换清透浅色，日落{' '}
                    <span className="font-semibold text-[var(--text-primary)]">{sunTimes.sunsetLabel}</span> 自动切换曜石深色。
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                    <div className="flex items-center justify-between rounded-xl bg-[var(--glass-bg-subtle)] px-3 py-2">
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                        <Clock3 className="h-3.5 w-3.5 text-[var(--warning)]" />
                        切换浅色时间
                      </span>
                      <input
                        type="time"
                        value={settings.autoLightStart}
                        onChange={(e) => updateSettings({ autoLightStart: e.target.value || '07:00' })}
                        className="bg-transparent text-[13px] font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[var(--glass-bg-subtle)] px-3 py-2">
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                        <Clock3 className="h-3.5 w-3.5 text-[var(--schedule)]" />
                        切换深色时间
                      </span>
                      <input
                        type="time"
                        value={settings.autoDarkStart}
                        onChange={(e) => updateSettings({ autoDarkStart: e.target.value || '19:00' })}
                        className="bg-transparent text-[13px] font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Curated Ambient Canvas Selector */}
        <div>
          <label className="text-[12px] text-[var(--text-secondary)] mb-2 block">主页氛围画布</label>
          <div className="grid grid-cols-5 gap-2.5">
            {WALLPAPERS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  const needsGlassTier = w.id === 'mica' && (settings.visualTier === 'saver' || settings.visualTier === 'instant');
                  updateSettings({
                    wallpaper: w.id,
                    themeMode: w.id === 'ivory' ? 'light' : w.id === 'mica' ? settings.themeMode : 'dark',
                    ...(needsGlassTier ? { visualTier: 'balanced' } : {}),
                  });
                  if (needsGlassTier) {
                    toast('已自动切换至「均衡流畅」档位，以启用 Win11 原生 Mica 毛玻璃');
                  }
                }}
                className={cn(
                  'group relative overflow-hidden rounded-2xl border p-2.5 text-left transition-all cursor-pointer',
                  settings.wallpaper === w.id
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                    : 'border-[var(--glass-border)] hover:border-[var(--glass-border-strong)]'
                )}
              >
                <div className="h-10 w-full rounded-xl mb-2 border border-[var(--glass-border)]" style={{ background: w.preview }} />
                <span className="text-[12px] font-medium text-[var(--text-primary)]">{w.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 4-Tier Visual & Motion Quality Cards */}
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <Cpu className="h-3.5 w-3.5 text-[var(--accent)]" />
            <label className="text-[12px] text-[var(--text-secondary)]">动效与渲染性能档位（即时生效）</label>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {TIERS.map((t) => {
              const Icon = t.icon;
              const active = settings.visualTier === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ visualTier: t.id })}
                  className={cn(
                    'rounded-2xl p-3.5 text-left transition-all cursor-pointer border',
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                      : 'liquid-subtle hover:border-[var(--glass-border-strong)]'
                  )}
                >
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                    <Icon className={cn('h-3.5 w-3.5 shrink-0', active ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]')} />
                    <span>{t.title}</span>
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">{t.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1 items-center">
          <div>
            <div className="flex justify-between text-[12px] mb-2">
              <span className="text-[var(--text-secondary)]">动效速度倍率</span>
              <span className="font-semibold text-[var(--accent)] tabular-nums">{settings.animationSpeed.toFixed(1)}x</span>
            </div>
            <GlassSlider
              value={settings.animationSpeed}
              min={0.5}
              max={1.8}
              step={0.1}
              onValueChange={(v) => updateSettings({ animationSpeed: v })}
            />
          </div>
          <div className={cn((settings.visualTier === 'saver' || settings.visualTier === 'instant') && 'opacity-50 pointer-events-none')}>
            <div className="flex justify-between text-[12px] mb-2">
              <span className="text-[var(--text-secondary)]">毛玻璃质感强度</span>
              <span className="font-semibold text-[var(--accent)] tabular-nums">
                {Math.round((settings.glassIntensity ?? 0.85) * 100)}%
              </span>
            </div>
            <GlassSlider
              value={settings.glassIntensity ?? 0.85}
              min={0.4}
              max={1.0}
              step={0.05}
              onValueChange={(v) => updateSettings({ glassIntensity: v })}
            />
          </div>
          <div className="flex items-center justify-between rounded-2xl liquid-subtle px-4 py-3">
            <div>
              <p className="text-[13px] font-medium text-[var(--text-primary)]">紧凑课表行高</p>
              <p className="text-[11px] text-[var(--text-tertiary)]">适合 13-14 寸轻薄本一屏浏览更多节次</p>
            </div>
            <GlassSwitch checked={settings.compactDensity} onCheckedChange={(v) => updateSettings({ compactDensity: v })} />
          </div>
        </div>
      </section>

      {/* Card 2: Smart Reminders & System Tray */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <BellRing className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">智能提醒与低功耗托盘</h2>
              <p className="text-[12px] text-[var(--text-tertiary)]">最小化至托盘后自动挂起渲染视图，Windows 原生通知与提示音后台守护</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={triggerTestReminder}
              className="rounded-full liquid-subtle border-[var(--glass-border-strong)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
            >
              测试课程提醒
            </button>
            <button
              type="button"
              onClick={triggerTestTodoReminder}
              className="rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3.5 py-1.5 text-[12px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors cursor-pointer"
            >
              测试待办「完成」通知
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">每日首节课提前 (分)</label>
            <GlassInput
              type="number"
              min={5}
              max={90}
              value={numericDrafts.firstClassLeadMinutes}
              onChange={(e) => handleNumericDraftChange('firstClassLeadMinutes', e.target.value, 5, 90)}
              onBlur={() => handleNumericDraftBlur('firstClassLeadMinutes', 5, 90)}
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">常规课前提前 (分)</label>
            <GlassInput
              type="number"
              min={1}
              max={60}
              value={numericDrafts.normalClassLeadMinutes}
              onChange={(e) => handleNumericDraftChange('normalClassLeadMinutes', e.target.value, 1, 60)}
              onBlur={() => handleNumericDraftBlur('normalClassLeadMinutes', 1, 60)}
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">跨楼换教室加时 (+分)</label>
            <GlassInput
              type="number"
              min={0}
              max={30}
              value={numericDrafts.buildingChangeExtraMinutes}
              onChange={(e) => handleNumericDraftChange('buildingChangeExtraMinutes', e.target.value, 0, 30)}
              onBlur={() => handleNumericDraftBlur('buildingChangeExtraMinutes', 0, 30)}
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          {[
            ['启用智能提醒引擎（首节唤醒 + 跨楼换教室识别）', 'smartReminderEnabled'],
            ['To-Do 提醒智能避开正在上课时间段', 'todoAvoidClassEnabled'],
            ['待办未完成逾期自动追催提醒（按紧急度每 5 / 10 / 15 分钟）', 'overdueAutoRemindEnabled'],
            [`夜间免打扰时段 (${settings.quietStart || '23:00'} - ${settings.quietEnd || '07:00'})`, 'quietHoursEnabled'],
            ['提醒播放提示音', 'soundEnabled'],
            ['点击关闭按钮最小化至系统托盘（低功耗挂起视图）', 'minimizeToTrayOnClose'],
            ['Windows 开机静默自启至系统托盘', 'launchAtStartup'],
          ].map(([label, key]) => (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between rounded-xl liquid-subtle px-4 py-2.5">
                <span className="text-[13px] text-[var(--text-primary)]">{label}</span>
                <GlassSwitch
                  checked={Boolean((settings as any)[key])}
                  onCheckedChange={(v) => updateSettings({ [key]: v } as any)}
                />
              </div>
              {key === 'overdueAutoRemindEnabled' && settings.overdueAutoRemindEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--glass-bg-subtle)] px-4 py-2 text-[12px] border border-[var(--glass-border)]">
                  <span className="text-[var(--text-secondary)]">
                    高优先级或已超截止每 5 分钟 · 中优先级每 10 分钟 · 低优先级每 15 分钟
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--text-secondary)]">最多追催</span>
                    <GlassInput
                      type="number"
                      min={1}
                      max={20}
                      value={numericDrafts.overdueMaxRepeats}
                      onChange={(e) => handleNumericDraftChange('overdueMaxRepeats', e.target.value, 1, 20)}
                      onBlur={() => handleNumericDraftBlur('overdueMaxRepeats', 1, 20)}
                      className="h-7 w-16 text-center text-[12px] tabular-nums"
                    />
                    <span className="text-[var(--text-tertiary)]">次</span>
                  </div>
                </div>
              )}
              {key === 'quietHoursEnabled' && settings.quietHoursEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--glass-bg-subtle)] px-4 py-2 text-[12px] border border-[var(--glass-border)]">
                  <span className="text-[var(--text-secondary)]">自定义免打扰起止时间（支持跨午夜，如 23:00 - 07:00）</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <input
                      type="time"
                      value={settings.quietStart || '23:00'}
                      onChange={(e) => e.target.value && updateSettings({ quietStart: e.target.value })}
                      className="rounded-lg liquid-subtle px-2 py-1 text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <span className="text-[var(--text-tertiary)]">至</span>
                    <input
                      type="time"
                      value={settings.quietEnd || '07:00'}
                      onChange={(e) => e.target.value && updateSettings({ quietEnd: e.target.value })}
                      className="rounded-lg liquid-subtle px-2 py-1 text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Card 3: Notes Linkage, OCR, Personal Greeting & Semester */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles className="h-4 w-4" />
          </span>
          <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">便签联动、个人问候与学期作息</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">主页问候称呼（选填）</label>
            <GlassInput
              value={settings.userName}
              onChange={(e) => updateSettings({ userName: e.target.value })}
              placeholder="留空则显示「下午好……」"
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">当前学期名称</label>
            <GlassInput
              value={settings.semesterName}
              onChange={(e) => updateSettings({ semesterName: e.target.value })}
              placeholder="例如：2026 春季学期"
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">学期总周数 (1 - 30)</label>
            <GlassInput
              type="number"
              min={1}
              max={30}
              value={numericDrafts.totalWeeks}
              onChange={(e) => handleNumericDraftChange('totalWeeks', e.target.value, 1, 30)}
              onBlur={() => handleNumericDraftBlur('totalWeeks', 1, 30)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">第一周周一日期</label>
            <GlassInput
              type="date"
              value={settings.semesterStartDate}
              onChange={(e) => updateSettings({ semesterStartDate: e.target.value })}
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">便签迁移后原便签处理</label>
            <GlassSelect
              value={settings.noteMigrationMode}
              onValueChange={(v) => updateSettings({ noteMigrationMode: v as NoteMigrationMode })}
              options={[
                { value: 'keepWithBadge', label: '保留并打「已关联」徽章' },
                { value: 'autoArchive', label: '迁移后自动归档' },
                { value: 'delete', label: '迁移后自动移除' },
              ]}
            />
          </div>
        </div>

        {/* Online Daily Greeting Toggle */}
        <div className="flex items-center justify-between rounded-xl liquid-subtle px-4 py-2.5">
          <div>
            <p className="text-[13px] text-[var(--text-primary)]">每日联网获取主页问候语（一言 / 今日诗词）</p>
            <p className="text-[11px] text-[var(--text-tertiary)]">每日缓存一条并支持点击刷新；关闭或离线时自动使用内置精选语录</p>
          </div>
          <GlassSwitch
            checked={settings.enableOnlineGreeting}
            onCheckedChange={(v) => updateSettings({ enableOnlineGreeting: v })}
          />
        </div>

        {/* Native OCR Status + Optional Vision API */}
        <div className="flex items-center justify-between rounded-xl bg-[var(--success-soft)] border border-[var(--success-border)] px-4 py-2.5 text-[13px] text-[var(--success)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {env.ocrAvailable
                ? `原生 C++/WinRT Windows 离线 OCR 已就绪（运行环境：${env.platform}）`
                : '结构化课表解析已就绪（离线图片 OCR 将在 Windows 原生客户端自动激活）'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl liquid-subtle px-4 py-2.5">
          <div>
            <p className="text-[13px] text-[var(--text-primary)]">启用可选自定义视觉 API 增强识别（默认关闭）</p>
            <p className="text-[11px] text-[var(--text-tertiary)]">关闭时保持 100% 纯离线独立运行；开启可用于极端斜拍/手写课表</p>
          </div>
          <GlassSwitch
            checked={settings.enableOptionalVisionApi}
            onCheckedChange={(v) => updateSettings({ enableOptionalVisionApi: v })}
          />
        </div>

        <AnimatePresence initial={false}>
          {settings.enableOptionalVisionApi && (
            <motion.div
              key="vision-api-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={mt.collapse}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl liquid-subtle p-4">
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">API Base URL</label>
                  <GlassInput value={settings.visionApiBaseUrl} onChange={(e) => updateSettings({ visionApiBaseUrl: e.target.value })} />
                </div>
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">视觉模型名</label>
                  <GlassInput value={settings.visionApiModel} onChange={(e) => updateSettings({ visionApiModel: e.target.value })} />
                </div>
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">API Key</label>
                  <GlassInput type="password" value={settings.visionApiKey} onChange={(e) => updateSettings({ visionApiKey: e.target.value })} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Collapsible 12-Period Schedule Editor */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowPeriodEditor((v) => !v)}
            className="text-[13px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            {showPeriodEditor ? '▾ 收起 1-12 节自定义作息时间' : '▸ 自定义高校 1-12 节上下课作息时间'}
          </button>

          <AnimatePresence initial={false}>
            {showPeriodEditor && (
              <motion.div
                key="period-editor-panel"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={mt.collapse}
                className="overflow-hidden"
              >
                <div className="mt-3 space-y-3 rounded-2xl liquid-subtle p-4">
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                    {periodSlots.map((slot) => (
                      <div key={slot.periodNumber} className="flex items-center gap-1.5 rounded-xl bg-[var(--glass-bg-subtle)] px-2.5 py-1.5 text-[12px]">
                        <span className="w-10 shrink-0 font-medium text-[var(--text-secondary)]">第{slot.periodNumber}节</span>
                        <input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) =>
                            e.target.value &&
                            savePeriodSlots(
                              periodSlots.map((p) => (p.periodNumber === slot.periodNumber ? { ...p, startTime: e.target.value } : p))
                            )
                          }
                          className="w-20 bg-transparent text-[var(--text-primary)] tabular-nums focus:outline-none"
                        />
                        <span className="text-[var(--text-tertiary)]">-</span>
                        <input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) =>
                            e.target.value &&
                            savePeriodSlots(
                              periodSlots.map((p) => (p.periodNumber === slot.periodNumber ? { ...p, endTime: e.target.value } : p))
                            )
                          }
                          className="w-20 bg-transparent text-[var(--text-primary)] tabular-nums focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      savePeriodSlots(DEFAULT_PERIOD_SLOTS);
                      toast.success('已恢复默认 12 节高校作息');
                    }}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复默认作息 (08:00 起)</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Card 4: Data Backup, ICS Export & Demo Experience */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Database className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">数据备份、导出与演示体验</h2>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              导出 JSON 备份时会自动脱敏 API 密钥；导出的 iCalendar (.ics) 可导入苹果日历、Google Calendar 或手机日程
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void exportBackup()}
            className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>导出 JSON 备份</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!importArmed) {
                setImportArmed(true);
                return;
              }
              setImportArmed(false);
              void importBackup();
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium transition-colors cursor-pointer',
              importArmed
                ? 'bg-[var(--warning)] text-[var(--on-accent)] font-semibold'
                : 'liquid-subtle text-[var(--text-primary)] hover:border-[var(--warning)]'
            )}
          >
            <FolderUp className="h-3.5 w-3.5" />
            <span>{importArmed ? '确认覆盖当前数据并恢复？' : '恢复 JSON 备份'}</span>
          </button>

          <button
            type="button"
            onClick={() => void exportTimetableIcs()}
            className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <CalendarCheck2 className="h-3.5 w-3.5 text-[var(--success)]" />
            <span>导出课表 (.ics)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const hasExisting = courses.length > 0 || todos.length > 0 || notes.length > 0;
              if (hasExisting && !demoArmed) {
                setDemoArmed(true);
                return;
              }
              setDemoArmed(false);
              loadDemoData();
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium transition-colors cursor-pointer',
              demoArmed
                ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold'
                : 'liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{demoArmed ? '确认加载示例替换当前数据？' : '加载示例课表与待办体验'}</span>
          </button>
          <button
            type="button"
            onClick={() => openOnboarding('wizard')}
            className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>重新查看新手引导</span>
          </button>
        </div>
      </section>
    </div>
  );
};
