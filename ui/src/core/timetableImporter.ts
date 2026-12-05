import type { AppSettings, Course, ImportedCourseCandidate, OcrImageResult, OcrLineBox, PeriodSlot, WeekParity } from './types';
import { DEFAULT_PERIOD_SLOTS } from './types';
import { courseOccursInWeek, formatDateISO, getIsoDayOfWeek, parseDateISO } from './calendarEngine';

export interface TimetableImportResult {
  candidates: ImportedCourseCandidate[];
  sourceFormat: string;
  summaryMessage: string;
  warnings: string[];
  rawExtractedText: string;
}

const PALETTE = [
  '#38BDF8', '#818CF8', '#34D399', '#FBBF24',
  '#FB7185', '#2DD4BF', '#A78BFA', '#FB923C',
  '#60A5FA', '#4ADE80', '#F472B6', '#C084FC',
];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function tryMatchDayHeader(raw: string): number {
  const s = (raw || '').replace(/\s+/g, '').trim();
  if (s.length > 10) return 0;
  if (/^(星期一|周一|礼拜一|Mon(day)?)$/i.test(s)) return 1;
  if (/^(星期二|周二|礼拜二|Tue(sday)?)$/i.test(s)) return 2;
  if (/^(星期三|周三|礼拜三|Wed(nesday)?)$/i.test(s)) return 3;
  if (/^(星期四|周四|礼拜四|Thu(rsday)?)$/i.test(s)) return 4;
  if (/^(星期五|周五|礼拜五|Fri(day)?)$/i.test(s)) return 5;
  if (/^(星期六|周六|礼拜六|Sat(urday)?)$/i.test(s)) return 6;
  if (/^(星期日|星期天|周日|周天|礼拜日|Sun(day)?)$/i.test(s)) return 7;
  return 0;
}

function parseDayToken(t: string): number {
  const map: Record<string, number> = { 一: 1, '1': 1, 二: 2, '2': 2, 三: 3, '3': 3, 四: 4, '4': 4, 五: 5, '5': 5, 六: 6, '6': 6, 日: 7, 天: 7, '7': 7 };
  return map[t] ?? 0;
}

function isLikelyLocation(s: string): boolean {
  if (!s || s.length > 22) return false;
  if (/(教授|副教授|讲师|老师|助教|研究员|博士)/.test(s)) return false;
  return /(楼|教学|理教|文教|公教|[一二三四五六七八九十]教|教[A-Za-z\d]|室|馆|中心|机房|操场|实验|大厅|学院|[A-Za-z]\d{2,4}|\d{3,4}|-\d{3})/.test(s);
}

function isLikelyTeacher(s: string): boolean {
  if (!s) return false;
  if (/(老师|教授|讲师|副教授|教师[:：])/.test(s)) return true;
  return /^[\u4e00-\u9fa5]{2,4}$/.test(s) && !isLikelyLocation(s) && !s.endsWith('课') && !s.endsWith('周');
}

function compressWeekNumbers(nums: number[]): string {
  const sorted = [...new Set(nums.filter((n) => Number.isInteger(n) && n >= 1 && n <= 30))].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(',');
}

function summarizeWeekSet(
  nums: number[],
  explicitParity: WeekParity = 'all'
): { weekStart: number; weekEnd: number; weekParity: WeekParity; customWeeks: string } {
  const sorted = [...new Set(nums.filter((n) => Number.isInteger(n) && n >= 1 && n <= 30))].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { weekStart: 1, weekEnd: 16, weekParity: explicitParity, customWeeks: '' };
  }
  const minW = sorted[0];
  const maxW = sorted[sorted.length - 1];

  if (sorted.length === 1) {
    return { weekStart: minW, weekEnd: maxW, weekParity: 'all', customWeeks: '' };
  }

  const isContiguousAll = sorted.length === maxW - minW + 1;
  if (isContiguousAll) {
    return { weekStart: minW, weekEnd: maxW, weekParity: explicitParity, customWeeks: '' };
  }

  const allOdd = sorted.every((w) => w % 2 === 1);
  if (allOdd) {
    const expectedOddCount = Math.floor((maxW - minW) / 2) + 1;
    if (sorted.length === expectedOddCount) {
      return { weekStart: minW, weekEnd: maxW, weekParity: 'odd', customWeeks: '' };
    }
  }

  const allEven = sorted.every((w) => w % 2 === 0);
  if (allEven) {
    const expectedEvenCount = Math.floor((maxW - minW) / 2) + 1;
    if (sorted.length === expectedEvenCount) {
      return { weekStart: minW, weekEnd: maxW, weekParity: 'even', customWeeks: '' };
    }
  }

  return {
    weekStart: minW,
    weekEnd: maxW,
    weekParity: explicitParity,
    customWeeks: compressWeekNumbers(sorted),
  };
}

const WEEK_SEGMENT_GLOBAL_RE =
  /第?\d{1,2}(?:-\d{1,2})?(?:周)?(?:[,，、]第?\d{1,2}(?:-\d{1,2})?(?:周)?)*(?:[单双]周|周(?:[\(（\[【][单双]周?[\)）\]】]|[单双]周?)?|[\(（\[【][单双]周?[\)）\]】])/g;

function stripWeekExpressions(text: string): string {
  const norm = (text || '').replace(/(\d)\s*[一—–~至到]\s*(\d)/g, '$1-$2');
  return norm
    .replace(
      /第?\s*\d{1,2}(?:\s*-\s*\d{1,2})?\s*周?(?:\s*[,，、]\s*第?\s*\d{1,2}(?:\s*-\s*\d{1,2})?\s*周?)*\s*(?:[单双]周|周\s*(?:[\(（\[【]\s*[单双]周?\s*[\)）\]】]|[单双]周?)?|[\(（\[【]\s*[单双]周?\s*[\)）\]】])/g,
      ' '
    )
    .trim();
}

