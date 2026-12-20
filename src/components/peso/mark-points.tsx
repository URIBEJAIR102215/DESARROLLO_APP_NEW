"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useObjectUrl } from "@/lib/images/use-object-url";
import type { Point, Segment } from "@/lib/weight/zoometry";

export interface SegmentSpec {
  key: string;
  label: string;
  hint: string;
  color: string;
}

/**
 * Marcar segmentos sobre una foto: se toca el inicio y el fin de cada
 * medida, en orden. Los puntos se pueden arrastrar para corregirlos.
 * Las coordenadas se guardan en píxeles de la foto original.
 */
export function MarkPoints({
  blob,
  specs,
  onChange,
}: {
  blob: Blob;
  specs: SegmentSpec[];
  onChange: (segments: Record<string, Segment> | null, imageWidth: number) => void;
}) {
  const url = useObjectUrl(blob)!;
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const total = specs.length * 2;
  const current = Math.floor(points.length / 2);
  const done = points.length >= total;

  useEffect(() => {
    if (!size) return;
    if (points.length < total) return onChange(null, size.w);
    const segs: Record<string, Segment> = {};
    specs.forEach((s, i) => (segs[s.key] = [points[i * 2], points[i * 2 + 1]]));
    onChange(segs, size.w);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange es estable para este uso
  }, [points, size]);

  function toImage(e: React.PointerEvent): Point {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  const r = size ? Math.max(size.w, size.h) * 0.018 : 10;

  function down(e: React.PointerEvent) {
    const p = toImage(e);
    const near = points.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < r * 2.2);
    if (near >= 0) {
      setDrag(near);
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }
    if (!done) setPoints((ps) => [...ps, p]);
  }
  function move(e: React.PointerEvent) {
    if (drag === null) return;
    const p = toImage(e);
    setPoints((ps) => ps.map((q, i) => (i === drag ? p : q)));
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="rounded-2xl border-l-6 bg-white p-3 text-base shadow-tarjeta"
        style={{ borderColor: done ? "#1c4a33" : specs[current].color }}
        aria-live="polite"
      >
        {done ? (
          <p className="font-bold">Listo. Puedes arrastrar un punto para corregirlo.</p>
        ) : (
          <>
            <p className="font-bold">
              {specs[current].label}: toca el {points.length % 2 === 0 ? "primer" : "segundo"} extremo
            </p>
            <p className="text-sm text-tenue">{specs[current].hint}</p>
          </>
        )}
      </div>
      <div className="relative overflow-hidden rounded-2xl border-2 border-white bg-tinta shadow-tarjeta">
        {/* eslint-disable-next-line @next/next/no-img-element -- blob local */}
        <img src={url} alt="Foto para marcar" className="block w-full select-none" draggable={false} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        {size && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="absolute inset-0 size-full touch-none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={() => setDrag(null)}
            role="img"
            aria-label="Zona para marcar puntos"
          >
            {specs.map((s, i) => {
              const a = points[i * 2];
              const b = points[i * 2 + 1];
              return (
                <g key={s.key}>
                  {a && b && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={s.color} strokeWidth={r * 0.45} strokeLinecap="round" />}
                  {[a, b].map((p, j) =>
                    p ? <circle key={j} cx={p.x} cy={p.y} r={r} fill={s.color} stroke="white" strokeWidth={r * 0.3} /> : null,
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {specs.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="size-4 rounded-full" style={{ background: s.color }} aria-hidden />
            {s.label}
          </span>
        ))}
      </div>
      <button
        type="button"
        disabled={points.length === 0}
        onClick={() => setPoints((ps) => ps.slice(0, -1))}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-base font-semibold shadow-tarjeta disabled:opacity-40 active:scale-[0.98]"
      >
        <Undo2 aria-hidden className="size-6" /> Deshacer último punto
      </button>
    </div>
  );
}
