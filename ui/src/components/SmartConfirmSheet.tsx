import React, { useEffect, useState } from 'react';
import { useAppStore } from '../state/AppStore';
import { DEFAULT_PERIOD_SLOTS, type SmartSuggestion, type StickyNote, type TempEntryType, type TodoPriority } from '../core/types';
import { GlassDialog, GlassInput, GlassSelect, GlassSwitch } from './ui/GlassPrimitives';

function createMigrationId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export const SmartConfirmSheet: React.FC<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  suggestion: SmartSuggestion;
  sourceNote: StickyNote | null;
  policy: string;
  onConfirmTodo: (todo: any) => void;
  onConfirmTemp: (entry: any) => void;
}> = ({ open, onOpenChange, suggestion, sourceNote, policy, onConfirmTodo, onConfirmTemp }) => {
  const { courses, periodSlots } = useAppStore();
  const slots = periodSlots.length > 0 ? periodSlots : DEFAULT_PERIOD_SLOTS;

  const [title, setTitle] = useState(suggestion.extractedTitle);
  const [date, setDate] = useState(suggestion.targetDate);
  const [time, setTime] = useState(suggestion.suggestedTime || '14:00');
  const [tempType, setTempType] = useState<TempEntryType>(suggestion.suggestedTempType);
  const [sp, setSp] = useState(suggestion.startPeriod ?? 5);
  const [ep, setEp] = useState(suggestion.endPeriod ?? 6);
  const [location, setLocation] = useState(suggestion.location);
  const [priority, setPriority] = useState<TodoPriority>(suggestion.isUrgent ? 'high' : 'medium');
  const [avoidClass, setAvoidClass] = useState(true);
  const [titleError, setTitleError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(suggestion.extractedTitle);
    setDate(suggestion.targetDate);
    setTime(suggestion.suggestedTime || '14:00');
    setTempType(suggestion.suggestedTempType);
    setSp(suggestion.startPeriod ?? 5);
    setEp(suggestion.endPeriod ?? 6);
    setLocation(suggestion.location);
    setPriority(suggestion.isUrgent ? 'high' : 'medium');
    setTitleError('');
  }, [open, suggestion.signature]);

  const startSlot = slots.find((s) => s.periodNumber === sp) ?? slots[0];
  const endSlot = slots.find((s) => s.periodNumber === ep) ?? slots[slots.length - 1];
  const periodTimeRange = startSlot && endSlot ? `${startSlot.startTime} - ${endSlot.endTime}` : '';

  const handleConfirm = () => {
    if (!title.trim()) {
      setTitleError(suggestion.intentType === 'tempSchedule' ? '请输入课程或日程名称' : '请输入待办事项标题');
      return;
    }
    if (suggestion.intentType === 'tempSchedule') {
      const matched = courses.find((c) => c.id === suggestion.matchedCourseId);
      onConfirmTemp({
        id: createMigrationId('tmp'),
        date,
        entryType: tempType,
        title: title.trim(),
        teacher: matched?.teacher || '',
        location: location.trim(),
        startPeriod: sp,
        endPeriod: Math.max(sp, ep),
        relatedCourseId: matched?.id,
        colorHex: matched?.colorHex || '#A78BFA',
        reminderOverrideMinutes: null,
        notes: sourceNote?.content || '',
      });
    } else {
      const dt = `${date}T${time}`;
      onConfirmTodo({
        id: createMigrationId('t'),
        title: title.trim(),
        description: sourceNote?.content || '',
        dueAt: dt,
        reminderAt: dt,
        useSmartReminder: true,
        avoidClassConflict: avoidClass,
        priority,
        isCompleted: false,
        completedAt: null,
        courseTag: suggestion.matchedCourseName || '',
        repeatRule: 'none',
        createdAt: new Date().toISOString(),
      });
    }
  };

  return (
    <GlassDialog
      open={open}
      onOpenChange={onOpenChange}
      title={suggestion.intentType === 'tempSchedule' ? '确认加入临时课表' : '确认迁移到 To-Do 待办'}
      subtitle={suggestion.detailPreview}
    >
      <div className="space-y-3.5">
        <div>
          <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">
            {suggestion.intentType === 'tempSchedule' ? '课程 / 考试名称' : '待办事项标题'}
          </label>
          <GlassInput
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError('');
            }}
          />
          {titleError && <p className="mt-1 text-[11px] text-[var(--danger)]">{titleError}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">目标日期</label>
            <GlassInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {suggestion.intentType === 'tempSchedule' ? (
            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">对应作息时段（随节次联动）</label>
              <div className="flex h-9 items-center rounded-xl liquid-subtle px-3 text-[13px] text-[var(--text-secondary)] tabular-nums">
                {periodTimeRange || '按作息表计算'}
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">提醒与截止时间</label>
              <GlassInput type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          )}
        </div>

        {suggestion.intentType === 'tempSchedule' ? (
          <>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">日程类型</label>
                <GlassSelect
                  value={tempType}
                  onValueChange={(v) => setTempType(v as TempEntryType)}
                  options={[
                    { value: 'makeup', label: '临时补课' },
                    { value: 'add', label: '临时加课' },
                    { value: 'exam', label: '考试/测验' },
                    { value: 'reschedule', label: '临时调课' },
                    { value: 'cancel', label: '当日停课' },
                  ]}
                />
              </div>
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">开始节次</label>
                <GlassSelect
                  value={String(sp)}
                  onValueChange={(v) => {
                    const n = Number(v);
                    setSp(n);
                    if (n > ep) setEp(n);
                  }}
                  options={slots.map((s) => ({ value: String(s.periodNumber), label: `第 ${s.periodNumber} 节` }))}
                />
              </div>
              <div>
                <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">结束节次</label>
                <GlassSelect
                  value={String(ep)}
                  onValueChange={(v) => {
                    const n = Number(v);
                    setEp(n);
                    if (n < sp) setSp(n);
                  }}
                  options={slots.map((s) => ({ value: String(s.periodNumber), label: `第 ${s.periodNumber} 节` }))}
                />
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">教室地点</label>
              <GlassInput value={location} onChange={(e) => setLocation(e.target.value)} placeholder="例如：理教 204" />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="text-[12px] text-[var(--text-secondary)] mb-1 block">优先级</label>
              <GlassSelect
                value={priority}
                onValueChange={(v) => setPriority(v as TodoPriority)}
                options={[
                  { value: 'low', label: '低优先级' },
                  { value: 'medium', label: '中优先级' },
                  { value: 'high', label: '高优先级' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl liquid-subtle px-3 py-2.5">
              <span className="text-[13px] text-[var(--text-secondary)]">提醒时智能避开正在上课的时间段</span>
              <GlassSwitch checked={avoidClass} onCheckedChange={setAvoidClass} />
            </div>
          </>
        )}

        <p className="rounded-xl liquid-subtle px-3 py-2 text-[12px] text-[var(--text-tertiary)]">
          {policy === 'autoArchive'
            ? '原便签策略：联动后自动归档原便签。'
            : policy === 'delete'
              ? '原便签策略：联动后自动移除原便签。'
              : '原便签策略：保留原便签并打上「已关联」徽章，随时双向跳转。'}
        </p>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_16px_var(--accent-glow)] cursor-pointer"
          >
            确认联动
          </button>
        </div>
      </div>
    </GlassDialog>
  );
};
