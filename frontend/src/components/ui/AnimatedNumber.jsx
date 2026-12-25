import { useEffect, useState } from 'react';

/**
 * Smoothly counts from 0 up to the target integer using an ease-out cubic curve.
 */
export function AnimatedNumber({ value = 0, duration = 650, className = '' }) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(target * eased));
      if (t < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return <span className={className}>{display}</span>;
}
