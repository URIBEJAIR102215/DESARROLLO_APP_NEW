// Entrar con cédula y contraseña. Busca aquí, en el servidor, el correo de esa cédula y
// le pide la sesión a Supabase Auth. El correo no se devuelve nunca si la contraseña no
// es correcta, y una cédula que no existe contesta igual que una contraseña equivocada.
// El captcha y el límite de intentos los aplica Supabase Auth en cada llamada.
// Se publica con verify_jwt = false: quien la llama todavía no tiene sesión.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*, authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Llaves nuevas (JSON por nombre) y, si no están, la de antes. */
function llave(nuevas: string, vieja: string): string {
  try {
    const k = JSON.parse(Deno.env.get(nuevas) ?? "{}").default;
    if (k) return k;
  } catch { /* se usa la de antes */ }
  return Deno.env.get(vieja) ?? "";
}
/** Las llaves nuevas van solo en apikey; las viejas (JWT) también en Authorization. */
const cabeceras = (k: string) => ({
  apikey: k,
  "Content-Type": "application/json",
  ...(k.startsWith("sb_") ? {} : { Authorization: `Bearer ${k}` }),
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = Deno.env.get("SUPABASE_URL");
  try {
    const { cedula, clave, captcha } = await req.json();
    if (typeof cedula !== "string" || !/^\d{10}$/.test(cedula) || typeof clave !== "string" || !clave || clave.length > 200)
      return responder({ error: "invalid_credentials", status: 400 });

    const busca = await fetch(`${url}/rest/v1/rpc/correo_de_cedula`, {
      method: "POST",
      headers: cabeceras(llave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY")),
      body: JSON.stringify({ p_cedula: cedula }),
    });
    if (!busca.ok) {
      console.error("correo_de_cedula", busca.status);
      return responder({ error: "servidor", status: 500 });
    }
    // Sin cuenta se sigue igual, con un correo que no existe
    const correo = (await busca.json()) ?? `${crypto.randomUUID()}@cedula.invalid`;

    const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: cabeceras(llave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY")),
      body: JSON.stringify({ email: correo, password: clave, gotrue_meta_security: { captcha_token: typeof captcha === "string" ? captcha : "" } }),
    });
    const r = await auth.json();
    if (!auth.ok) return responder({ error: r.error_code ?? "servidor", status: auth.status });
    return responder({ access_token: r.access_token, refresh_token: r.refresh_token });
  } catch (e) {
    console.error("entrar-con-cedula", e instanceof Error ? e.name : "error");
    return responder({ error: "servidor", status: 500 });
  }
});