export function extractWeeks(text: string): { weekStart: number; weekEnd: number; weekParity: WeekParity; customWeeks: string; matched: boolean } {
  const withoutPeriods = (text || '')
    .replace(/第?\s*\d{1,2}\s*[-~至到]\s*\d{1,2}\s*节/g, ' ')
    .replace(/第\s*\d{1,2}\s*节/g, ' ');
  const norm = withoutPeriods.replace(/(\d)\s*[一—–~至到]\s*(\d)/g, '$1-$2').replace(/\s+/g, '');

  let weekParity: WeekParity = 'all';
  if (/[\(（\[【]单周?[\)）\]】]|单周/.test(norm)) weekParity = 'odd';
  else if (/[\(（\[【]双周?[\)）\]】]|双周/.test(norm)) weekParity = 'even';

  const matches = norm.match(WEEK_SEGMENT_GLOBAL_RE);
  if (!matches || matches.length === 0) {
    return { weekStart: 1, weekEnd: 16, weekParity, customWeeks: '', matched: false };
  }

  const weekSet = new Set<number>();
  for (const seg of matches) {
    const segParity: WeekParity = /单/.test(seg) ? 'odd' : /双/.test(seg) ? 'even' : weekParity;
    const cleaned = seg
      .replace(/[\(（\[【][单双]周?[\)）\]】]/g, '')
      .replace(/[单双]?周/g, '')
      .replace(/第/g, '');
    for (const part of cleaned.split(/[,，、]/).filter(Boolean)) {
      const range = part.match(/^(\d{1,2})-(\d{1,2})$/);
      if (range) {
        const a = Math.max(1, Math.min(30, Number(range[1])));
        const b = Math.max(a, Math.min(30, Number(range[2])));
        for (let w = a; w <= b; w++) {
          if (segParity === 'odd' && w % 2 === 0) continue;
          if (segParity === 'even' && w % 2 === 1) continue;
          weekSet.add(w);
        }
      } else {
        const single = Number(part);
        if (Number.isInteger(single) && single >= 1 && single <= 30) {
          weekSet.add(single);
        }
      }
    }
  }

  if (weekSet.size === 0) {
    return { weekStart: 1, weekEnd: 16, weekParity, customWeeks: '', matched: false };
  }

  // If the entire match was a single contiguous range with parity (e.g. 1-16周(单)), preserve exact start/end bounds
  const singleRange = matches.length === 1
    ? matches[0].match(/^第?(\d{1,2})-(\d{1,2})(?:[单双]周|周(?:[\(（\[【][单双]周?[\)）\]】]|[单双]周?)?|[\(（\[【][单双]周?[\)）\]】])$/)
    : null;
  if (singleRange) {
    const ws = Math.max(1, Math.min(30, Number(singleRange[1])));
    const we = Math.max(ws, Math.min(30, Number(singleRange[2])));
    return { weekStart: ws, weekEnd: we, weekParity, customWeeks: '', matched: true };
  }

  return { ...summarizeWeekSet([...weekSet], weekParity), matched: true };
}

function mapTimeRangeToPeriods(startHM: string, endHM: string, slots: PeriodSlot[]): [number, number] {
  const ordered = slots.length > 0 ? slots : DEFAULT_PERIOD_SLOTS;
  const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const sMin = toMin(startHM);
  const eMin = toMin(endHM);
  const sp = [...ordered].sort((a, b) => Math.abs(toMin(a.startTime) - sMin) - Math.abs(toMin(b.startTime) - sMin))[0].periodNumber;
  const ep = [...ordered].sort((a, b) => Math.abs(toMin(a.endTime) - eMin) - Math.abs(toMin(b.endTime) - eMin))[0].periodNumber;
  return [sp, Math.max(sp, ep)];
}

function tryParseLeftRailPeriod(text: string, slots: PeriodSlot[]): number {
  const s = (text || '').trim();
  if (s.includes('周') || s.length > 10) return 0;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    if (n >= 1 && n <= 12) return n;
  }
  const m = s.match(/^第?\s*(\d{1,2})\s*节?$/);
  if (m) {
    const p = Number(m[1]);
    if (p >= 1 && p <= 12) return p;
  }
  const tm = s.match(/^(\d{1,2}:\d{2})$/);
  if (tm) return mapTimeRangeToPeriods(tm[1], tm[1], slots)[0];
  return 0;
}

function splitStackedCourseBlocks(rawBlock: string): string[] {
  const lines = rawBlock.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return [rawBlock];

  const weekLineIndices: number[] = [];
  lines.forEach((l, idx) => {
    if (extractWeeks(l).matched) weekLineIndices.push(idx);
  });
  if (weekLineIndices.length < 2) return [rawBlock];

  // Split right after each course's week line when another course follows in the same cell
  const chunks: string[] = [];
  let start = 0;
  for (let i = 0; i < weekLineIndices.length - 1; i++) {
    const splitAfter = weekLineIndices[i];
    if (splitAfter >= start && splitAfter + 1 < lines.length) {
      chunks.push(lines.slice(start, splitAfter + 1).join('\n'));
      start = splitAfter + 1;
    }
  }
  if (start < lines.length) {
    chunks.push(lines.slice(start).join('\n'));
  }
  return chunks.length > 0 ? chunks : [rawBlock];
}

function parseCourseCellText(cellText: string, dow: number, spDefault: number, epDefault: number, sourceHint: string): ImportedCourseCandidate[] {
  const out: ImportedCourseCandidate[] = [];
  const rawBlocks = cellText.trim().split(/\n\s*\n|---+/);
  const blocks = rawBlocks.flatMap(splitStackedCourseBlocks);

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const combined = lines.join(' ');
    const { matched: _m, ...weeks } = extractWeeks(combined);
    let sp = spDefault;
    let ep = epDefault;
    const inlineP = combined.match(/第?\s*(\d{1,2})\s*[-~至到]\s*(\d{1,2})\s*节/);
    if (inlineP) {
      sp = Number(inlineP[1]);
      ep = Number(inlineP[2]);
    }

    const name = lines[0].replace(/^[《【*·-]+|[》】*·-]+$/g, '').trim();
    if (name.length < 2) continue;

    let location = '';
    let teacher = '';
    for (const extra of lines.slice(1)) {
      const cleaned = stripWeekExpressions(extra)
        .replace(/第?\s*\d{1,2}\s*[-~至到]\s*\d{1,2}\s*节/g, '')
        .replace(/([\u4e00-\u9fa5]{1,6}(?:楼|教|馆|室|中心))\s+([A-Za-z]?\d{2,4})/g, '$1$2')
        .trim();
      if (!cleaned) continue;

      for (const p of cleaned.split(/[\s@＠/|]+/).filter(Boolean)) {
        if (!location && isLikelyLocation(p)) location = p;
        else if (!teacher && isLikelyTeacher(p)) teacher = p.replace(/^(教师|老师)[:：]?/, '');
      }
      if (!location && isLikelyLocation(cleaned)) location = cleaned;
    }

    out.push({
      id: uid(),
      isSelected: true,
      name,
      teacher,
      location,
      dayOfWeek: dow,
      startPeriod: Math.max(1, Math.min(12, sp)),
      endPeriod: Math.max(sp, Math.min(12, ep)),
      ...weeks,
      confidence: 0.9,
      sourceHint,
      warning: '',
      hasConflict: false,
      colorHex: '#38BDF8',
    });
  }
  return out;
}

