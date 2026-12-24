# MI GANADO: documento maestro del proyecto

> **Cómo usar este archivo:** Claude Code lo lee solo. Si usas otra IA, pégalo como primer mensaje y pídele:
> "Lee esto completo, dime en 5 líneas lo que entendiste, pregúntame en qué FASE estamos y trabaja SOLO esa fase."

> **ESTADO ACTUAL (20-dic-2026):** Las 5 fases están hechas (PR #1 a #5). Encima, la rama `feat/roles-y-mejoras` trae
> roles dueño/empleado, Peso IA como calculadora, registro único de animales y Salud con costo por ml
> (`docs/PLAN_ROLES_Y_MEJORAS.md`, completado). Falta probarla contra un Supabase real (`DEPLOY.md`, sección 2).

@AGENTS.md

## 1. Qué estamos construyendo

Una **app de gestión ganadera** que se instala desde el navegador (Android e iOS, sin tiendas) y que
**funciona sin internet**. Sirve para registrar animales, nacimientos, salud, peso por fotos, gastos y
control reproductivo. Cuando hay señal, sube todo a Supabase.

Quién la usa: gente que trabaja en el campo, bajo el sol, con las manos ocupadas y con poca experiencia
con tecnología. Los animales **no tienen arete**: se reconocen por **nombre y foto**.

## 2. Stack (todo gratis)

| Parte | Tecnología |
|---|---|
| Front + PWA | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4 + `@serwist/turbopack` |
| Íconos | `lucide-react` |
| Offline | Dexie (IndexedDB) + cola `sync_queue` |
| Nube | Supabase (PostgreSQL + Storage + Auth por código al correo) |
| Fotos | `browser-image-compression` + `exifr` |
| Gráficas / Excel | `recharts` / `xlsx` (Fase 4) |
| Despliegue | Vercel (Fase 5, `DEPLOY.md`) |
| Pruebas | Vitest (unitarias) + Playwright (`e2e/`, sin internet) + GitHub Actions |

**Ojo:** Next 16 cambia cosas. Antes de usar una API de Next, revisa `node_modules/next/dist/docs/`.

## 3. Estructura

```
supabase/schema.sql      Esquema completo (tablas, RLS, bucket "fotos")
src/app/                 Rutas. Cada pestaña es una carpeta:
  page.tsx               Inicio (conteo, buscador, semáforo, calendario)
  ganado/                Inventario, registro y ficha (?id=)
  salud/                 Salud y cuidados (Fase 3)
  peso/                  Peso IA (calculadora, no guarda)
  leche/                 Leche diaria + Excel por mes (mejora-salud-leche)
  cuenta/                Inicio de sesión para respaldar en la nube
src/components/          Piezas de interfaz compartidas (ui/, sync, barra inferior)
src/lib/db/              Dexie, tipos, repositorio (saveRecord, attachPhoto, ...)
src/lib/auth/            Cuenta y rol guardados en el teléfono, entrar y cerrar sesión
src/lib/sync/            Motor de sincronización (baja y sube) y Supabase
src/lib/images/          Compresión, EXIF, firma visual para búsqueda por foto
src/lib/alerts/          Semáforo de alertas y tiempos de retiro
src/lib/units|dates/     kg/lb y fechas locales
tests/                   Vitest
```

**Regla de oro:** las rutas usan `?id=` en vez de `[id]` para que **todas las pantallas queden guardadas
en el teléfono** y abran sin internet.

## 4. Reglas técnicas (obligatorias)

1. **Peso:** la BD guarda solo `weight_kg`. La interfaz muestra siempre **kg y lb juntos** (`formatWeight`).
2. **Fotos:** generales ~250–300 KB + miniatura; fotos de peso IA en alta calidad (`processPhoto(file, kind)`).
3. **3 fechas separadas:** `event_date` (editable), `created_at` (automática), `photo_taken_at` (EXIF).
4. **Criterio veterinario:** la app **nunca** inventa intervalos de vacunas ni desparasitación. El próximo
   control lo pone el usuario (botones rápidos 30 días / 3 meses / 9 meses / 1 año o fecha manual).
   Excepción pedida por el dueño: el **parto** se calcula solo a 283 días de la monta (promedio, ±10 días).
5. **Apartados de Salud:** "Desparasitación y Vitamina" (juntas, en 2 dosis con la vitamina días después,
   o solo una; con ml aplicados y costo = precio del frasco / ml del frasco × ml, solo para el dueño), "Vacunación"
   (lista en `src/lib/salud/vacunas.ts`, sin costo) y "Preñez" (monta con toro elegible o inseminación con pajilla). En la BD siguen las categorías
   `desparasitacion` / `vitaminas` / `vacunacion` (`tratamiento` solo para datos viejos); la preñez va en
   `reproductive_events`. Ya no se piden días de retiro.
6a. **Roles:** `dueno` y `empleado` (en pantalla se dice siempre "colaborador"; en el código y la base sigue `empleado`). El dinero va en tablas aparte (`TABLAS_FINANCIERAS`) que un empleado nunca guarda
   ni descarga. Cada cuenta tiene su propia base Dexie. Detalle en `docs/PLAN_ROLES_Y_MEJORAS.md`.
6f. **Superadmin:** cuenta aparte (`private.superadmins`, se da solo con `private.hacer_superadmin` en el SQL Editor). Acepta o rechaza
   solicitudes de dueño, suspende o elimina haciendas y limpia correos sin uso. Nunca ve ganado, fotos, leche ni dinero, y no guarda nada en
   Dexie. Todo pasa por funciones `admin_*` que comprueban por dentro el rol y el **segundo factor** (código de una app de autenticación, sesión `aal2`;
   `private.exigir_superadmin`). La suspensión se aplica en `private.mi_hacienda()` y `mi_rol()`.
   **Eliminar** (`admin_eliminar_hacienda`) borra todo, también las cuentas, y no se deshace: pide escribir el nombre. Las fotos se borran después con la API de
   Storage. Si una tabla nueva tiene `hacienda_id`, va en esa función. El teléfono que la tenía se bloquea (`eliminada`) y borra lo suyo solo al tocar el botón.
6b. **Leche:** un registro por día (`registros_leche`) y precio por litro en `precios_leche` (se precarga con el último). El empleado anota los litros;
   el dueño no registra: pone el precio y ve el mes,
   foto de evidencia. Excel aparte con una hoja por mes.
6c. **Alertas:** cada vacuna lleva su propio control (la de rabia no cierra la de brucelosis; `mismaVacuna`). Una vaca a 15 días o menos de su parto estimado va primero, con máxima prioridad.
6d. **Peso IA** es una calculadora: no pide animal ni guarda nada. La edad que muestra es un rango según el peso.
6e. **Edad aproximada:** `nacimiento_aprox = true` marca una fecha calculada; se muestra con "Aprox." (`edadAnimal`).
6. **Sin aretes:** nombre + foto obligatorios.
6g. **Números y guardados:** lo que escribe la persona se lee con `parseDecimal` ("1.500" = mil quinientos; `miles: false` en dosis y
   precio del litro). Los botones de guardar usan `useGuardar` y lo que toca varias tablas va en una sola transacción de Dexie.
6h. **Sesión, historial y limpieza:** `private.sesion_viva()` corta una sesión cerrada desde otro teléfono y la app se bloquea (`sesion_cerrada`) sin borrar
   nada. `historial` lo escribe un trigger y solo lo lee el dueño. `limpieza.ts` corre una vez al día: si una tabla nueva guarda fotos, suma su
   columna a `fotos_sin_uso()` en `schema.sql` o la nube las borraría.
6i. **Acceso:** se entra con cédula o correo y contraseña (mínimo 8). El código al correo solo comprueba el correo la primera vez y sirve para crear otra
   contraseña; el superadmin sigue entrando con código. La cédula vive en `private.datos_acceso` y no la ve nadie más. Para entrar con cédula se llama a la
   función `supabase/functions/entrar-con-cedula` (publicada con `verify_jwt = false`), que nunca devuelve el correo.
7. **Todo se escribe primero en Dexie** con `saveRecord()` / `attachPhoto()`; nunca directo a Supabase.

## 5. UX "Campo-First"

- Botones de **mínimo 56 px** de alto, texto de 18 px o más, alto contraste.
- Ícono + palabra corta en cada acción. **Máximo 3 toques** para cualquier tarea.
- Barra inferior fija con 4 pestañas: **Inicio, Ganado, Salud, Leche**. **Peso IA** es un botón al final de Respaldo (se abre tocando el indicador de señal).
- Colores del semáforo: rojo = urgente (vencido u hoy), amarillo = próximos 7 días, verde = al día.

## 6. Reglas de honestidad (cero funciones ficticias)

- Ningún botón que no haga nada. Si una parte llega en otra fase, se dice claramente.
- El peso por fotos es una **estimación** y se muestra con su **margen de error**.
- La búsqueda por foto da **coincidencias aproximadas**; el usuario siempre confirma.
- No se inventan datos veterinarios ni fechas.

## 7. Flujo de trabajo con Git

| Fase | Rama | Contenido |
|---|---|---|
| 1 | `claude/project-thread-tssbli` (PR #1) | Base, PWA, schema, Dexie, utilidades |
| 2 | `fase-2-ganado` | Navegación, ganado, ficha, Inicio |
| 3 | `fase-3-salud` | Salud y cuidados + semáforo en vivo |
| 4 | `fase-4-peso` | Peso IA, gráficas, Excel, panel de sync |
| 5 | `fase-5-deploy` | Pruebas finales y `DEPLOY.md` |

- Cada fase sale de `main` y se integra con **un PR** ("Qué trae" + "Cómo probar").
- Commits pequeños con prefijo: `fase-2: agrega ficha del animal`.
- Si hay que cambiar `schema.sql`, se avisa en el PR.
- Al cerrar cada fase se actualiza `README.md` con cómo probarla.

## 8. Las fases y su "Listo cuando"

- **Fase 1:** abre sin internet después de la primera carga, `schema.sql` corre en Supabase, pruebas verdes.
- **Fase 2:** registras una vaca con foto sin internet, aparece en el conteo de Inicio, registras su
  ternero eligiendo la madre y en la ficha de la vaca se ve el hijo. Das de baja un animal y el conteo baja.
- **Fase 3:** registras una desparasitación en grupo con próximo control a 30 días, el semáforo de Inicio la
  muestra en verde y, al tocar una alerta roja, Salud abre con el animal y la categoría ya elegidos.
- **Fase 4:** con 2 fotos y la vara de referencia se obtiene un peso en kg/lb con margen; la gráfica compara
  estimado vs báscula; el Excel trae una hoja por tabla.
- **Fase 5:** `npm run build` sin errores, prueba offline completa y `DEPLOY.md` probado.

## 9. Reglas para la IA

1. Una fase a la vez. No toques lo de otras fases salvo para conectar.
2. Código simple, comentarios en español, interfaz en español de Ecuador.
3. Antes de cerrar: `npm run check` (tipos, lint, pruebas y build) y `npm run e2e` (prueba offline completa).
4. Nunca subas `.env` ni llaves.
5. Respeta las reglas de honestidad (sección 6) en todo texto visible.
