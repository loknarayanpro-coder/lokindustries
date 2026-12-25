import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { GoldTriangleHero } from '../../pages/AuthPage';

/**
 * Interactive 3D Gyroscope centerpiece framing the studio-rendered gold hollow
 * triangle emblem with counter-rotating telemetry rings and pointer-driven tilt.
 */
export function GoldGyroCenter({ className = '' }) {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 140, damping: 18 });
  const sy = useSpring(my, { stiffness: 140, damping: 18 });

  const rotateY = useTransform(sx, [-0.5, 0.5], [-16, 16]);
  const rotateX = useTransform(sy, [-0.5, 0.5], [14, -14]);

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleLeave = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <div
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative flex items-center justify-center ${className}`}
      style={{ perspective: 900 }}
    >
      {/* Breathing ambient amber core halo */}
      <div
        className="gold-aura-pulse pointer-events-none absolute inset-[8%] rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(245,197,24,0.48), transparent 68%)' }}
        aria-hidden="true"
      />

      {/* Outer clockwise dashed precision telemetry ring */}
      <motion.svg
        viewBox="0 0 280 280"
        animate={{ rotate: 360 }}
        transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <circle
          cx="140"
          cy="140"
          r="130"
          fill="none"
          stroke="#f5c518"
          strokeOpacity="0.24"
          strokeWidth="1"
          strokeDasharray="6 10"
        />
        <circle
          cx="140"
          cy="140"
          r="122"
          fill="none"
          stroke="#f5c518"
          strokeOpacity="0.6"
          strokeWidth="2"
          strokeDasharray="48 340"
          strokeLinecap="round"
        />
      </motion.svg>

      {/* Inner counter-clockwise orbital ring */}
      <motion.svg
        viewBox="0 0 280 280"
        animate={{ rotate: -360 }}
        transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
        className="pointer-events-none absolute inset-[7%] h-[86%] w-[86%]"
        aria-hidden="true"
      >
        <circle
          cx="140"
          cy="140"
          r="124"
          fill="none"
          stroke="#ffd43b"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeDasharray="3 14"
        />
        <circle
          cx="140"
          cy="140"
          r="124"
          fill="none"
          stroke="#ffd43b"
          strokeOpacity="0.7"
          strokeWidth="2"
          strokeDasharray="32 350"
          strokeDashoffset="120"
        />
      </motion.svg>

      {/* 3D tilting studio-rendered triangle emblem — circumcircle mathematically matched to telemetry rings */}
      <motion.div
        style={{ rotateX, rotateY }}
        whileTap={{ scale: 0.94 }}
        className="relative h-[86%] w-[86%]"
      >
        <GoldTriangleHero className="h-full w-full" />
      </motion.div>
    </div>
  );
}
