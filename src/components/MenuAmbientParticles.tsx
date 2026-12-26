import type { CSSProperties } from 'react';

interface HeartSpec {
  id: string;
  left: string;
  size: number;
  duration: string;
  delay: string;
  swayX: string;
  opacity: number;
  color: string;
}

interface StarSpec {
  id: string;
  left: string;
  size: number;
  duration: string;
  twinkleDuration: string;
  delay: string;
  driftX: string;
  opacity: number;
  color: string;
  sparkle: boolean;
}

const HEARTS: HeartSpec[] = [
  {
    id: 'h1',
    left: '6%',
    size: 12,
    duration: '15s',
    delay: '-2s',
    swayX: '18px',
    opacity: 0.55,
    color: '#ff9ebb',
  },
  {
    id: 'h2',
    left: '13%',
    size: 16,
    duration: '18s',
    delay: '-9s',
    swayX: '-22px',
    opacity: 0.45,
    color: '#ffc2d1',
  },
  {
    id: 'h3',
    left: '21%',
    size: 11,
    duration: '13s',
    delay: '-5s',
    swayX: '14px',
    opacity: 0.6,
    color: '#ff8fab',
  },
  {
    id: 'h4',
    left: '28%',
    size: 18,
    duration: '20s',
    delay: '-14s',
    swayX: '-16px',
    opacity: 0.4,
    color: '#ffd6e0',
  },
  {
    id: 'h5',
    left: '36%',
    size: 13,
    duration: '16s',
    delay: '-7s',
    swayX: '20px',
    opacity: 0.5,
    color: '#f9bec7',
  },
  {
    id: 'h6',
    left: '44%',
    size: 15,
    duration: '19s',
    delay: '-11s',
    swayX: '-24px',
    opacity: 0.42,
    color: '#ffb3c6',
  },
  {
    id: 'h7',
    left: '52%',
    size: 11,
    duration: '14s',
    delay: '-3s',
    swayX: '16px',
    opacity: 0.58,
    color: '#ffccd5',
  },
  {
    id: 'h8',
    left: '60%',
    size: 17,
    duration: '21s',
    delay: '-16s',
    swayX: '-18px',
    opacity: 0.46,
    color: '#ff9ebb',
  },
  {
    id: 'h9',
    left: '68%',
    size: 12,
    duration: '15s',
    delay: '-8s',
    swayX: '22px',
    opacity: 0.52,
    color: '#ffd6e0',
  },
  {
    id: 'h10',
    left: '75%',
    size: 15,
    duration: '17s',
    delay: '-12s',
    swayX: '-15px',
    opacity: 0.48,
    color: '#ff8fab',
  },
  {
    id: 'h11',
    left: '83%',
    size: 13,
    duration: '14s',
    delay: '-4s',
    swayX: '19px',
    opacity: 0.56,
    color: '#ffc2d1',
  },
  {
    id: 'h12',
    left: '91%',
    size: 16,
    duration: '18s',
    delay: '-10s',
    swayX: '-20px',
    opacity: 0.45,
    color: '#f9c5bd',
  },
  {
    id: 'h13',
    left: '18%',
    size: 14,
    duration: '22s',
    delay: '-17s',
    swayX: '25px',
    opacity: 0.38,
    color: '#ffe0e9',
  },
  {
    id: 'h14',
    left: '48%',
    size: 12,
    duration: '16s',
    delay: '-13s',
    swayX: '-14px',
    opacity: 0.5,
    color: '#ffb3c6',
  },
  {
    id: 'h15',
    left: '79%',
    size: 11,
    duration: '13s',
    delay: '-6s',
    swayX: '15px',
    opacity: 0.62,
    color: '#ffd1dc',
  },
  {
    id: 'h16',
    left: '95%',
    size: 14,
    duration: '19s',
    delay: '-15s',
    swayX: '-18px',
    opacity: 0.44,
    color: '#ff9ebb',
  },
];

