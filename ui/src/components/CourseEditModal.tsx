import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAppStore } from '../state/AppStore';
import type { Course, TempEntryType, TempScheduleEntry, WeekParity } from '../core/types';
import { buildPeriodSelectOptions, formatDateISO, parseCustomWeeks } from '../core/calendarEngine';
import { cn, ConfirmDeleteButton, GlassDialog, GlassInput, GlassSelect } from './ui/GlassPrimitives';

const SWATCHES = ['#38BDF8', '#818CF8', '#34D399', '#FBBF24', '#FB7185', '#2DD4BF', '#A78BFA', '#FB923C'];

export interface CourseEditorTarget {
  mode: 'course' | 'temp';
  course?: Course;
  temp?: TempScheduleEntry;
  defaultDay?: number;
  defaultStartPeriod?: number;
}

export const CourseEditModal: React.FC<{
  target: CourseEditorTarget | null;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const { courses, periodSlots, upsertCourse, deleteCourse, upsertTempEntry, deleteTempEntry } = useAppStore();

  const isTemp = target?.mode === 'temp';
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [location, setLocation] = useState('');
  const [teacher, setTeacher] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startPeriod, setStartPeriod] = useState(1);
  const [endPeriod, setEndPeriod] = useState(2);
  const [weekStart, setWeekStart] = useState(1);
  const [weekEnd, setWeekEnd] = useState(16);
  const [weekParity, setWeekParity] = useState<WeekParity>('all');
  const [customWeeks, setCustomWeeks] = useState('');
  const [colorHex, setColorHex] = useState('#38BDF8');
  const [reminderVal, setReminderVal] = useState('smart');
  const [notes, setNotes] = useState('');

  // Temp-specific
  const [tempDate, setTempDate] = useState(formatDateISO(new Date()));
  const [tempType, setTempType] = useState<TempEntryType>('makeup');
  const [relatedCourseId, setRelatedCourseId] = useState('none');

  useEffect(() => {
    if (!target) return;
    setNameError('');
    if (target.mode === 'temp') {
      const t = target.temp;
      setName(t?.title || '');
      setLocation(t?.location || '');
      setTeacher(t?.teacher || '');
      setStartPeriod(t?.startPeriod ?? target.defaultStartPeriod ?? 5);
      setEndPeriod(t?.endPeriod ?? Math.min(Math.max(12, periodSlots.length), (target.defaultStartPeriod ?? 5) + 1));
      setColorHex(t?.colorHex || '#A78BFA');
      setTempDate(t?.date || formatDateISO(new Date()));
      setTempType(t?.entryType || 'makeup');
      setRelatedCourseId(t?.relatedCourseId || 'none');
      setCustomWeeks('');
      setReminderVal(t?.reminderOverrideMinutes === null || t?.reminderOverrideMinutes === undefined ? 'smart' : String(t.reminderOverrideMinutes));
      setNotes(t?.notes || '');
    } else {
      const c = target.course;
      setName(c?.name || '');
      setLocation(c?.location || '');
      setTeacher(c?.teacher || '');
      setDayOfWeek(c?.dayOfWeek ?? target.defaultDay ?? 1);
      setStartPeriod(c?.startPeriod ?? target.defaultStartPeriod ?? 1);
      setEndPeriod(c?.endPeriod ?? Math.min(Math.max(12, periodSlots.length), (target.defaultStartPeriod ?? 1) + 1));
      setWeekStart(c?.weekStart ?? 1);
      setWeekEnd(c?.weekEnd ?? 16);
      setWeekParity(c?.weekParity ?? 'all');
      setCustomWeeks(c?.customWeeks || '');
      setColorHex(c?.colorHex || '#38BDF8');
      setReminderVal(c?.reminderOverrideMinutes === null || c?.reminderOverrideMinutes === undefined ? 'smart' : String(c.reminderOverrideMinutes));
      setNotes(c?.notes || '');
    }
  }, [target, periodSlots.length]);

  const startPeriodOptions = buildPeriodSelectOptions(periodSlots, 'start');
  const endPeriodOptions = buildPeriodSelectOptions(periodSlots, 'end');

  const handleSave = () => {
    if (!target) return;
    if (!name.trim()) {
      setNameError('请填写课程或日程名称');
      toast.warning('请填写课程或日程名称');
      return;
    }
    setNameError('');
    const remOverride = reminderVal === 'smart' ? null : Number(reminderVal);
    if (isTemp) {
      upsertTempEntry({
        id: target.temp?.id || `tmp_${Math.random().toString(36).slice(2, 9)}`,
        date: tempDate,
        entryType: tempType,
        title: name.trim(),
        teacher: teacher.trim(),
        location: location.trim(),
        startPeriod,
        endPeriod: Math.max(startPeriod, endPeriod),
        relatedCourseId: relatedCourseId === 'none' ? undefined : relatedCourseId,
        sourceNoteId: target.temp?.sourceNoteId,
        colorHex,
        reminderOverrideMinutes: remOverride,
        notes: notes.trim(),
      });
    } else {
      upsertCourse({
        id: target.course?.id || `c_${Math.random().toString(36).slice(2, 9)}`,
        name: name.trim(),
        teacher: teacher.trim(),
        location: location.trim(),
        dayOfWeek,
        startPeriod,
        endPeriod: Math.max(startPeriod, endPeriod),
        weekStart,
        weekEnd: Math.max(weekStart, weekEnd),
        weekParity,
        customWeeks: customWeeks.trim(),
        colorHex,
        reminderOverrideMinutes: remOverride,
        notes: notes.trim(),
      });
    }
    onClose();
  };

  const uniqueCourses = [...new Map(courses.map((c) => [c.name, c])).values()];
  const isEditing = Boolean(target?.course || target?.temp);

  return (
    <GlassDialog
      open={Boolean(target)}
      onOpenChange={(v) => !v && onClose()}
      title={isTemp ? (isEditing ? '编辑临时课表' : '添加临时补课 / 调课 / 考试') : (isEditing ? '编辑常规课程' : '添加常规课程')}
      subtitle="支持单节课程的独立提醒时间覆盖，不影响全局智能提醒"
    >
      <div className="space-y-3.5">
        {isTemp && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">临时日程类型</label>
                <GlassSelect
                  value={tempType}
                  onValueChange={(v) => setTempType(v as TempEntryType)}
                  options={[
                    { value: 'makeup', label: '临时补课' },
                    { value: 'add', label: '临时加课' },
                    { value: 'exam', label: '课程考试 / 测验' },
                    { value: 'reschedule', label: '临时调课' },
                    { value: 'cancel', label: '当日停课 (划掉原课)' },
                  ]}
                />
              </div>
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">日期</label>
                <GlassInput type="date" value={tempDate} onChange={(e) => setTempDate(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">关联已有课程（自动填充教室/教师）</label>
              <GlassSelect
                value={relatedCourseId}
                onValueChange={(v) => {
                  setRelatedCourseId(v);
                  const found = courses.find((c) => c.id === v);
                  if (found) {
                    if (!name) setName(found.name);
                    if (!location) setLocation(found.location);
                    if (!teacher) setTeacher(found.teacher);
                    setColorHex(found.colorHex);
                  }
                }}
                options={[
                  { value: 'none', label: '不关联已有课程' },
                  ...uniqueCourses.map((c) => ({ value: c.id, label: `${c.name}${c.location ? ` (${c.location})` : ''}` })),
                ]}
              />
            </div>
          </>
        )}

        <div>
          <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">课程名称</label>
          <GlassInput
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError && e.target.value.trim()) setNameError('');
            }}
            placeholder="例如：高等数学 (上)"
            className={nameError ? 'border-[var(--danger)]' : undefined}
          />
          {nameError && <p className="mt-1 text-[11px] text-[var(--danger)]">{nameError}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">教室地点</label>
            <GlassInput value={location} onChange={(e) => setLocation(e.target.value)} placeholder="理教 204" />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">任课教师</label>
            <GlassInput value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder="陈志远" />
          </div>
        </div>

        <div className={cn('grid gap-2.5', isTemp ? 'grid-cols-2' : 'grid-cols-3')}>
          {!isTemp && (
            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">星期</label>
              <GlassSelect
                value={String(dayOfWeek)}
                onValueChange={(v) => setDayOfWeek(Number(v))}
                options={['一', '二', '三', '四', '五', '六', '日'].map((d, i) => ({ value: String(i + 1), label: `星期${d}` }))}
              />
            </div>
          )}
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">开始节次</label>
            <GlassSelect
              value={String(startPeriod)}
              onValueChange={(v) => {
                const sp = Number(v);
                setStartPeriod(sp);
                if (sp > endPeriod) setEndPeriod(sp);
              }}
              options={startPeriodOptions}
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">结束节次</label>
            <GlassSelect
              value={String(endPeriod)}
              onValueChange={(v) => setEndPeriod(Math.max(startPeriod, Number(v)))}
              options={endPeriodOptions}
            />
          </div>
        </div>

        {!isTemp && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">起始周</label>
                <GlassInput
                  type="number"
                  min={1}
                  max={30}
                  value={weekStart}
                  onChange={(e) => {
                    const ws = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                    setWeekStart(ws);
                    if (ws > weekEnd) setWeekEnd(ws);
                  }}
                />
              </div>
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">结束周</label>
                <GlassInput
                  type="number"
                  min={1}
                  max={30}
                  value={weekEnd}
                  onChange={(e) => setWeekEnd(Math.max(weekStart, Math.min(30, Number(e.target.value) || weekStart)))}
                />
              </div>
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">单双周</label>
                <GlassSelect
                  value={weekParity}
                  onValueChange={(v) => setWeekParity(v as WeekParity)}
                  options={[
                    { value: 'all', label: '全周' },
                    { value: 'odd', label: '仅单周' },
                    { value: 'even', label: '仅双周' },
                  ]}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12px] text-[var(--text-secondary)]">离散周次（可选，填写则按指定周排课）</label>
                {customWeeks.trim() && (
                  <span className="text-[11px] text-[var(--accent)] tabular-nums">
                    已识别 {parseCustomWeeks(customWeeks).size} 周
                  </span>
                )}
              </div>
              <GlassInput
                value={customWeeks}
                onChange={(e) => setCustomWeeks(e.target.value)}
                placeholder="例如：1-8, 10, 12-16（留空则使用上方起止周）"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">自主提醒选项</label>
            <GlassSelect
              value={reminderVal}
              onValueChange={setReminderVal}
              options={[
                { value: 'smart', label: '跟随全局智能提醒' },
                { value: '5', label: '提前 5 分钟' },
                { value: '10', label: '提前 10 分钟' },
                { value: '15', label: '提前 15 分钟' },
                { value: '25', label: '提前 25 分钟' },
                { value: '45', label: '提前 45 分钟' },
                { value: '-1', label: '关闭此课提醒' },
              ]}
            />
          </div>
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-2 block">课程色标</label>
            <div className="flex items-center gap-2 pb-1">
              {SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColorHex(hex)}
                  style={{ backgroundColor: hex }}
                  className={cn(
                    'h-5 w-5 rounded-full transition-transform hover:scale-125 cursor-pointer',
                    colorHex.toLowerCase() === hex.toLowerCase() && 'ring-2 ring-[var(--text-primary)] scale-110'
                  )}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">备注</label>
          <GlassInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="带实验手册、机房密码等..." />
        </div>

        <div className="flex items-center justify-between pt-2">
          {isEditing ? (
            <ConfirmDeleteButton
              label="删除"
              confirmLabel="确认删除？"
              resetKey={target?.course?.id || target?.temp?.id || 'edit'}
              size="md"
              onConfirm={() => {
                if (target?.course) {
                  deleteCourse(target.course.id);
                  toast('已删除常规课程');
                }
                if (target?.temp) {
                  deleteTempEntry(target.temp.id);
                  toast('已删除临时日程');
                }
                onClose();
              }}
            />
          ) : <span />}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_16px_var(--accent-glow)] cursor-pointer"
            >
              保存日程
            </button>
          </div>
        </div>
      </div>
    </GlassDialog>
  );
};