export function reconstructCoursesFromOcr(ocr: OcrImageResult, slots: PeriodSlot[]): TimetableImportResult {
  const warnings: string[] = [];
  if (ocr.errorMessage) warnings.push(ocr.errorMessage);

  const candidates: ImportedCourseCandidate[] = [];
  const dayColumns = new Map<number, { centerX: number; bottomY: number }>();

  for (const line of ocr.lines) {
    for (const w of line.words || []) {
      const dow = tryMatchDayHeader(w.text);
      if (dow > 0 && w.y < Math.max(ocr.imageHeight * 0.3, 320) && !dayColumns.has(dow)) {
        dayColumns.set(dow, { centerX: w.x + w.width / 2, bottomY: w.y + w.height });
      }
    }
    const ldow = tryMatchDayHeader(line.text);
    if (ldow > 0 && line.y < Math.max(ocr.imageHeight * 0.3, 320) && !dayColumns.has(ldow)) {
      dayColumns.set(ldow, { centerX: line.x + line.width / 2, bottomY: line.y + line.height });
    }
  }

  if (dayColumns.size < 3 && ocr.imageWidth >= 400 && ocr.lines.length >= 4) {
    const leftNums = ocr.lines.filter((l) => l.x + l.width / 2 < ocr.imageWidth * 0.16 && tryParseLeftRailPeriod(l.text, slots) > 0);
    if (leftNums.length >= 3 || dayColumns.size > 0) {
      const leftEdge = leftNums.length > 0 ? Math.max(...leftNums.map((l) => l.x + l.width)) + 12 : ocr.imageWidth * 0.08;
      const rightEdge = Math.max(ocr.imageWidth - 20, ...ocr.lines.map((l) => l.x + l.width));
      const headerY = dayColumns.size > 0
        ? Math.max(...[...dayColumns.values()].map((v) => v.bottomY))
        : Math.max(10, (leftNums.length > 0 ? Math.min(...leftNums.map((l) => l.y)) : 60) - 24);
      let colCount = 5;
      if ([...dayColumns.keys()].some((k) => k >= 6)) colCount = 7;
      else if (dayColumns.has(5) && dayColumns.get(5)!.centerX < leftEdge + (rightEdge - leftEdge) * 0.78) colCount = 7;
      const colW = (rightEdge - leftEdge) / colCount;
      for (let d = 1; d <= colCount; d++) {
        if (!dayColumns.has(d)) dayColumns.set(d, { centerX: leftEdge + (d - 0.5) * colW, bottomY: headerY });
      }
    }
  }

  if (dayColumns.size >= 3) {
    const ordered = [...dayColumns.entries()].sort((a, b) => a[1].centerX - b[1].centerX);
    const headerBottomY = Math.max(...ordered.map(([, v]) => v.bottomY));
    const avgColW = (ordered[ordered.length - 1][1].centerX - ordered[0][1].centerX) / Math.max(1, ordered.length - 1);
    const leftRailMaxX = ordered[0][1].centerX - avgColW * 0.55;

    const periodAnchors = new Map<number, number>();
    for (const l of ocr.lines) {
      if (l.y <= headerBottomY - 5 || l.x + l.width / 2 > leftRailMaxX) continue;
      const p = tryParseLeftRailPeriod(l.text, slots);
      if (p > 0 && !periodAnchors.has(p)) periodAnchors.set(p, l.y + l.height / 2);
    }

    const gridTopY = headerBottomY + 4;
    const gridBottomY = Math.max(gridTopY + 100, ...ocr.lines.map((l) => l.y + l.height));
    const totalPeriods = periodAnchors.size > 0 ? Math.max(8, ...periodAnchors.keys()) : 10;
    const periodH = (gridBottomY - gridTopY) / totalPeriods;

    const colLines = new Map<number, OcrLineBox[]>(ordered.map(([k]) => [k, []]));
    const isCjkChar = (ch: string) => /[\u4e00-\u9fff]/.test(ch);
    const joinWords = (words: OcrLineBox['words']) => {
      let out = '';
      let prevRight = 0;
      let prevH = 0;
      let prevLast = '';
      for (const w of words) {
        const wt = (w.text || '').trim();
        if (!wt) continue;
        if (out) {
          const gap = w.x - prevRight;
          const bothCjk = isCjkChar(prevLast) && isCjkChar(wt[0]);
          if (!bothCjk || gap > prevH * 0.65) out += ' ';
        }
        out += wt;
        prevLast = wt[wt.length - 1];
        prevRight = w.x + w.width;
        prevH = w.height;
      }
      return out.trim();
    };

    for (const line of ocr.lines) {
      if (line.y <= headerBottomY + 2 || !line.text.trim()) continue;

      // Split cross-column OCR lines using per-word X geometry so horizontally aligned adjacent courses never merge
      if (line.words && line.words.length >= 2) {
        const byCol = new Map<number, OcrLineBox['words']>();
        for (const w of line.words) {
          const wx = w.x + w.width / 2;
          if (wx <= leftRailMaxX || !w.text.trim()) continue;
          const nearest = [...ordered].sort((a, b) => Math.abs(a[1].centerX - wx) - Math.abs(b[1].centerX - wx))[0];
          if (Math.abs(nearest[1].centerX - wx) <= avgColW * 0.72) {
            const arr = byCol.get(nearest[0]) ?? [];
            arr.push(w);
            byCol.set(nearest[0], arr);
          }
        }
        if (byCol.size >= 2) {
          for (const [dow, wList] of byCol.entries()) {
            const sortedWords = [...wList].sort((a, b) => a.x - b.x);
            const txt = joinWords(sortedWords);
            if (!txt) continue;
            const minX = Math.min(...sortedWords.map((w) => w.x));
            const minY = Math.min(...sortedWords.map((w) => w.y));
            const maxR = Math.max(...sortedWords.map((w) => w.x + w.width));
            const maxB = Math.max(...sortedWords.map((w) => w.y + w.height));
            colLines.get(dow)!.push({
              text: txt,
              x: minX,
              y: minY,
              width: Math.max(1, maxR - minX),
              height: Math.max(1, maxB - minY),
              words: sortedWords,
            });
          }
          continue;
        }
      }

      if (line.x + line.width / 2 <= leftRailMaxX) continue;
      const anchorX = line.x + Math.min(line.width * 0.5, avgColW * 0.35);
      const nearest = [...ordered].sort((a, b) => Math.abs(a[1].centerX - anchorX) - Math.abs(b[1].centerX - anchorX))[0];
      if (Math.abs(nearest[1].centerX - anchorX) <= avgColW * 0.72) {
        colLines.get(nearest[0])!.push(line);
      }
    }

    for (const [dow, lines] of colLines.entries()) {
      const sorted = [...lines].sort((a, b) => a.y - b.y);
      const clusters: OcrLineBox[][] = [];
      for (const box of sorted) {
        if (clusters.length === 0) { clusters.push([box]); continue; }
        const lastCluster = clusters[clusters.length - 1];
        const prev = lastCluster[lastCluster.length - 1];
        const gap = box.y - (prev.y + prev.height);
        const lh = Math.max(14, prev.height, box.height);
        if (gap <= Math.max(lh * 1.45, periodH * 0.38) && (box.y + box.height - lastCluster[0].y) <= periodH * 2.5) {
          lastCluster.push(box);
        } else {
          clusters.push([box]);
        }
      }

      for (const cl of clusters) {
        const blockText = cl.map((b) => b.text.trim()).join('\n');
        if (blockText.length < 2) continue;
        const top = Math.min(...cl.map((b) => b.y));
        const bottom = Math.max(...cl.map((b) => b.y + b.height));
        let sp = 1, ep = 2;
        if (periodAnchors.size >= 3) {
          sp = [...periodAnchors.entries()].sort((a, b) => Math.abs(a[1] - (top + periodH * 0.35)) - Math.abs(b[1] - (top + periodH * 0.35)))[0][0];
          const span = Math.max(1, Math.round((bottom - top) / Math.max(20, periodH)));
          ep = Math.min(totalPeriods, sp + Math.max(1, span - 1));
          if (sp % 2 === 1 && span <= 2) ep = Math.min(totalPeriods, sp + 1);
        } else {
          sp = Math.max(1, Math.min(totalPeriods, Math.floor((top - gridTopY) / Math.max(15, periodH)) + 1));
          ep = Math.min(totalPeriods, Math.max(sp + (sp % 2 === 1 ? 1 : 0), Math.ceil((bottom - gridTopY) / Math.max(15, periodH))));
        }
        const parsed = parseCourseCellText(blockText, dow, sp, ep, '图片网格离线 OCR');
        parsed.forEach((c) => { c.confidence = 0.8; candidates.push(c); });
      }
    }
  }

  if (candidates.length === 0 && ocr.fullText) {
    const fallback = parsePlainText(ocr.fullText, slots);
    fallback.candidates.forEach((c) => { c.sourceHint = '图片文本行 OCR'; c.confidence = 0.72; candidates.push(c); });
  }

  if (candidates.length > 0) warnings.push('图片离线 OCR 已完成，请快速核对节次、教师与教室后点击导入。');
  else if (warnings.length === 0) warnings.push('未识别到标准课表结构，建议查看原始识别文本或尝试清晰截图。');

  return {
    candidates,
    sourceFormat: `图片 (${ocr.engineName})`,
    summaryMessage: `离线 OCR 识别到 ${candidates.length} 门课程`,
    warnings,
    rawExtractedText: ocr.fullText,
  };
}

