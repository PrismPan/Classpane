import type { Course, PeriodSlot, SmartSuggestion, TempEntryType } from './types';
import { addDaysISO, formatDateISO, getIsoDayOfWeek, mapTimeToPeriods, parseDateISO } from './calendarEngine';

export interface ParsedTemporalInfo {
  hasDate: boolean;
  hasTime: boolean;
  hasPeriod: boolean;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:mm
  endTime?: string | null; // HH:mm (optional range end)
  startPeriod?: number;
  endPeriod?: number;
  fuzzyTimeLabel: string;
  matchedDatePhrase: string;
  matchedTimePhrase: string;
  isDeadline?: boolean;
}

const COURSE_ALIASES: Record<string, string[]> = {
  高等数学: ['高数', '微积分', '高数课', '微积分课'],
  数学分析: ['数分', '数分课'],
  高等代数: ['高代', '高代课'],
  线性代数: ['线代', '线代课'],
  概率论与数理统计: ['概率论', '概统', '概率统计', '数理统计'],
  复变函数: ['复变', '复变函数与积分变换'],
  大学物理: ['大物', '物理课', '大物课'],
  大学物理实验: ['大物实验', '物理实验'],
  大学化学: ['大化', '无机化学', '有机化学', '物理化学'],
  大学英语: ['大英', '英语课', '英语', '口语课', '视听说', '四六级'],
  数据结构与算法: ['数据结构', '算法课', '数构', '算法'],
  计算机组成原理: ['计组', '组成原理'],
  计算机网络: ['计网', '网络课', '计算机网络实验'],
  操作系统: ['OS课', '操作系统课', 'OS'],
  数据库原理: ['数据库', 'SQL课', '数据库实验'],
  软件工程: ['软工', '软工课'],
  编译原理: ['编译', '编译课'],
  人工智能: ['AI课', '机器学习', '深度学习'],
  离散数学: ['离散', '离散课'],
  模拟电子技术: ['模电', '模电实验'],
  数字电子技术: ['数电', '数电实验'],
  电路原理: ['电路课', '电路实验', '电路'],
  信号与系统: ['信号', '通信原理'],
  自动控制原理: ['自控', '控制理论'],
  工程图学: ['工图', '画法几何', '机械制图'],
  马克思主义基本原理: ['马原', '马原课'],
  毛泽东思想和中国特色社会主义理论体系概论: ['毛概'],
  中国近现代史纲要: ['近代史', '史纲'],
  思想道德与法治: ['思修'],
  形势与政策: ['形策', '形势政策'],
  军事理论: ['军理'],
  宏观经济学: ['宏经'],
  微观经济学: ['微经'],
  会计学: ['会计课', '基础会计'],
  管理学: ['管理学课'],
  心理学: ['心理课', '心理健康'],
  体育: ['体育课', '羽毛球', '篮球课', '游泳课', '体测', '长跑测试'],
  程序设计: ['C语言', 'C++', 'Java课', 'Python课', '编程课', '上机课'],
};

const SCHEDULE_TRIGGERS = [
  '补课', '加课', '调课', '换课', '代课', '停课', '串课', '重修课', '蹭课', '旁听',
  '上机课', '实验课', '习题课', '讨论课', '研讨课', '公开课', '选修课', '专业课', '通识课', '实训课',
  '期中考试', '期末考试', '随堂测验', '随堂考', '小测', '模考', '机考', '笔试', '口语考试',
  '答辩', '开题答辩', '体测', '考试', '测验',
  '讲座', '学术报告', '宣讲会', '班会', '组会', '例会', '答疑', '晚课', '早八', '早十', '晚自习',
];

const STRONG_TIMELESS_TODO_TRIGGERS = [
  '记得', '别忘', '别忘了', '千万别忘', '提醒我', '待办', 'todo', 'ddl', '截止', '务必', '一定要',
  '取快递', '拿快递', '寄快递', '收快递', '退货', '还书', '续借', '交作业', '提交作业', '交报告',
  '提交报告', '交论文', '交电费', '充电费', '交水费', '交网费', '交房租', '缴费', '报名',
  '打印', '补办', '办卡', '报销', '盖章', '签字', '填表', '选课', '抢课', '抢票', '订票', '评教',
  '理发', '剪头发', '看牙', '体检', '买药', '拿药', '配钥匙', '修电脑', '洗衣服', '倒垃圾', '大扫除',
  '回电话', '打电话', '发邮件', '回消息', '改简历', '投简历',
  '买东西', '买书', '买笔', '买票', '买水', '买菜', '买礼物', '去买', '要买', '顺路买', '记得买', '别忘买',
];

const TODO_TRIGGERS = [
  ...STRONG_TIMELESS_TODO_TRIGGERS,
  '需要', '准备去', '要去', '打算去', '计划', '安排', '顺路', '提交', '上交', '交',
  '写完', '完成', '整理', '复习', '预习', '背单词', '刷题', '刷leetcode', '做ppt', '改论文', '查重',
  '看网课', '看录播', '下载课件', '查成绩', '借书', '退书', '开会', '见面', '约饭', '聚餐', '聚会',
  '吃饭', '喝咖啡', '看电影', '看展', '逛街', '逛', '看看', '出去', '去外面', '散步', '跑步', '健身',
  '游泳', '打球', '回家', '值机', '赶高铁', '打车', '点外卖', '浇花', '打扫', '晾衣服',
  '联系', '约', '打卡', '签退', '早起', '面试', '复试', '社团', '排练', '彩排', '志愿',
  '义工', '值班', '招新', '送材料', '拿物资', '生日', '帮',
];

