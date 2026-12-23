import { type LiveSessionDto, LiveSessionStatus } from '@edtech/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useClockStore } from './clock-store';
import { useSchedule } from './use-schedule';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

function makeSession(overrides: Partial<LiveSessionDto> = {}): LiveSessionDto {
  return {
    id: 's-1',
    courseId: 'c-1',
    title: 'Session',
    startsAt: new Date(Date.now() + 10 * SECOND).toISOString(),
    endsAt: new Date(Date.now() + 20 * SECOND).toISOString(),
    status: LiveSessionStatus.Scheduled,
    attended: false,
    attendeeCount: 0,
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useSchedule', () => {
  it('computes initial phases and updates liveCount and next across startsAt and endsAt boundaries', () => {
    vi.useFakeTimers();
    const t0 = Date.parse('2026-11-10T12:00:00.000Z');
    vi.setSystemTime(t0);

    const sessions: LiveSessionDto[] = [
      makeSession({
        id: 'first',
        startsAt: new Date(t0 + 5 * SECOND).toISOString(),
        endsAt: new Date(t0 + 12 * SECOND).toISOString(),
      }),
      makeSession({
        id: 'second',
        startsAt: new Date(t0 + 20 * SECOND).toISOString(),
        endsAt: new Date(t0 + 5 * MINUTE).toISOString(),
      }),
      makeSession({
        id: 'cancelled',
        startsAt: new Date(t0 + 2 * SECOND).toISOString(),
        endsAt: new Date(t0 + 30 * SECOND).toISOString(),
        status: LiveSessionStatus.Cancelled,
      }),
    ];

    const { result } = renderHook(() => useSchedule(sessions));
    const initialSchedule = result.current;

    expect(result.current.liveCount).toBe(0);
    expect(result.current.next?.session.id).toBe('first');
    expect(result.current.items.map((item) => item.phase)).toEqual([
      'upcoming',
      'upcoming',
      'cancelled',
    ]);

    // Before the first start boundary (+4 s): reference stays identical (no re-render).
    act(() => {
      vi.advanceTimersByTime(4 * SECOND);
    });
    expect(result.current).toBe(initialSchedule);
    expect(result.current.liveCount).toBe(0);
    expect(result.current.next?.session.id).toBe('first');

    // Crosses first.startsAt (+1 s = +5 s): first becomes live, next becomes second.
    act(() => {
      vi.advanceTimersByTime(1 * SECOND);
    });
    expect(result.current.liveCount).toBe(1);
    expect(result.current.next?.session.id).toBe('second');
    expect(result.current.items.map((item) => item.phase)).toEqual([
      'live',
      'upcoming',
      'cancelled',
    ]);

    // Crosses first.endsAt (+7 s = +12 s): first ends, liveCount returns to 0.
    act(() => {
      vi.advanceTimersByTime(7 * SECOND);
    });
    expect(result.current.liveCount).toBe(0);
    expect(result.current.next?.session.id).toBe('second');
    expect(result.current.items.map((item) => item.phase)).toEqual([
      'ended',
      'upcoming',
      'cancelled',
    ]);

    // Crosses second.startsAt (+8 s = +20 s): second becomes live, no upcoming sessions remain.
    act(() => {
      vi.advanceTimersByTime(8 * SECOND);
    });
    expect(result.current.liveCount).toBe(1);
    expect(result.current.next).toBeUndefined();
    expect(result.current.items.map((item) => item.phase)).toEqual(['ended', 'live', 'cancelled']);
  });

  it('stops the shared clock interval when the last subscriber unmounts', () => {
    vi.useFakeTimers();
    const t0 = Date.parse('2026-11-10T12:00:00.000Z');
    vi.setSystemTime(t0);

    const sessions = [makeSession()];
    const { unmount } = renderHook(() => useSchedule(sessions));

    act(() => {
      vi.advanceTimersByTime(2 * SECOND);
    });
    expect(useClockStore.getState().now).toBe(t0 + 2 * SECOND);

    unmount();

    act(() => {
      vi.advanceTimersByTime(5 * SECOND);
    });
    expect(useClockStore.getState().now).toBe(t0 + 2 * SECOND);
  });
});