export function parsePlainText(rawText: string, slots: PeriodSlot[]): TimetableImportResult {
  const candidates: ImportedCourseCandidate[] = [];
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let curDay = 0;

  for (const line of lines) {
    const pureDay = tryMatchDayHeader(line.replace(/[【】\[\]：:\-=]/g, ''));
    if (pureDay > 0 && line.length <= 8) { curDay = pureDay; continue; }

    const dm = line.match(/(?:星期|周|礼拜)([一二三四五六日天1-7])/);
    const dow = dm ? parseDayToken(dm[1]) : curDay;
    let sp = 0, ep = 0;
    const pm = line.match(/第?\s*(\d{1,2})\s*[-~至到]\s*(\d{1,2})\s*节/);
    if (pm) { sp = Number(pm[1]); ep = Number(pm[2]); }
    else {
      const tr = line.match(/(\d{1,2}:\d{2})\s*[-~至到]\s*(\d{1,2}:\d{2})/);
      if (tr) [sp, ep] = mapTimeRangeToPeriods(tr[1], tr[2], slots);
    }

    if (dow > 0 && sp > 0) {
      const { matched: _m, ...weeks } = extractWeeks(line);
      const rem = stripWeekExpressions(
        line
          .replace(/(?:星期|周|礼拜)[一二三四五六日天1-7]/g, ' ')
          .replace(/第?\s*\d{1,2}\s*[-~至到]\s*\d{1,2}\s*节/g, ' ')
          .replace(/\d{1,2}:\d{2}\s*[-~至到]\s*\d{1,2}:\d{2}/g, ' ')
      );
      const tokens = rem.split(/[|｜\t，,/\s]+/).filter(Boolean);
      if (tokens.length === 0) continue;

      const location = tokens.find(isLikelyLocation) ?? '';
      const teacher = tokens.find((t) => t !== location && isLikelyTeacher(t)) ?? '';
      const name = tokens.find((t) => t !== location && t !== teacher) ?? tokens[0];
      candidates.push({
        id: uid(),
        isSelected: true,
        name: name.replace(/^[《【]+|[》】]+$/g, ''),
        teacher: teacher.replace(/^(教师|老师)[:：]?/, ''),
        location,
        dayOfWeek: dow,
        startPeriod: Math.max(1, Math.min(12, sp)),
        endPeriod: Math.max(sp, Math.min(12, ep)),
        ...weeks,
        confidence: 0.9,
        sourceHint: '文本解析',
        warning: '',
        hasConflict: false,
        colorHex: '#38BDF8',
      });
    }
  }

  return {
    candidates,
    sourceFormat: '纯文本 / 剪贴板',
    summaryMessage: candidates.length > 0 ? `成功解析 ${candidates.length} 门课程` : '未识别到含星期与节次的课程行',
    warnings: [],
    rawExtractedText: rawText,
  };
}

function parseIcsDateTime(raw: string): Date | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/i);
  if (!m) return null;
  const y = Number(m[1]);
  const mon = Number(m[2]) - 1;
  const day = Number(m[3]);
  const h = Number(m[4] ?? 8);
  const min = Number(m[5] ?? 0);
  const sec = Number(m[6] ?? 0);
  if (m[7]) {
    return new Date(Date.UTC(y, mon, day, h, min, sec));
  }
  return new Date(y, mon, day, h, min, sec);
}

