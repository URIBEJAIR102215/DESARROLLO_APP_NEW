# Mi Ganado · Gestión ganadera PWA (offline-first)

App web instalable (Android e iOS desde el navegador) para llevar el registro del ganado:
animales, nacimientos, salud, peso por fotos, gastos y control reproductivo.
Funciona sin internet y sube los datos a Supabase cuando vuelve la señal.

## Estado

- [x] **Fase 1:** base del proyecto, PWA, `schema.sql`, base local (Dexie) con cola de sync, utilidades de fotos/EXIF/kg-lb
- [x] **Fase 2:** navegación de 4 pestañas, ganado (nacimiento + inventario), ficha, bajas, Inicio con semáforo, calendario y búsqueda por foto
- [x] **Fase 3:** Salud y cuidados (individual o en grupo), próximo control con botones rápidos, retiro, gasto automático y alerta en 1 toque
- [x] **Fase 4:** Peso IA (2 fotos + vara, o cinta), margen de error, gráfica de pesos, Excel por hojas y panel de sync
- [x] **Fase 5:** prueba offline completa con Playwright (`npm run e2e`), CI en GitHub Actions y guía de publicación [`DEPLOY.md`](DEPLOY.md)

## Arquitectura de carpetas

```
supabase/schema.sql          Tablas, RLS y bucket de fotos (pegar en el SQL Editor)
src/app/                     Rutas (App Router)
  layout.tsx                 Fuente legible, PWA y proveedor de sync
  manifest.ts                Manifiesto de instalación
  sw.ts                      Service worker (Serwist): la app abre sin internet
  serwist/[path]/route.ts    Genera /serwist/sw.js en el build
  ~offline/                  Pantalla de respaldo sin conexión
src/components/              Interfaz: app-shell, barra inferior, ficha/, home/, ui/ (botones, campos, hojas)
src/lib/db/                  Dexie (IndexedDB), tipos y repositorio con cola de sync
src/lib/auth/                Cuenta y rol del teléfono, entrar y cerrar sesión
src/lib/sync/                Motor de sincronización y cliente de Supabase
src/lib/images/              Compresión diferenciada y lectura EXIF
src/lib/units/               Conversión kg ⇄ lb (la BD solo guarda kg)
src/lib/dates/               Fechas locales, edad y botones rápidos de próximo control
src/lib/alerts/              Semáforo (rojo/amarillo/verde) y tiempos de retiro
tests/                       Pruebas con Vitest
```

### Cómo fluye un registro

1. La pantalla llama a `saveRecord()` → se guarda en IndexedDB y entra a `sync_queue`.
2. Las fotos se guardan como `Blob` en la tabla `photos`; la fila apunta a `local:<id>`.
3. Con señal, `runSync()` sube primero las fotos a Storage, reemplaza `local:<id>` por la ruta real y luego hace `upsert` de la fila.
4. Si se corta la red, la corrida se detiene y lo pendiente espera a la siguiente.

## Cómo probar la Fase 2

1. `npm run build && npm start` y abre `http://localhost:3000` (el modo sin internet solo funciona así, no con `npm run dev`).
2. Recarga una vez para que el teléfono/navegador guarde las pantallas. Luego corta el internet (DevTools > Network > Offline).
3. **Ganado > Registrar Animal:** registra una vaca con foto, "Ya lo tenía" y su edad aproximada. Fíjate que el conteo de Inicio sube.
4. Otra vez **Registrar Animal**, "Nació aquí": un ternero, su sexo y la vaca como madre. En la ficha de la vaca aparece la cría.
5. En la ficha: anota un peso de báscula (se ve en kg y lb), un gasto y un evento reproductivo.
6. Registra una **Venta** de un animal: el conteo de Inicio baja. "Fue un error" lo devuelve a activo.
7. **Inicio > Filtros:** urgencia y tres órdenes (nombre, más joven y mayor primero). **Buscar con una foto:** usa otra foto del mismo animal; debería salir primero.
8. El indicador de arriba muestra cuántos registros faltan por subir. Para respaldar en la nube: tócalo, entra con tu correo
   (código al correo la primera vez; después, cédula o correo y contraseña) y se sube todo. En Supabase, en *Authentication > Email Templates > Magic Link*, agrega `{{ .Token }}`
   a la plantilla para que el correo traiga el código.

