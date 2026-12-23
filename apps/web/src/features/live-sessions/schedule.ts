import { type LiveSessionDto, LiveSessionStatus } from '@edtech/shared';

export type SessionPhase = 'upcoming' | 'live' | 'ended' | 'cancelled';

export interface ScheduleItem {
  session: LiveSessionDto;
  phase: SessionPhase;
  /** ms until the start (upcoming) or until the end (live); 0 otherwise. */
  remainingMs: number;
}

export interface Schedule {
  items: ScheduleItem[];
  /** The earliest upcoming session, if any. */
  next: ScheduleItem | undefined;
  liveCount: number;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A session is live while its time window contains `now`, whatever its stored status. */
export function phaseAt(session: LiveSessionDto, now: number): SessionPhase {
  if (session.status === LiveSessionStatus.Cancelled) return 'cancelled';
  const start = Date.parse(session.startsAt);
  const end = Date.parse(session.endsAt);
  if (now < start) return 'upcoming';
  if (now < end) return 'live';
  return 'ended';
}

export function buildSchedule(sessions: readonly LiveSessionDto[], now: number): Schedule {
  const items = sessions.map((session): ScheduleItem => {
    const phase = phaseAt(session, now);
    const remainingMs =
      phase === 'upcoming'
        ? Date.parse(session.startsAt) - now
        : phase === 'live'
          ? Date.parse(session.endsAt) - now
          : 0;
    return { session, phase, remainingMs };
  });
  const upcoming = items.filter((item) => item.phase === 'upcoming');
  return {
    items,
    next: upcoming.reduce<ScheduleItem | undefined>(
      (best, item) => (best && best.remainingMs <= item.remainingMs ? best : item),
      undefined,
    ),
    liveCount: items.filter((item) => item.phase === 'live').length,
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** `12:04` under an hour, `2:05:09` under a day. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / SECOND));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

const startsWeekFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const startsDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const endsTimeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const endedRelativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const hourFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });

/**
 * Short label for when an upcoming session starts, relative to `now`: a countdown within a day,
 * otherwise the weekday and time (`Fri 9:00 AM`), with the date when it is more than a week away.
 */
export function formatStartsIn(startsAt: string, now: number): string {
  const start = Date.parse(startsAt);
  const remaining = start - now;
  if (remaining < DAY) return `Starts in ${formatCountdown(remaining)}`;
  const formatter = remaining < 7 * DAY ? startsWeekFormatter : startsDateFormatter;
  return `Starts ${formatter.format(start)}`;
}

/** `Ends 6:30 PM (in 1:12:40)` */
export function formatEndsIn(endsAt: string, now: number): string {
  const end = Date.parse(endsAt);
  return `Ends ${endsTimeFormatter.format(end)} (in ${formatCountdown(end - now)})`;
}

/** `Ended 2 days ago`, `Ended 3 hours ago`. */
export function formatEndedAgo(endsAt: string, now: number): string {
  const elapsed = now - Date.parse(endsAt);
  if (elapsed < HOUR) {
    return `Ended ${endedRelativeFormatter.format(-Math.round(elapsed / MINUTE), 'minute')}`;
  }
  if (elapsed < DAY) {
    return `Ended ${endedRelativeFormatter.format(-Math.round(elapsed / HOUR), 'hour')}`;
  }
  return `Ended ${endedRelativeFormatter.format(-Math.round(elapsed / DAY), 'day')}`;
}

/** `9 AM`, `14` - hour label in the browser locale. */
export function formatHour(at: number): string {
  return hourFormatter.format(at);
}