const URGENT_REGEX = /(紧急|十万火急|DDL|截止|务必|千万别忘|一定别忘|必须|抢课|抢票|面试|答辩|之前交|前提交|前上交)/i;
const PURE_STUDY_NOTE_REGEX = /(重点|梳理|总结|笔记|概念|原理|定理|公式|性质|推导|算法|复杂度|知识点|思维导图|考点|区别|对比)/;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAlias(text: string, lowerText: string, alias: string): boolean {
  if (/^[A-Za-z0-9+.#_-]+$/.test(alias)) {
    const re = new RegExp(`(?<![A-Za-z0-9])${escapeRegex(alias)}(?![A-Za-z0-9])`, 'i');
    return re.test(text);
  }
  return lowerText.includes(alias.toLowerCase());
}

function parseCnNum(raw: string): number {
  const s = (raw || '').trim();
  if (!s) return 0;
  const n = Number(s);
  if (Number.isFinite(n)) return n;
  const digits: Record<string, number> = {
    零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
    六: 6, 七: 7, 八: 8, 九: 9,
  };
  if (s in digits) return digits[s];
  if (s === '十') return 10;
  const tenIdx = s.indexOf('十');
  if (tenIdx >= 0) {
    const left = s.slice(0, tenIdx);
    const right = s.slice(tenIdx + 1);
    const tens = left ? (digits[left] ?? 0) : 1;
    const ones = right ? (digits[right] ?? 0) : 0;
    return tens * 10 + ones;
  }
  return 0;
}

function parseCnWeekday(token: string): number {
  const map: Record<string, number> = {
    一: 1, '1': 1, 二: 2, '2': 2, 三: 3, '3': 3, 四: 4, '4': 4,
    五: 5, '5': 5, 六: 6, '6': 6, 日: 7, 天: 7, '7': 7,
  };
  return map[token] ?? 0;
}

function stripParens(s: string): string {
  return s.replace(/[（(].*?[）)]/g, '').trim();
}

function normalizeCourseBase(s: string): string {
  return stripParens(s)
    .replace(/[_-]\s*\d+[A-Za-z]?$/g, '')
    .replace(/[一二三四五六七八九十]+级$/g, '')
    .replace(/\s+[ⅠⅡⅢⅣⅤIVX]+$/i, '')
    .replace(/(?<=[\u4e00-\u9fa5])\s*[A-D]\d*$/g, '')
    .trim();
}

function getLocalClausePrefix(text: string, idx: number): string {
  const before = text.slice(0, idx);
  const cut = Math.max(
    before.lastIndexOf('，'),
    before.lastIndexOf(','),
    before.lastIndexOf('。'),
    before.lastIndexOf('；'),
    before.lastIndexOf(';'),
    before.lastIndexOf('\n')
  );
  return before.slice(cut + 1).trim();
}

function hasPmContextInClause(clause: string): boolean {
  const lastPm = Math.max(
    clause.lastIndexOf('下午'),
    clause.lastIndexOf('晚上'),
    clause.lastIndexOf('今晚'),
    clause.lastIndexOf('明晚'),
    clause.lastIndexOf('傍晚'),
    clause.lastIndexOf('午后')
  );
  if (lastPm < 0) return false;
  const lastAm = Math.max(
    clause.lastIndexOf('早上'),
    clause.lastIndexOf('上午'),
    clause.lastIndexOf('清晨'),
    clause.lastIndexOf('凌晨'),
    clause.lastIndexOf('今早'),
    clause.lastIndexOf('明早')
  );
  return lastPm > lastAm;
}

function hasNoonContextInClause(clause: string): boolean {
  const lastNoon = Math.max(clause.lastIndexOf('中午'), clause.lastIndexOf('午间'));
  if (lastNoon < 0) return false;
  const lastOther = Math.max(
    clause.lastIndexOf('早上'),
    clause.lastIndexOf('上午'),
    clause.lastIndexOf('凌晨')
  );
  return lastNoon > lastOther;
}

function mapTimeRangeToSlots(startHM: string, endHM: string, slots: PeriodSlot[]): { startPeriod: number; endPeriod: number } {
  const startMapped = mapTimeToPeriods(startHM, slots);
  const ordered = slots.length > 0 ? slots : [];
  if (ordered.length === 0) return startMapped;
  const [eh, em] = endHM.split(':').map(Number);
  const endMins = (eh || 0) * 60 + (em || 0);
  let bestEnd = ordered[0];
  let bestDist = Infinity;
  for (const s of ordered) {
    const [sh, sm] = s.endTime.split(':').map(Number);
    const dist = Math.abs(sh * 60 + sm - endMins);
    if (dist < bestDist) {
      bestDist = dist;
      bestEnd = s;
    }
  }
  return {
    startPeriod: startMapped.startPeriod,
    endPeriod: Math.max(startMapped.startPeriod, bestEnd.periodNumber),
  };
}

function quickHash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function parseNaturalDateTime(text: string, now = new Date()): ParsedTemporalInfo {
  const todayIso = formatDateISO(now);
  const info: ParsedTemporalInfo = {
    hasDate: false,
    hasTime: false,
    hasPeriod: false,
    date: todayIso,
    time: null,
    fuzzyTimeLabel: '',
    matchedDatePhrase: '',
    matchedTimePhrase: '',
    isDeadline: /(?:前|之前|截止|ddl)/i.test(text),
  };

  if (!text?.trim()) return info;

  // 0. Relative minutes / hours
  const relHour = text.match(/(半|[一二两三四五六七八九十\d]{1,2})\s*(?:个)?\s*小时(?:以?后|之后)/);
  if (relHour) {
    const hrs = relHour[1] === '半' ? 0.5 : parseCnNum(relHour[1]);
    if (hrs > 0 && hrs <= 48) {
      const target = new Date(now.getTime() + Math.round(hrs * 60) * 60000);
      info.date = formatDateISO(target);
      info.time = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
      info.hasDate = true;
      info.hasTime = true;
      info.matchedTimePhrase = relHour[0];
      return info;
    }
  }
  const relMin = text.match(/([一二两三四五六七八九十\d]{1,3})\s*分钟(?:以?后|之后)/);
  if (relMin) {
    const mins = parseCnNum(relMin[1]);
    if (mins >= 1 && mins <= 360) {
      const target = new Date(now.getTime() + mins * 60000);
      info.date = formatDateISO(target);
      info.time = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
      info.hasDate = true;
      info.hasTime = true;
      info.matchedTimePhrase = relMin[0];
      return info;
    }
  }
  const soonMatch = text.match(/(待会儿|待会|一会儿|一会|等一下|等下|稍后|过会儿|过会)/);
  if (soonMatch) {
    const target = new Date(now.getTime() + 30 * 60000);
    info.date = formatDateISO(target);
    info.time = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
    info.hasDate = true;
    info.hasTime = true;
    info.fuzzyTimeLabel = '稍后';
    info.matchedTimePhrase = soonMatch[0];
  }

  // 1. Explicit Month/Day (protect GPA/versions/units such as "GPA 3.8", "1.5升水", "4.5分")
  if (!info.hasDate) {
    const nextMonthDay = text.match(/下个?月\s*(\d{1,2})\s*[日号]?/);
    if (nextMonthDay) {
      const d = Number(nextMonthDay[1]);
      if (d >= 1 && d <= 31) {
        const expectedMonth = (now.getMonth() + 1) % 12;
        const cand = new Date(now.getFullYear(), now.getMonth() + 1, d);
        if (cand.getMonth() === expectedMonth && cand.getDate() === d) {
          info.date = formatDateISO(cand);
          info.hasDate = true;
          info.matchedDatePhrase = nextMonthDay[0];
        }
      }
    }
  }

  if (!info.hasDate) {
    const mdMatch = text.match(
      /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?|(?<![第\d.])(\d{1,2})\s*([/.])\s*(\d{1,2})(?!\s*(?:[节周\d.]|分|学分|升|毫升|kg|g|m|cm|mm|km|米|倍|元|块|万|亿|%|小时|h|L|ml|GB|MB))/i
    );
    if (mdMatch) {
      const sep = mdMatch[4];
      const prefixCtx = mdMatch.index !== undefined ? text.slice(Math.max(0, mdMatch.index - 8), mdMatch.index) : '';
      const isDecimalMetric = sep === '.' && /(?:GPA|绩点|评分|平均分|版本|v|考了|拿了|约|共)\s*$/i.test(prefixCtx);
      if (!isDecimalMetric) {
        const m = Number(mdMatch[1] ?? mdMatch[3]);
        const d = Number(mdMatch[2] ?? mdMatch[5]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          let y = now.getFullYear();
          const cand = new Date(y, m - 1, d);
          if (cand.getMonth() === m - 1 && cand.getDate() === d) {
            if (cand.getTime() < parseDateISO(todayIso).getTime() - 30 * 86400000) y++;
            const finalDate = new Date(y, m - 1, d);
            if (finalDate.getMonth() === m - 1 && finalDate.getDate() === d) {
              info.date = formatDateISO(finalDate);
              info.hasDate = true;
              info.matchedDatePhrase = mdMatch[0];
            }
          }
        }
      }
    }
  }

  // 2. Relative N days later or month-end
  if (!info.hasDate) {
    const rel = text.match(/([一二两三四五六七八九十\d]{1,2})\s*天(?:以?后|之后|内)/);
    if (rel) {
      const n = parseCnNum(rel[1]);
      if (n >= 1 && n <= 90) {
        info.date = addDaysISO(todayIso, n);
        info.hasDate = true;
        info.matchedDatePhrase = rel[0];
      }
    } else if (/本?月底/.test(text)) {
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      info.date = formatDateISO(endOfMonth);
      info.hasDate = true;
      info.matchedDatePhrase = text.includes('本月底') ? '本月底' : '月底';
    }
  }

  // 3. Relative day keywords
  if (!info.hasDate) {
    if (text.includes('大后天')) {
      info.date = addDaysISO(todayIso, 3);
      info.hasDate = true;
      info.matchedDatePhrase = '大后天';
    } else if (text.includes('后天')) {
      info.date = addDaysISO(todayIso, 2);
      info.hasDate = true;
      info.matchedDatePhrase = '后天';
    } else if (/明天|明日|明早|明晚/.test(text)) {
      info.date = addDaysISO(todayIso, 1);
      info.hasDate = true;
      info.matchedDatePhrase = text.includes('明早') ? '明早' : text.includes('明晚') ? '明晚' : text.includes('明日') ? '明日' : '明天';
    } else if (/今天|今日|今早|今晚|今儿|当天/.test(text)) {
      info.date = todayIso;
      info.hasDate = true;
      info.matchedDatePhrase = text.includes('今晚') ? '今晚' : text.includes('今早') ? '今早' : text.includes('今日') ? '今日' : '今天';
    }
  }

  // 4. Weekday expressions
  let isUnprefixedTodayWeekday = false;
  if (!info.hasDate) {
    const wk = text.match(/(下下|下|本|这)?(?:星期|周|礼拜)([一二三四五六日天1-7])/);
    if (wk) {
      const targetDow = parseCnWeekday(wk[2]);
      if (targetDow >= 1) {
        const curDow = getIsoDayOfWeek(now);
        const mondayIso = addDaysISO(todayIso, -(curDow - 1));
        const offset =
          wk[1] === '下下'
            ? 2
            : wk[1] === '下'
              ? 1
              : wk[1] === '本' || wk[1] === '这'
                ? 0
                : targetDow < curDow
                  ? 1
                  : 0;
        if (!wk[1] && targetDow === curDow) {
          isUnprefixedTodayWeekday = true;
        }
        info.date = addDaysISO(mondayIso, offset * 7 + (targetDow - 1));
        info.hasDate = true;
        info.matchedDatePhrase = wk[0];
      }
    } else {
      const wknd = text.match(/(下|本|这)?周末/);
      if (wknd) {
        const curDow = getIsoDayOfWeek(now);
        let delta = (6 - curDow + 7) % 7;
        if (wknd[1] === '下') delta += 7;
        else if (delta === 0 && now.getHours() >= 18) delta = 1;
        info.date = addDaysISO(todayIso, delta);
        info.hasDate = true;
        info.matchedDatePhrase = wknd[0];
      }
    }
  }

  // 5. Explicit Periods
  const bigPeriod = text.match(/(上午|下午|晚上)?第?\s*([一二三四五1-5])\s*大节/);
  if (bigPeriod) {
    const idx = parseCnNum(bigPeriod[2]);
    let sp = (idx - 1) * 2 + 1;
    if (bigPeriod[1] === '下午' && idx <= 2) sp = 4 + (idx - 1) * 2 + 1;
    if (bigPeriod[1] === '晚上' && idx <= 2) sp = 8 + (idx - 1) * 2 + 1;
    if (sp >= 1 && sp <= 11) {
      info.startPeriod = sp;
      info.endPeriod = Math.min(12, sp + 1);
      info.hasPeriod = true;
      info.matchedTimePhrase = bigPeriod[0];
    }
  }

  if (!info.hasPeriod) {
    const pMatch = text.match(
      /(上午|下午|晚上)?第?\s*([一二三四五六七八九十\d]{1,2})(?:\s*[-~到至、]\s*([一二三四五六七八九十\d]{1,2}))?\s*节/
    );
    const pairCnMatch = !pMatch
      ? text.match(/(上午|下午|晚上)?(一二|三四|五六|七八|九十|12|34|56|78|910)\s*节/)
      : null;

    if (pMatch) {
      const qual = pMatch[1] || '';
      let sp = parseCnNum(pMatch[2]);
      let ep = pMatch[3] ? parseCnNum(pMatch[3]) : Math.min(12, sp + 1);
      if (qual === '下午' && sp >= 1 && sp <= 4) {
        sp += 4;
        ep = Math.min(12, ep + 4);
      } else if (qual === '晚上' && sp >= 1 && sp <= 4) {
        sp += 8;
        ep = Math.min(12, ep + 8);
      }
      if (sp >= 1 && sp <= 12) {
        info.startPeriod = sp;
        info.endPeriod = Math.min(12, Math.max(sp, ep));
        info.hasPeriod = true;
        info.matchedTimePhrase = pMatch[0];
      }
    } else if (pairCnMatch) {
      const pairMap: Record<string, [number, number]> = {
        一二: [1, 2], '12': [1, 2],
        三四: [3, 4], '34': [3, 4],
        五六: [5, 6], '56': [5, 6],
        七八: [7, 8], '78': [7, 8],
        九十: [9, 10], '910': [9, 10],
      };
      const hit = pairMap[pairCnMatch[2]];
      if (hit) {
        const qual = pairCnMatch[1] || '';
        const shift = qual === '下午' && hit[0] <= 4 ? 4 : qual === '晚上' && hit[0] <= 4 ? 8 : 0;
        info.startPeriod = Math.min(12, hit[0] + shift);
        info.endPeriod = Math.min(12, hit[1] + shift);
        info.hasPeriod = true;
        info.matchedTimePhrase = pairCnMatch[0];
      }
    }
  }

  if (!info.hasTime && /早八|早8/.test(text)) {
    info.time = '08:00';
    info.hasTime = true;
    info.startPeriod ||= 1;
    info.endPeriod ||= 2;
    info.hasPeriod = true;
    info.fuzzyTimeLabel = '早八';
    info.matchedTimePhrase ||= text.includes('早八') ? '早八' : '早8';
  } else if (!info.hasTime && /早十|早10/.test(text)) {
    info.time = '10:00';
    info.hasTime = true;
    info.startPeriod ||= 3;
    info.endPeriod ||= 4;
    info.hasPeriod = true;
    info.fuzzyTimeLabel = '早十';
    info.matchedTimePhrase ||= text.includes('早十') ? '早十' : '早10';
  } else if (!info.hasTime && /晚七|晚7/.test(text)) {
    info.time = '19:00';
    info.hasTime = true;
    info.startPeriod ||= 9;
    info.endPeriod ||= 10;
    info.hasPeriod = true;
    info.fuzzyTimeLabel = '晚七';
    info.matchedTimePhrase ||= text.includes('晚七') ? '晚七' : '晚7';
  }

  // 6. Explicit clock time & ranges (clause-scoped AM/PM so multi-clause sentences stay accurate)
  if (!info.hasTime || soonMatch) {
    const colon = text.match(
      /(?<!\d)(\d{1,2})\s*[:：]\s*(\d{2})\s*(am|pm)?(?:\s*[-~到至]\s*(\d{1,2})\s*[:：]\s*(\d{2})\s*(am|pm)?)?(?!\d)/i
    );
    if (colon) {
      let h = Number(colon[1]);
      const m = Number(colon[2]);
      const ampm = (colon[3] || '').toLowerCase();
      const idx = colon.index ?? 0;
      const clausePrefix = getLocalClausePrefix(text, idx);
      const hasLocalPm = hasPmContextInClause(clausePrefix);
      const hasLocalNoon = hasNoonContextInClause(clausePrefix);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        if ((ampm === 'pm' || (!ampm && hasLocalPm)) && h >= 1 && h <= 11) {
          h += 12;
        } else if (!ampm && hasLocalNoon && h >= 1 && h <= 3) {
          h += 12;
        }
        info.time = `${pad2(h)}:${pad2(m)}`;
        info.hasTime = true;
        info.matchedTimePhrase = colon[0];

        if (colon[4] !== undefined && colon[5] !== undefined) {
          let eh = Number(colon[4]);
          const em = Number(colon[5]);
          const eAmpm = (colon[6] || '').toLowerCase();
          if (eh >= 0 && eh <= 23 && em >= 0 && em <= 59) {
            if ((eAmpm === 'pm' || (!eAmpm && (hasLocalPm || h >= 12))) && eh >= 1 && eh <= 11 && eh < h) {
              eh += 12;
            }
            if (eh * 60 + em > h * 60 + m) {
              info.endTime = `${pad2(eh)}:${pad2(em)}`;
            }
          }
        }
      }
    } else {
      const ampmOnly = text.match(/(?<!\d)(\d{1,2})\s*(am|pm)\b/i);
      const cnClock = text.match(
        /(早上|上午|中午|下午|傍晚|晚上|今晚|明晚|凌晨|早|晚)?\s*([一二两三四五六七八九十\d]{1,2})\s*[点时](半|一刻|三刻|整|[一二两三四五六七八九十\d]{1,3})?分?(?:\s*[-~到至]\s*(早上|上午|中午|下午|傍晚|晚上|凌晨)?\s*([一二两三四五六七八九十\d]{1,2})\s*[点时](半|一刻|三刻|整|[一二两三四五六七八九十\d]{1,3})?分?)?/
      );
      if (ampmOnly) {
        let h = Number(ampmOnly[1]);
        if (h >= 1 && h <= 12) {
          if (ampmOnly[2].toLowerCase() === 'pm' && h < 12) h += 12;
          if (ampmOnly[2].toLowerCase() === 'am' && h === 12) h = 0;
          info.time = `${pad2(h)}:00`;
          info.hasTime = true;
          info.matchedTimePhrase = ampmOnly[0];
        }
      } else if (cnClock) {
        const parseCnMin = (rem: string) =>
          rem === '半'
            ? 30
            : rem === '一刻'
              ? 15
              : rem === '三刻'
                ? 45
                : rem === '整' || !rem
                  ? 0
                  : parseCnNum(rem);

        const qual = cnClock[1] || '';
        const idx = cnClock.index ?? 0;
        const clausePrefix = getLocalClausePrefix(text, idx);
        let h = parseCnNum(cnClock[2]);
        const m = parseCnMin(cnClock[3] || '');
        if (h >= 0 && h <= 24 && m >= 0 && m <= 59) {
          const isPm =
            /^(下午|傍晚|晚上|今晚|明晚|晚)$/.test(qual) ||
            (!qual && hasPmContextInClause(clausePrefix));
          const isNoon = qual === '中午' || (!qual && hasNoonContextInClause(clausePrefix));
          if (isPm && h >= 1 && h <= 11) h += 12;
          else if (isNoon && h >= 1 && h <= 3) h += 12;
          else if (qual === '凌晨' && h === 12) h = 0;
          if (h === 24) h = 0;
          info.time = `${pad2(Math.min(23, h))}:${pad2(m)}`;
          info.hasTime = true;
          info.matchedTimePhrase = cnClock[0];

          if (cnClock[5]) {
            const eQual = cnClock[4] || '';
            let eh = parseCnNum(cnClock[5]);
            const em = parseCnMin(cnClock[6] || '');
            if (eh >= 0 && eh <= 24 && em >= 0 && em <= 59) {
              const eIsPm =
                /^(下午|傍晚|晚上)$/.test(eQual) ||
                (!eQual && (isPm || h >= 12));
              if (eIsPm && eh >= 1 && eh <= 11) eh += 12;
              if (eh === 24) eh = 0;
              if (eh * 60 + em > h * 60 + m) {
                info.endTime = `${pad2(Math.min(23, eh))}:${pad2(em)}`;
              }
            }
          }
        }
      }
    }
  }

  // 7. Fuzzy Part-of-Day
  let fuzzyWindowEndMinutes: number | null = null;
  if (!info.hasTime) {
    if (/明早|今早|早上|早晨|清晨|一大早/.test(text)) {
      info.time = '08:30'; info.hasTime = true; info.fuzzyTimeLabel = '早上'; info.matchedTimePhrase ||= '早上';
      fuzzyWindowEndMinutes = 10 * 60;
    } else if (text.includes('上午')) {
      info.time = '10:00'; info.hasTime = true; info.fuzzyTimeLabel = '上午'; info.matchedTimePhrase ||= '上午';
      fuzzyWindowEndMinutes = 12 * 60;
    } else if (/中午|午饭|午间/.test(text)) {
      info.time = '12:30'; info.hasTime = true; info.fuzzyTimeLabel = '中午'; info.matchedTimePhrase ||= '中午';
      fuzzyWindowEndMinutes = 14 * 60;
    } else if (/午休后|下午/.test(text)) {
      info.time = '14:00'; info.hasTime = true; info.fuzzyTimeLabel = '下午'; info.matchedTimePhrase ||= '下午';
      fuzzyWindowEndMinutes = 18 * 60;
    } else if (/傍晚|下课后|放学后/.test(text)) {
      info.time = '17:30'; info.hasTime = true; info.fuzzyTimeLabel = '傍晚'; info.matchedTimePhrase ||= '傍晚';
      fuzzyWindowEndMinutes = 19 * 60;
    } else if (/今晚|明晚|晚上|晚间|夜里|晚课|晚自习/.test(text)) {
      info.time = '19:00'; info.hasTime = true; info.fuzzyTimeLabel = '晚上'; info.matchedTimePhrase ||= '晚上';
      fuzzyWindowEndMinutes = 23 * 60;
    }
  }

  // 8. Past-time protection for both fuzzy and implicit-today explicit times
  if (info.date === todayIso && info.time) {
    const [th, tm] = info.time.split(':').map(Number);
    const targetMins = (th || 0) * 60 + (tm || 0);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const explicitToday = /今天|今日|今早|今晚|今儿|当天/.test(text);

    if (fuzzyWindowEndMinutes !== null) {
      if (targetMins <= nowMins) {
        if (nowMins + 15 < fuzzyWindowEndMinutes) {
          const nextSlot = Math.min(fuzzyWindowEndMinutes - 15, Math.ceil((nowMins + 15) / 30) * 30);
          info.time = `${pad2(Math.floor(nextSlot / 60))}:${pad2(nextSlot % 60)}`;
        } else if (!explicitToday) {
          info.date = addDaysISO(todayIso, 1);
        } else if (nowMins < 22 * 60) {
          const nextSlot = Math.min(22 * 60 + 30, Math.ceil((nowMins + 15) / 30) * 30);
          info.time = `${pad2(Math.floor(nextSlot / 60))}:${pad2(nextSlot % 60)}`;
          info.fuzzyTimeLabel = '尽快';
        } else {
          info.date = addDaysISO(todayIso, 1);
          info.time = '09:00';
          info.fuzzyTimeLabel = '明早';
        }
      }
    } else if (isUnprefixedTodayWeekday && targetMins <= nowMins - 10) {
      // Writing "周三下午2点补高数" on Wednesday 20:00 -> roll smoothly to next Wednesday
      info.date = addDaysISO(todayIso, 7);
    } else if (!info.hasDate && !explicitToday && targetMins <= nowMins - 10) {
      // Implicit today explicit clock (e.g. writing "下午2点去打印" at 18:33) -> roll to tomorrow
      info.date = addDaysISO(todayIso, 1);
    }
  }

  return info;
}

