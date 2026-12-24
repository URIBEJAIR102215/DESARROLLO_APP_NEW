"use client";

import { useEffect, useRef } from "react";

/**
 * Casilla "No soy un robot" de Cloudflare Turnstile, antes de pedir el código
 * del correo. Solo aparece si existe NEXT_PUBLIC_TURNSTILE_SITE_KEY; Supabase
 * Auth comprueba el token (Authentication > Attack Protection).
 */
interface TurnstileApi {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let cargando: Promise<TurnstileApi> | null = null;

function cargar(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  cargando ??= new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? ok(window.turnstile) : mal(new Error("Turnstile no cargó")));
    s.onerror = () => {
      cargando = null;
      mal(new Error("Turnstile no cargó"));
    };
    document.head.appendChild(s);
  });
  return cargando;
}

/** Cambia `key` para pedir una casilla nueva: cada token sirve una sola vez. */
export function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (t: string | null) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const aviso = useRef(onToken);
  useEffect(() => {
    aviso.current = onToken;
  });

  useEffect(() => {
    let id: string | null = null;
    let vivo = true;
    cargar()
      .then((t) => {
        if (!vivo || !caja.current) return;
        id = t.render(caja.current, {
          sitekey: siteKey,
          language: "es",
          theme: "light",
          // Del mismo ancho que los campos. Cloudflare no la hace de menos de 300 px
          size: caja.current.clientWidth < 300 ? "compact" : "flexible",
          callback: (token: string) => aviso.current(token),
          "expired-callback": () => aviso.current(null),
          "error-callback": () => aviso.current(null),
        });
      })
      .catch(() => aviso.current(null));
    return () => {
      vivo = false;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey]);

  return <div ref={caja} className="min-h-16 max-[372px]:-mx-1.5" />;
}
