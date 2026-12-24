/** Nube falsa en memoria, compartida por varios "teléfonos". Imita lo que hace supabase/schema.sql. */
import { guardarCuenta, type Acceso, type Cuenta } from "@/lib/auth/session";
import { columnasDe, FILAS_POR_PAGINA } from "@/lib/sync/pull";
import type { Registro } from "@/lib/sync/solicitud-hacienda";
import { NetworkError, type SyncBackend } from "@/lib/sync/sync-engine";
import { paraSubir } from "@/lib/sync/supabase-backend";

type Fila = Record<string, unknown>;
const DINERO = ["expenses", "precios_leche", "precios_productos_salud", "finanzas_leche", "costos_salud"];
/** Índices únicos de schema.sql: lo que no se puede repetir con otro id */
const UNICO: Record<string, (f: Fila) => string> = {
  registros_leche: (f) => String(f.fecha),
  precios_leche: (f) => String(f.vigente_desde),
  productos_salud: (f) => `${f.categoria}|${String(f.nombre).trim().toLowerCase()}`,
  precios_productos_salud: (f) => `${f.producto_id}|${f.vigente_desde}`,
};

export const HACIENDA = "00000000-0000-4000-8000-0000000000a1";
export const DUENO: Cuenta = {
  user_id: HACIENDA, email: "duena@x.test", hacienda_id: HACIENDA, hacienda: "La Esperanza", rol: "dueno", nombre: null, activo: true, verificado_at: "",
};
export const EMPLEADO: Cuenta = { ...DUENO, user_id: "00000000-0000-4000-8000-0000000000b2", email: "pedro@x.test", rol: "empleado", nombre: "Pedro" };

export class Nube {
  tablas = new Map<string, Map<string, Fila>>();
  fotos = new Set<string>();
  /** Sesiones cerradas desde otro teléfono */
  cerradas = new Set<string>();
  /** Haciendas que borró el superadmin */
  eliminadas = new Set<string>();
  accesos = new Map<string, Acceso | null>([[DUENO.user_id, DUENO], [EMPLEADO.user_id, EMPLEADO]]);
  registros = new Map<string, Registro>();
  llamadas: string[] = [];
  /** Se ejecuta en medio de cada subida (para simular que alguien edita a la vez) */
  alSubir: (tabla: string) => Promise<void> | void = () => {};
  private reloj = Date.parse("2026-12-20T12:00:00Z");

  hora = () => new Date((this.reloj += 1000)).toISOString();
  tabla(t: string) {
    if (!this.tablas.has(t)) this.tablas.set(t, new Map());
    return this.tablas.get(t)!;
  }
  poner(t: string, fila: Fila) {
    const h = this.hora();
    this.tabla(t).set(String(fila[columnasDe(t).id]), { created_at: h, updated_at: h, ...fila, server_updated_at: h });
  }
  borrar(t: string, id: string) {
    this.tabla(t).delete(id);
    this.tabla("registros_borrados").set(`${t}/${id}`, { tabla: t, registro_id: id, borrado_at: this.hora() });
  }

  /** Un teléfono con la sesión de `cuenta`. */
  telefono(cuenta: Cuenta, sinRed = () => false): SyncBackend {
    const pedir = (que: string, tabla?: string) => {
      if (sinRed()) throw new NetworkError("Failed to fetch");
      this.llamadas.push(que);
      if (tabla && DINERO.includes(tabla) && this.accesos.get(cuenta.user_id)?.rol !== "dueno") throw new Error(`permiso denegado: ${tabla}`);
    };
    return {
      getUserId: async () => (this.cerradas.has(cuenta.user_id) ? null : cuenta.user_id),
      miAcceso: async () => (pedir("acceso"), this.accesos.get(cuenta.user_id) ?? null),
      haciendaEliminada: async (id) => (pedir("eliminada"), this.eliminadas.has(id)),
      miRegistro: async () => (pedir("registro"), this.registros.get(cuenta.user_id) ?? { superadmin: false, solicitud: null }),
      descargar: async (t, desde) => {
        pedir(`bajar:${t}`, t);
        const c = columnasDe(t);
        const k = (f: Fila) => `${f[c.hora]}|${f[c.id]}`;
        return [...this.tabla(t).values()]
          .filter((f) => !desde || k(f) > `${desde.hora}|${desde.id}`)
          .sort((a, b) => k(a).localeCompare(k(b)))
          .slice(0, FILAS_POR_PAGINA)
          .map((f) => ({ ...f }));
      },
      upsert: async (t, fila) => {
        pedir(`subir:${t}`, t);
        await this.alSubir(t);
        const id = String(fila.id);
        const vieja = this.tabla(t).get(id);
        if (t === "solicitudes_baja") {
          if (!vieja) this.poner(t, { ...paraSubir(t, fila), estado: "pendiente" });
          return;
        }
        const unico = UNICO[t];
        if (unico && [...this.tabla(t).values()].some((f) => f.id !== id && unico(f) === unico(fila))) throw new Error("duplicate key value");
        // Llaves foráneas: el producto y el animal ya tienen que estar en la nube
        for (const [campo, padre] of [["producto_id", "productos_salud"], ["animal_id", "animals"]])
          if (fila[campo] && !this.tabla(padre).has(String(fila[campo]))) throw new Error(`violates foreign key: ${campo}`);
        const nueva = { ...vieja, ...paraSubir(t, fila) };
        if (t === "animals" && cuenta.rol === "empleado") nueva.status = vieja?.status ?? "activo";
        this.poner(t, nueva);
      },
      leer: async (t, id) => (pedir(`leer:${t}`, t), this.tabla(t).has(id) ? { ...this.tabla(t).get(id) } : null),
      actualizarSi: async (t, id, cambios, serverAt) => {
        pedir(`actualizar:${t}`, t);
        await this.alSubir(t);
        const vieja = this.tabla(t).get(id);
        if (!vieja || vieja.server_updated_at !== serverAt) return null;
        const nueva: Fila = { ...vieja, ...paraSubir(t, cambios), updated_at: new Date().toISOString() };
        if (t === "animals" && cuenta.rol === "empleado") nueva.status = vieja.status;
        this.poner(t, nueva);
        return { ...this.tabla(t).get(id) };
      },
      remove: async (t, id) => (pedir(`borrar:${t}`, t), this.borrar(t, id)),
      uploadPhoto: async (ruta) => (pedir("foto"), void this.fotos.add(ruta)),
      // Como fotos_sin_uso(), sin el margen de 30 días
      fotosSinUso: async () => {
        pedir("fotos-sin-uso");
        const usadas = new Set([...this.tablas.values()].flatMap((t) => [...t.values()].flatMap((f) => Object.values(f))));
        return [...this.fotos].filter((f) => !usadas.has(f)).slice(0, 100);
      },
      borrarFotos: async (rutas) => (pedir("borrar-fotos"), rutas.forEach((r) => this.fotos.delete(r))),
    };
  }
}

/** Cambia de teléfono: las pruebas comparten la cuenta guardada. */
export const usar = (c: Cuenta | null) => guardarCuenta(c);
