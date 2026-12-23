import { type LiveSessionDto, LiveSessionStatus } from '@edtech/shared';
import { describe, expect, it } from 'vitest';

import {
  buildSchedule,
  formatCountdown,
  formatEndedAgo,
  formatEndsIn,
  formatHour,
  formatStartsIn,
  phaseAt,
} from './schedule';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const BASE_NOW = Date.parse('2026-11-10T12:00:00.000Z');

function makeSession(overrides: Partial<LiveSessionDto> = {}): LiveSessionDto {
  return {
    id: 'session-1',
    courseId: 'course-1',
    title: 'Code review clinic',
    startsAt: new Date(BASE_NOW + HOUR).toISOString(),
    endsAt: new Date(BASE_NOW + 2 * HOUR).toISOString(),
    status: LiveSessionStatus.Scheduled,
    attended: false,
    attendeeCount: 0,
    ...overrides,
  };
}

describe('phaseAt', () => {
  it('returns cancelled regardless of time window when status is Cancelled', () => {
    const past = makeSession({
      startsAt: new Date(BASE_NOW - 2 * HOUR).toISOString(),
      endsAt: new Date(BASE_NOW - HOUR).toISOString(),
      status: LiveSessionStatus.Cancelled,
    });
    const ongoing = makeSession({
      startsAt: new Date(BASE_NOW - 30 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 30 * MINUTE).toISOString(),
      status: LiveSessionStatus.Cancelled,
    });
    const future = makeSession({
      startsAt: new Date(BASE_NOW + HOUR).toISOString(),
      endsAt: new Date(BASE_NOW + 2 * HOUR).toISOString(),
      status: LiveSessionStatus.Cancelled,
    });

    expect(phaseAt(past, BASE_NOW)).toBe('cancelled');
    expect(phaseAt(ongoing, BASE_NOW)).toBe('cancelled');
    expect(phaseAt(future, BASE_NOW)).toBe('cancelled');
  });

  it('derives upcoming, live, and ended from clock boundaries regardless of stored status', () => {
    const start = BASE_NOW + 10 * MINUTE;
    const end = BASE_NOW + 70 * MINUTE;
    const session = makeSession({
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      status: LiveSessionStatus.Scheduled,
    });

    expect(phaseAt(session, start - 1)).toBe('upcoming');
    expect(phaseAt(session, start)).toBe('live');
    expect(phaseAt(session, end - 1)).toBe('live');
    expect(phaseAt(session, end)).toBe('ended');
  });
});

describe('buildSchedule', () => {
  it('computes phases, remainingMs, liveCount, and earliest upcoming next session', () => {
    const ended = makeSession({
      id: 'ended',
      startsAt: new Date(BASE_NOW - 3 * HOUR).toISOString(),
      endsAt: new Date(BASE_NOW - HOUR).toISOString(),
      status: LiveSessionStatus.Completed,
    });
    const liveOne = makeSession({
      id: 'live-1',
      startsAt: new Date(BASE_NOW - 15 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 45 * MINUTE).toISOString(),
      status: LiveSessionStatus.Scheduled,
    });
    const liveTwo = makeSession({
      id: 'live-2',
      startsAt: new Date(BASE_NOW - 30 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 30 * MINUTE).toISOString(),
      status: LiveSessionStatus.Live,
    });
    const laterUpcoming = makeSession({
      id: 'upcoming-later',
      startsAt: new Date(BASE_NOW + 3 * HOUR).toISOString(),
      endsAt: new Date(BASE_NOW + 4 * HOUR).toISOString(),
    });
    const soonestUpcoming = makeSession({
      id: 'upcoming-soonest',
      startsAt: new Date(BASE_NOW + 20 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 80 * MINUTE).toISOString(),
    });
    const cancelled = makeSession({
      id: 'cancelled',
      startsAt: new Date(BASE_NOW + 5 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 65 * MINUTE).toISOString(),
      status: LiveSessionStatus.Cancelled,
    });

    const schedule = buildSchedule(
      [ended, liveOne, laterUpcoming, cancelled, soonestUpcoming, liveTwo],
      BASE_NOW,
    );

    expect(schedule.liveCount).toBe(2);
    expect(schedule.next?.session.id).toBe('upcoming-soonest');
    expect(schedule.items.map((item) => [item.session.id, item.phase, item.remainingMs])).toEqual([
      ['ended', 'ended', 0],
      ['live-1', 'live', 45 * MINUTE],
      ['upcoming-later', 'upcoming', 3 * HOUR],
      ['cancelled', 'cancelled', 0],
      ['upcoming-soonest', 'upcoming', 20 * MINUTE],
      ['live-2', 'live', 30 * MINUTE],
    ]);
  });

  it('returns next as undefined when there are no upcoming sessions', () => {
    const live = makeSession({
      id: 'live',
      startsAt: new Date(BASE_NOW - 10 * MINUTE).toISOString(),
      endsAt: new Date(BASE_NOW + 50 * MINUTE).toISOString(),
    });
    const schedule = buildSchedule([live], BASE_NOW);

    expect(schedule.liveCount).toBe(1);
    expect(schedule.next).toBeUndefined();
  });
});

