"use client";

import { useState } from "react";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { addToISODate, daysBetween, formatDateEC, todayISO } from "@/lib/dates/dates";

export interface Nacimiento {
  fecha: string;
  aprox: boolean;
}

/** Fecha de nacimiento exacta o, si no se sabe, edad aproximada (se guarda marcada como aproximada). */
export function NacimientoField({ id, value, onChange, hint }: { id: string; value: Nacimiento; onChange: (n: Nacimiento) => void; hint?: string }) {
  const meses = value.aprox && value.fecha ? Math.round(daysBetween(value.fecha, todayISO()) / 30.4375) : 0;
  const enAnios = meses === 0 || meses >= 24 || meses % 12 === 0;
  const [modo, setModo] = useState<"fecha" | "edad">(value.aprox ? "edad" : "fecha");
  const [cuanto, setCuanto] = useState(meses ? String(enAnios ? Math.round(meses / 12) : meses) : "");
  const [unidad, setUnidad] = useState<"anios" | "meses">(enAnios ? "anios" : "meses");

  function calcular(texto: string, u: "anios" | "meses") {
    setCuanto(texto);
    setUnidad(u);
    const n = Number(texto.replace(",", ".")) * (u === "anios" ? 12 : 1);
    const vale = texto.trim() !== "" && n > 0 && n <= 30 * 12;
    onChange({ fecha: vale ? addToISODate(todayISO(), { months: -Math.round(n) }) : "", aprox: vale });
  }

  return (
    <div role="group" aria-label="Edad" className="flex flex-col gap-2">
      <Choice<"fecha" | "edad">
        name="Cómo sabes la edad"
        value={modo}
        onChange={(m) => {
          if (m === modo) return;
          setModo(m);
          setCuanto("");
          onChange({ fecha: "", aprox: false });
        }}
        columns={2}
        options={[
          { value: "fecha", label: "Sé la fecha" },
          { value: "edad", label: "Edad aproximada" },
        ]}
      />
      {modo === "fecha" ? (
        <Field label="Fecha de nacimiento" htmlFor={id} hint={hint}>
          <input
            id={id}
            type="date"
            max={todayISO()}
            value={value.fecha}
            onChange={(e) => onChange({ fecha: e.target.value, aprox: false })}
            className={inputClass}
          />
        </Field>
      ) : (
        <Field
          label="Edad aproximada"
          htmlFor={`${id}-edad`}
          hint={value.fecha ? `Nació más o menos en ${formatDateEC(value.fecha).slice(3)}.` : undefined}
        >
          <div className="grid grid-cols-2 gap-2">
            <input
              id={`${id}-edad`}
              inputMode="decimal"
              value={cuanto}
              onChange={(e) => calcular(e.target.value, unidad)}
              className={inputClass}
            />
            <Choice<"anios" | "meses">
              name="Unidad de la edad"
              value={unidad}
              onChange={(u) => calcular(cuanto, u)}
              columns={2}
              options={[
                { value: "anios", label: "Años" },
                { value: "meses", label: "Meses" },
              ]}
            />
          </div>
        </Field>
      )}
    </div>
  );
}
