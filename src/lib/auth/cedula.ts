/** Cédula ecuatoriana: 10 números, provincia real y último número verificador. La nube la vuelve a revisar. */
export const limpiarCedula = (t: string) => t.replace(/[\s.-]/g, "");

export function cedulaValida(texto: string): boolean {
  const c = limpiarCedula(texto);
  if (!/^\d{10}$/.test(c)) return false;
  const provincia = Number(c.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return false;
  const suma = [...c.slice(0, 9)].reduce((s, d, i) => {
    const n = Number(d) * (i % 2 === 0 ? 2 : 1);
    return s + (n > 9 ? n - 9 : n);
  }, 0);
  return (10 - (suma % 10)) % 10 === Number(c[9]);
}

export const MIN_CLAVE = 8;

/** Revisa cédula y contraseña antes de mandarlas. Devuelve la cédula limpia. */
export function validarDatos(cedula: string, clave: string, repetida: string): string {
  if (!cedulaValida(cedula)) throw new Error("Revisa la cédula: son 10 números y alguno no coincide.");
  validarClave(clave, repetida);
  return limpiarCedula(cedula);
}

/** Solo la contraseña, para quien sigue sin cédula. */
export function validarClave(clave: string, repetida: string) {
  if (clave.length < MIN_CLAVE) throw new Error(`La contraseña necesita al menos ${MIN_CLAVE} letras o números.`);
  if (clave !== repetida) throw new Error("Las dos contraseñas no son iguales.");
}
