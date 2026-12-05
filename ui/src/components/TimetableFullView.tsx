import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarPlus, ChevronLeft, ChevronRight, Columns2, FileUp, Plus } from 'lucide-react';
import { useAppStore } from '../state/AppStore';
import {
  addDaysISO,
  formatDateISO,
  getMondayOfWeek,
  getWeekNumber,
  getWeekSessions,
  tempTypeBadge,
  type ResolvedClassSession,
} from '../core/calendarEngine';
import { resolveCourseVisualStyle } from '../core/courseColorTokens';
import { cn } from './ui/GlassPrimitives';

const DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export const TimetableFullView: React.FC<{
  onEditSession: (session: ResolvedClassSession) => void;
  onAddCourseAt: (dayOfWeek: number, startPeriod: number) => void;
  onOpenNewTemp: () => void;
}> = ({ onEditSession, onAddCourseAt, onOpenNewTemp }) => {
  const { courses, tempEntries, periodSlots, settings, isDark, focusTarget, clearFocusTarget, setImportModalOpen } = useAppStore();
  const todayIso = formatDateISO(new Date());
  const currentWeek = Math.max(1, getWeekNumber(todayIso, settings));
  const [selectedWeek, setSelectedWeek] = useState(currentWeek);
  const [expandWeekend, setExpandWeekend] = useState(false);

  useEffect(() => {
    if (focusTarget?.type !== 'timetable') return;
    const maxWeek = Math.max(settings.totalWeeks, currentWeek);
    setSelectedWeek(Math.min(maxWeek, Math.max(1, focusTarget.week ?? currentWeek)));
    clearFocusTarget();
  }, [focusTarget, settings.totalWeeks, currentWeek, clearFocusTarget]);

  const mondayIso = getMondayOfWeek(selectedWeek, settings);
  const sundayIso = addDaysISO(mondayIso, 6);

  const weekSessions = useMemo(
    () => getWeekSessions(selectedWeek, courses, tempEntries, periodSlots, settings),
    [selectedWeek, courses, tempEntries, periodSlots, settings]
  );

  const hasSatClass = useMemo(() => weekSessions.some((s) => s.dayOfWeek === 6), [weekSessions]);
  const hasSunClass = useMemo(() => weekSessions.some((s) => s.dayOfWeek === 7), [weekSessions]);
  const hasEmptyWeekend = !hasSatClass || !hasSunClass;

  // Auto-narrow empty Saturday / Sunday columns so weekdays get ~20-25% more breathing room
  const gridColsTemplate = useMemo(() => {
    const satCol = expandWeekend || hasSatClass ? 'minmax(0,1fr)' : 'minmax(56px,0.34fr)';
    const sunCol = expandWeekend || hasSunClass ? 'minmax(0,1fr)' : 'minmax(56px,0.34fr)';
    return `62px repeat(5, minmax(0, 1fr)) ${satCol} ${sunCol}`;
  }, [expandWeekend, hasSatClass, hasSunClass]);

  // Connected overlap column layout: handles both exact-span and partial overlaps without occluding cards
  const laidOutSessions = useMemo(() => {
    const byDay = new Map<number, ResolvedClassSession[]>();
    for (const s of weekSessions) {
      if (!byDay.has(s.dayOfWeek)) byDay.set(s.dayOfWeek, []);
      byDay.get(s.dayOfWeek)!.push(s);
    }

    const result: Array<{ session: ResolvedClassSession; colIndex: number; colCount: number }> = [];
    for (const dayList of byDay.values()) {
      const sorted = [...dayList].sort(
        (a, b) =>
          a.startPeriod - b.startPeriod ||
          (a.isTemporary ? 1 : 0) - (b.isTemporary ? 1 : 0) ||
          a.endPeriod - b.endPeriod
      );

      const clusters: ResolvedClassSession[][] = [];
      let currentCluster: ResolvedClassSession[] = [];
      let clusterMaxEnd = -1;

      for (const item of sorted) {
        if (currentCluster.length === 0 || item.startPeriod <= clusterMaxEnd) {
          currentCluster.push(item);
          clusterMaxEnd = Math.max(clusterMaxEnd, item.endPeriod);
        } else {
          clusters.push(currentCluster);
          currentCluster = [item];
          clusterMaxEnd = item.endPeriod;
        }
      }
      if (currentCluster.length > 0) clusters.push(currentCluster);

      for (const cluster of clusters) {
        const colEndPeriods: number[] = [];
        const assigned: Array<{ session: ResolvedClassSession; colIndex: number }> = [];
        for (const item of cluster) {
          let placed = -1;
          for (let c = 0; c < colEndPeriods.length; c++) {
            if (colEndPeriods[c] < item.startPeriod) {
              placed = c;
              colEndPeriods[c] = item.endPeriod;
              break;
            }
          }
          if (placed === -1) {
            placed = colEndPeriods.length;
            colEndPeriods.push(item.endPeriod);
          }
          assigned.push({ session: item, colIndex: placed });
        }
        const colCount = Math.max(1, colEndPeriods.length);
        for (const a of assigned) {
          result.push({ session: a.session, colIndex: a.colIndex, colCount });
        }
      }
    }
    return result;
  }, [weekSessions]);

  const weekTemps = useMemo(
    () =>
      tempEntries
        .filter((t) => t.date >= mondayIso && t.date <= sundayIso)
        .sort((a, b) => a.date.localeCompare(b.date) || a.startPeriod - b.startPeriod),
    [tempEntries, mondayIso, sundayIso]
  );

  const rowH = settings.compactDensity ? 48 : 56;

  return (
    <div className="flex flex-1 flex-col min-h-0 gap-3">
      {/* Top Floating Week Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] liquid-glass-panel px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSelectedWeek((w) => Math.max(1, w - 1))}
            className="flex h-8 w-8 items-center justify-center rounded-full liquid-subtle hover:border-[var(--glass-border-strong)] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="px-2 text-center min-w-[140px]">
            <div className="flex items-center justify-center gap-2">
              <span className="font-display text-[17px] font-semibold text-[var(--text-primary)]">
                第 {selectedWeek} 周
              </span>
              {selectedWeek === currentWeek && (
                <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  本周
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
              {mondayIso.slice(5)} ~ {sundayIso.slice(5)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSelectedWeek((w) => Math.min(Math.max(settings.totalWeeks, currentWeek), w + 1))}
            className="flex h-8 w-8 items-center justify-center rounded-full liquid-subtle hover:border-[var(--glass-border-strong)] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {selectedWeek !== currentWeek && (
            <button
              type="button"
              onClick={() => setSelectedWeek(currentWeek)}
              className="rounded-full px-3 py-1 text-[12px] text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
            >
              回到本周
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onAddCourseAt(1, 1)}
            className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-1.5 text-[13px] text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>常规课程</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewTemp}
            className="inline-flex items-center gap-1.5 rounded-full liquid-subtle px-3.5 py-1.5 text-[13px] text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] cursor-pointer"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-[var(--schedule)]" />
            <span>临时补/调课</span>
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_20px_var(--accent-glow)] hover:brightness-110 transition-all cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>智能导入课表</span>
          </button>
        </div>
      </div>

      {/* Main 7x12 Frosted Grid */}
      <div className="flex flex-1 flex-col min-h-0 rounded-[24px] liquid-glass-panel p-3.5 overflow-hidden">
        {/* Day Headers */}
        <div
          className="grid gap-1.5 pb-2.5 pr-2"
          style={{ gridTemplateColumns: gridColsTemplate }}
        >
          <div className="flex items-center justify-center text-[12px] font-semibold text-[var(--text-tertiary)]">
            {Number(mondayIso.slice(5, 7))}月
          </div>
          {DAY_LABELS.map((label, idx) => {
            const iso = addDaysISO(mondayIso, idx);
            const isToday = iso === todayIso;
            const isNarrow =
              !expandWeekend && ((idx === 5 && !hasSatClass) || (idx === 6 && !hasSunClass));
            return (
              <div
                key={label}
                className={cn(
                  'flex flex-col items-center justify-center rounded-2xl py-1.5 transition-colors',
                  isToday && 'bg-[var(--accent-soft)] border border-[var(--accent)]/40',
                  isNarrow && 'opacity-70'
                )}
              >
                <span className={cn('text-[13px] font-semibold', isToday ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]')}>
                  {label}
                </span>
                <span className="text-[11px] text-[var(--text-tertiary)] tabular-nums">{iso.slice(5).replace('-', '/')}</span>
              </div>
            );
          })}
        </div>

        {/* Scrollable Period Matrix */}
        <div className="relative flex-1 overflow-y-auto pr-1 pb-4">
          <div
            className="relative grid"
            style={{
              gridTemplateColumns: gridColsTemplate,
              gridTemplateRows: `repeat(${periodSlots.length}, ${rowH}px)`,
            }}
          >
            {/* Background Clickable Slots + Left Time Rail */}
            {periodSlots.map((slot, rowIdx) => {
              const isBreak = rowIdx === 4 || rowIdx === 8;
              return (
                <React.Fragment key={slot.periodNumber}>
                  <div
                    style={{ gridRow: rowIdx + 1, gridColumn: 1 }}
                    className={cn(
                      'flex flex-col items-center justify-center border-r border-[var(--glass-border)] pr-1',
                      isBreak ? 'border-t-2 border-t-[var(--glass-border-strong)]' : 'border-t border-t-[var(--glass-border)]/50'
                    )}
                  >
                    <span className="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">{slot.periodNumber}</span>
                    <span className="text-[11px] text-[var(--text-tertiary)] tabular-nums">{slot.startTime}</span>
                  </div>

                  {Array.from({ length: 7 }, (_, dIdx) => {
                    const dow = dIdx + 1;
                    const isToday = addDaysISO(mondayIso, dIdx) === todayIso;
                    return (
                      <button
                        key={`${slot.periodNumber}-${dow}`}
                        type="button"
                        onClick={() => onAddCourseAt(dow, slot.periodNumber)}
                        style={{ gridRow: rowIdx + 1, gridColumn: dow + 1 }}
                        className={cn(
                          'border-r border-[var(--glass-border)]/45 hover:bg-[var(--accent-soft)]/50 transition-colors cursor-pointer',
                          isBreak ? 'border-t-2 border-t-[var(--glass-border-strong)]' : 'border-t border-t-[var(--glass-border)]/40',
                          isToday && 'bg-[var(--accent)]/[0.03]'
                        )}
                        title={`点击添加 ${DAY_LABELS[dIdx]} 第 ${slot.periodNumber} 节`}
                      />
                    );
                  })}
                </React.Fragment>
              );
            })}

            {/* Rendered Course & Temp Schedule Cards (proportional split for partial & exact overlaps) */}
            {laidOutSessions.map(({ session: s, colIndex, colCount }) => {
              const startRow = Math.max(1, s.startPeriod);
              const span = Math.max(1, s.endPeriod - s.startPeriod + 1);
              const isSplit = colCount > 1;
              const cv = resolveCourseVisualStyle(s.colorHex, isDark);

              return (
                <div
                  key={s.sessionId}
                  style={{
                    gridColumn: s.dayOfWeek + 1,
                    gridRow: `${startRow} / span ${span}`,
                    width: isSplit ? `${100 / colCount}%` : '100%',
                    marginLeft: isSplit ? `${(colIndex * 100) / colCount}%` : '0%',
                  }}
                  className="z-10 p-0.5 pointer-events-none flex"
                >
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02, y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditSession(s);
                    }}
                    style={{
                      backgroundColor: s.isCancelled ? 'rgba(148,163,184,0.12)' : cv.cardBg,
                      borderColor: s.isTemporary ? cv.accentBar : cv.cardBorder,
                    }}
                    className={cn(
                      'flex-1 min-w-0 pointer-events-auto relative flex flex-col justify-start overflow-hidden rounded-xl border p-2 text-left transition-shadow hover:shadow-lg cursor-pointer',
                      s.isCancelled && 'opacity-55'
                    )}
                  >
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full"
                      style={{ backgroundColor: cv.accentBar }}
                    />
                    <div className="pl-1.5 min-w-0">
                      {s.badgeText && (
                        <span
                          className="inline-block rounded-md px-1.5 py-[1px] text-[11px] font-bold mb-0.5"
                          style={{
                            backgroundColor: s.isTemporary ? cv.solidBadgeBg : 'var(--glass-bg-elevated)',
                            color: s.isTemporary ? cv.solidBadgeText : cv.softBadgeText,
                          }}
                        >
                          {s.badgeText}
                        </span>
                      )}
                      <p
                        className={cn(
                          'font-semibold leading-tight text-[var(--text-primary)] line-clamp-2',
                          isSplit ? 'text-[11px]' : 'text-[13px]',
                          s.isCancelled && 'line-through'
                        )}
                      >
                        {s.title}
                      </p>
                      {s.location && (
                        <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                          @{s.location}
                        </p>
                      )}
                      {s.teacher && span >= 2 && !isSplit && (
                        <p className="truncate text-[11px] text-[var(--text-tertiary)] mt-0.5">{s.teacher}</p>
                      )}
                    </div>
                  </motion.button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Utility Rail */}
      <div className="flex min-h-[48px] shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl liquid-glass-panel px-4 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
            第 {selectedWeek} 周共 <span className="font-semibold text-[var(--text-primary)]">{weekSessions.filter((s) => !s.isCancelled).length}</span> 节课程
          </span>
          {weekTemps.length > 0 && (
            <>
              <span className="text-[var(--glass-border-strong)]">·</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--schedule-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--schedule)]">
                <CalendarPlus className="h-3 w-3" />
                本周临时课表
              </span>
              {weekTemps.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    onEditSession({
                      sessionId: `temp:${t.id}`,
                      sourceId: t.id,
                      isTemporary: true,
                      isCancelled: t.entryType === 'cancel',
                      tempType: t.entryType,
                      title: t.title,
                      teacher: t.teacher,
                      location: t.location,
                      date: t.date,
                      dayOfWeek: 1,
                      startPeriod: t.startPeriod,
                      endPeriod: t.endPeriod,
                      startAt: new Date(),
                      endAt: new Date(),
                      colorHex: t.colorHex,
                      reminderOverrideMinutes: t.reminderOverrideMinutes,
                      badgeText: tempTypeBadge(t.entryType),
                      notes: t.notes,
                    })
                  }
                  className="rounded-full liquid-subtle px-3 py-1 text-[12px] text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                >
                  [{tempTypeBadge(t.entryType)}] {t.title} · {t.date.slice(5)} 第{t.startPeriod}-{t.endPeriod}节
                </button>
              ))}
            </>
          )}
        </div>

        {hasEmptyWeekend && (
          <button
            type="button"
            onClick={() => setExpandWeekend((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full liquid-subtle px-3 py-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] transition-colors cursor-pointer"
          >
            <Columns2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{expandWeekend ? '收窄空闲周末列' : '等宽展开周末'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