export function matchCourse(text: string, courses: Course[]): { course?: Course; aliasName: string } {
  const lower = text.toLowerCase();
  const sorted = [...courses].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    const core = stripParens(c.name);
    const base = normalizeCourseBase(c.name);
    if ((core.length >= 2 && lower.includes(core.toLowerCase())) || (base.length >= 2 && lower.includes(base.toLowerCase()))) {
      return { course: c, aliasName: c.name };
    }
  }

  for (const [canonical, aliases] of Object.entries(COURSE_ALIASES)) {
    const hit =
      aliases.find((a) => matchesAlias(text, lower, a)) ??
      (lower.includes(canonical.toLowerCase()) ? canonical : undefined);
    if (hit) {
      const canonicalLower = canonical.toLowerCase();
      const aliasSet = [canonical, ...aliases];
      const existing = sorted.find((c) => {
        const base = normalizeCourseBase(c.name);
        const baseLower = base.toLowerCase();
        if (!baseLower || baseLower.length < 2) return false;
        if (baseLower.includes(canonicalLower) || canonicalLower.includes(baseLower)) return true;
        return aliasSet.some((a) => {
          const trimmed = a.replace(/课$/, '');
          return trimmed.length >= 2 && matchesAlias(base, baseLower, trimmed);
        });
      });
      return { course: existing, aliasName: existing?.name ?? canonical };
    }
  }

  const inline = text.match(
    /(?:补|上|调|停|加|考|听)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)\s*(?:课|考试|测验|实验|讲座|答辩|宣讲会)/
  );
  if (inline) {
    const extracted = inline[1].trim();
    if (!/^(今天|明天|后天|上午|下午|晚上|这节|那节|一下)$/.test(extracted)) {
      const extractedLower = extracted.toLowerCase();
      const existing = sorted.find((c) => {
        const base = normalizeCourseBase(c.name).toLowerCase();
        return (
          c.name.toLowerCase().includes(extractedLower) ||
          (base.length >= 2 && (base.includes(extractedLower) || extractedLower.includes(base)))
        );
      });
      return { course: existing, aliasName: existing?.name ?? extracted };
    }
  }

  return { aliasName: '' };
}

