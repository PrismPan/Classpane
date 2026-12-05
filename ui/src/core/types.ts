export type WeekParity = 'all' | 'odd' | 'even';
export type TempEntryType = 'add' | 'makeup' | 'exam' | 'reschedule' | 'cancel';
export type TodoPriority = 'low' | 'medium' | 'high';
export type TodoRepeatRule = 'none' | 'daily' | 'weekly';
export type NoteColorTag = 'default' | 'sky' | 'mint' | 'amber' | 'violet' | 'rose';
export type NoteLinkType = 'none' | 'todo' | 'tempSchedule';
export type NoteMigrationMode = 'keepWithBadge' | 'autoArchive' | 'delete';
export type NotificationIconKind = 'course' | 'tempSchedule' | 'exam' | 'todo' | 'overdue' | 'system';
export type AppThemeMode = 'system' | 'auto' | 'light' | 'dark';
export type AutoThemeStrategy = 'sun' | 'schedule';
export type VisualQualityTier = 'ultra' | 'balanced' | 'saver' | 'instant';
export type AmbientWallpaper = 'obsidian' | 'aurora' | 'twilight' | 'ivory' | 'mica';
export type AccentPreset = 'azure' | 'violet' | 'emerald' | 'rose' | 'amber';

export interface Course {
  id: string;
  name: string;
  teacher: string;
  location: string;
  dayOfWeek: number; // 1=Mon .. 7=Sun
  startPeriod: number;
  endPeriod: number;
  weekStart: number;
  weekEnd: number;
  weekParity: WeekParity;
  customWeeks: string;
  colorHex: string;
  reminderOverrideMinutes: number | null; // null=smart, -1=muted, >=0=custom
  notes: string;
}

export interface TempScheduleEntry {
  id: string;
  date: string; // YYYY-MM-DD
  entryType: TempEntryType;
  title: string;
  teacher: string;
  location: string;
  startPeriod: number;
  endPeriod: number;
  relatedCourseId?: string;
  sourceNoteId?: string;
  colorHex: string;
  reminderOverrideMinutes: number | null;
  notes: string;
}

export interface PeriodSlot {
  periodNumber: number;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  section: 'morning' | 'afternoon' | 'evening';
}

export interface TodoItem {
  id: string;
  title: string;
  description: string;
  dueAt: string | null;       // ISO local YYYY-MM-DDTHH:mm
  reminderAt: string | null;  // ISO local YYYY-MM-DDTHH:mm
  useSmartReminder: boolean;
  avoidClassConflict: boolean;
  priority: TodoPriority;
  isCompleted: boolean;
  completedAt: string | null;
  courseTag: string;
  sourceNoteId?: string;
  snoozeUntil?: string | null;
  overdueRemindCount?: number;
  lastOverdueRemindedAt?: string | null;
  initialRemindedAt?: string | null;
  repeatRule: TodoRepeatRule;
  recurrenceSpawnedId?: string;
  createdAt: string;
}

export interface NativeReminderPayload {
  key: string;
  title: string;
  body: string;
  fireAtMs: number;
  playSound: boolean;
  targetType?: 'course' | 'tempSchedule' | 'todo' | 'system';
  targetId?: string;
  iconKind?: NotificationIconKind;
  isOverdueFollowUp?: boolean;
  followUpIndex?: number;
  intervalMinutes?: number;
  tag?: string;
}

export interface StickyNote {
  id: string;
  title: string;
  content: string;
  colorTag: NoteColorTag;
  isPinned: boolean;
  isArchived: boolean;
  linkedType: NoteLinkType;
  linkedId?: string;
  linkedSummary: string;
  dismissedSuggestionSignature: string;
  updatedAt: string;
}

export interface SmartSuggestion {
  signature: string;
  intentType: 'todo' | 'tempSchedule';
  confidence: number;
  actionChipText: string;
  detailPreview: string;
  extractedTitle: string;
  matchedCourseId?: string;
  matchedCourseName: string;
  suggestedTempType: TempEntryType;
  targetDate: string; // YYYY-MM-DD
  suggestedTime: string; // HH:mm
  startPeriod?: number;
  endPeriod?: number;
  location: string;
  fuzzyTimeHint: string;
  reason: string;
  isUrgent?: boolean;
  hasExplicitTime?: boolean;
}

