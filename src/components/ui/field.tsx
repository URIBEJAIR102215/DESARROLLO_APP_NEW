/** Campo con etiqueta grande. */
export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-base font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-sm text-tenue">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "min-h-13 w-full rounded-xl border border-borde bg-white px-4 text-base placeholder:text-tenue focus:border-pasto-700";

/** Buscador: superficie blanca con sombra, sin contorno (el ícono va encima, a la izquierda) */
export const searchClass =
  "min-h-13 w-full rounded-2xl bg-white pl-11 pr-4 text-base shadow-tarjeta placeholder:text-tenue";

/** Grupo de opciones grandes tipo "botón" (mejor que un <select> con el pulgar). */
export function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
  columns = 3,
}: {
  name: string;
  value: T | null;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  /** 1 = una opción por fila, a lo ancho, con el ícono a la izquierda (para textos largos) */
  columns?: 1 | 2 | 3 | 4;
}) {
  const cols = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" }[columns];
  return (
    <div role="radiogroup" aria-label={name} className={`grid ${cols} gap-2`}>
      {options.map((o) => {
        const checked = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => onChange(o.value)}
            className={`flex min-h-13 ${columns === 1 ? "flex-row justify-start gap-3 px-4 text-left text-base" : `flex-col justify-center gap-1 text-center ${columns === 4 ? "px-1 text-sm" : "px-2 text-base"}`} items-center rounded-xl py-2 font-semibold leading-tight transition-transform active:scale-[0.97] ${
              checked ? "bg-pasto-700 text-white shadow-sm" : "bg-white text-tinta ring-1 ring-inset ring-tinta/15"
            }`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
