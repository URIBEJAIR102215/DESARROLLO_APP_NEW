"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { money } from "@/components/ficha/expenses";
import { inputClass } from "@/components/ui/field";
import type { DatosProducto } from "@/lib/db/health";
import { buscarProducto, costoAplicado, precioVigente, productosDe, ultimaAplicacion } from "@/lib/db/productos";
import type { HealthCategory } from "@/lib/db/types";
import { parseDecimal } from "@/lib/units/numero";
import type { Dispatch, SetStateAction } from "react";

/** Lo que se escribe del producto (texto, para no pelear con la coma decimal). */
export interface FormProducto {
  nombre: string;
  ml: string;
  mlFrasco: string;
  precio: string;
}
export const PRODUCTO_VACIO: FormProducto = { nombre: "", ml: "", mlFrasco: "", precio: "" };

/** La dosis es chica: "2.500" son dos ml y medio, no dos mil quinientos */
const dosis = (s: string) => parseDecimal(s, { miles: false });
const texto = (n?: number | null) => (n == null ? "" : String(n).replace(".", ","));

export function aDatos(f: FormProducto, dueno: boolean): DatosProducto {
  return { ml_aplicados: dosis(f.ml), ml_frasco: parseDecimal(f.mlFrasco), precio_frasco: dueno ? parseDecimal(f.precio) : null };
}

/**
 * Datos que se recuerdan de un producto ya usado: ml del frasco, la última
 * dosis y (solo al dueño) su precio vigente.
 */
export async function recordar(nombre: string, categoria: HealthCategory, dueno: boolean) {
  const p = await buscarProducto(nombre, categoria);
  if (!p) return null;
  const [ultima, precio] = await Promise.all([ultimaAplicacion(p.id), dueno ? precioVigente(p.id) : undefined]);
  return {
    nombre: p.nombre,
    mlFrasco: texto(p.ml_frasco ?? precio?.ml_frasco),
    precio: texto(precio?.precio_frasco),
    ultimaDosis: ultima?.dosis_ml ?? null,
  };
}

/**
 * Producto con memoria: nombre (sugiere los ya usados), ml aplicados al lado
 * y, en "Adicional", los ml del frasco y el precio (este solo el dueño).
 */
export function ProductoField({
  id,
  etiqueta,
  categoria,
  value,
  onChange,
  dueno,
}: {
  id: string;
  etiqueta: string;
  categoria: HealthCategory;
  value: FormProducto;
  onChange: Dispatch<SetStateAction<FormProducto>>;
  dueno: boolean;
}) {
  const productos = useLiveQuery(() => productosDe(categoria), [categoria], []);
  const memoria = useLiveQuery(() => recordar(value.nombre, categoria, dueno), [value.nombre, categoria, dueno], null);

  async function cambiarNombre(nombre: string) {
    onChange((f) => ({ ...f, nombre }));
    const r = await recordar(nombre, categoria, dueno);
    if (!r) return;
    // Sobre lo que haya AHORA en el formulario: mientras buscaba, la persona pudo
    // seguir escribiendo. Solo llena lo que está vacío.
    onChange((f) => (f.nombre === nombre ? { ...f, mlFrasco: f.mlFrasco || r.mlFrasco, precio: f.precio || r.precio } : f));
  }

  const costo = costoAplicado(parseDecimal(value.precio), parseDecimal(value.mlFrasco), dosis(value.ml));
  const ultima = memoria?.ultimaDosis;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-[1fr_7.5rem] items-end gap-2">
        <label htmlFor={id} className="text-base font-semibold leading-tight">
          {etiqueta} <span className="block text-sm font-normal text-tenue">(coloca el nombre del producto)</span>
        </label>
        <label htmlFor={`${id}-ml`} className="text-sm font-semibold leading-tight">
          ml aplicados al animal
        </label>
        <input
          id={id}
          list={`${id}-lista`}
          value={value.nombre}
          onChange={(e) => cambiarNombre(e.target.value)}
          className={inputClass}
          autoComplete="off"
        />
        <input
          id={`${id}-ml`}
          inputMode="decimal"
          value={value.ml}
          onChange={(e) => onChange((f) => ({ ...f, ml: e.target.value }))}
          className={`${inputClass} px-3 text-center`}
          placeholder="ml"
        />
      </div>
      <datalist id={`${id}-lista`}>
        {productos.map((p) => (
          <option key={p.id} value={p.nombre} />
        ))}
      </datalist>
      <p className="text-right text-sm text-tenue">1 cc = 1 ml</p>
      {ultima != null && !value.ml && (
        <button
          type="button"
          onClick={() => onChange((f) => ({ ...f, ml: texto(ultima) }))}
          className="min-h-11 self-start rounded-xl bg-pasto-100 px-4 text-base font-semibold text-pasto-900 active:scale-[0.97]"
        >
          Usar la última dosis: {texto(ultima)} ml
        </button>
      )}

      <details className="rounded-xl bg-white px-4 py-2 ring-1 ring-inset ring-tinta/10">
        <summary className="min-h-11 cursor-pointer content-center text-base font-semibold">
          Adicional: {dueno ? "ml del frasco y precio" : "ml del frasco"}
        </summary>
        <div className="mt-2 flex flex-col gap-3 pb-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-frasco`} className="text-base font-semibold">
              ml totales del producto
            </label>
            <input
              id={`${id}-frasco`}
              inputMode="decimal"
              value={value.mlFrasco}
              onChange={(e) => onChange((f) => ({ ...f, mlFrasco: e.target.value }))}
              className={inputClass}
              placeholder="Ej.: 500"
            />
            <p className="text-sm text-tenue">Lo que trae el frasco completo.</p>
          </div>
          {dueno && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-precio`} className="text-base font-semibold">
                  Precio del producto completo (USD)
                </label>
                <input
                  id={`${id}-precio`}
                  inputMode="decimal"
                  value={value.precio}
                  onChange={(e) => onChange((f) => ({ ...f, precio: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <p aria-live="polite" className="text-base">
                Costo por animal:{" "}
                <strong className="tabular-nums">{costo == null ? "Pendiente de precio" : money.format(costo)}</strong>
              </p>
            </>
          )}
        </div>
      </details>
    </div>
  );
}