function unescapeIcs(val: string): string {
  return (val || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

export function parseIcs(ics: string, slots: PeriodSlot[], semesterStartDate?: string): TimetableImportResult {
  const unfolded = ics.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  interface RawIcsEvent {
    candidate: ImportedCourseCandidate;
    date: Date;
    hasExplicitWeeks: boolean;
    hasRrule: boolean;
  }
  const rawEvents: RawIcsEvent[] = [];
  let inEv = false;
  let props: Record<string, string> = {};

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') { inEv = true; props = {}; continue; }
    if (upper === 'END:VEVENT') {
      inEv = false;
      const summary = unescapeIcs(props.SUMMARY?.trim() || '');
      const dtStartRaw = props.DTSTART?.trim() || '';
      if (summary && dtStartRaw) {
        const d = parseIcsDateTime(dtStartRaw);
        if (d) {
          const dow = getIsoDayOfWeek(d);
          const startHM = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          let endHM = `${String(Math.min(22, d.getHours() + 1)).padStart(2, '0')}:${String((d.getMinutes() + 40) % 60).padStart(2, '0')}`;
          const endDate = props.DTEND ? parseIcsDateTime(props.DTEND) : null;
          if (endDate) {
            endHM = `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`;
          }
          const [sp, ep] = mapTimeRangeToPeriods(startHM, endHM, slots);
          const desc = unescapeIcs(props.DESCRIPTION || '').replace(/\r?\n/g, ' ');
          const tm = desc.match(/(?:教师|老师)[:：\s]*([\u4e00-\u9fa5A-Za-z·]{2,10})/);
          const extracted = extractWeeks(desc + ' ' + summary);
          const weeks = {
            weekStart: extracted.weekStart,
            weekEnd: extracted.weekEnd,
            weekParity: extracted.weekParity,
            customWeeks: extracted.customWeeks,
          };
          const hasRrule = Boolean(props.RRULE);
          if (props.RRULE && !extracted.matched) {
            const countM = props.RRULE.match(/COUNT=(\d+)/i);
            const untilM = props.RRULE.match(/UNTIL=([0-9TZ]+)/i);
            const intervalM = props.RRULE.match(/INTERVAL=(\d+)/i);
            const interval = intervalM ? Math.max(1, Number(intervalM[1])) : 1;
            if (interval === 2) {
              weeks.weekParity = 'odd';
            }
            if (countM) {
              const cnt = Math.max(1, Number(countM[1]));
              weeks.weekEnd = Math.min(30, 1 + (cnt - 1) * interval);
            } else if (untilM) {
              const untilDate = parseIcsDateTime(untilM[1]);
              if (untilDate && untilDate.getTime() >= d.getTime()) {
                const spanWeeks = Math.floor((untilDate.getTime() - d.getTime()) / (7 * 86400000));
                weeks.weekEnd = Math.min(30, Math.max(1, 1 + spanWeeks));
              }
            }
          }
          rawEvents.push({
            date: d,
            hasExplicitWeeks: extracted.matched,
            hasRrule,
            candidate: {
              id: uid(),
              isSelected: true,
              name: summary,
              teacher: tm ? tm[1] : '',
              location: unescapeIcs((props.LOCATION || '').trim()),
              dayOfWeek: dow,
              startPeriod: sp,
              endPeriod: ep,
              ...weeks,
              confidence: 0.96,
              sourceHint: 'ICS 日历',
              warning: '',
              hasConflict: false,
              colorHex: '#38BDF8',
            },
          });
        }
      }
      continue;
    }
    if (!inEv) continue;
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).split(';')[0].trim().toUpperCase();
      props[k] = line.slice(idx + 1).trim();
    }
  }

  // Group expanded weekly VEVENTs and reconstruct accurate weekStart / weekEnd / weekParity / customWeeks
  const groups = new Map<string, RawIcsEvent[]>();
  for (const ev of rawEvents) {
    const key = `${ev.candidate.name}|${ev.candidate.dayOfWeek}|${ev.candidate.startPeriod}|${ev.candidate.endPeriod}|${ev.candidate.location}`;
    const list = groups.get(key) ?? [];
    list.push(ev);
    groups.set(key, list);
  }

  let earliestMondayMs = Infinity;
  for (const ev of rawEvents) {
    const d0 = parseDateISO(formatDateISO(ev.date));
    const dow = getIsoDayOfWeek(d0);
    const monMs = d0.getTime() - (dow - 1) * 86400000;
    if (monMs < earliestMondayMs) earliestMondayMs = monMs;
  }

  let anchorMondayMs = earliestMondayMs;
  if (semesterStartDate) {
    const semStart = parseDateISO(semesterStartDate);
    if (!Number.isNaN(semStart.getTime()) && rawEvents.length > 0) {
      const inRange = rawEvents.filter((ev) => {
        const w = Math.floor(Math.round((parseDateISO(formatDateISO(ev.date)).getTime() - semStart.getTime()) / 86400000) / 7) + 1;
        return w >= 1 && w <= 30;
      }).length;
      if (inRange >= rawEvents.length * 0.7) {
        anchorMondayMs = semStart.getTime();
      }
    }
  }

  const dedup: ImportedCourseCandidate[] = [];
  for (const list of groups.values()) {
    const first = { ...list[0].candidate };
    const uniqueDateIsos = [...new Set(list.map((e) => formatDateISO(e.date)))];
    if (uniqueDateIsos.length >= 2 && Number.isFinite(anchorMondayMs)) {
      const weekNums = uniqueDateIsos
        .map((iso) => Math.floor(Math.round((parseDateISO(iso).getTime() - anchorMondayMs) / 86400000) / 7) + 1)
        .filter((w) => w >= 1 && w <= 30);
      if (weekNums.length >= 2) {
        const summarized = summarizeWeekSet(weekNums);
        first.weekStart = summarized.weekStart;
        first.weekEnd = summarized.weekEnd;
        first.weekParity = summarized.weekParity;
        first.customWeeks = summarized.customWeeks;
      }
    }
    dedup.push(first);
  }

  return {
    candidates: dedup,
    sourceFormat: 'iCalendar (.ics)',
    summaryMessage: `从 ICS 日历解析 ${dedup.length} 门课程`,
    warnings: [],
    rawExtractedText: ics.slice(0, 2000),
  };
}

