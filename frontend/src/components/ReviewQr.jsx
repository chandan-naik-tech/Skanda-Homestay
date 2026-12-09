import { useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { LuStar, LuX } from 'react-icons/lu';
import { Link, useRouter } from '../lib/router.jsx';

const LIVE_ORIGIN = 'https://homestay-in-kumta.vercel.app';

export function getReviewUrl() {
  if (typeof window === 'undefined') return `${LIVE_ORIGIN}/#reviews`;
  const { origin, hostname } = window.location;
  if (!origin || hostname === '127.0.0.1' || hostname === 'localhost') {
    return `${LIVE_ORIGIN}/#reviews`;
  }
  return `${origin}/#reviews`;
}

/** Pure SVG QR code matrix rendered directly in React without external image requests. */
export function QrSvg({ value, size = 64, label = 'QR code to leave a review' }) {
  const { count, cells } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const rects = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (qr.isDark(r, c)) rects.push([c, r]);
      }
    }
    return { count: n, cells: rects };
  }, [value]);

  const pad = 2;
  const vb = count + pad * 2;
  return (
    <svg
      className="qr-svg"
      width={size}
      height={size}
      viewBox={`0 0 ${vb} ${vb}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={vb} height={vb} fill="#ffffff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + pad} y={y + pad} width="1" height="1" fill="#12304a" />
      ))}
    </svg>
  );
}

/** Compact QR card placed in the Footer (every page) and Review section. */
export function ReviewQrBox({ size = 64, title = 'Scan to review', compact = false }) {
  const url = useMemo(() => getReviewUrl(), []);
  return (
    <Link to="/#reviews" className={`qr-box ${compact ? 'qr-box--compact' : ''}`} aria-label="Scan QR code or click to open the review section">
      <QrSvg value={url} size={size} label="QR code linking to Skanda Homestay customer reviews" />
      <span className="qr-box__text">
        <strong><LuStar aria-hidden="true" /> {title}</strong>
        <small>Rate 1–5 stars</small>
      </span>
    </Link>
  );
}

/** Small floating corner QR badge visible across public pages. */
export function ReviewQrCorner() {
  const { path } = useRouter();
  const [hidden, setHidden] = useState(false);
  const url = useMemo(() => getReviewUrl(), []);

  if (hidden || path === '/admin') return null;
  return (
    <aside className="qr-corner" aria-label="Customer review QR code">
      <button type="button" className="qr-corner__close" aria-label="Hide review QR code" onClick={() => setHidden(true)}>
        <LuX aria-hidden="true" />
      </button>
      <Link to="/#reviews" className="qr-corner__link" aria-label="Open review section">
        <QrSvg value={url} size={56} label="Scan to leave a review at Skanda Homestay" />
        <span className="qr-corner__cap"><LuStar aria-hidden="true" /> Review Us</span>
      </Link>
    </aside>
  );
}
