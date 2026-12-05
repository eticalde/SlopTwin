import { useSyncExternalStore } from "react";
import { DAY_S } from "./stream";

export interface ClockState {
  t: number;
  playing: boolean;
  rate: number;
}

type Listener = () => void;

const listeners = new Set<Listener>();
let state: ClockState = { t: 7.5 * 3600, playing: false, rate: 60 };
let lastFrame = 0;
let frame = 0;

function emit() {
  for (const listener of listeners) listener();
}

function tick(now: number) {
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.5) : 0;
  lastFrame = now;
  state = { ...state, t: (state.t + dt * state.rate) % DAY_S };
  emit();
  frame = requestAnimationFrame(tick);
}

export const clock = {
  get: () => state,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setTime(t: number) {
    state = { ...state, t: ((t % DAY_S) + DAY_S) % DAY_S };
    emit();
  },
  setRate(rate: number) {
    state = { ...state, rate };
    emit();
  },
  play() {
    if (state.playing) return;
    state = { ...state, playing: true };
    lastFrame = 0;
    frame = requestAnimationFrame(tick);
    emit();
  },
  pause() {
    if (!state.playing) return;
    cancelAnimationFrame(frame);
    state = { ...state, playing: false };
    emit();
  },
  toggle() {
    if (state.playing) clock.pause();
    else clock.play();
  },
};

export function useClock(): ClockState {
  return useSyncExternalStore(clock.subscribe, clock.get);
}

export function useClockBin(binS: number): number {
  return useSyncExternalStore(clock.subscribe, () => Math.floor(clock.get().t / binS));
}

export function useClockPlaying(): boolean {
  return useSyncExternalStore(clock.subscribe, () => clock.get().playing);
}

export function formatClock(t: number, seconds = false): string {
  const total = Math.floor(t);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor(total / 60) % 60;
  const hm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return seconds ? `${hm}:${String(total % 60).padStart(2, "0")}` : hm;
}
