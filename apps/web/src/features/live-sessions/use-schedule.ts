import { type LiveSessionDto, LiveSessionStatus } from '@edtech/shared';
import { useMemo } from 'react';

import { useClockStore, useRetainClock } from './clock-store';
import { buildSchedule, type Schedule } from './schedule';

function collectTransitions(sessions: readonly LiveSessionDto[]): number[] {
  const boundaries: number[] = [];
  for (const session of sessions) {
    if (session.status === LiveSessionStatus.Cancelled) continue;
    boundaries.push(Date.parse(session.startsAt), Date.parse(session.endsAt));
  }
  return boundaries.sort((a, b) => a - b);
}

function countPassedTransitions(transitions: readonly number[], now: number): number {
  let lo = 0;
  let hi = transitions.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((transitions[mid] ?? 0) <= now) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Sessions with their phase, re-computing only when `sessions` changes or a session crosses its
 * `startsAt` / `endsAt` boundary instead of on every 1-second clock tick.
 */
export function useSchedule(sessions: readonly LiveSessionDto[]): Schedule {
  useRetainClock();
  const transitions = useMemo(() => collectTransitions(sessions), [sessions]);
  const transitionEpoch = useClockStore((s) => countPassedTransitions(transitions, s.now));
  return useMemo(() => {
    void transitionEpoch;
    return buildSchedule(sessions, useClockStore.getState().now);
  }, [sessions, transitionEpoch]);
}
