# Mi Ganado · Gestión ganadera PWA (offline-first)

App web instalable (Android e iOS desde el navegador) para llevar el registro del ganado:
animales, nacimientos, salud, peso por fotos, gastos y control reproductivo.
Funciona sin internet y sube los datos a Supabase cuando vuelve la señal.

## Estado

- [x] **Fase 1:** base del proyecto, PWA, `schema.sql`, base local (Dexie) con cola de sync, utilidades de fotos/EXIF/kg-lb
- [x] **Fase 2:** navegación de 4 pestañas, ganado (nacimiento + inventario), ficha, bajas, Inicio con semáforo, calendario y búsqueda por foto
- [x] **Fase 3:** Salud y cuidados (individual o en grupo), próximo control con botones rápidos, retiro, gasto automático y alerta en 1 toque
- [ ] Fase 4: Peso IA, gráficas, Excel y panel de sync
- [ ] Fase 5: pruebas y `DEPLOY.md`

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
3. **Ganado > Inventario inicial:** registra una vaca con foto. Fíjate que el conteo de Inicio sube.
4. **Ganado > Nuevo nacimiento:** registra un ternero y elige a la vaca como madre. En la ficha de la vaca aparece la cría.
5. En la ficha: anota un peso de báscula (se ve en kg y lb), un gasto y un evento reproductivo.
6. Registra una **Venta** de un animal: el conteo de Inicio baja. "Fue un error" lo devuelve a activo.
7. **Inicio > Buscar con una foto:** usa otra foto del mismo animal; debería salir primero.
8. El indicador de arriba muestra cuántos registros faltan por subir. Para respaldar en la nube: tócalo, entra con tu correo
   (código de 6 números) y se sube todo. En Supabase, en *Authentication > Email Templates > Magic Link*, agrega `{{ .Token }}`
   a la plantilla para que el correo traiga el código.

## Cómo probar la Fase 3

1. Con al menos 2 vacas registradas, ve a **Salud > En grupo**, elige las dos (o "Elegir los N").
2. **Desparasitación**, producto, botón **30 días**. En "Más datos" pon retiro de leche y costo por animal. Guarda.
3. En **Inicio** el semáforo las muestra en verde. En la ficha de cada vaca aparece el retiro activo y el gasto de salud.
4. Registra una vacuna con fecha pasada y próximo control = hoy: aparece en **rojo**. Tócala: Salud abre con ese animal y
   "Vacunación" ya elegidos. Guarda el nuevo control y la alerta roja pasa a verde.
5. En Salud, busca un nombre que no existe: el botón **Registrar "nombre"** lo crea sin salir del formulario.

## Comandos

```bash
npm install
cp .env.example .env.local   # poner URL y anon key de Supabase
npm run dev                  # desarrollo
npm run build && npm start   # producción (el service worker solo se activa aquí)
npm test                     # pruebas
npm run typecheck
```
