interface FishSpec {
  id: number;
  startLeft: string;
  startTop: string;
  size: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  color: string;
  variant: 'round' | 'slim' | 'striped';
  detectLabel: string;
  detectCycleSec: number;
  detectDelaySec: number;
}

const FISH_SCHOOL: FishSpec[] = [
  { id: 1, startLeft: '42%', startTop: '-12%', size: 58, durationSec: 26, delaySec: -4, opacity: 0.14, color: '#38bdf8', variant: 'striped', detectLabel: 'fish 99%', detectCycleSec: 17, detectDelaySec: -3 },
  { id: 2, startLeft: '68%', startTop: '-16%', size: 42, durationSec: 22, delaySec: -11, opacity: 0.11, color: '#22d3ee', variant: 'round', detectLabel: 'round fish 96%', detectCycleSec: 23, detectDelaySec: -14 },
  { id: 3, startLeft: '92%', startTop: '-10%', size: 68, durationSec: 32, delaySec: -19, opacity: 0.1, color: '#34d399', variant: 'slim', detectLabel: 'definitely fish', detectCycleSec: 29, detectDelaySec: -8 },
  { id: 4, startLeft: '112%', startTop: '4%', size: 48, durationSec: 25, delaySec: -7, opacity: 0.13, color: '#7dd3fc', variant: 'round', detectLabel: 'not a rock 84%', detectCycleSec: 21, detectDelaySec: -17 },
  { id: 5, startLeft: '118%', startTop: '24%', size: 62, durationSec: 29, delaySec: -16, opacity: 0.1, color: '#5eead4', variant: 'striped', detectLabel: 'fish 98%', detectCycleSec: 19, detectDelaySec: -5 },
  { id: 6, startLeft: '114%', startTop: '46%', size: 38, durationSec: 21, delaySec: -2, opacity: 0.12, color: '#38bdf8', variant: 'slim', detectLabel: 'smol fish 93%', detectCycleSec: 25, detectDelaySec: -12 },
  { id: 7, startLeft: '24%', startTop: '-14%', size: 46, durationSec: 24, delaySec: -14, opacity: 0.09, color: '#67e8f9', variant: 'round', detectLabel: 'fish? 87%', detectCycleSec: 27, detectDelaySec: -21 },
  { id: 8, startLeft: '80%', startTop: '-20%', size: 52, durationSec: 28, delaySec: -23, opacity: 0.12, color: '#38bdf8', variant: 'striped', detectLabel: 'striped fish 97%', detectCycleSec: 20, detectDelaySec: -9 },
  { id: 9, startLeft: '108%', startTop: '-6%', size: 34, durationSec: 19, delaySec: -9, opacity: 0.11, color: '#34d399', variant: 'round', detectLabel: 'tiny fish 95%', detectCycleSec: 24, detectDelaySec: -18 },
  { id: 10, startLeft: '120%', startTop: '34%', size: 54, durationSec: 27, delaySec: -20, opacity: 0.09, color: '#7dd3fc', variant: 'slim', detectLabel: 'fast fish 91%', detectCycleSec: 22, detectDelaySec: -2 },
  { id: 11, startLeft: '55%', startTop: '-18%', size: 36, durationSec: 20, delaySec: -1, opacity: 0.11, color: '#22d3ee', variant: 'round', detectLabel: 'fish 94%', detectCycleSec: 18, detectDelaySec: -11 },
  { id: 12, startLeft: '102%', startTop: '14%', size: 44, durationSec: 23, delaySec: -12, opacity: 0.13, color: '#5eead4', variant: 'striped', detectLabel: 'suspicious fish 89%', detectCycleSec: 26, detectDelaySec: -6 },
];

