import { useCallback, useRef, useState } from "react";
import { textoError } from "@/lib/db/error-guardar";

/**
 * Para los botones de guardar: un doble toque no guarda dos veces (el ref frena
 * el segundo antes de que React pinte) y, si algo falla, se le dice a la persona
 * en vez de quedarse callado.
 */
export function useGuardar(setError: (mensaje: string | null) => void) {
  const enCurso = useRef(false);
  const [guardando, setGuardando] = useState(false);
  const correr = useCallback(
    async (accion: () => Promise<void> | void) => {
      if (enCurso.current) return;
      enCurso.current = true;
      setGuardando(true);
      setError(null);
      try {
        await accion();
      } catch (e) {
        setError(textoError(e));
      } finally {
        enCurso.current = false;
        setGuardando(false);
      }
    },
    [setError],
  );
  return { guardando, correr };
}