describe('formatCountdown', () => {
  it('formats durations under an hour as MM:SS', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5000)).toBe('00:00');
    expect(formatCountdown(999)).toBe('00:00');
    expect(formatCountdown(59 * SECOND)).toBe('00:59');
    expect(formatCountdown(12 * MINUTE + 4 * SECOND)).toBe('12:04');
    expect(formatCountdown(59 * MINUTE + 59 * SECOND)).toBe('59:59');
  });

  it('formats durations of an hour or more as H:MM:SS', () => {
    expect(formatCountdown(HOUR)).toBe('1:00:00');
    expect(formatCountdown(2 * HOUR + 5 * MINUTE + 9 * SECOND)).toBe('2:05:09');
    expect(formatCountdown(23 * HOUR + 59 * MINUTE + 59 * SECOND)).toBe('23:59:59');
  });
});

describe('formatStartsIn', () => {
  it('uses a live countdown when starting within 24 hours', () => {
    const startsAt = new Date(BASE_NOW + 2 * HOUR + 5 * MINUTE + 9 * SECOND).toISOString();
    expect(formatStartsIn(startsAt, BASE_NOW)).toBe('Starts in 2:05:09');
  });

  it('formats weekday and time when starting between 1 and 7 days from now', () => {
    const startMs = BASE_NOW + 3 * DAY + 4 * HOUR;
    const expected = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(startMs);

    expect(formatStartsIn(new Date(startMs).toISOString(), BASE_NOW)).toBe(`Starts ${expected}`);
  });

  it('includes day and month when starting 7 or more days from now', () => {
    const startMs = BASE_NOW + 7 * DAY;
    const expected = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(startMs);

    expect(formatStartsIn(new Date(startMs).toISOString(), BASE_NOW)).toBe(`Starts ${expected}`);
  });
});

describe('formatEndsIn', () => {
  it('formats end time and remaining countdown', () => {
    const endMs = BASE_NOW + HOUR + 12 * MINUTE + 40 * SECOND;
    const expectedTime = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(endMs);

    expect(formatEndsIn(new Date(endMs).toISOString(), BASE_NOW)).toBe(
      `Ends ${expectedTime} (in 1:12:40)`,
    );
  });
});

describe('formatEndedAgo', () => {
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  it('formats elapsed time in minutes under an hour', () => {
    const endsAt = new Date(BASE_NOW - 15 * MINUTE).toISOString();
    expect(formatEndedAgo(endsAt, BASE_NOW)).toBe(`Ended ${relative.format(-15, 'minute')}`);
  });

  it('formats elapsed time in hours between 1 hour and 24 hours', () => {
    const endsAt = new Date(BASE_NOW - 3 * HOUR).toISOString();
    expect(formatEndedAgo(endsAt, BASE_NOW)).toBe(`Ended ${relative.format(-3, 'hour')}`);
  });

  it('formats elapsed time in days from 24 hours onward', () => {
    const endsAt = new Date(BASE_NOW - 2 * DAY).toISOString();
    expect(formatEndedAgo(endsAt, BASE_NOW)).toBe(`Ended ${relative.format(-2, 'day')}`);
  });
});

describe('formatHour', () => {
  it('formats an hour timestamp in the browser locale', () => {
    const timestamp = Date.parse('2026-11-10T14:00:00.000Z');
    const expected = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(timestamp);

    expect(formatHour(timestamp)).toBe(expected);
  });
});