function CartoonFishSvg({
  variant,
  color,
  size,
}: {
  variant: FishSpec['variant'];
  color: string;
  size: number;
}) {
  if (variant === 'round') {
    return (
      <svg
        className="ocean-fish__svg"
        width={size}
        height={Math.round(size * 0.65)}
        viewBox="0 0 80 52"
        fill="none"
        aria-hidden="true"
      >
        <path d="M55 26 74 12c2 9 2 19 0 28L55 26Z" fill={color} opacity="0.85" />
        <path d="M34 9c7-6 15-5 19 2-7 1-13 1-19-2Z" fill={color} opacity="0.75" />
        <ellipse cx="33" cy="26" rx="25" ry="17" fill={color} />
        <path d="M36 27c5 3 9 2 11-1-2 6-6 9-11 7v-6Z" fill="#090e14" opacity="0.22" />
        <circle cx="19" cy="22" r="3.4" fill="#090e14" />
        <circle cx="18" cy="21" r="1.2" fill="#ffffff" />
        <path d="M10 30c3 2.5 7 2.5 10 0" stroke="#090e14" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
        <circle cx="5" cy="18" r="2.2" stroke={color} strokeWidth="1.4" opacity="0.65" />
        <circle cx="2" cy="12" r="1.4" stroke={color} strokeWidth="1.2" opacity="0.5" />
      </svg>
    );
  }

  if (variant === 'slim') {
    return (
      <svg
        className="ocean-fish__svg"
        width={size}
        height={Math.round(size * 0.52)}
        viewBox="0 0 88 46"
        fill="none"
        aria-hidden="true"
      >
        <path d="M62 23 84 9l-5 14 5 14-22-14Z" fill={color} opacity="0.85" />
        <path d="M36 10c9-6 18-4 22 3H36Z" fill={color} opacity="0.7" />
        <path
          d="M8 23c8-11 26-14 44-9 8 2 13 6 15 9-2 3-7 7-15 9-18 5-36 2-44-9Z"
          fill={color}
        />
        <circle cx="21" cy="20" r="3" fill="#090e14" />
        <circle cx="20" cy="19" r="1.1" fill="#ffffff" />
        <path d="M29 17c-2 4-2 8 0 12" stroke="#090e14" strokeWidth="1.8" strokeLinecap="round" opacity="0.35" />
        <circle cx="3" cy="17" r="1.8" stroke={color} strokeWidth="1.3" opacity="0.55" />
      </svg>
    );
  }

  return (
    <svg
      className="ocean-fish__svg"
      width={size}
      height={Math.round(size * 0.62)}
      viewBox="0 0 84 52"
      fill="none"
      aria-hidden="true"
    >
      <path d="M58 26 79 11c2 10 2 20 0 30L58 26Z" fill={color} opacity="0.85" />
      <path d="M30 10c9-7 20-6 24 3H30Z" fill={color} opacity="0.72" />
      <path
        d="M10 26c6-13 21-18 38-14 9 2 14 8 16 14-2 6-7 12-16 14-17 4-32-1-38-14Z"
        fill={color}
      />
      <path d="M31 12c-3 9-3 19 0 28" stroke="#090e14" strokeWidth="3.2" opacity="0.24" strokeLinecap="round" />
      <path d="M43 13c-3 8-3 18 0 26" stroke="#090e14" strokeWidth="3.2" opacity="0.24" strokeLinecap="round" />
      <circle cx="21" cy="22" r="3.2" fill="#090e14" />
      <circle cx="20" cy="21" r="1.1" fill="#ffffff" />
      <path d="M12 30c2.5 2 5.5 2 8 0" stroke="#090e14" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
      <circle cx="5" cy="17" r="2" stroke={color} strokeWidth="1.3" opacity="0.6" />
    </svg>
  );
}

export function OceanFishBackground() {
  return (
    <div className="ocean-bg" aria-hidden="true">
      {FISH_SCHOOL.map((fish) => (
        <div
          key={fish.id}
          className="ocean-fish"
          style={{
            left: fish.startLeft,
            top: fish.startTop,
            animationDuration: `${fish.durationSec}s`,
            animationDelay: `${fish.delaySec}s`,
          }}
        >
          <div className="ocean-fish__body" style={{ opacity: fish.opacity }}>
            <CartoonFishSvg variant={fish.variant} color={fish.color} size={fish.size} />
          </div>
          <span
            className="ocean-fish__bbox"
            style={{
              borderColor: fish.color,
              color: fish.color,
              animationDuration: `${fish.detectCycleSec}s`,
              animationDelay: `${fish.detectDelaySec}s`,
            }}
          >
            <span className="ocean-fish__bbox-tag" style={{ backgroundColor: fish.color }}>
              {fish.detectLabel}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
