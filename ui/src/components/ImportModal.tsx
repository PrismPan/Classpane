import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, FileSpreadsheet, FileUp, Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { nativeBridge } from '../bridge/nativeBridge';
import { useAppStore } from '../state/AppStore';
import type { ImportedCourseCandidate } from '../core/types';
import {
  finalizeCandidates,
  importFromRawText,
  parseCsvOrTsv,
  parseHtmlTimetable,
  parseIcs,
  parseJsonOrWakeup,
  parseXlsxBase64,
  recomputeCandidateConflicts,
  reconstructCoursesFromOcr,
  tryOptionalVisionApiImport,
  type TimetableImportResult,
} from '../core/timetableImporter';
import { cn, ConfirmDeleteButton, GlassDialog, GlassSwitch } from './ui/GlassPrimitives';

export const ImportModal: React.FC = () => {
  const { importModalOpen, setImportModalOpen, courses, periodSlots, settings, importCourses } = useAppStore();
  const [tab, setTab] = useState<'file' | 'text'>('file');
  const [pasteText, setPasteText] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [result, setResult] = useState<TimetableImportResult | null>(null);
  const [candidates, setCandidates] = useState<ImportedCourseCandidate[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!importModalOpen) {
      setPasteText('');
      setLoading(false);
      setDragOver(false);
      setResult(null);
      setCandidates([]);
      setReplaceExisting(false);
      setShowRaw(false);
    }
  }, [importModalOpen]);

  const applyResult = (res: TimetableImportResult) => {
    finalizeCandidates(res.candidates, courses);
    setResult(res);
    setCandidates(res.candidates);
  };

  const handleImageRecognition = async (base64: string, ext: string, filePath?: string) => {
    let visionWarning: string | undefined;
    if (settings.enableOptionalVisionApi && settings.visionApiKey.trim()) {
      const vision = await tryOptionalVisionApiImport(base64, ext, settings);
      if (vision.result && vision.result.candidates.length > 0) {
        applyResult(vision.result);
        return;
      }
      visionWarning = vision.errorReason;
    }
    const ocr = filePath
      ? await nativeBridge.recognizeOcrFile(filePath)
      : await nativeBridge.recognizeOcrBase64(base64, ext);
    const reconstructed = reconstructCoursesFromOcr(ocr, periodSlots);
    if (visionWarning) {
      reconstructed.warnings.unshift(visionWarning);
    }
    applyResult(reconstructed);
  };

  const handleNativePick = async () => {
    if (!nativeBridge.isNative) {
      document.getElementById('web-fallback-file-input')?.click();
      return;
    }
    setLoading(true);
    try {
      const picked = await nativeBridge.pickTimetableFile();
      if (picked.cancelled) return;
      if (picked.error) {
        toast.error(picked.error);
        return;
      }
      const ext = (picked.ext || '').toLowerCase();
      if (picked.isImage) {
        await handleImageRecognition(picked.base64Content || '', ext, picked.path);
      } else if (ext === '.xlsx' && picked.base64Content) {
        applyResult(await parseXlsxBase64(picked.base64Content, periodSlots));
      } else if (ext === '.ics') {
        applyResult(parseIcs(picked.textContent || '', periodSlots, settings.semesterStartDate));
      } else if (ext === '.csv' || ext === '.tsv') {
        applyResult(parseCsvOrTsv(picked.textContent || '', ext === '.tsv' ? '\t' : ',', periodSlots));
      } else if (ext === '.html' || ext === '.htm') {
        applyResult(parseHtmlTimetable(picked.textContent || '', periodSlots));
      } else if (ext === '.json' || ext === '.wakeup_schedule') {
        applyResult(parseJsonOrWakeup(picked.textContent || ''));
      } else {
        applyResult(importFromRawText(picked.textContent || '', periodSlots, courses, settings.semesterStartDate));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDroppedFile = async (file: File) => {
    const ext = ('.' + (file.name.split('.').pop() || '')).toLowerCase();
    const isImage = ['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tif', '.tiff'].includes(ext);
    const maxBytes = isImage || ext === '.xlsx' ? 20 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error(isImage || ext === '.xlsx' ? '文件超过 20 MB 大小限制' : '文本文件超过 10 MB 大小限制');
      return;
    }

    setLoading(true);
    try {
      if (isImage || ext === '.xlsx') {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const b64 = btoa(binary);
        if (isImage) await handleImageRecognition(b64, ext);
        else applyResult(await parseXlsxBase64(b64, periodSlots));
      } else {
        const text = await file.text();
        if (ext === '.ics') applyResult(parseIcs(text, periodSlots, settings.semesterStartDate));
        else if (ext === '.csv' || ext === '.tsv') applyResult(parseCsvOrTsv(text, ext === '.tsv' ? '\t' : ',', periodSlots));
        else if (ext === '.html' || ext === '.htm') applyResult(parseHtmlTimetable(text, periodSlots));
        else if (ext === '.json' || ext === '.wakeup_schedule') applyResult(parseJsonOrWakeup(text));
        else applyResult(importFromRawText(text, periodSlots, courses, settings.semesterStartDate));
      }
    } catch {
      toast.error('解析课表文件失败，请检查文件格式或改用文本粘贴导入');
    } finally {
      setLoading(false);
    }
  };

  const updateCandidate = (id: string, patch: Partial<ImportedCourseCandidate>) => {
    setCandidates((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
      return recomputeCandidateConflicts(next, courses);
    });
  };

  const selectedCount = candidates.filter((c) => c.isSelected).length;

  return (
    <GlassDialog
      open={importModalOpen}
      onOpenChange={setImportModalOpen}
      title="智能课程表识别与导入"
      subtitle="纯离线支持课表截图 (Windows 原生 OCR)、Excel (.xlsx)、ICS、CSV、教务 HTML、WakeUp 及文本"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Source Mode Switcher */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('file')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
              tab === 'file' ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold' : 'liquid-subtle text-[var(--text-secondary)]'
            )}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>文件 / 图片截图识别</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('text')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
              tab === 'text' ? 'bg-[var(--accent)] text-[var(--on-accent)] font-semibold' : 'liquid-subtle text-[var(--text-secondary)]'
            )}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>粘贴文本 / 表格</span>
          </button>
        </div>

        {/* Input Zone */}
        {tab === 'file' ? (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleDroppedFile(f);
            }}
            onClick={handleNativePick}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center transition-all cursor-pointer',
              dragOver
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--glass-border-strong)] liquid-subtle hover:border-[var(--accent)]/70'
            )}
          >
            <input
              id="web-fallback-file-input"
              type="file"
              className="hidden"
              accept=".png,.jpg,.jpeg,.bmp,.webp,.xlsx,.csv,.tsv,.ics,.html,.htm,.json,.wakeup_schedule,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleDroppedFile(f);
              }}
            />
            {loading ? (
              <div className="flex items-center gap-2.5 text-[var(--accent)]">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-[14px] font-medium">正在调用原生离线 OCR / 解析引擎...</span>
              </div>
            ) : (
              <>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] mb-2.5">
                  <FileUp className="h-5 w-5" />
                </span>
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                  拖拽课表图片或文件到这里，或点击浏览选择
                </p>
                <p className="text-[12px] text-[var(--text-tertiary)] mt-1">
                  PNG / JPG / BMP / WebP · XLSX / CSV / ICS / HTML / JSON / WakeUp / TXT
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={4}
              placeholder="粘贴课程表文本、CSV、ICS 或教务网页 HTML..."
              className="w-full rounded-2xl liquid-subtle p-3.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] resize-none"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setPasteText(
                    '周一 1-2节 机器学习导论 信息楼A401 孙明教授 1-16周\n周二 5-6节 操作系统原理 信息楼B203 周老师 1-16周\n周四 3-4节 计算机网络实验 实验楼C302 赵老师 2-16周(双)\n周五 9-10节 现代设计美学 艺术楼105 林老师 1-12周'
                  )
                }
                className="text-[12px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                填入测试示例课表
              </button>
              <button
                type="button"
                onClick={() => applyResult(importFromRawText(pasteText, periodSlots, courses, settings.semesterStartDate))}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-semibold text-[var(--on-accent)] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>立即智能识别</span>
              </button>
            </div>
          </div>
        )}

        {/* Warnings */}
        {result && result.warnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning-border)] px-3.5 py-2.5 text-[12px] text-[var(--warning)]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{result.warnings.join(' ')}</span>
          </div>
        )}

        {/* Editable Preview Table */}
        {result && (
          <div className="rounded-2xl liquid-subtle overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--glass-border)]">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">识别结果预览与快速校对</span>
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                  {result.sourceFormat}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="text-[12px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showRaw ? '隐藏识别原文' : '查看提取/OCR 原文'}
              </button>
            </div>

            {showRaw && (
              <pre className="max-h-28 overflow-auto bg-[var(--glass-bg-subtle)] px-3.5 py-2 text-[11px] text-[var(--text-secondary)] border-b border-[var(--glass-border)] whitespace-pre-wrap">
                {result.rawExtractedText || '(无原始文本)'}
              </pre>
            )}

            <div className="max-h-60 overflow-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 bg-[var(--glass-bg-elevated)] text-[var(--text-tertiary)] border-b border-[var(--glass-border)]">
                  <tr>
                    <th className="px-2.5 py-2 w-10">选</th>
                    <th className="px-2 py-2">课程名称</th>
                    <th className="px-2 py-2 w-16">星期</th>
                    <th className="px-2 py-2 w-24">节次</th>
                    <th className="px-2 py-2 w-28">周次</th>
                    <th className="px-2 py-2">教室</th>
                    <th className="px-2 py-2 w-24">教师</th>
                    <th className="px-2 py-2">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/60">
                  {candidates.map((c) => (
                    <tr key={c.id} className="hover:bg-[var(--glass-bg-subtle)]">
                      <td className="px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => updateCandidate(c.id, { isSelected: !c.isSelected })}
                          className={cn(
                            'flex h-4 w-4 items-center justify-center rounded border cursor-pointer',
                            c.isSelected ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--glass-border-strong)]'
                          )}
                        >
                          {c.isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                        </button>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={c.name}
                          onChange={(e) => updateCandidate(c.id, { name: e.target.value })}
                          className="w-full bg-transparent text-[var(--text-primary)] font-medium focus:outline-none focus:underline"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={1}
                          max={7}
                          value={c.dayOfWeek}
                          onChange={(e) => updateCandidate(c.id, { dayOfWeek: Number(e.target.value) || 1 })}
                          className="w-12 rounded bg-[var(--glass-bg-subtle)] px-1.5 py-0.5 text-center tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5 tabular-nums whitespace-nowrap">
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={c.startPeriod}
                          onChange={(e) => updateCandidate(c.id, { startPeriod: Number(e.target.value) || 1 })}
                          className="w-9 rounded bg-[var(--glass-bg-subtle)] px-1 py-0.5 text-center"
                        />
                        <span className="mx-0.5">-</span>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={c.endPeriod}
                          onChange={(e) => updateCandidate(c.id, { endPeriod: Number(e.target.value) || 2 })}
                          className="w-9 rounded bg-[var(--glass-bg-subtle)] px-1 py-0.5 text-center"
                        />
                      </td>
                      <td className="px-2 py-1.5 tabular-nums whitespace-nowrap">
                        <div className="flex items-center gap-0.5">
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={c.weekStart}
                            onChange={(e) => {
                              const ws = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                              updateCandidate(c.id, { weekStart: ws, weekEnd: Math.max(ws, c.weekEnd) });
                            }}
                            className="w-8 rounded bg-[var(--glass-bg-subtle)] px-1 py-0.5 text-center"
                          />
                          <span>-</span>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={c.weekEnd}
                            onChange={(e) => {
                              const we = Math.max(c.weekStart, Math.min(30, Number(e.target.value) || c.weekStart));
                              updateCandidate(c.id, { weekEnd: we });
                            }}
                            className="w-8 rounded bg-[var(--glass-bg-subtle)] px-1 py-0.5 text-center"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const order: Array<'all' | 'odd' | 'even'> = ['all', 'odd', 'even'];
                              const nextParity = order[(order.indexOf(c.weekParity) + 1) % order.length];
                              updateCandidate(c.id, { weekParity: nextParity });
                            }}
                            className="ml-0.5 rounded bg-[var(--glass-bg-subtle)] px-1 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                            title="点击切换全周/单周/双周"
                          >
                            {c.weekParity === 'odd' ? '单' : c.weekParity === 'even' ? '双' : '全'}
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={c.location}
                          onChange={(e) => updateCandidate(c.id, { location: e.target.value })}
                          className="w-full bg-transparent text-[var(--text-secondary)] focus:outline-none focus:underline"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={c.teacher}
                          onChange={(e) => updateCandidate(c.id, { teacher: e.target.value })}
                          className="w-full bg-transparent text-[var(--text-secondary)] focus:outline-none focus:underline"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-[11px]">
                        {c.hasConflict ? (
                          <span className="text-[var(--warning)]">{c.warning}</span>
                        ) : (
                          <span className="text-[var(--success)]">可导入</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5">
            <GlassSwitch checked={replaceExisting} onCheckedChange={setReplaceExisting} />
            <span className="text-[13px] text-[var(--text-secondary)]">清空现有课表并替换为新导入课程</span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-subtle)] cursor-pointer"
            >
              取消
            </button>
            {replaceExisting && courses.length > 0 && selectedCount > 0 ? (
              <ConfirmDeleteButton
                label={`清空并导入 (${selectedCount} 门)`}
                confirmLabel="确认覆盖原课表？"
                resetKey={`${replaceExisting}:${selectedCount}`}
                size="md"
                onConfirm={() => {
                  importCourses(candidates, true);
                  setImportModalOpen(false);
                }}
              />
            ) : (
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => {
                  importCourses(candidates, replaceExisting);
                  setImportModalOpen(false);
                }}
                className="rounded-full bg-[var(--accent)] px-5 py-2 text-[13px] font-semibold text-[var(--on-accent)] shadow-[0_0_16px_var(--accent-glow)] disabled:opacity-40 cursor-pointer"
              >
                确认导入 ({selectedCount} 门)
              </button>
            )}
          </div>
        </div>
      </div>
    </GlassDialog>
  );
};
