import { defineConfig, devices } from "@playwright/test";

/**
 * Prueba completa de la app SIN INTERNET, en tamaño de celular.
 * Corre sobre el build de producción (el service worker solo existe ahí).
 * Uso: npm run e2e   (la primera vez: npx playwright install chromium)
 */
const PORT = 3123;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Pixel 7"],
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    acceptDownloads: true,
    trace: "off",
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
