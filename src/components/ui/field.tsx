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
      <label htmlFor={htmlFor} className="text-lg font-bold">
        {label}
      </label>
      {children}
      {hint && <p className="text-base text-tinta/75">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "min-h-14 w-full rounded-2xl border-2 border-pasto-900/60 bg-white px-4 text-lg focus:border-pasto-700";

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
  columns?: 2 | 3 | 4;
}) {
  const cols = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" }[columns];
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
            className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-2 text-lg font-bold transition-transform active:scale-[0.97] ${
              checked ? "border-pasto-900 bg-pasto-700 text-white" : "border-pasto-900/40 bg-white text-tinta"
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