function parseTableMatrix(
  matrix: string[][],
  slots: PeriodSlot[],
  sourceHint: string,
  rowSpans?: Map<string, number>
): ImportedCourseCandidate[] {
  if (matrix.length === 0) return [];
  // 1. 2D Weekly Grid
  for (let r = 0; r < Math.min(5, matrix.length); r++) {
    const dayCols = new Map<number, number>();
    matrix[r].forEach((cell, c) => {
      const d = tryMatchDayHeader(cell);
      if (d > 0) dayCols.set(c, d);
    });
    if (dayCols.size >= 3) {
      const out: ImportedCourseCandidate[] = [];
      let runningP = 1;
      const firstDayCol = Math.min(...dayCols.keys());
      for (let row = r + 1; row < matrix.length; row++) {
        const leftTxt = matrix[row].slice(0, firstDayCol).join(' ');
        const pm = leftTxt.match(/(\d{1,2})\s*[-~至到,、]\s*(\d{1,2})/);
        const singlePm = !pm ? leftTxt.match(/^第?\s*(\d{1,2})\s*节?$/) : null;
        const sp = pm ? Number(pm[1]) : singlePm ? Number(singlePm[1]) : runningP;
        const baseEp = pm ? Number(pm[2]) : singlePm ? Number(singlePm[1]) : Math.min(12, sp + 1);
        runningP = Math.min(12, baseEp + 1);
        for (const [colIdx, dow] of dayCols.entries()) {
          const cell = matrix[row][colIdx]?.trim();
          if (cell && cell.length >= 2) {
            const mergedSpan = rowSpans?.get(`${row},${colIdx}`) ?? 1;
            const ep = mergedSpan > 1 ? Math.min(12, sp + mergedSpan - 1) : baseEp;
            out.push(...parseCourseCellText(cell, dow, sp, ep, sourceHint));
          }
        }
      }
      return out;
    }
  }

  // 2. Row Table
  let colName = -1, colTeacher = -1, colLoc = -1, colDay = -1, colPeriod = -1, colWeeks = -1, headerRow = -1;
  for (let r = 0; r < Math.min(4, matrix.length); r++) {
    matrix[r].forEach((h, c) => {
      if (/课程|科目|名称|Name/i.test(h)) colName = c;
      else if (/教师|老师|Teacher/i.test(h)) colTeacher = c;
      else if (/地点|教室|Location|Room/i.test(h)) colLoc = c;
      else if (/星期|周几|Day/i.test(h)) colDay = c;
      else if (/节次|时间|Period/i.test(h)) colPeriod = c;
      else if (/周次|Week/i.test(h)) colWeeks = c;
    });
    if (colName >= 0 && (colDay >= 0 || colPeriod >= 0)) { headerRow = r; break; }
  }
  if (headerRow >= 0) {
    const out: ImportedCourseCandidate[] = [];
    for (let r = headerRow + 1; r < matrix.length; r++) {
      const row = matrix[r];
      const name = (row[colName] || '').trim();
      if (!name) continue;
      const dayText = row[colDay] || '';
      const periodText = row[colPeriod] || '';
      const dm = dayText.match(/([一二三四五六日天1-7])/) ?? periodText.match(/(?:星期|周|礼拜)([一二三四五六日天1-7])/);
      const dow = dm ? parseDayToken(dm[1]) : 1;
      const pm = periodText.match(/(\d{1,2})\s*[-~至到,、]\s*(\d{1,2})/);
      const singleP = !pm ? periodText.match(/第?\s*(\d{1,2})\s*节/) : null;
      const sp = pm ? Number(pm[1]) : singleP ? Number(singleP[1]) : 1;
      const ep = pm ? Number(pm[2]) : singleP ? Number(singleP[1]) : 2;
      const { matched: _m, ...weeks } = extractWeeks((row[colWeeks] || '') + ' ' + periodText);
      out.push({
        id: uid(),
        isSelected: true,
        name,
        teacher: (row[colTeacher] || '').trim(),
        location: (row[colLoc] || '').trim(),
        dayOfWeek: dow,
        startPeriod: sp,
        endPeriod: ep,
        ...weeks,
        confidence: 0.95,
        sourceHint,
        warning: '',
        hasConflict: false,
        colorHex: '#38BDF8',
      });
    }
    return out;
  }
  return [];
}

function parseCellRef(ref: string): { r: number; c: number } {
  const m = ref.trim().match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return { r: 0, c: 0 };
  let col = 0;
  for (const ch of m[1]) {
    col = col * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
  }
  return { r: Math.max(0, Number(m[2]) - 1), c: Math.max(0, col - 1) };
}

export async function parseXlsxBase64(base64: string, slots: PeriodSlot[]): Promise<TimetableImportResult> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(base64, { base64: true });
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const doc = parser.parseFromString(await ssFile.async('string'), 'application/xml');
    doc.querySelectorAll('si').forEach((si) => {
      sharedStrings.push([...si.querySelectorAll('t')].map((t) => t.textContent || '').join(''));
    });
  }

  const sheetFile = zip.file('xl/worksheets/sheet1.xml') ?? zip.file(/xl\/worksheets\/sheet\d+\.xml/i)[0];
  if (!sheetFile) {
    return { candidates: [], sourceFormat: 'Excel (.xlsx)', summaryMessage: '未找到有效工作表', warnings: ['请检查 .xlsx 是否未加密'], rawExtractedText: '' };
  }

  const sheetDoc = parser.parseFromString(await sheetFile.async('string'), 'application/xml');
  const map = new Map<string, string>();
  const rowSpans = new Map<string, number>();
  let maxR = 0, maxC = 0;

  sheetDoc.querySelectorAll('row').forEach((rowEl) => {
    const r = Number(rowEl.getAttribute('r') || '1') - 1;
    if (r > 200) return;
    rowEl.querySelectorAll('c').forEach((cEl) => {
      const ref = cEl.getAttribute('r') || 'A1';
      const pos = parseCellRef(ref);
      const col = pos.c;
      if (col > 40) return;
      const t = cEl.getAttribute('t');
      let val = '';
      if (t === 's') val = sharedStrings[Number(cEl.querySelector('v')?.textContent || '-1')] || '';
      else if (t === 'inlineStr') val = [...cEl.querySelectorAll('t')].map((x) => x.textContent || '').join('');
      else val = cEl.querySelector('v')?.textContent || '';
      map.set(`${r},${col}`, val.trim());
      maxR = Math.max(maxR, r);
      maxC = Math.max(maxC, col);
    });
  });

  sheetDoc.querySelectorAll('mergeCell').forEach((mc) => {
    const ref = mc.getAttribute('ref') || '';
    const [startRef, endRef] = ref.split(':');
    if (!startRef || !endRef) return;
    const s = parseCellRef(startRef);
    const e = parseCellRef(endRef);
    const span = Math.max(1, e.r - s.r + 1);
    if (span > 1 && s.r <= 200 && s.c <= 40) {
      rowSpans.set(`${s.r},${s.c}`, span);
    }
  });

  maxR = Math.min(maxR, 200);
  maxC = Math.min(maxC, 40);

  const matrix: string[][] = [];
  for (let r = 0; r <= maxR; r++) {
    const row: string[] = [];
    for (let c = 0; c <= maxC; c++) row.push(map.get(`${r},${c}`) || '');
    matrix.push(row);
  }

  const candidates = parseTableMatrix(matrix, slots, 'Excel (.xlsx)', rowSpans);
  return {
    candidates,
    sourceFormat: 'Excel (.xlsx)',
    summaryMessage: `从 Excel 解析 ${candidates.length} 门课程`,
    warnings: [],
    rawExtractedText: matrix.slice(0, 16).map((r) => r.join('\t')).join('\n'),
  };
}

