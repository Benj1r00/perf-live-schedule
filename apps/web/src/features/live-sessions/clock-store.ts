import { useEffect } from 'react';
import { create } from 'zustand';

const TICK_MS = 1000;

interface ClockState {
  /** Current time, epoch ms; updated every second while a component uses `useNow`. */
  now: number;
  tick: () => void;
}

export const useClockStore = create<ClockState>()((set) => ({
  now: Date.now(),
  tick: () => set({ now: Date.now() }),
}));

let users = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** One shared interval for all clock users; stops when the last one unmounts. */
function retainClock(): () => void {
  users += 1;
  if (users === 1) {
    useClockStore.getState().tick();
    timer = setInterval(() => useClockStore.getState().tick(), TICK_MS);
  }
  return () => {
    users -= 1;
    if (users === 0) clearInterval(timer);
  };
}

/** Keeps the shared 1-second clock running while the component is mounted. */
export function useRetainClock(): void {
  useEffect(retainClock, []);
}

/** Current time that updates every second. */
export function useNow(): number {
  useRetainClock();
  return useClockStore((s) => s.now);
}
