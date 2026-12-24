/**
 * Mensajes claros para el usuario en vez del texto crudo de la base o de
 * Supabase Auth. El detalle técnico se queda en la consola para depurar.
 */

export interface ErrorNube {
  message: string;
  code?: string;
  status?: number;
  name?: string;
}

// "Load failed" y "appears to be offline" es como lo dice Safari
export const esSinSenal = (e: ErrorNube) => e.name === "AuthRetryableFetchError" || /fetch|network|timeout|load failed|appears to be offline/i.test(e.message);

/** Errores que lanzan nuestras funciones de schema.sql: ya vienen en español y para el usuario. */
const esNuestro = (e: ErrorNube) => e.code === "P0001" || (e.code === "42501" && !/row-level security|permission denied/i.test(e.message));

/** Error de la base (tablas, funciones, Storage). */
export function mensajeBase(e: ErrorNube): string {
  if (esSinSenal(e)) return "No hay señal. Inténtalo otra vez.";
  // En la base el rol se llama "empleado"; a la persona se le dice "colaborador"
  if (esNuestro(e)) return e.message.replace(/empleado/g, "colaborador");
  if (e.code === "42501" || /row-level security|permission denied|unauthorized/i.test(e.message) || e.status === 401 || e.status === 403)
    return "La nube no dio permiso. Revisa que tu cuenta siga activa en la hacienda.";
  if (e.code === "23505") return "Ya existe un registro igual en la nube.";
  if (e.code === "23514" || e.code === "22P02" || e.code === "22003") return "La nube rechazó un dato fuera de rango o mal escrito.";
  if (e.code === "23503") return "Falta en la nube un registro relacionado (por ejemplo, el animal).";
  if (e.status === 413 || /too large|exceeded the maximum/i.test(e.message)) return "La foto es demasiado grande.";
  if (/mime|content type/i.test(e.message)) return "Ese tipo de archivo no se acepta. Usa una foto JPG, PNG o WebP.";
  if (e.status === 429) return "Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.";
  console.warn("Error de la nube:", e);
  return `La nube respondió con un error${e.code ? ` (código ${e.code})` : ""}. Inténtalo más tarde.`;
}

/** Error de Supabase Auth al entrar, crear la contraseña o usar el código del correo. */
export function mensajeAuth(e: ErrorNube): string {
  // Si hay status, el servidor contestó: hay señal aunque el texto diga "timeout" (por ejemplo, cuando el correo tarda en salir)
  if (!e.status && esSinSenal(e)) return "No hay señal. Inténtalo otra vez.";
  if (e.status && e.status >= 500) return "El servidor tardó demasiado en responder. Espera un minuto y vuelve a intentarlo.";
  switch (e.code) {
    case "invalid_credentials":
      return "La cédula, el correo o la contraseña no están bien. Si todavía no tienes contraseña, toca el botón de abajo para crearla.";
    case "weak_password":
      return "Esa contraseña es muy fácil de adivinar. Prueba con otra.";
    case "otp_expired":
      return "El código no es correcto o ya venció. Pide uno nuevo.";
    case "over_email_send_rate_limit":
      return "Ya se enviaron varios códigos. Espera unos minutos antes de pedir otro.";
    case "over_request_rate_limit":
      return "Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.";
    case "captcha_failed":
      return "No pasó la verificación. Espera a que la casilla esté lista y vuelve a intentarlo.";
    case "email_address_invalid":
      return "Ese correo no es válido.";
    case "signup_disabled":
    case "otp_disabled":
      return "Esta app no acepta cuentas nuevas por ahora. Pide ayuda al dueño.";
  }
  if (e.status === 429) return "Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.";
  if (/expired|invalid.*(otp|token)/i.test(e.message)) return "El código no es correcto o ya venció. Pide uno nuevo.";
  console.warn("Error de inicio de sesión:", e);
  return "No se pudo iniciar sesión. Inténtalo otra vez en un momento.";
}