export function parseCsvOrTsv(text: string, delimiter: ',' | '\t', slots: PeriodSlot[]): TimetableImportResult {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === delimiter) { row.push(cell.trim()); cell = ''; }
      else if (ch === '\n') { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; }
      else if (ch !== '\r') cell += ch;
    }
  }
  if (cell || row.length) { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); }
  const candidates = parseTableMatrix(rows, slots, delimiter === '\t' ? 'TSV 表格' : 'CSV 表格');
  return { candidates, sourceFormat: delimiter === '\t' ? 'TSV 表格' : 'CSV 表格', summaryMessage: `解析出 ${candidates.length} 门课程`, warnings: [], rawExtractedText: text.slice(0, 2000) };
}

function extractHtmlCellText(el: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const txt = (node.nodeValue || '').replace(/\u00a0/g, ' ');
      parts.push(txt);
    } else if (node.nodeType === 1) {
      const tag = (node as Element).tagName.toUpperCase();
      if (tag === 'BR') {
        parts.push('\n');
        return;
      }
      const isBlock = tag === 'DIV' || tag === 'P' || tag === 'LI';
      if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
      node.childNodes.forEach(walk);
      if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
    }
  };
  walk(el);
  return parts
    .join('')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export function parseHtmlTimetable(html: string, slots: PeriodSlot[]): TimetableImportResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let best: string[][] = [];
  let bestSpans = new Map<string, number>();
  let bestScore = -1;
  doc.querySelectorAll('table').forEach((table) => {
    const occupied = new Map<string, string>();
    const spans = new Map<string, number>();
    let maxR = 0, maxC = 0;
    table.querySelectorAll('tr').forEach((tr, r) => {
      let c = 0;
      tr.querySelectorAll('td,th').forEach((cell) => {
        while (occupied.has(`${r},${c}`)) c++;
        const rs = Math.max(1, Math.min(24, Number(cell.getAttribute('rowspan') || '1') || 1));
        const cs = Math.max(1, Math.min(24, Number(cell.getAttribute('colspan') || '1') || 1));
        const text = extractHtmlCellText(cell);
        if (rs > 1) spans.set(`${r},${c}`, rs);
        for (let dr = 0; dr < rs; dr++) {
          for (let dc = 0; dc < cs; dc++) {
            occupied.set(`${r + dr},${c + dc}`, dr === 0 ? text : '');
            maxR = Math.max(maxR, r + dr);
            maxC = Math.max(maxC, c + dc);
          }
        }
        c += cs;
      });
    });
    const matrix: string[][] = [];
    for (let r = 0; r <= maxR; r++) {
      const row: string[] = [];
      for (let c = 0; c <= maxC; c++) row.push(occupied.get(`${r},${c}`) || '');
      matrix.push(row);
    }
    const flat = matrix.flat().join(' ');
    const score = (/星期一|周一/.test(flat) ? 50 : 0) + (/星期三|周三/.test(flat) ? 50 : 0) + matrix.length;
    if (score > bestScore) {
      bestScore = score;
      best = matrix;
      bestSpans = spans;
    }
  });
  const candidates = parseTableMatrix(best, slots, '教务 HTML', bestSpans);
  return { candidates, sourceFormat: '教务网页 (.html)', summaryMessage: `从 HTML 解析 ${candidates.length} 门课程`, warnings: [], rawExtractedText: best.slice(0, 12).map((r) => r.join('\t')).join('\n') };
}

export function parseJsonOrWakeup(content: string): TimetableImportResult {
  const candidates: ImportedCourseCandidate[] = [];
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 5 && lines[3].startsWith('[') && lines[4].startsWith('[')) {
    try {
      const defs = JSON.parse(lines[3]) as any[];
      const nodes = JSON.parse(lines[4]) as any[];
      const map = new Map(defs.map((d) => [d.id, d]));
      for (const n of nodes) {
        const def = map.get(n.id) || {};
        candidates.push({
          id: uid(),
          isSelected: true,
          name: def.courseName || '未命名课程',
          teacher: n.teacher || '',
          location: n.room || '',
          dayOfWeek: Math.max(1, Math.min(7, Number(n.day || 1))),
          startPeriod: Number(n.startNode || 1),
          endPeriod: Math.min(12, Number(n.startNode || 1) + Math.max(1, Number(n.step || 2)) - 1),
          weekStart: Number(n.startWeek || 1),
          weekEnd: Number(n.endWeek || 16),
          weekParity: n.type === 1 ? 'odd' : n.type === 2 ? 'even' : 'all',
          customWeeks: '',
          confidence: 0.99,
          sourceHint: 'WakeUp 课表',
          warning: '',
          hasConflict: false,
          colorHex: '#38BDF8',
        });
      }
      return { candidates, sourceFormat: 'WakeUp (.wakeup_schedule)', summaryMessage: `识别 WakeUp 课表 ${candidates.length} 门课程`, warnings: [], rawExtractedText: content.slice(0, 1200) };
    } catch { /* fall through */ }
  }

  try {
    const parsed = JSON.parse(content);
    const arr = Array.isArray(parsed) ? parsed : (parsed.courses || parsed.Courses || []);
    for (const item of arr) {
      const name = item.name || item.courseName || item.title || item['课程名'];
      if (!name) continue;
      candidates.push({
        id: uid(),
        isSelected: true,
        name: String(name),
        teacher: String(item.teacher || item['教师'] || ''),
        location: String(item.location || item.room || item['地点'] || ''),
        dayOfWeek: Math.max(1, Math.min(7, Number(item.dayOfWeek || item.day || 1))),
        startPeriod: Math.max(1, Math.min(12, Number(item.startPeriod || item.startNode || 1))),
        endPeriod: Math.max(1, Math.min(12, Number(item.endPeriod || item.endNode || 2))),
        weekStart: Number(item.weekStart || item.startWeek || 1),
        weekEnd: Number(item.weekEnd || item.endWeek || 16),
        weekParity: item.weekParity === 'odd' || item.weekParity === 1 ? 'odd' : item.weekParity === 'even' || item.weekParity === 2 ? 'even' : 'all',
        customWeeks: String(item.customWeeks || ''),
        confidence: 0.98,
        sourceHint: 'JSON',
        warning: '',
        hasConflict: false,
        colorHex: '#38BDF8',
      });
    }
  } catch (err: any) {
    return { candidates: [], sourceFormat: 'JSON', summaryMessage: 'JSON 格式解析失败', warnings: [err?.message || '无效 JSON'], rawExtractedText: content.slice(0, 800) };
  }
  return { candidates, sourceFormat: 'JSON (.json)', summaryMessage: `从 JSON 解析 ${candidates.length} 门课程`, warnings: [], rawExtractedText: content.slice(0, 1200) };
}

