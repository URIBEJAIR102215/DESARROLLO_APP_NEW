"use client";

import { CartesianGrid, ErrorBar, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { WeightRecord } from "@/lib/db/types";
import { formatWeight } from "@/lib/units/weight";

// Validado para daltonismo (protan/deután/tritán) sobre fondo blanco
const COLOR = { bascula: "#2a6fb5", ia_foto: "#c8781e" } as const;
const LABEL = { bascula: "Báscula", ia_foto: "Estimado (fotos o cinta)" } as const;

const dateFmt = new Intl.DateTimeFormat("es-EC", { day: "2-digit", month: "short" });

interface Row {
  t: number;
  bascula?: number;
  ia_foto?: number;
  margin?: number;
}

/**
 * Evolución del peso: báscula (línea continua azul) vs estimado por fotos
 * (línea punteada naranja, con su margen). Un solo eje en kg; el tooltip
 * muestra kg y lb.
 */
export function WeightChart({ records }: { records: WeightRecord[] }) {
  const rows: Row[] = [...records]
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    .map((r) => ({
      t: new Date(r.recorded_at).getTime(),
      [r.method]: Number(r.weight_kg),
      margin: r.method === "ia_foto" ? Number(r.error_margin_kg ?? 0) : undefined,
    }));

  if (rows.length < 2) {
    return <p className="text-sm text-tenue">La gráfica aparece cuando hay al menos 2 pesos registrados.</p>;
  }
  const has = (k: "bascula" | "ia_foto") => rows.some((r) => r[k] != null);

  return (
    <figure className="flex flex-col gap-1">
      <p className="text-sm text-tenue">Peso en kg</p>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
            <CartesianGrid stroke="#1b211c15" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin - 86400000", "dataMax + 86400000"]}
              tickFormatter={(t) => dateFmt.format(t)}
              tick={{ fontSize: 14, fill: "#1b211c" }}
              stroke="#1b211c40"
            />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 14, fill: "#1b211c" }}
              stroke="#1b211c40"
              width={44}
            />
            <Tooltip
              labelFormatter={(t) => dateFmt.format(Number(t))}
              formatter={(v, name) => [formatWeight(Number(v)), name]}
              contentStyle={{ borderRadius: 12, border: "1px solid #e4ded1", fontSize: 16 }}
            />
            <Legend wrapperStyle={{ fontSize: 16 }} />
            {has("bascula") && (
              <Line
                dataKey="bascula"
                name={LABEL.bascula}
                stroke={COLOR.bascula}
                strokeWidth={2}
                dot={{ r: 5, fill: COLOR.bascula, stroke: "#fff", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            )}
            {has("ia_foto") && (
              <Line
                dataKey="ia_foto"
                name={LABEL.ia_foto}
                stroke={COLOR.ia_foto}
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 5, fill: "#fff", stroke: COLOR.ia_foto, strokeWidth: 2.5 }}
                connectNulls
                isAnimationActive={false}
              >
                <ErrorBar dataKey="margin" width={6} stroke={COLOR.ia_foto} strokeWidth={1.5} />
              </Line>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {has("ia_foto") && (
        <figcaption className="text-sm text-tenue">
          Las barritas sobre los puntos naranjas muestran el margen de la estimación.
        </figcaption>
      )}
    </figure>
  );
}
