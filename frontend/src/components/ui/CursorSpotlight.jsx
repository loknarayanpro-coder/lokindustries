import { useEffect } from 'react';

/**
 * Updates global CSS variables (--mx, --my) smoothly on desktop mouse move so
 * `.hud-panel` and `.gold-node` cards cast a live gold spotlight under the cursor.
 */
export function CursorSpotlight() {
  useEffect(() => {
    let rafId = 0;
    let lastX = -999;
    let lastY = -999;

    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          document.documentElement.style.setProperty('--cursor-x', `${lastX}px`);
          document.documentElement.style.setProperty('--cursor-y', `${lastY}px`);
          rafId = 0;
        });
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[5] hidden transition-opacity duration-300 lg:block"
      style={{
        background:
          'radial-gradient(460px circle at var(--cursor-x, -999px) var(--cursor-y, -999px), rgba(245, 197, 24, 0.085), transparent 70%)',
      }}
      aria-hidden="true"
    />
  );
}
