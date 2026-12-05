import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { formatDateISO } from '../core/calendarEngine';

interface ClockContextValue {
  minuteNow: Date;
  minuteKey: string;
  todayIso: string;
}

function getMinuteKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}:${d.getMinutes()}`;
}

const ClockContext = createContext<ClockContextValue | null>(null);

/**
 * Provides a minute-granularity clock so domain context, timelines, and reminders
 * never force a 1Hz re-render storm across the entire React tree.
 */
export const ClockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [minuteNow, setMinuteNow] = useState(() => new Date());

  useEffect(() => {
    let timerId: number | null = null;

    const scheduleNextMinute = () => {
      const cur = new Date();
      const msUntilNextMinute = 60000 - (cur.getSeconds() * 1000 + cur.getMilliseconds()) + 25;
      timerId = window.setTimeout(() => {
        setMinuteNow(new Date());
        scheduleNextMinute();
      }, msUntilNextMinute);
    };

    const syncNow = () => {
      const cur = new Date();
      setMinuteNow((prev) => (getMinuteKey(prev) === getMinuteKey(cur) ? prev : cur));
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };

    scheduleNextMinute();
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const minuteKey = getMinuteKey(minuteNow);
  const todayIso = formatDateISO(minuteNow);

  const value = useMemo<ClockContextValue>(
    () => ({ minuteNow, minuteKey, todayIso }),
    [minuteKey]
  );

  return <ClockContext.Provider value={value}>{children}</ClockContext.Provider>;
};

export function useMinuteClock(): ClockContextValue {
  const ctx = useContext(ClockContext);
  if (!ctx) throw new Error('useMinuteClock must be used inside ClockProvider');
  return ctx;
}

/**
 * Leaf-only 1-second clock hook strictly for the homepage live digital clock readout.
 */
export function useLiveSecondClock(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return now;
}
