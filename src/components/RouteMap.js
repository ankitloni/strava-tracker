import React, { useMemo } from 'react';
import T from '../styles/theme';
import { decodePolyline } from '../data/analytics';

/**
 * Zero-dependency dark-mode GPS route renderer using Strava's summary_polyline.
 * Applies cosine latitude projection so routes preserve true geographic shape.
 * Works 100% offline inside the packaged desktop EXE and PWA.
 */
export default function RouteMap({ polyline, height = 220, compact = false }) {
  const geometry = useMemo(() => {
    const pts = decodePolyline(polyline);
    if (pts.length < 2) return null;

    const lats = pts.map((p) => p[0]);
    const lngs = pts.map((p) => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const midLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
    const lngScale = Math.cos(midLatRad);

    const rawW = (maxLng - minLng) * lngScale || 0.0001;
    const rawH = maxLat - minLat || 0.0001;

    const vw = 600;
    const vh = 260;
    const pad = compact ? 16 : 26;
    const scale = Math.min((vw - pad * 2) / rawW, (vh - pad * 2) / rawH);

    const offsetX = (vw - rawW * scale) / 2;
    const offsetY = (vh - rawH * scale) / 2;

    const projected = pts.map(([lat, lng]) => [
      offsetX + (lng - minLng) * lngScale * scale,
      vh - (offsetY + (lat - minLat) * scale),
    ]);

    const pathD = projected
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');

    return {
      vw,
      vh,
      pathD,
      start: projected[0],
      end: projected[projected.length - 1],
      pointCount: pts.length,
    };
  }, [polyline, compact]);

  if (!geometry) {
    return (
      <div
        style={{
          height,
          borderRadius: 12,
          background: '#0c1016',
          border: `1px solid ${T.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: T.muted,
          fontSize: 12,
        }}
      >
        No GPS route recorded (indoor / treadmill / manual activity)
      </div>
    );
  }

  return (
    <div
      style={{
        height,
        borderRadius: 12,
        background: '#0a0e14',
        border: `1px solid ${T.border}`,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <svg
        viewBox={`0 0 ${geometry.vw} ${geometry.vh}`}
        style={{ width: '100%', height: '100%', display: 'block' }}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <pattern id="routeGrid" width="36" height="36" patternUnits="userSpaceOnUse">
            <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="1" />
          </pattern>
          <filter id="routeGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width={geometry.vw} height={geometry.vh} fill="url(#routeGrid)" />

        {/* Soft glow under-stroke */}
        <path
          d={geometry.pathD}
          fill="none"
          stroke={T.brand}
          strokeWidth={compact ? 4 : 5}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.3}
          filter="url(#routeGlow)"
        />
        {/* Crisp main route path */}
        <path
          d={geometry.pathD}
          fill="none"
          stroke={T.brand}
          strokeWidth={compact ? 2.4 : 3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Start marker (emerald) */}
        <circle cx={geometry.start[0]} cy={geometry.start[1]} r={compact ? 4 : 5.5} fill={T.green} stroke="#0a0e14" strokeWidth={2} />
        {/* Finish marker (white) */}
        <circle cx={geometry.end[0]} cy={geometry.end[1]} r={compact ? 4 : 5.5} fill="#f8fafc" stroke={T.red} strokeWidth={2.5} />
      </svg>

      {!compact && (
        <div
          className="mono"
          style={{
            position: 'absolute',
            bottom: 10,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 10,
            color: T.muted,
            pointerEvents: 'none',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: T.green }} /> Start
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#f8fafc', border: `1.5px solid ${T.red}` }} /> Finish
            </span>
          </span>
          <span>{geometry.pointCount} GPS pts</span>
        </div>
      )}
    </div>
  );
}
