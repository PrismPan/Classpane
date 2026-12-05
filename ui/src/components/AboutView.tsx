import React from 'react';
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  FileUp,
  Layers,
  ListTodo,
  NotebookPen,
  ScanText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
} from 'lucide-react';
import { nativeBridge } from '../bridge/nativeBridge';
import { APP_META } from '../config/appMeta';
import { useAppStore } from '../state/AppStore';
import { formatWeatherUpdatedAgo } from '../core/weatherService';
import { BrandMark } from './ui/BrandMark';

const APP_VERSION = APP_META.version;

const TIER_LABEL: Record<string, string> = {
  ultra: '极致琉璃（Acrylic 实时磨砂）',
  balanced: '均衡流畅（Mica Alt 柔和玻璃）',
  saver: '轻享省电（纯色分层）',
  instant: '极速无动效（零动画延迟）',
};

const TECH_STACK = [
  'C++20 / Win32 API',
  'C++/WinRT Offline OCR',
  'System WebView2',
  'Windows SQLite3 WAL',
  'DWM Acrylic & Mica Alt',
  'React 19 + TypeScript',
  'Tailwind CSS v4',
  'Framer Motion 12',
  'Radix UI',
  'Open-Meteo & wttr.in',
];

export const AboutView: React.FC = () => {
  const {
    env,
    now,
    weather,
    courses,
    tempEntries,
    todos,
    notes,
    settings,
    setActivePage,
    setImportModalOpen,
    openOnboarding,
    triggerTestReminder,
  } = useAppStore();

  const pendingTodos = todos.filter((t) => !t.isCompleted).length;
  const doneTodos = todos.filter((t) => t.isCompleted).length;
  const activeNotes = notes.filter((n) => !n.isArchived).length;

  const features = [
    {
      icon: ScanText,
      color: 'text-[var(--info)] bg-[var(--info-soft)]',
      title: '多格式课表独立识别与导入',
      desc: '支持图片（调用 Windows 原生离线 OCR 引擎做二维网格还原）、Excel、ICS、CSV、HTML、JSON/WakeUp 与纯文本粘贴导入，并提供交互式冲突校对与可选 BYOK 视觉模型。',
    },
    {
      icon: Bell,
      color: 'text-[var(--warning)] bg-[var(--warning-soft)]',
      title: '上下文智能提醒引擎',
      desc: '自动识别当日首课唤醒缓冲、跨教学楼加时、单双周与临时补/调课；To-Do 提醒自动避开正在上课时段并尊重免打扰，每条日程皆支持独立自主覆写。',
    },
    {
      icon: NotebookPen,
      color: 'text-[var(--schedule)] bg-[var(--schedule-soft)]',
      title: '随手智能便签跨模块联动',
      desc: '内置本地中文时间与意图解析引擎：随手记下行动或补课信息，即可非打扰式主动建议迁移至 To-Do 或临时课表，自动匹配已有课程与教室。',
    },
    {
      icon: Layers,
      color: 'text-[var(--success)] bg-[var(--success-soft)]',
      title: 'Windows 11 液态玻璃与性能自适配',
      desc: '融合 Apple 液态玻璃通透质感与 Material 清晰层级，提供四档实时画质/动效调节与基于校区经纬度的自动日夜切换，兼顾高刷独显与轻薄核显本。',
    },
  ];

  const stats = [
    { label: '常规课程', value: `${courses.length} 门`, icon: CalendarDays },
    { label: '临时补/调课', value: `${tempEntries.length} 条`, icon: CalendarPlus },
    { label: '待办（未完 / 已完）', value: `${pendingTodos} / ${doneTodos}`, icon: ListTodo },
    { label: '活跃智能便签', value: `${activeNotes} 条`, icon: NotebookPen },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto -mx-4 px-4 pt-1 pb-6 space-y-4">
      {/* ==================== Hero Identity Banner ==================== */}
      <section className="rounded-[26px] liquid-glass-panel p-6 xl:p-7">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <BrandMark size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[22px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {APP_META.name}
                </h1>
                <span className="rounded-full bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent)] tabular-nums">
                  {APP_VERSION}
                </span>
                <span className="rounded-full liquid-subtle px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  Windows 11 原生液态玻璃版
                </span>
                <span className="rounded-full liquid-subtle px-2.5 py-0.5 text-[11px] text-[var(--text-tertiary)]">
                  {APP_META.license} 开源协议
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-[600px]">
                专为大学生设计的 Windows 原生课程表、时间链、待办与智能便签联动工作台——安静、流畅、克制而有温度。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>智能导入课表</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>软件设置</span>
            </button>
            <button
              type="button"
              onClick={() => openOnboarding('wizard')}
              className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>新手引导</span>
            </button>
            <button
              type="button"
              onClick={triggerTestReminder}
              className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>测试系统通知</span>
            </button>
            {APP_META.repoUrl && (
              <button
                type="button"
                onClick={() => nativeBridge.openExternal(APP_META.repoUrl)}
                className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>GitHub 仓库</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ==================== Core Capabilities Bento Grid ==================== */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {features.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="rounded-[24px] liquid-glass-panel p-5 flex items-start gap-3.5">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${f.color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">{f.title}</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {f.desc}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* ==================== Live Runtime Diagnostics & Local Data ==================== */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Cpu className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">
              运行环境与本地数据概览
            </h2>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              实时读取当前宿主状态与 SQLite 持久化记录
            </p>
          </div>
        </div>

        {/* Workspace Data Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="rounded-2xl liquid-subtle p-3.5">
                <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-tertiary)]">
                  <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{s.label}</span>
                </div>
                <p className="mt-1.5 font-display text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {s.value}
                </p>
              </div>
            );
          })}
        </div>

        {/* Diagnostics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[13px]">
          <div className="flex items-center justify-between rounded-2xl liquid-subtle px-4 py-2.5">
            <span className="text-[var(--text-tertiary)]">宿主运行模式</span>
            <span className="font-medium text-[var(--text-primary)]">
              {env.native ? `C++20 原生桌面宿主 · ${env.platform}` : `浏览器预览模式 · ${env.platform}`}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl liquid-subtle px-4 py-2.5">
            <span className="text-[var(--text-tertiary)]">离线 OCR 引擎</span>
            <span className="font-medium text-[var(--text-primary)]">
              {env.ocrAvailable ? 'Windows.Media.Ocr 已就绪' : '仅原生宿主模式可用'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl liquid-subtle px-4 py-2.5">
            <span className="text-[var(--text-tertiary)]">当前视觉渲染档位</span>
            <span className="font-medium text-[var(--text-primary)]">
              {TIER_LABEL[settings.visualTier] || settings.visualTier}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl liquid-subtle px-4 py-2.5">
            <span className="text-[var(--text-tertiary)]">实时气象同步状态</span>
            <span className="font-medium text-[var(--text-primary)]">
              {weather.city} · {weather.isLive ? `${weather.source} 实时` : '本地缓存'}（{formatWeatherUpdatedAgo(weather.updatedAt, now)}）
            </span>
          </div>
        </div>

        {/* Privacy & Local-First Manifesto */}
        <div className="flex items-start gap-3 rounded-2xl border border-[var(--success-border)] bg-[var(--success-soft)] px-4 py-3 text-[12px] text-[var(--text-secondary)]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--success)] mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-semibold text-[var(--text-primary)]">本地优先与隐私保护：</span>
            所有课程表、待办清单与便签均存储于本机 Windows SQLite WAL 数据库（<code className="text-[11px] text-[var(--accent)]">%LOCALAPPDATA%\Classpane\classpane.db</code>），不强制登录账号、不上传你的个人日程；仅在实时气象、每日一言（可随时关闭）及你主动开启外部视觉模型时发起网络请求。本项目基于 {APP_META.license} 协议开源。
          </div>
        </div>
      </section>

      {/* ==================== Usage Tips & Tech Stack ==================== */}
      <section className="rounded-[26px] liquid-glass-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Database className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">
              高效使用技巧与技术栈
            </h2>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              专为低功耗常驻与顺手交互打磨的细节
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12px] text-[var(--text-secondary)]">
          <div className="rounded-2xl liquid-subtle p-3.5 space-y-1">
            <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              随手输入即触发联动
            </p>
            <p className="leading-relaxed">
              在主页右下角便签条输入“下午补高数课”或“明晚8点交报告”，即可一键确认加入临时课表或待办。
            </p>
          </div>
          <div className="rounded-2xl liquid-subtle p-3.5 space-y-1">
            <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <SunMedium className="h-3.5 w-3.5 text-[var(--accent)]" />
              日出日落自动日夜
            </p>
            <p className="leading-relaxed">
              在「软件设置」选择“自动日夜”，程序会根据你所在校区经纬度离线推算日出日落时间平滑切换明暗。
            </p>
          </div>
          <div className="rounded-2xl liquid-subtle p-3.5 space-y-1">
            <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
              低频入口优雅收纳
            </p>
            <p className="leading-relaxed">
              「智能导入课表」已收口至完整课表页顶部、本页快捷入口及系统托盘右键菜单，保持日常导航极简清爽。
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--glass-border)]">
          <p className="text-[12px] font-semibold text-[var(--text-tertiary)] mb-2">核心技术栈</p>
          <div className="flex flex-wrap gap-1.5">
            {TECH_STACK.map((item) => (
              <span
                key={item}
                className="rounded-full liquid-subtle px-3 py-1 text-[12px] text-[var(--text-secondary)]"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
