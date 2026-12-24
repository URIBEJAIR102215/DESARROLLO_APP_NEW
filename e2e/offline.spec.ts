/**
 * Prueba de punta a punta: cada "Listo cuando" de CLAUDE.md, sin internet.
 * Cada prueba abre un navegador limpio (IndexedDB vacío), carga la app una
 * vez con señal para que el service worker guarde todo y luego corta la red.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import path from "node:path";
import * as XLSX from "xlsx";

const foto = (n: string) => path.join(__dirname, "fixtures", `${n}.jpg`);

async function abrirSinInternet(page: Page, context: BrowserContext) {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Espera a que el service worker controle la página (precache listo)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 }).catch(() => page.reload());
  await context.setOffline(true);
}

// La fecha sale en la misma zona que el navegador (playwright.config.ts), no en la
// del computador que corre la prueba: en GitHub (UTC) por la noche ya es "mañana".
const ZONA = "America/Guayaquil";

/** Fecha AAAA-MM-DD en Ecuador, corrida `dias` días (negativo = antes). */
function fechaLocal(dias = 0) {
  const [a, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}
const hoyLocal = () => fechaLocal(0);

async function registrar(
  page: Page,
  o: { modo: "inventario" | "nacimiento"; nombre: string; categoria?: string; foto: string; sexo?: string; madre?: string },
) {
  await page.goto("/ganado");
  await page.getByRole("link", { name: "Registrar Animal" }).click();
  await page.locator("input[type=file]").nth(1).setInputFiles(foto(o.foto));
  await expect(page.locator('img[alt="Foto elegida"]')).toBeVisible();
  await page.fill("#nombre", o.nombre);
  await page.getByRole("radio", { name: o.modo === "nacimiento" ? "Nació aquí" : "Ya lo tenía" }).click();
  if (o.categoria) await page.getByRole("radio", { name: o.categoria, exact: true }).click();
  if (o.sexo) await page.getByRole("radio", { name: o.sexo, exact: true }).click();
  if (o.modo === "inventario") {
    await page.getByRole("radio", { name: "Edad aproximada" }).click();
    await page.fill("#fecha-edad", "3");
  }
  if (o.madre) await page.getByRole("button", { name: o.madre }).click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.waitForURL(/ficha/);
  await expect(page.locator("h1", { hasText: o.nombre })).toBeVisible();
}

test.describe("sin internet", () => {
  let errores: string[];
  test.beforeEach(async ({ page, context }) => {
    errores = [];
    page.on("pageerror", (e) => errores.push(e.message));
    await abrirSinInternet(page, context);
  });
  test.afterEach(() => expect(errores, "errores de JavaScript en la página").toEqual([]));

  test("Fase 1: la app abre sin internet y todas las pestañas cargan", async ({ page }) => {
    for (const [ruta, texto] of [
      ["/", "Alertas"],
      ["/ganado", "Registrar Animal"],
      ["/salud", "Qué vas a registrar"],
      ["/leche", "Precio por litro"],
      ["/peso", "Antes de tomar las fotos"],
      ["/cuenta", "Qué falta subir"],
      ["/historial", "solo lo ve el dueño"],
      ["/ganado/ficha?id=x", "no existe"],
    ]) {
      await page.goto(ruta);
      await expect(page.getByText(texto).first()).toBeVisible();
    }
  });

  test("Fase 2: vaca con foto, ternero con madre y baja que descuenta", async ({ page }) => {
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });
    await registrar(page, { modo: "inventario", nombre: "Tornado", categoria: "Toro", foto: "toro" });
    await registrar(page, { modo: "nacimiento", nombre: "Lunita", sexo: "Hembra", madre: "Luna", foto: "cria" });

    await page.getByRole("link", { name: /Luna Madre/ }).click();
    await expect(page.getByText("Crías (1)")).toBeVisible();

    const conteo = page.locator('section[aria-label="Ganado activo"]');
    await page.goto("/");
    await expect(conteo).toContainText(/1\s*Vacas?\s*1\s*Toros?\s*1\s*Terneros?/);

    await page.goto("/ganado");
    await page.getByRole("link", { name: /Tornado/ }).click();
    await page.getByRole("button", { name: "Venta" }).click();
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Fue un error")).toBeVisible();

    await page.goto("/");
    await expect(conteo).toContainText(/1\s*Vacas?\s*0\s*Toros?\s*1\s*Terneros?/);
  });

  test("Safari en pestaña privada: sin guardar archivos, la foto igual se registra y se ve", async ({ page }) => {
    // Imita a Safari: rechaza cualquier Blob que se intente guardar en IndexedDB
    await page.addInitScript(() => {
      const tiene = (v: unknown): boolean => v instanceof Blob || (!!v && typeof v === "object" && Object.values(v).some(tiene));
      for (const m of ["put", "add"] as const) {
        const real = IDBObjectStore.prototype[m];
        IDBObjectStore.prototype[m] = function (this: IDBObjectStore, v: unknown, ...k: [IDBValidKey?]) {
          if (tiene(v)) throw new DOMException("Error preparing Blob/File data to be stored in object store", "UnknownError");
          return real.call(this, v, ...k);
        };
      }
    });
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });
    await expect(page.getByText("pestaña privada")).toBeVisible();
    const foto = page.getByRole("img", { name: "Foto de Luna" }).first();
    await expect.poll(() => foto.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300);
    await page.goto("/ganado");
    await expect.poll(() => foto.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  });

  test("Fase 3: desparasitación en grupo a 30 días y alerta roja que abre Salud", async ({ page }) => {
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });
    await registrar(page, { modo: "inventario", nombre: "Canela", categoria: "Vaca", foto: "toro" });

    // Vacuna con próximo control HOY → rojo
    await page.goto("/salud");
    await page.getByRole("button", { name: /Luna$/ }).click();
    await page.getByRole("radio", { name: /Vacunación/ }).click();
    await expect(page.getByRole("heading", { name: "Vacunación" })).toBeVisible();
    await expect(page.getByLabel("Costo")).toHaveCount(0);
    await page.fill("#producto", "Carbunco sintomático (Pierna negra)");
    await page.fill("#faplic", "2026-06-13");
    await page.fill('input[aria-label="Fecha del próximo control"]', hoyLocal());
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Guardado")).toBeVisible();

    // Grupo: desparasitación a 30 días → verde
    await page.getByRole("button", { name: "Registrar otro" }).click();
    await page.getByRole("radio", { name: /En grupo/ }).click();
    await page.getByRole("button", { name: /Luna$/ }).click();
    await page.getByRole("button", { name: /Canela$/ }).click();
    await page.getByRole("radio", { name: /Desparasitación y Vitamina/ }).click();
    await page.getByRole("radio", { name: "Solo desparasitante" }).click();
    // Nombre y ml seguidos, sin pausa: buscar el producto no debe borrar los ml
    await page.evaluate(() => {
      const poner = (id: string, v: string) => {
        const e = document.getElementById(id)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(e, v);
        e.dispatchEvent(new Event("input", { bubbles: true }));
      };
      poner("producto", "Ivermectina 1%");
      poner("producto-ml", "10");
    });
    await expect(page.locator("#producto")).toHaveValue("Ivermectina 1%");
    await page.getByText("Adicional: ml del frasco y precio").click();
    await page.fill("#producto-frasco", "500");
    await expect(page.getByText("Pendiente de precio")).toBeVisible();
    await page.fill("#producto-precio", "40");
    await expect(page.getByText(/Costo por animal:\s*\$\s?0,80/)).toBeVisible();
    await page.getByRole("button", { name: "30 días" }).click();
    await page.getByRole("button", { name: /Guardar en/ }).click();
    await expect(page.getByText("Guardado")).toBeVisible();

    await page.goto("/");
    const semaforo = page.locator('[aria-label="Resumen del semáforo"]');
    await expect(semaforo).toContainText(/1\s*Urgentes?\s*0\s*Próximos?\s*2\s*Al día/);

    await page.getByRole("link", { name: /Luna, Vacunación/ }).click();
    await page.waitForURL(/salud\?animal=.*categoria=vacunacion/);
    await expect(page.getByText("Animal: Luna")).toBeVisible();
    await expect(page.getByRole("radio", { name: /Vacunación/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#producto")).toHaveValue("Carbunco sintomático (Pierna negra)");

    // Otra vacuna no cumple ese control; se puede quitar a mano desde la ficha
    await page.fill("#producto", "Rabia bovina (paralítica)");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Guardado")).toBeVisible();
    await page.goto("/");
    await expect(semaforo).toContainText(/1\s*Urgentes?/);
    await page.goto("/ganado");
    await page.getByRole("link", { name: /Luna/ }).click();
    // Lo vencido hoy es la vacuna; la desparasitación, más nueva, sale primero
    await page.getByRole("listitem").filter({ hasText: "Carbunco" }).getByRole("button", { name: "Ya no hace falta este control" }).click();
    // Editar solo el nombre
    await page.getByRole("button", { name: "Editar" }).click();
    await page.fill("#enombre", "Lunera");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("heading", { name: "Lunera" }).first()).toBeVisible();
    await page.goto("/");
    await expect(semaforo).toContainText(/0\s*Urgentes?/);
  });

  test("Mejora: preñez con parto automático, vaca por parir primero y leche diaria con Excel por mes", async ({ page }) => {
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });

    // Sin toros: lo dice y ofrece registrarlo
    await page.goto("/salud");
    await page.getByRole("radio", { name: /Preñez/ }).click();
    await expect(page.getByText("No hay toros activos de 14 meses o más")).toBeVisible();
    await expect(page.getByRole("link", { name: "Registrar Animal" })).toHaveAttribute("href", "/ganado/nuevo");
    await registrar(page, { modo: "inventario", nombre: "Tornado", categoria: "Toro", foto: "toro" });

    // En Salud solo se ofrece registrar un animal si no existe
    await page.goto("/salud");
    await expect(page.getByRole("button", { name: /Luna$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Registrar/ })).toHaveCount(0);
    await page.getByLabel("Buscar animal por nombre").fill("Lu");
    await expect(page.getByRole("button", { name: /^Registrar/ })).toHaveCount(0);
    await page.getByLabel("Buscar animal por nombre").fill("Estrella");
    await expect(page.getByRole("button", { name: 'Registrar "Estrella"' })).toBeVisible();
    await page.getByRole("radio", { name: /Preñez/ }).click();
    await page.getByLabel("Buscar animal por nombre").fill("Tornado");
    await expect(page.getByText("ya está registrado")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Registrar/ })).toHaveCount(0);

    // Preñez: monta hace 275 días → parto en 8 días → máxima prioridad
    await page.goto("/salud");
    await page.getByRole("radio", { name: /Preñez/ }).click();
    await page.getByRole("button", { name: /Luna$/ }).click();
    await expect(page.getByRole("button", { name: /Tornado$/ })).toHaveCount(0); // un toro no es hembra
    await page.fill("#toro", "Tornado");
    await page.fill("#fmonta", fechaLocal(-275));
    await expect(page.getByText("Faltan 8 días")).toBeVisible();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Guardado" })).toContainText("Preñez registrada en Luna");

    await page.goto("/");
    await expect(page.locator("section[aria-labelledby=alertas] li").first()).toContainText("Luna: ¡POR PARIR!");
    await expect(page.getByText("Vacas preñadas (1)")).toBeVisible();

    // Leche: el empleado anota 15 L hoy y 10 L ayer
    const entrarComo = (rol: string) =>
      page.evaluate(
        (r) => localStorage.setItem("mi-ganado:cuenta", JSON.stringify({ user_id: "b2", email: "x@x.test", hacienda_id: "a1", hacienda: "La Esperanza", rol: r, nombre: null, activo: true, verificado_at: "" })),
        rol,
      );
    await entrarComo("empleado");
    await page.goto("/leche");
    await page.fill("#litros", "15");
    await page.getByRole("button", { name: "Guardar leche" }).click();
    await expect(page.getByRole("dialog", { name: "Guardado" })).toContainText("15 litros");
    await page.getByRole("dialog", { name: "Guardado" }).getByRole("button", { name: "OK" }).click();
    await expect(page.getByRole("dialog", { name: "Guardado" })).toHaveCount(0);
    // Con la tabla ocupada (teléfono lento), lo que se escribe tras cambiar de día no se borra
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((listo) => {
        const q = indexedDB.open("gestion-ganadera-b2");
        q.onsuccess = () => listo(q.result);
      });
      const tx = db.transaction("registros_leche", "readwrite");
      const tabla = tx.objectStore("registros_leche");
      const fin = performance.now() + 700;
      const seguir = () => {
        if (performance.now() < fin) tabla.count().onsuccess = seguir;
      };
      seguir();
      tx.oncomplete = () => {
        db.close();
        document.body.dataset.tablaLibre = "si";
      };
    });
    await page.fill("#fleche", fechaLocal(-1));
    await page.fill("#litros", "10");
    await expect(page.locator("body")).toHaveAttribute("data-tabla-libre", "si");
    await page.waitForTimeout(300);
    await expect(page.locator("#litros")).toHaveValue("10");
    await page.getByRole("button", { name: "Guardar leche" }).click();
    await expect(page.getByRole("dialog", { name: "Guardado" })).toContainText("10 litros");
    await page.getByRole("dialog", { name: "Guardado" }).getByRole("button", { name: "Cerrar" }).click();

    // El dueño no registra litros: pone el precio y ve el mes
    await entrarComo("dueno");
    await page.goto("/leche");
    await expect(page.getByRole("button", { name: "Guardar precio" })).toBeVisible();
    await expect(page.locator("#litros")).toHaveCount(0);
    await page.fill("#precio", "0,45");
    await page.fill("#precio-desde", fechaLocal(-1));
    await page.getByRole("button", { name: "Guardar precio" }).click();
    await expect(page.getByRole("dialog", { name: "Guardado" })).toContainText(/0,45 por litro/);
    await page.getByRole("dialog", { name: "Guardado" }).getByRole("button", { name: "OK" }).click();
    const dias = page.getByRole("list", { name: "Días del mes" });
    await expect(dias).toContainText(/15 L[^]*0,45 c\/u = [^]*6,75/);
    await dias.getByRole("button").first().click();
    await expect(page.locator("dialog[open]")).toContainText(/15 litros[^]*6,75[^]*Sin foto/);
    await page.locator("dialog[open]").getByRole("button", { name: "Cerrar" }).click();

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Descargar Excel de leche" }).click(),
    ]);
    const libro = XLSX.readFile(await descarga.path());
    const totales = libro.SheetNames.map((n) => XLSX.utils.sheet_to_json<Record<string, unknown>>(libro.Sheets[n]).at(-1)!);
    expect(totales.every((t) => t.Fecha === "TOTAL DEL MES")).toBe(true);
    expect(totales.reduce((s, t) => s + Number(t.Litros), 0)).toBe(25);
  });

  test("Fase 4: peso con 2 fotos y vara, báscula, gráfica y Excel por hojas", async ({ page }) => {
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });
    const ficha = page.url();

    await page.getByRole("link", { name: "Calcular Peso Animal" }).click();
    await page.waitForURL(/peso/);
    await page.getByRole("radio", { name: "Con 2 fotos" }).click();
    await page.fill("#vara", "100,0");
    await page.getByRole("button", { name: "Siguiente: fotos" }).click();
    const galeria = page.locator("input[type=file]:not([capture])");
    await galeria.nth(0).setInputFiles(foto("luna"));
    await galeria.nth(1).setInputFiles(foto("toro"));
    const siguiente = page.getByRole("button", { name: "Siguiente: marcar medidas" });
    await expect(siguiente).toBeEnabled();
    await siguiente.click();

    async function marcar(puntos: [number, number][]) {
      const zona = page.locator('svg[aria-label="Zona para marcar puntos"]');
      await expect(zona).toBeVisible();
      const c = (await zona.boundingBox())!;
      for (const [x, y] of puntos) await page.mouse.click(c.x + c.width * x, c.y + c.height * y);
    }
    // De lado: vara 0,2 del ancho (=100 cm), largo 0,32 (160 cm), alto del pecho 0,14 (70 cm)
    await marcar([[0.1, 0.9], [0.3, 0.9], [0.3, 0.3], [0.62, 0.3], [0.4, 0.5], [0.54, 0.5]]);
    await page.getByRole("button", { name: "Siguiente: foto de atrás" }).click();
    // De atrás: vara 0,25 (=100 cm), ancho del pecho 0,125 (50 cm)
    await marcar([[0.1, 0.9], [0.35, 0.9], [0.4, 0.5], [0.525, 0.5]]);
    await page.getByRole("button", { name: "Calcular Peso Animal" }).click();

    const main = page.locator("main");
    await expect(main).toContainText(/Peso estimado\s*[\d.]+ lb\s*[\d.]+ kg/);
    await expect(main).toContainText(/± [\d.]+ lb \/ [\d.]+ kg/);
    await expect(main).toContainText(/Edad estimada.*no la edad exacta/);
    await expect(page.getByRole("button", { name: /Guardar/ })).toHaveCount(0);

    // Peso IA no guardó nada: en la ficha solo queda lo que se anote de la báscula
    await page.goto(ficha);
    await expect(page.getByText("Sin pesos registrados.")).toBeVisible();
    await page.getByRole("button", { name: "Báscula", exact: true }).click();
    await page.locator("#peso").fill("510");
    await page.getByRole("button", { name: "Guardar peso" }).click();
    await expect(page.getByText("1.124,36 lb")).toBeVisible();
    await page.getByRole("button", { name: "Báscula", exact: true }).click();
    await page.locator("#peso").fill("480");
    await page.fill("#fpeso", fechaLocal(-30));
    await page.getByRole("button", { name: "Guardar peso" }).click();
    await expect(page.locator(".recharts-legend-wrapper")).toContainText("Báscula");

    // Excel de la finca: una hoja por tabla, pesos en kg y lb
    await page.goto("/ganado");
    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Descargar Excel" }).click(),
    ]);
    const libro = XLSX.readFile(await descarga.path());
    expect(libro.SheetNames).toEqual(["Inventario", "Pesos", "Nacimientos", "Gastos", "Sanidad", "Reproducción"]);
    const pesos = XLSX.utils.sheet_to_json<Record<string, unknown>>(libro.Sheets.Pesos);
    expect(pesos).toHaveLength(2);
    expect(pesos.find((p) => p["Peso (kg)"] === 510)).toMatchObject({ Método: "Báscula", "Peso (lb)": 1124.4 });

    // Panel de respaldo: lo registrado espera para subir
    await page.goto("/cuenta");
    await expect(page.locator("section[aria-labelledby=pendientes]")).toContainText("Peso, Luna");
  });

  test("Inicio: filtros con urgencia y 3 órdenes; compra con precio para el dueño", async ({ page }) => {
    await registrar(page, { modo: "inventario", nombre: "Luna", categoria: "Vaca", foto: "luna" });
    await registrar(page, { modo: "nacimiento", nombre: "Zafiro", sexo: "Macho", foto: "cria" });

    await page.goto("/ganado/nuevo");
    await page.locator("input[type=file]").nth(1).setInputFiles(foto("toro"));
    await expect(page.locator('img[alt="Foto elegida"]')).toBeVisible();
    await page.fill("#nombre", "Apolo");
    await page.getByRole("radio", { name: "Compra" }).click();
    await page.getByRole("radio", { name: "Toro", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Activo" })).toHaveAttribute("aria-checked", "true");
    await page.fill("#precio-compra", "900,50");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "edad aproximada" })).toBeVisible();
    await page.getByRole("radio", { name: "Edad aproximada" }).click();
    await page.fill("#fecha-edad", "18");
    await page.getByRole("radio", { name: "Meses" }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await page.waitForURL(/ficha/);
    await expect(page.locator("main")).toContainText("Aprox. 1 año 6 meses");
    await expect(page.locator("main")).toContainText(/Total: .*900,50/);

    await page.goto("/");
    await page.getByRole("button", { name: "Filtros" }).click();
    await expect(page.getByRole("radiogroup", { name: "Urgencia" })).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Edad" })).toHaveCount(0);
    const orden = page.getByRole("radiogroup", { name: "Orden" }).getByRole("radio");
    await expect(orden).toHaveText(["Nombre (A–Z)", "Edad: más joven primero", "Edad: mayor primero"]);
    const nombres = page.getByRole("list", { name: "Resultados" }).locator("p.text-lg");
    await expect(nombres).toHaveText(["Apolo", "Luna", "Zafiro"]);
    await orden.nth(1).click();
    await expect(nombres).toHaveText(["Zafiro", "Apolo", "Luna"]);
    await orden.nth(2).click();
    await expect(nombres).toHaveText(["Luna", "Apolo", "Zafiro"]);
  });
});
