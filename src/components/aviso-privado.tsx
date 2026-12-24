"use client";

import { useEffect, useState } from "react";
import { guardaBlobs } from "@/lib/images/bytes";

/** En una pestaña privada el navegador borra todo al cerrarla: hay que decirlo antes de que se pierda algo. */
export function AvisoPrivado() {
  const [privada, setPrivada] = useState(false);
  useEffect(() => {
    let vigente = true;
    void guardaBlobs().then((ok) => vigente && setPrivada(!ok));
    return () => {
      vigente = false;
    };
  }, []);
  if (!privada) return null;
  return (
    <p role="alert" className="rounded-2xl bg-sol-100 p-4 text-base">
      Parece que estás en una <strong>pestaña privada</strong>. Al cerrarla se borra lo que no se haya subido. Mejor abre la app en una pestaña
      normal o desde su ícono.
    </p>
  );
}
