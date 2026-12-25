/**
 * Crisp geometric inverted-triangle emblem inspired by obsidian-and-gold
 * industrial dashboards. Flat vector precision, zero blur or loop animations.
 */
export function VoiceOrb({ state = 'idle', size = 'md' }) {
  const dim = size === 'sm' ? 24 : size === 'lg' ? 52 : 36;
  const stroke =
    state === 'listening'
      ? '#f5c518'
      : state === 'thinking'
        ? '#d4a017'
        : state === 'speaking'
          ? '#52c48a'
          : '#f5c518';

  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-lg border border-[#f5c518]/30 bg-[#121210]"
      style={{ width: dim, height: dim }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(dim * 0.58)}
        height={Math.round(dim * 0.58)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <polygon
          points="2.5,4.5 21.5,4.5 12,20.5"
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <polygon
          points="7.8,7.8 16.2,7.8 12,15"
          stroke={stroke}
          strokeWidth="1.1"
          strokeOpacity="0.55"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