## Cómo probar la Fase 3

1. Con al menos 2 vacas registradas, ve a **Salud > En grupo**, elige las dos (o "Elegir los N").
2. **Desparasitar / Vitamina** > "Solo desparasitante", producto y sus ml aplicados, botón **30 días**. Guarda.
3. En **Inicio** el semáforo las muestra en verde.
4. Registra una vacuna con fecha pasada y próximo control = hoy: aparece en **rojo**. Tócala: Salud abre con ese animal y
   "Vacunación" ya elegidos. Guarda el nuevo control y la alerta roja pasa a verde.
5. En Salud, busca un nombre que no existe: el botón **Registrar "nombre"** lo crea sin salir del formulario.

## Cómo probar la Fase 4

1. Corre `npm install` (llegaron `recharts` y `xlsx`), luego `npm run build && npm start`.
2. Abre la app una vez con internet y después apaga el wifi (o modo avión).
3. **Peso con cinta:** Peso IA → "Medí con cinta" → perímetro 180 y largo 150 → **Calcular Peso Animal**. Sale ≈ 989 lb y
   448 kg con ± 8 %, y la edad aproximada. No se guarda nada.
4. **Peso con fotos:** "Calcular otro" → lee la guía → largo de la vara (100 cm) → foto de lado y de atrás (cámara con
   silueta, cámara del teléfono o galería). Marca con 2 toques cada línea: vara, largo, alto del pecho (lado) y vara,
   ancho del pecho (atrás).
5. En la ficha del animal toca **+ Báscula** y anota el peso real. Con 2 pesos aparece la gráfica.
6. **Excel:** en Ganado, "Descargar Excel" (toda la finca) o en la ficha "Descargar Excel de este animal". Trae
   6 hojas: Inventario, Pesos (kg y lb), Nacimientos, Gastos, Sanidad y Reproducción. Funciona sin internet.
7. **Respaldo** (toca el indicador "N por subir"): lista qué falta subir, de qué animal es y, si algo falló, el
   motivo y el botón "Reintentar lo que falló".

> El peso por fotos es una **estimación** (fórmula de Schaeffer). Para vender por peso, usa báscula.

## Cómo probar Salud con costos (Fase 5 de `docs/PLAN_ROLES_Y_MEJORAS.md`)

1. Registra 2 vacas y un toro. **Salud > Desparasitar / Vitamina**, "Juntas", las 2 vacas en grupo.
2. Desparasitante "Ivermectina 1%" con **10** ml. En **Adicional**: 500 ml totales y precio 40. Dice "Costo por animal:
   $0,80". La vitamina sin precio dice "Pendiente de precio". Guarda.
3. En la ficha de una vaca, Salud muestra "Costo: $0,80" y Gastos lo suma. Vuelve a Salud: **Repetir último producto**
   llena todo de nuevo; al escribir "iver" se sugiere el producto y su última dosis.
4. **Vacunación:** al escribir aparecen las vacunas de `src/lib/salud/vacunas.ts`. No hay campo de costo.
5. **Preñez:** solo salen hembras de 15 meses o más. En "Monta natural" el toro se elige de la lista; sin toros aparece
   **Registrar Animal**. En "Inseminación artificial (IA)" se escribe la pajilla.
6. Como **Colaborador** (selector de prueba): hay ml del frasco, pero no precio ni costo.

## Cómo probar los roles (Fases 2 y 3 de `docs/PLAN_ROLES_Y_MEJORAS.md`)