function extractLocation(text: string): string {
  const room = text.match(
    /(?:在|去|到|改在|改到|地点[:：]?)\s*([\u4e00-\u9fa5]{1,8}(?:楼|教|馆|室|中心|学院|大厅|堂)\s*[A-Za-z]?\d{2,4}|[一二三四五六七八九十\d]教\s*[A-Za-z]?\d{2,4}|教[一二三四五六七八九十\d]\s*\d{2,4}|主[A-Za-z]\d{2,4}|[A-Za-z]\d{3,4})/
  );
  if (room) return room[1].trim();

  const landmark = text.match(
    /(?:在|去|到|改在|改到)\s*(图书馆|主楼|行政楼|学生活动中心|活动中心|大礼堂|报告厅|阶梯教室|综合体育馆|体育馆|体育场|操场|田径场|校医院|实验室|机房|食堂|南区|北区|东区|西区)/
  );
  if (landmark) return landmark[1].trim();

  return '';
}

function cleanTodoTitle(raw: string, temporal: ParsedTemporalInfo): string {
  let s = raw.trim();
  s = s.replace(/^(提醒我|记得|别忘了|别忘|千万别忘|务必|一定要|待办[:：]?|TODO[:：]?|DDL[:：]?)\s*/i, '');
  if (temporal.matchedDatePhrase) s = s.replace(temporal.matchedDatePhrase, '');
  if (temporal.matchedTimePhrase) s = s.replace(temporal.matchedTimePhrase, '');
  s = s
    .replace(/^(上午|下午|晚上|早上|中午|傍晚|以前|之前|前)?\s*(的|要|得|需要|该|想|在|于|去之前|之前|前)?\s*/, '')
    .replace(/^[，,。.、\s：:]+|[，,。.、\s：:]+$/g, '');
  const splitIdx = s.search(/[，,。\n\r]/);
  if (splitIdx >= 4 && s.length > 26) s = s.slice(0, splitIdx);
  if (s.length > 36) s = s.slice(0, 36) + '…';
  return s || raw.trim();
}

