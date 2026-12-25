import { useEffect, useRef } from 'react';

/**
 * 60fps hardware-accelerated futuristic obsidian-and-gold Canvas backdrop:
 * - Drifting ambient gold data particles
 * - Glowing energy signal packets traveling along architectural circuit rails
 * - Subtle interactive crosshair tracking pointer on desktop
 * Automatically honors prefers-reduced-motion.
 */
export function FuturisticCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Responsive particle density (lighter on Android phones)
    const isMobile = width < 768;
    const particleCount = isMobile ? 28 : 54;
    const particles = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.6,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.12 - Math.random() * 0.34,
      alpha: 0.16 + Math.random() * 0.52,
    }));

    // Traveling circuit light packets along orthogonal gold rails
    const packetCount = isMobile ? 5 : 10;
    const makePacket = () => {
      const horizontal = Math.random() > 0.45;
      const laneStep = 72;
      if (horizontal) {
        const lanes = Math.max(1, Math.floor(height / laneStep));
        return {
          horizontal: true,
          x: -80 - Math.random() * 240,
          y: Math.floor(Math.random() * lanes) * laneStep + 36,
          len: 55 + Math.random() * 90,
          speed: 1.4 + Math.random() * 2.2,
          alpha: 0.25 + Math.random() * 0.45,
        };
      }
      const cols = Math.max(1, Math.floor(width / laneStep));
      return {
        horizontal: false,
        x: Math.floor(Math.random() * cols) * laneStep + 36,
        y: height + Math.random() * 200,
        len: 48 + Math.random() * 80,
        speed: -(1.2 + Math.random() * 1.9),
        alpha: 0.22 + Math.random() * 0.4,
      };
    };
    const packets = Array.from({ length: packetCount }, makePacket);

    const pointer = { x: -999, y: -999, active: false };
    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = e.pointerType === 'mouse';
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let frameTime = 0;
    const render = (ts) => {
      rafId = requestAnimationFrame(render);
      // Throttle gently if tab busy
      if (ts - frameTime < 14) return;
      frameTime = ts;

      ctx.clearRect(0, 0, width, height);

      // Draw traveling golden signal packets
      for (let i = 0; i < packets.length; i += 1) {
        const p = packets[i];
        if (p.horizontal) {
          p.x += p.speed;
          const grad = ctx.createLinearGradient(p.x - p.len, p.y, p.x, p.y);
          grad.addColorStop(0, 'rgba(245, 197, 24, 0)');
          grad.addColorStop(1, `rgba(245, 197, 24, ${p.alpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(p.x - p.len, p.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 224, 102, ${Math.min(1, p.alpha + 0.25)})`;
          ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
          if (p.x - p.len > width + 60) packets[i] = makePacket();
        } else {
          p.y += p.speed;
          const grad = ctx.createLinearGradient(p.x, p.y + p.len, p.x, p.y);
          grad.addColorStop(0, 'rgba(245, 197, 24, 0)');
          grad.addColorStop(1, `rgba(245, 197, 24, ${p.alpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y + p.len);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 224, 102, ${Math.min(1, p.alpha + 0.22)})`;
          ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
          if (p.y + p.len < -60) packets[i] = makePacket();
        }
      }

      // Draw drifting gold orbital particles + subtle proximity links
      for (let i = 0; i < particles.length; i += 1) {
        const pt = particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        if (pt.y < -8) {
          pt.y = height + 8;
          pt.x = Math.random() * width;
        }
        if (pt.x < -8) pt.x = width + 8;
        if (pt.x > width + 8) pt.x = -8;

        ctx.fillStyle = `rgba(245, 197, 24, ${pt.alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();

        if (pointer.active) {
          const dx = pointer.x - pt.x;
          const dy = pointer.y - pt.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            ctx.strokeStyle = `rgba(245, 197, 24, ${(1 - dist / 130) * 0.22})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Subtle mouse tracking crosshair reticle (desktop)
      if (pointer.active && pointer.x > 0 && pointer.y > 0) {
        ctx.strokeStyle = 'rgba(245, 197, 24, 0.24)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pointer.x - 24, pointer.y);
        ctx.lineTo(pointer.x - 12, pointer.y);
        ctx.moveTo(pointer.x + 12, pointer.y);
        ctx.lineTo(pointer.x + 24, pointer.y);
        ctx.moveTo(pointer.x, pointer.y - 24);
        ctx.lineTo(pointer.x, pointer.y - 12);
        ctx.moveTo(pointer.x, pointer.y + 12);
        ctx.lineTo(pointer.x, pointer.y + 24);
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    />
  );
}
