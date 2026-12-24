/**
 * Datos y roles en el navegador real: la base de la versión anterior se abre
 * sin perder nada, y un empleado trabaja sin señal sin ver dinero.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const T = "2026-12-01T10:00:00.000Z";
/** Hoy en Ecuador (la pestaña Leche abre en el mes actual) */
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());

/** Crea la base "gestion-ganadera" como la dejó la versión 3 (en IndexedDB, 3 se guarda como 30). */
async function sembrarV3(page: Page) {
  await page.goto("/manifest.webmanifest"); // mismo sitio, pero sin abrir la app
  await page.evaluate(
    ([t, hoy]) =>
      new Promise<void>((ok, mal) => {
        const req = indexedDB.open("gestion-ganadera", 30);
        req.onerror = () => mal(req.error);
        req.onupgradeneeded = () => {
          const tablas: Record<string, (string | string[])[]> = {
            animals: ["name", "category", "status", "mother_id", "birth_date", "created_at", ["status", "category"]],
            weight_records: ["animal_id", "recorded_at", ["animal_id", "recorded_at"]],
            health_records: ["animal_id", "category", "event_date", "next_due_date", "group_application_id"],
            expenses: ["animal_id", "health_record_id", "expense_date"],
            reproductive_events: ["animal_id", "event_type", "event_date", "estimated_birth_date"],
            photos: ["record_id"],
            milk_records: ["record_date"],
          };
          for (const [nombre, indices] of Object.entries(tablas)) {
            const s = req.result.createObjectStore(nombre, { keyPath: "id" });
            for (const i of indices) s.createIndex(Array.isArray(i) ? `[${i.join("+")}]` : i, i);
          }
          req.result.createObjectStore("visual_signatures", { keyPath: "ref" });
          const cola = req.result.createObjectStore("sync_queue", { keyPath: "seq", autoIncrement: true });
          for (const i of ["status", "photo_id"]) cola.createIndex(i, i);
          cola.createIndex("[table+record_id]", ["table", "record_id"]);
        };
        req.onsuccess = () => {
          const tx = req.result.transaction(["animals", "milk_records"], "readwrite");
          tx.objectStore("animals").add({ id: "a1", name: "Luna", category: "vaca", origin: "inventario", status: "activo", created_at: t, updated_at: t });
          tx.objectStore("milk_records").add({ id: "m1", record_date: hoy, liters: 15, price_per_liter: 0.45, created_at: t, updated_at: t });
          tx.oncomplete = () => (req.result.close(), ok());
        };
      }),
    [T, HOY],
  );
}

test("los datos de la versión anterior siguen ahí, con su precio", async ({ page }) => {
  await sembrarV3(page);
  await page.goto("/leche");
  const dias = page.getByRole("list", { name: "Días del mes" });
  await expect(dias).toContainText(/15 L[^]*0,45 c\/u = [^]*6,75/);
  await page.goto("/ganado");
  await expect(page.getByRole("link", { name: /Luna/ })).toBeVisible();
});

test("empleado: registra leche y pide una baja sin señal, sin ver dinero", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 }).catch(() => page.reload());
  // Como queda el teléfono después de entrar con un código de invitación
  await page.evaluate(() =>
    localStorage.setItem(
      "mi-ganado:cuenta",
      JSON.stringify({ user_id: "b2", email: "pedro@x.test", hacienda_id: "a1", hacienda: "La Esperanza", rol: "empleado", nombre: "Pedro", activo: true, verificado_at: "" }),
    ),
  );
  await context.setOffline(true);

  await page.goto("/leche");
  await page.fill("#litros", "12");
  await expect(page.locator("#precio")).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar leche" }).click();
  // Se ve completo en la pantalla aunque el botón esté al final del formulario
  await expect(page.getByRole("dialog", { name: "Guardado" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("dialog", { name: "Guardado" })).toContainText("12 litros");
  await page.getByRole("dialog", { name: "Guardado" }).getByRole("button", { name: "OK" }).click();
  await expect(page.locator("main")).not.toContainText(/\$|precio|Dinero|Excel|Diciembre/i);
  await expect(page.getByRole("button", { name: "Mes anterior" })).toHaveCount(0);

  await page.goto("/ganado/nuevo");
  await page.locator("input[type=file]").nth(1).setInputFiles(path.join(__dirname, "fixtures", "luna.jpg"));
  await expect(page.locator('img[alt="Foto elegida"]')).toBeVisible();
  await page.fill("#nombre", "Luna");
  await page.getByRole("radio", { name: "Compra" }).click();
  await page.getByRole("radio", { name: "Vaca", exact: true }).click();
  await expect(page.locator("main")).not.toContainText(/precio|USD|Estado/i);
  await page.getByRole("radio", { name: "Edad aproximada" }).click();
  await page.fill("#fecha-edad", "4");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.waitForURL(/ficha/);
  const ficha = page.url();
  await expect(page.getByText("Gastos")).toHaveCount(0);

  // Salud: producto, ml y lote, sin precio ni costo
  await page.goto("/salud");
  await page.getByRole("radio", { name: "Desparasitación y Vitamina" }).click();
  await page.getByRole("button", { name: /Luna$/ }).click();
  await page.getByRole("radio", { name: "Solo desparasitante" }).click();
  await page.fill("#producto", "Ivermectina 1%");
  await page.fill("#producto-ml", "10");
  await page.getByText("Adicional: ml del frasco").click();
  await page.fill("#producto-frasco", "500");
  await page.fill("#lote", "L-1");
  await expect(page.locator("main")).not.toContainText(/\$|precio|costo/i);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.goto(ficha);
  await expect(page.getByText("Ivermectina 1%, 10 ml, lote L-1")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/\$|precio|costo/i);

  await expect(page.getByText("Eliminar definitivamente")).toHaveCount(0);
  await page.getByRole("button", { name: "Solicitar baja" }).click();
  await page.getByRole("radio", { name: "Murió" }).click();
  await page.locator("dialog[open] input[type=file]").nth(1).setInputFiles(path.join(__dirname, "fixtures", "luna.jpg"));
  await expect(page.locator('dialog[open] img[alt="Foto elegida"]')).toBeVisible();
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.locator("main")).toContainText("Pendiente de subir");
  await page.reload(); // sigue ahí, y el rol también, sin señal
  await expect(page.locator("main")).toContainText("Pendiente de subir");
  await page.goto("/ganado");
  await expect(page.getByRole("heading", { name: "Mis solicitudes de baja" })).toBeVisible();
});

test("dueño: elimina un registro duplicado después de confirmar", async ({ page }) => {
  await sembrarV3(page);
  await page.goto("/ganado/ficha?id=a1");
  await page.getByRole("button", { name: "Eliminar definitivamente" }).click();
  await page.getByRole("button", { name: "Sí, eliminar para siempre" }).click();
  await page.waitForURL(/ganado$/);
  await expect(page.getByText("Todavía no hay animales")).toBeVisible();
});

test("el selector de rol no existe en la app publicada", async ({ page }) => {
  await page.goto("/cuenta");
  await expect(page.getByText("La nube todavía no está conectada")).toBeVisible();
  await expect(page.getByText(/solo en desarrollo/)).toHaveCount(0);
});
