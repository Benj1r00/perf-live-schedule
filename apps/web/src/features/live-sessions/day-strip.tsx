import { memo, useMemo } from 'react';

import { useClockStore } from './clock-store';
import { formatHour } from './schedule';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MAX_DAY_START_CACHE = 500;

const CELL_IDLE = 'h-1.5 w-1.5 rounded-[1px] bg-muted';
const CELL_BUSY = 'h-1.5 w-1.5 rounded-[1px] bg-primary';
const CELL_CURRENT = 'ring-live ring-1 ring-offset-1';
const CELL_IDLE_CURRENT = `${CELL_IDLE} ${CELL_CURRENT}`;
const CELL_BUSY_CURRENT = `${CELL_BUSY} ${CELL_CURRENT}`;

interface DayStripProps {
  startsAt: string;
  endsAt: string;
  now?: number;
}

interface DaySlot {
  hour: number;
  title: string;
  busy: boolean;
}

const dayStartCache = new Map<string, number>();

function getDayStart(startsAt: string): number {
  const cached = dayStartCache.get(startsAt);
  if (cached !== undefined) return cached;

  const day = new Date(Date.parse(startsAt));
  day.setHours(0, 0, 0, 0);
  const dayStart = day.getTime();
  if (dayStartCache.size >= MAX_DAY_START_CACHE) dayStartCache.clear();
  dayStartCache.set(startsAt, dayStart);
  return dayStart;
}

function activeHourAt(dayStart: number, now: number): number | null {
  if (now < dayStart || now >= dayStart + DAY) return null;
  return Math.floor((now - dayStart) / HOUR);
}

function buildDaySlots(startsAt: string, endsAt: string, dayStart: number): DaySlot[] {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  return HOURS.map((hour) => {
    const from = dayStart + hour * HOUR;
    const to = from + HOUR;
    return {
      hour,
      title: formatHour(from),
      busy: from < end && to > start,
    };
  });
}

function areDayStripPropsEqual(prev: DayStripProps, next: DayStripProps): boolean {
  if (prev.startsAt !== next.startsAt || prev.endsAt !== next.endsAt) return false;
  if (prev.now === undefined && next.now === undefined) return true;
  if (prev.now === undefined || next.now === undefined) return false;
  const dayStart = getDayStart(next.startsAt);
  return activeHourAt(dayStart, prev.now) === activeHourAt(dayStart, next.now);
}

/** The session's day hour by hour: its slot is filled, the current hour is outlined. */
export const DayStrip = memo(function DayStrip({ startsAt, endsAt, now }: DayStripProps) {
  const dayStart = getDayStart(startsAt);
  const slots = useMemo(
    () => buildDaySlots(startsAt, endsAt, dayStart),
    [startsAt, endsAt, dayStart],
  );
  const liveHour = useClockStore((s) => (now === undefined ? activeHourAt(dayStart, s.now) : null));
  const currentHour = now === undefined ? liveHour : activeHourAt(dayStart, now);

  return (
    <div className="mt-2 flex gap-px max-md:hidden" aria-hidden>
      {slots.map(({ hour, title, busy }) => {
        const isCurrent = hour === currentHour;
        const className = busy
          ? isCurrent
            ? CELL_BUSY_CURRENT
            : CELL_BUSY
          : isCurrent
            ? CELL_IDLE_CURRENT
            : CELL_IDLE;
        return <span key={hour} title={title} className={className} />;
      })}
    </div>
  );
}, areDayStripPropsEqual);
