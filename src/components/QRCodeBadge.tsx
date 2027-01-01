import React from 'react';
import { makeQr, qrSvgPath } from '../lib/qr';

interface QRCodeProps {
  data: string;
  size?: number;
  label?: string;
  accentColor?: string;
  className?: string;
  showScanEffect?: boolean;
}

/** A real, scannable QR code (any phone camera reads it), drawn as crisp SVG. */
export const QRCodeBadge: React.FC<QRCodeProps> = ({
  data,
  size = 72,
  label,
  className = '',
  showScanEffect = false,
}) => {
  const { path, n } = React.useMemo(() => {
    try {
      const m = makeQr(data || ' ');
      return { path: qrSvgPath(m), n: m.length };
    } catch {
      return { path: '', n: 21 };
    }
  }, [data]);
  if (!data) return null;
  const q = 2; // quiet zone in modules; the white padding around adds the rest

  return (
    <div
      className={`relative inline-flex flex-col items-center bg-black/85 backdrop-blur-md p-1.5 rounded-lg border border-black/10 shadow-2xl ${className}`}
      title={data}
    >
      <div className="relative overflow-hidden rounded bg-white p-1">
        <svg
          width={size}
          height={size}
          viewBox={`${-q} ${-q} ${n + q * 2} ${n + q * 2}`}
          shapeRendering="crispEdges"
          className="block"
          role="img"
          aria-label="QR code"
        >
          <rect x={-q} y={-q} width={n + q * 2} height={n + q * 2} fill="#ffffff" />
          <path d={path} fill="#0c0d10" />
        </svg>

        {showScanEffect && (
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#b8895c]/20 to-transparent animate-pulse pointer-events-none" />
        )}
      </div>

      {label && (
        <span className="mt-1 text-[9px] font-mono tracking-wider uppercase text-white/90 font-bold text-center leading-none">
          {label}
        </span>
      )}
    </div>
  );
};