function formatFriendlyDate(targetIso: string, todayIso: string): string {
  const diff = Math.round((parseDateISO(targetIso).getTime() - parseDateISO(todayIso).getTime()) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === 3) return '大后天';
  const [, m, d] = targetIso.split('-').map(Number);
  return `${m}月${d}日`;
}

function analyzeSegment(
  text: string,
  courses: Course[],
  slots: PeriodSlot[],
  now: Date
): SmartSuggestion | null {
  const temporal = parseNaturalDateTime(text, now);
  const hasTemporal = temporal.hasDate || temporal.hasTime || temporal.hasPeriod;
  const lower = text.toLowerCase();
  const isUrgent = URGENT_REGEX.test(text);

  const { course: matchedCourse, aliasName } = matchCourse(text, courses);
  const loc = extractLocation(text);

  // 1. Schedule Intent
  let scheduleScore = 0;
  let tempType: TempEntryType = 'add';

  if (/(补.{0,8}课|补课|加课|补上|重修)/.test(text) || ((matchedCourse || aliasName) && /(?:要?补|补一下)/.test(text))) {
    scheduleScore += 0.66;
    tempType = 'makeup';
  } else if (/(调课|换课|串课|换教室|改教室|改地点|改时间|换时间|改到|调到|改至|改在|移到|挪到|顺延|提前到)/.test(text)) {
    scheduleScore += 0.66;
    tempType = 'reschedule';
  } else if (/(停课|取消.{0,8}课|不上.{0,6}课|不用上.{0,6}课|请假不上|老师请假|停一次|放假不上)/.test(text)) {
    scheduleScore += 0.68;
    tempType = 'cancel';
  } else if (/(期中考试|期末考试|随堂测验|随堂考|小测|模考|机考|笔试|口语考试|开题答辩|答辩|体测|四六级|考试|测验)/.test(text)) {
    scheduleScore += 0.60;
    tempType = 'exam';
  } else if (/(讲座|学术报告|宣讲会|班会|组会|答疑|习题课|讨论课|研讨课|上机课|实验课|早八|早十|晚课|晚自习)/.test(text)) {
    scheduleScore += 0.56;
    tempType = 'add';
  } else if (SCHEDULE_TRIGGERS.some((t) => text.includes(t)) || /(去上.{1,8}课|上.{1,8}课|蹭.{1,6}课|旁听)/.test(text)) {
    scheduleScore += 0.54;
    tempType = 'add';
  }

  if (temporal.hasPeriod) scheduleScore += 0.25;
  if (matchedCourse || aliasName) scheduleScore += 0.22;
  if (loc && /(教|楼|室|馆|实验|机房|报告厅|礼堂|操场)/.test(loc)) scheduleScore += 0.14;

  const isHomework = /(作业|报告|论文|错题|复习|预习|背单词|刷题|做ppt|改ppt|ppt|提交|上交|交.{0,8}(?:作业|报告|论文|实验|ppt)|DDL|截止)/i.test(text);
  if (isHomework && (tempType === 'add' || tempType === 'exam') && !temporal.hasPeriod) {
    const hasExplicitExamSeat = /(?:参加|去考|开考|监考|考场|教室)/.test(text);
    if (!hasExplicitExamSeat) {
      scheduleScore -= 0.48;
    }
  }

  // 2. To-Do Intent
  let todoScore = 0;
  const hasStrongTimeless = STRONG_TIMELESS_TODO_TRIGGERS.some((t) => lower.includes(t));
  const hasTodoTrigger = TODO_TRIGGERS.some((t) => lower.includes(t));
  const hasColloquialAction =
    /(?:把.{1,12}(?:拿|取|交|买|洗|还|寄|改|写|办|充|做|整理|打印|发)了?|该去?.{1,12}了|想去|想买|想看|想吃|顺路|找.{1,6}(?:聊|签字|盖章|借|还))/.test(text);
  const hasGeneralVerb = /(去|要|得|需要|打算|准备|帮|给|找|看|买|交|写|做|听|参加|领|取|还|充|洗|寄|查|选|抢|约|打|发|改|办)/.test(text);

  if (hasStrongTimeless) todoScore += 0.54;
  else if (hasTodoTrigger) todoScore += 0.46;

  if (hasColloquialAction) todoScore += 0.28;
  else if (hasGeneralVerb) todoScore += 0.22;

  if (temporal.hasDate) todoScore += 0.15;
  if (temporal.hasTime) todoScore += 0.15;
  if (isUrgent) todoScore += 0.12;

  const looksLikePureStudyNote =
    !hasTemporal &&
    !hasStrongTimeless &&
    !hasColloquialAction &&
    PURE_STUDY_NOTE_REGEX.test(text);
  if (looksLikePureStudyNote) {
    todoScore -= 0.45;
  }

  const todayIso = formatDateISO(now);
  const stableTemporalKey = `${temporal.matchedDatePhrase || 'none'}|${temporal.matchedTimePhrase || 'none'}`;

  if (hasTemporal && scheduleScore >= 0.60 && scheduleScore >= todoScore) {
    const eventFallbackName =
      text.match(/(学术报告|宣讲会|讲座|班会|组会|答疑|体测|四六级|答辩|期中考试|期末考试)/)?.[1] ||
      (tempType === 'exam' ? '临时考试' : '临时补课');
    const courseTitle = matchedCourse?.name ?? (aliasName || eventFallbackName);
    const periods =
      temporal.hasPeriod && temporal.startPeriod
        ? { startPeriod: temporal.startPeriod, endPeriod: temporal.endPeriod ?? Math.min(12, temporal.startPeriod + 1) }
        : temporal.time && temporal.endTime
          ? mapTimeRangeToSlots(temporal.time, temporal.endTime, slots)
          : temporal.time
            ? mapTimeToPeriods(temporal.time, slots)
            : { startPeriod: 5, endPeriod: 6 };
    const slotStart = slots.find((s) => s.periodNumber === periods.startPeriod)?.startTime ?? '14:00';
    const finalLoc = loc || matchedCourse?.location || '';
    const dateLabel = formatFriendlyDate(temporal.date, todayIso);
    const pLabel =
      periods.startPeriod === periods.endPeriod
        ? `第${periods.startPeriod}节`
        : `第${periods.startPeriod}-${periods.endPeriod}节`;
    const badge =
      tempType === 'makeup'
        ? '补课'
        : tempType === 'exam'
          ? '考试'
          : tempType === 'reschedule'
            ? '调课'
            : tempType === 'cancel'
              ? '停课'
              : '临时日程';

    return {
      signature: quickHash(`SCHED|${courseTitle}|${stableTemporalKey}|${periods.startPeriod}-${periods.endPeriod}|${tempType}`),
      intentType: 'tempSchedule',
      confidence: Math.min(0.98, Math.max(0.55, scheduleScore)),
      actionChipText: `加入临时课表 · ${courseTitle} (${dateLabel} ${pLabel})`,
      detailPreview: `识别为【${badge}】· ${courseTitle} · ${dateLabel} ${pLabel}${finalLoc ? ` · ${finalLoc}` : ''}`,
      extractedTitle: courseTitle,
      matchedCourseId: matchedCourse?.id,
      matchedCourseName: matchedCourse?.name ?? courseTitle,
      suggestedTempType: tempType,
      targetDate: temporal.date,
      suggestedTime: temporal.time ?? slotStart,
      startPeriod: periods.startPeriod,
      endPeriod: periods.endPeriod,
      location: finalLoc,
      fuzzyTimeHint: temporal.fuzzyTimeLabel,
      reason: matchedCourse ? `已自动匹配课表课程《${matchedCourse.name}》` : '识别到课程/校园教学日程与时间',
      isUrgent,
      hasExplicitTime: true,
    };
  }

  const canSuggestTodo =
    (hasTemporal && todoScore >= 0.52) ||
    (!hasTemporal && !looksLikePureStudyNote && todoScore >= 0.56 && (hasStrongTimeless || hasColloquialAction || isUrgent));

  if (canSuggestTodo) {
    const title = cleanTodoTitle(text, temporal);
    if (title.length < 2) return null;
    const dateLabel = formatFriendlyDate(temporal.date, todayIso);
    const defaultNextHour = `${pad2(Math.min(22, Math.max(9, now.getHours() + 1)))}:00`;
    const timeStr = temporal.time ?? (hasTemporal ? '09:00' : defaultNextHour);
    const fuzzy = !hasTemporal
      ? '待定时间'
      : temporal.fuzzyTimeLabel
        ? `${temporal.fuzzyTimeLabel} ${timeStr}`
        : timeStr;

    return {
      signature: quickHash(`TODO|${title}|${hasTemporal ? stableTemporalKey : 'any'}`),
      intentType: 'todo',
      confidence: Math.min(0.96, Math.max(0.54, todoScore)),
      actionChipText: hasTemporal
        ? `迁移到 To-Do · ${dateLabel} ${fuzzy}`
        : `迁移到 To-Do · ${title.slice(0, 14)}`,
      detailPreview: hasTemporal
        ? `识别到待办「${title}」· 建议提醒 ${dateLabel} ${timeStr}${isUrgent ? '（高优先）' : ''}`
        : `识别到明确待办「${title}」· 可一键加入待办清单${isUrgent ? '（高优先）' : ''}`,
      extractedTitle: title,
      matchedCourseId: matchedCourse?.id,
      matchedCourseName: matchedCourse?.name ?? aliasName ?? '',
      suggestedTempType: 'add',
      targetDate: temporal.date,
      suggestedTime: timeStr,
      location: loc,
      fuzzyTimeHint: hasTemporal ? temporal.fuzzyTimeLabel : '待定时间',
      reason: isUrgent
        ? '识别到紧急/截止待办事项'
        : hasTemporal
          ? '识别到明确的行动意图与时间表达'
          : '识别到待办提醒与日常行动意图',
      isUrgent,
      hasExplicitTime: hasTemporal,
    };
  }

  return null;
}