const STARS: StarSpec[] = [
  {
    id: 's1',
    left: '4%',
    size: 10,
    duration: '19s',
    twinkleDuration: '2.8s',
    delay: '-3s',
    driftX: '22px',
    opacity: 0.75,
    color: '#fff5e4',
    sparkle: true,
  },
  {
    id: 's2',
    left: '9%',
    size: 4,
    duration: '16s',
    twinkleDuration: '2.2s',
    delay: '-8s',
    driftX: '-18px',
    opacity: 0.65,
    color: '#fde2c4',
    sparkle: false,
  },
  {
    id: 's3',
    left: '15%',
    size: 8,
    duration: '22s',
    twinkleDuration: '3.4s',
    delay: '-12s',
    driftX: '15px',
    opacity: 0.7,
    color: '#ffe5ec',
    sparkle: true,
  },
  {
    id: 's4',
    left: '20%',
    size: 3,
    duration: '14s',
    twinkleDuration: '2.5s',
    delay: '-5s',
    driftX: '26px',
    opacity: 0.6,
    color: '#fff8ee',
    sparkle: false,
  },
  {
    id: 's5',
    left: '25%',
    size: 11,
    duration: '24s',
    twinkleDuration: '3.1s',
    delay: '-17s',
    driftX: '-20px',
    opacity: 0.8,
    color: '#ffe8cc',
    sparkle: true,
  },
  {
    id: 's6',
    left: '31%',
    size: 4,
    duration: '17s',
    twinkleDuration: '2.9s',
    delay: '-9s',
    driftX: '18px',
    opacity: 0.68,
    color: '#ffd6e0',
    sparkle: false,
  },
  {
    id: 's7',
    left: '38%',
    size: 9,
    duration: '20s',
    twinkleDuration: '3.6s',
    delay: '-14s',
    driftX: '-24px',
    opacity: 0.72,
    color: '#fff3e0',
    sparkle: true,
  },
  {
    id: 's8',
    left: '42%',
    size: 3,
    duration: '15s',
    twinkleDuration: '2.4s',
    delay: '-2s',
    driftX: '14px',
    opacity: 0.6,
    color: '#ffe0e9',
    sparkle: false,
  },
  {
    id: 's9',
    left: '47%',
    size: 10,
    duration: '21s',
    twinkleDuration: '3.0s',
    delay: '-11s',
    driftX: '20px',
    opacity: 0.78,
    color: '#fde2c4',
    sparkle: true,
  },
  {
    id: 's10',
    left: '54%',
    size: 4,
    duration: '18s',
    twinkleDuration: '2.7s',
    delay: '-6s',
    driftX: '-16px',
    opacity: 0.65,
    color: '#fff8ee',
    sparkle: false,
  },
  {
    id: 's11',
    left: '58%',
    size: 8,
    duration: '23s',
    twinkleDuration: '3.3s',
    delay: '-18s',
    driftX: '25px',
    opacity: 0.74,
    color: '#ffd6e0',
    sparkle: true,
  },
  {
    id: 's12',
    left: '64%',
    size: 3,
    duration: '16s',
    twinkleDuration: '2.1s',
    delay: '-4s',
    driftX: '-22px',
    opacity: 0.62,
    color: '#fff5e4',
    sparkle: false,
  },
  {
    id: 's13',
    left: '70%',
    size: 11,
    duration: '25s',
    twinkleDuration: '3.5s',
    delay: '-15s',
    driftX: '19px',
    opacity: 0.8,
    color: '#ffe8cc',
    sparkle: true,
  },
  {
    id: 's14',
    left: '74%',
    size: 4,
    duration: '17s',
    twinkleDuration: '2.6s',
    delay: '-10s',
    driftX: '-14px',
    opacity: 0.66,
    color: '#ffe5ec',
    sparkle: false,
  },
  {
    id: 's15',
    left: '80%',
    size: 9,
    duration: '20s',
    twinkleDuration: '3.2s',
    delay: '-7s',
    driftX: '21px',
    opacity: 0.76,
    color: '#fff3e0',
    sparkle: true,
  },
  {
    id: 's16',
    left: '86%',
    size: 3,
    duration: '14s',
    twinkleDuration: '2.3s',
    delay: '-1s',
    driftX: '-19px',
    opacity: 0.64,
    color: '#fde2c4',
    sparkle: false,
  },
  {
    id: 's17',
    left: '90%',
    size: 10,
    duration: '22s',
    twinkleDuration: '3.7s',
    delay: '-13s',
    driftX: '16px',
    opacity: 0.75,
    color: '#fff8ee',
    sparkle: true,
  },
  {
    id: 's18',
    left: '94%',
    size: 4,
    duration: '18s',
    twinkleDuration: '2.8s',
    delay: '-16s',
    driftX: '-25px',
    opacity: 0.68,
    color: '#ffd6e0',
    sparkle: false,
  },
  {
    id: 's19',
    left: '11%',
    size: 7,
    duration: '21s',
    twinkleDuration: '3.1s',
    delay: '-19s',
    driftX: '12px',
    opacity: 0.65,
    color: '#fff5e4',
    sparkle: true,
  },
  {
    id: 's20',
    left: '66%',
    size: 7,
    duration: '19s',
    twinkleDuration: '2.9s',
    delay: '-12s',
    driftX: '-15px',
    opacity: 0.7,
    color: '#ffe8cc',
    sparkle: true,
  },
];

export function MenuAmbientParticles() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Moving twinkling stars */}
      {STARS.map((star) => {
        const style = {
          left: star.left,
          '--float-duration': star.duration,
          '--drift-x': star.driftX,
          '--particle-opacity': star.opacity,
          animationDelay: star.delay,
        } as CSSProperties;

        const innerStyle = {
          '--twinkle-duration': star.twinkleDuration,
          animationDelay: star.delay,
        } as CSSProperties;

        return (
          <span key={star.id} className="menu-star-particle" style={style}>
            <span className="menu-star-inner" style={innerStyle}>
              {star.sparkle ? (
                <svg
                  width={star.size}
                  height={star.size}
                  viewBox="0 0 24 24"
                  fill={star.color}
                  style={{ filter: `drop-shadow(0 0 6px ${star.color})` }}
                >
                  <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
                </svg>
              ) : (
                <span
                  className="block rounded-full"
                  style={{
                    width: `${star.size}px`,
                    height: `${star.size}px`,
                    backgroundColor: star.color,
                    boxShadow: `0 0 8px ${star.color}`,
                  }}
                />
              )}
            </span>
          </span>
        );
      })}

      {/* Floating little hearts */}
      {HEARTS.map((heart) => {
        const style = {
          left: heart.left,
          '--float-duration': heart.duration,
          '--sway-x': heart.swayX,
          '--particle-opacity': heart.opacity,
          animationDelay: heart.delay,
        } as CSSProperties;

        return (
          <span key={heart.id} className="menu-heart-particle" style={style}>
            <svg
              width={heart.size}
              height={heart.size}
              viewBox="0 0 24 24"
              fill={heart.color}
              style={{ filter: `drop-shadow(0 0 6px ${heart.color}88)` }}
            >
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
          </span>
        );
      })}
    </div>
  );
}