export async function tryOptionalVisionApiImport(
  base64: string,
  ext: string,
  settings: AppSettings
): Promise<{ result: TimetableImportResult | null; errorReason?: string }> {
  if (!settings.enableOptionalVisionApi || !settings.visionApiKey.trim()) {
    return { result: null };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const mime = ext.replace('.', '').toLowerCase() === 'jpg' ? 'jpeg' : (ext.replace('.', '').toLowerCase() || 'png');
    const resp = await fetch(`${settings.visionApiBaseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.visionApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: settings.visionApiModel || 'gpt-4o-mini',
        temperature: 0.1,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: '识别这张大学课表图片，只返回严格JSON数组，字段: name, teacher, location, dayOfWeek(1-7), startPeriod(1-12), endPeriod(1-12), weekStart, weekEnd, weekParity("all"|"odd"|"even")。' },
            { type: 'image_url', image_url: { url: `data:image/${mime};base64,${base64}` } },
          ],
        }],
      }),
    });
    if (!resp.ok) {
      return { result: null, errorReason: `自定义视觉模型返回 HTTP ${resp.status}，已自动回退到本机离线 OCR。` };
    }
    const data = await resp.json();
    const content: string = data?.choices?.[0]?.message?.content || '';
    const match = content.match(/\[[\s\S]*\]/);
    if (!match) {
      return { result: null, errorReason: '视觉模型未返回可解析的 JSON 课程数组，已回退到本机离线 OCR。' };
    }
    const parsed = parseJsonOrWakeup(match[0]);
    parsed.sourceFormat = '图片 (自定义视觉模型 API)';
    parsed.candidates.forEach((c) => { c.sourceHint = '自定义视觉 API'; c.confidence = 0.92; });
    return { result: parsed };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      result: null,
      errorReason: isAbort
        ? '自定义视觉模型请求超时（25s），已回退到本机离线 OCR。'
        : '自定义视觉模型网络不可达，已回退到本机离线 OCR。',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function importFromRawText(
  raw: string,
  slots: PeriodSlot[],
  existingCourses: Course[],
  semesterStartDate?: string
): TimetableImportResult {
  const trimmed = raw.trim();
  let res: TimetableImportResult;
  if (trimmed.toUpperCase().startsWith('BEGIN:VCALENDAR')) res = parseIcs(trimmed, slots, semesterStartDate);
  else if (trimmed.startsWith('[') || trimmed.startsWith('{')) res = parseJsonOrWakeup(trimmed);
  else if (/<table[\s\S]*<tr/i.test(trimmed)) res = parseHtmlTimetable(trimmed, slots);
  else if (trimmed.split('\n').filter((l) => l.includes('\t')).length >= 2) res = parseCsvOrTsv(trimmed, '\t', slots);
  else if (trimmed.split('\n').filter((l) => (l.match(/,/g) || []).length >= 3).length >= 2) res = parseCsvOrTsv(trimmed, ',', slots);
  else res = parsePlainText(trimmed, slots);

  finalizeCandidates(res.candidates, existingCourses);
  return res;
}

function weeksIntersect(
  a: Pick<Course, 'weekStart' | 'weekEnd' | 'weekParity' | 'customWeeks'>,
  b: Pick<Course, 'weekStart' | 'weekEnd' | 'weekParity' | 'customWeeks'>
): boolean {
  const lo = Math.max(1, Math.min(a.weekStart || 1, b.weekStart || 1));
  const hi = Math.min(30, Math.max(a.weekEnd || 20, b.weekEnd || 20));
  const courseA = a as Course;
  const courseB = b as Course;
  for (let w = lo; w <= hi; w++) {
    if (courseOccursInWeek(courseA, w) && courseOccursInWeek(courseB, w)) return true;
  }
  return false;
}

export function recomputeCandidateConflicts(
  candidates: ImportedCourseCandidate[],
  existingCourses: Course[]
): ImportedCourseCandidate[] {
  return candidates.map((c, idx) => {
    const existingConflict = existingCourses.find(
      (e) =>
        e.dayOfWeek === c.dayOfWeek &&
        e.startPeriod <= c.endPeriod &&
        c.startPeriod <= e.endPeriod &&
        weeksIntersect(e, c)
    );
    const peerConflict = candidates.find(
      (peer, peerIdx) =>
        peerIdx !== idx &&
        peer.isSelected &&
        c.isSelected &&
        peer.dayOfWeek === c.dayOfWeek &&
        peer.startPeriod <= c.endPeriod &&
        c.startPeriod <= peer.endPeriod &&
        weeksIntersect(peer, c)
    );
    const warnings: string[] = [];
    if (existingConflict) warnings.push(`与已有《${existingConflict.name}》时间重叠`);
    if (peerConflict) warnings.push(`与待导入《${peerConflict.name}》时间重叠`);
    return {
      ...c,
      hasConflict: warnings.length > 0,
      warning: warnings.join('；'),
    };
  });
}

export function finalizeCandidates(candidates: ImportedCourseCandidate[], existingCourses: Course[]): void {
  const colorMap = new Map<string, string>();
  existingCourses.forEach((c) => colorMap.set(c.name, c.colorHex));
  let idx = colorMap.size;

  const checked = recomputeCandidateConflicts(candidates, existingCourses);
  candidates.forEach((c, i) => {
    if (!colorMap.has(c.name)) colorMap.set(c.name, PALETTE[idx++ % PALETTE.length]);
    c.colorHex = colorMap.get(c.name)!;
    c.hasConflict = checked[i].hasConflict;
    if (checked[i].warning) {
      c.warning = c.warning && !c.warning.includes(checked[i].warning)
        ? `${c.warning}；${checked[i].warning}`
        : checked[i].warning;
    }
  });
}
