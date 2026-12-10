import { DestroyRef, Signal, inject, signal } from '@angular/core';

/**
 * Eases a number from 0 to `target` once `ready` turns true.
 * Respects reduced motion by jumping straight to the value.
 */
export function countUp(target: () => number, ready: () => boolean, duration = 900): Signal<number> {
  const value = signal(0);
  const destroyRef = inject(DestroyRef);
  let frame = 0;
  let started = false;

  const run = () => {
    if (started) return;
    started = true;
    const end = target();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      value.set(end);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      value.set(Math.round(end * eased));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const poll = setInterval(() => {
    if (ready()) {
      clearInterval(poll);
      run();
    }
  }, 60);

  destroyRef.onDestroy(() => {
    clearInterval(poll);
    cancelAnimationFrame(frame);
  });
  return value.asReadonly();
}