1. Sin `.env.local`, corre `npm run dev`, toca el indicador de arriba y en **Probar como** elige **Colaborador**.
2. En **Leche** solo quedan día, litros, foto y notas, y en una ficha no aparecen los gastos.
3. En la ficha, toca **Solicitar baja**: queda en "Pendiente de subir" y el animal sigue activo.
4. Vuelve a **Dueño**: en **Inicio** está la solicitud para aprobarla o rechazarla, y el dinero sigue en Leche.
5. Con Supabase conectado (`DEPLOY.md`), la app abre en la pantalla de acceso y el dueño invita en **Respaldo > Colaboradores**.
   El selector no existe en la app publicada.

## Cómo probar el superadmin

Necesita Supabase conectado y un correo con el permiso (`DEPLOY.md`, paso 1.6).

1. Con un correo nuevo toca **Soy el dueño** y envía la solicitud: dice "Tu solicitud está en revisión".
2. En otro teléfono toca **Entrar como administrador** (el link debajo de los dos botones) con el correo del superadmin. La primera
   vez conecta una app de autenticación con el código QR; las demás veces pide el código de 6 números de esa app. En **Solicitudes**, recházala con un motivo. La persona toca **Comprobar**, lee el motivo y puede
   enviarla otra vez. Acéptala: al comprobar, entra a su hacienda.
3. En **Haciendas** suspende esa hacienda: al dueño y a sus empleados se les bloquea la app. Reactívala y todo sigue igual.
4. **Eliminar** borra la hacienda con todo lo suyo y no se puede deshacer: hay que escribir su nombre. Pruébalo solo con una hacienda de prueba.
   Al abrir la app con señal, los teléfonos que la tenían avisan que se eliminó y ofrecen borrar lo que quedó ahí.
5. En **Correos** salen los que nunca escribieron su código (1 día) o llevan 7 días sin hacienda. Se borran con un botón.

## Cómo probar el teléfono perdido, el historial y las fotos

Necesita Supabase conectado y dos teléfonos (o navegadores) con la misma cuenta de dueño.

1. En uno abre **Respaldo > Perdí un teléfono > Cerrar en los demás**. El otro se bloquea al abrir la app con señal y pide la contraseña.
   Lo que tenía sin subir sigue ahí.
2. Cambia el nombre de un animal y abre **Historial de cambios** en su ficha (o en Respaldo): dice quién, cuándo, y cómo estaba antes.
   Un empleado no lo ve.
3. Elimina un animal con foto: en la siguiente limpieza (una vez al día, al sincronizar) su foto sale de Storage. Una foto cambiada por otra sale
   a los 30 días. En el teléfono, a los 7 días de subida queda solo la miniatura y la grande se ve con señal.

## Comandos

```bash
npm install
cp .env.example .env.local   # poner URL y publishable key de Supabase
npm run dev                  # desarrollo
npm run build && npm start   # producción (el service worker solo se activa aquí)
npm test                     # pruebas unitarias (Vitest)
npm run check                # tipos + lint + pruebas + build, todo junto
npm run e2e                  # prueba completa SIN internet en tamaño celular (Playwright)
```

La primera vez que corras `npm run e2e` instala el navegador: `npx playwright install chromium`.
Para publicar la app sigue [`DEPLOY.md`](DEPLOY.md).

## Cómo probar la Fase 5

1. `npm run e2e`: abre la app, corta la red y recorre el "Listo cuando" de las fases 1 a 4 (registro con foto,
   ternero con madre, baja, salud en grupo, alerta roja que abre Salud, peso con fotos y vara, báscula, gráfica,
   Excel con 6 hojas y panel de respaldo). Deben salir **4 passed**.
2. En GitHub, cada PR corre el CI (pestaña *Checks*): tipos, lint, pruebas, build y la misma prueba offline.
3. Sigue `DEPLOY.md` para dejarla publicada en Vercel con Supabase.