export interface ImportedCourseCandidate {
  id: string;
  isSelected: boolean;
  name: string;
  teacher: string;
  location: string;
  dayOfWeek: number;
  startPeriod: number;
  endPeriod: number;
  weekStart: number;
  weekEnd: number;
  weekParity: WeekParity;
  customWeeks: string;
  confidence: number;
  sourceHint: string;
  warning: string;
  hasConflict: boolean;
  colorHex: string;
}

export interface ReminderEvent {
  key: string;
  targetType: 'course' | 'tempSchedule' | 'todo';
  targetId: string;
  title: string;
  subtitle: string;
  location: string;
  fireAt: Date;
  eventStartAt: Date;
  isSmartAdjusted: boolean;
  smartReason: string;
  isManualOverride: boolean;
  iconKind?: NotificationIconKind;
  isOverdueFollowUp?: boolean;
  followUpIndex?: number;
  intervalMinutes?: number;
}

export interface WeatherLifeTip {
  category: 'clothing' | 'umbrella' | 'uv' | 'wind' | 'humidity' | 'comfort';
  label: string;
  detail: string;
}

export interface WeatherInfo {
  city: string;
  temperatureC: number | null;
  apparentC: number | null;
  tempMaxC?: number;
  tempMinC?: number;
  humidityPct?: number;
  windKmh?: number;
  uvIndex?: number;
  precipProbPct?: number;
  conditionText: string;
  adviceText: string;
  lifeTips: WeatherLifeTip[];
  weatherCode: number;
  isNight: boolean;
  updatedAt: string;
  isLive: boolean;
  source?: 'Open-Meteo' | 'wttr.in' | 'cached' | 'offline';
}

export interface AppSettings {
  userName: string;
  themeMode: AppThemeMode;
  autoThemeStrategy: AutoThemeStrategy;
  autoLightStart: string; // HH:mm
  autoDarkStart: string;  // HH:mm
  preferredDarkWallpaper: Exclude<AmbientWallpaper, 'ivory'>;
  enableOnlineGreeting: boolean;
  wallpaper: AmbientWallpaper;
  accentPreset: AccentPreset;
  visualTier: VisualQualityTier;
  animationSpeed: number; // 0.5 .. 1.8
  glassIntensity: number; // 0.4 .. 1.0
  compactDensity: boolean;

  semesterName: string;
  semesterStartDate: string; // YYYY-MM-DD (Monday of Week 1)
  totalWeeks: number;

  weatherCity: string;
  weatherLatitude: number;
  weatherLongitude: number;

  smartReminderEnabled: boolean;
  firstClassLeadMinutes: number;
  normalClassLeadMinutes: number;
  buildingChangeExtraMinutes: number;
  todoAvoidClassEnabled: boolean;
  overdueAutoRemindEnabled: boolean;
  overdueMaxRepeats: number;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  soundEnabled: boolean;

  noteMigrationMode: NoteMigrationMode;
  minimizeToTrayOnClose: boolean;
  launchAtStartup: boolean;

  enableOptionalVisionApi: boolean;
  visionApiBaseUrl: string;
  visionApiKey: string;
  visionApiModel: string;

  onboardingCompleted?: boolean;
}

export interface OcrWordBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrLineBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  words: OcrWordBox[];
}

export interface OcrImageResult {
  imageWidth: number;
  imageHeight: number;
  engineName: string;
  fullText: string;
  lines: OcrLineBox[];
  errorMessage?: string | null;
}

export const DEFAULT_PERIOD_SLOTS: PeriodSlot[] = [
  { periodNumber: 1, startTime: '08:00', endTime: '08:45', section: 'morning' },
  { periodNumber: 2, startTime: '08:55', endTime: '09:40', section: 'morning' },
  { periodNumber: 3, startTime: '10:00', endTime: '10:45', section: 'morning' },
  { periodNumber: 4, startTime: '10:55', endTime: '11:40', section: 'morning' },
  { periodNumber: 5, startTime: '14:00', endTime: '14:45', section: 'afternoon' },
  { periodNumber: 6, startTime: '14:55', endTime: '15:40', section: 'afternoon' },
  { periodNumber: 7, startTime: '16:00', endTime: '16:45', section: 'afternoon' },
  { periodNumber: 8, startTime: '16:55', endTime: '17:40', section: 'afternoon' },
  { periodNumber: 9, startTime: '19:00', endTime: '19:45', section: 'evening' },
  { periodNumber: 10, startTime: '19:55', endTime: '20:40', section: 'evening' },
  { periodNumber: 11, startTime: '20:50', endTime: '21:35', section: 'evening' },
  { periodNumber: 12, startTime: '21:45', endTime: '22:30', section: 'evening' },
];