export function analyzeNoteForSmartSuggestion(
  noteTitle: string,
  noteContent: string,
  courses: Course[],
  slots: PeriodSlot[],
  now = new Date(),
  dismissedSignature = ''
): SmartSuggestion | null {
  const titleTrim = (noteTitle || '').trim();
  const contentTrim = (noteContent || '').trim();
  const raw = (contentTrim || titleTrim).trim();
  if (raw.length < 3) return null;

  const lineCandidates: SmartSuggestion[] = [];
  const lines = contentTrim
    .split(/[\r\n。；;]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  if (lines.length > 1) {
    for (const line of lines) {
      const s = analyzeSegment(line, courses, slots, now);
      if (s) lineCandidates.push(s);
    }
  }

  const candidates: SmartSuggestion[] = [...lineCandidates];
  if (lineCandidates.length < 2) {
    const full = analyzeSegment(raw, courses, slots, now);
    if (full) candidates.push(full);

    if (titleTrim && contentTrim && !contentTrim.includes(titleTrim)) {
      const combined = analyzeSegment(`${titleTrim} ${contentTrim}`, courses, slots, now);
      if (combined) candidates.push(combined);
    }
  }

  candidates.sort(
    (a, b) =>
      b.confidence - a.confidence ||
      (b.intentType === 'tempSchedule' ? 1 : 0) - (a.intentType === 'tempSchedule' ? 1 : 0)
  );

  // Deduplicate by signature, and if user dismissed the top suggestion of a multi-item note,
  // fall back to the next genuinely distinct candidate instead of going silent.
  const seenSig = new Set<string>();
  const unique = candidates.filter((c) => {
    if (c.confidence < 0.52 || seenSig.has(c.signature)) return false;
    seenSig.add(c.signature);
    return true;
  });

  if (unique.length === 0) return null;
  if (!dismissedSignature) return unique[0];

  const dismissed = unique.find((c) => c.signature === dismissedSignature);
  const dismissedKey = dismissed ? `${dismissed.intentType}|${dismissed.extractedTitle}` : null;
  const fallback = unique.find(
    (c) =>
      c.signature !== dismissedSignature &&
      (!dismissedKey || `${c.intentType}|${c.extractedTitle}` !== dismissedKey)
  );
  return fallback ?? null;
}
