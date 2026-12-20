# Plan: roles (`dueno` / `empleado`) y mejoras

Creado en la Fase 0 y actualizado en la Fase 1, el 20-dic-2026. Rama `feat/roles-y-mejoras`, creada desde `0f6d1a8`
(rama local `mejora-auditoria-ux`), que es `main` más el rediseño visual.

| Fase | Estado |
|---|---|
| 0. Plan | Hecha |
| 1. Base de datos: roles, finanzas aparte, solicitudes de baja | Hecha en el repo. **Falta correr `schema.sql` en Supabase** |
| 2 a 6 | Pendientes. Cada una espera confirmación |

**Qué está confirmado y qué es propuesta.** La sección 1 describe la app de hoy. La sección 2.1 es lo que ya está en
`supabase/schema.sql`. Las secciones 2.2, 3 y 5 (Fases 2 a 6) son propuestas: los ajustes de Búsqueda, Peso IA, Ganado
y Salud salen de problemas encontrados al revisar el código. Si los que tienes en mente son otros, cambia también la
lista de archivos de esa fase.

## 1. Cómo está hoy

- **La app todavía no conoce los roles.** La base ya los tiene desde la Fase 1, pero ninguna pantalla los usa.
- **La app sigue funcionando con el esquema nuevo** para un dueño con perfil: no manda la hacienda y la base la pone
  sola. Una cuenta sin perfil ya no puede subir nada.
- **La sincronización solo sube.** `SyncBackend` tiene `upsert`, `remove` y `uploadPhoto`, pero nada que descargue.
  Dueño y empleado no verían los datos del otro aunque la RLS lo permitiera. **Es el trabajo más grande de este plan.**
- **La app funciona sin sesión.** El correo solo se pide en Cuenta para respaldar.
- En esta copia no hay `.env.local`: la app local no está conectada a Supabase y por eso muestra `Sin respaldo`.
  Desde el repo no se puede saber si `schema.sql` ya se corrió en un proyecto real.

## 2. Tablas y columnas: actual y propuesto

### 2.1 Supabase (hecho en la Fase 1)

**Quién es quién**

| Tabla | Para qué | Quién entra |
|---|---|---|
| `haciendas` | La finca. Su `id` es el id de usuario de quien la abrió, así las fotos ya subidas siguen en su ruta | Miembros leen; el dueño cambia el nombre |
| `perfiles` | `user_id`, `hacienda_id`, `rol` (`dueno` / `empleado`), `nombre`, `activo not null default true` | Miembros leen; el dueño solo cambia `nombre` y `activo` de un empleado |
| `invitaciones_hacienda` | Código de un solo uso, vence en 7 días. Se guarda su huella, no el código | El dueño las ve y las revoca |

**Tablas que ya existían** (`animals`, `weight_records`, `health_records`, `expenses`, `reproductive_events`, `milk_records`)

| Cambio | Detalle |
|---|---|
| `owner_id` pasa a `registrado_por` | Quién creó la fila. Al borrar una cuenta queda vacío; antes se borraba todo su historial |
| `hacienda_id` (nueva) | De qué hacienda es. La llena el servidor |
| `actualizado_por`, `server_updated_at` (nuevas) | Quién editó y a qué hora del servidor. Con la segunda cada teléfono descargará solo lo nuevo, porque `updated_at` puede traer la hora del teléfono |
| `animals.motivo_baja` (nueva) | El `estado` pedido es la columna que ya existía, `status`, con su fecha en `status_date`. Duplicarla habría dejado dos estados que pueden contradecirse. `salida` se conserva por los datos viejos |
| `health_records.producto_id`, `dosis_ml` (nuevas) | Qué producto del catálogo se usó y cuánto |
| `milk_records` | Queda como tabla anterior, solo para el dueño, porque trae el precio |

**Tablas nuevas: lo operativo y el dinero por separado**

| Operativa (dueño y empleado) | Financiera (solo `dueno`) |
|---|---|
| `registros_leche`: `fecha, litros, foto_url, miniatura_url, foto_tomada_at, notas, registrado_por`. Uno por hacienda y día | `precios_leche`: `precio_litro, vigente_desde` |
| | `finanzas_leche`: cierre mensual con una copia de litros y precios. Cambiar un precio después no lo altera |
| `productos_salud`: `nombre, categoria, ml_frasco, activo`. El empleado lo lee; lo mantiene el dueño | `precios_productos_salud`: `precio_frasco, ml_frasco, vigente_desde` y `costo_ml` calculado |
| | `costos_salud`: costo congelado de cada aplicación (dosis × costo por ml de ese día) |
| `solicitudes_baja`: animal, `motivo` (`fallecimiento` / `venta` / `error_registro`), `fecha, nota`, foto, `estado`, `nota_dueno, creada_por, resuelta_por` | `expenses` pasa a ser solo del dueño, porque son montos |
| `registros_borrados`: avisa a los demás teléfonos de un borrado físico | |

**Funciones que llamará la app** (`supabase.rpc`). Ninguna recibe el rol ni la hacienda, los decide el servidor:

| Función | Quién | Qué hace |
|---|---|---|
| `mi_acceso()` | Cualquiera con sesión | Su rol, su hacienda y si está activo |
| `crear_invitacion(p_nombre)` | Dueño | Devuelve el código una sola vez |
| `aceptar_invitacion(p_codigo)` | Cuenta sin perfil | La une como `empleado`, siempre |
| `resolver_solicitud_baja(p_solicitud, p_aprobar, p_nota, p_confirmar_borrado)` | Dueño | Venta o fallecimiento cambian el estado. `error_registro` borra el animal con su historial y exige confirmar |
| `cerrar_mes_leche(p_mes)` | Dueño | Congela un mes terminado. Falla si algún día no tiene precio |

**Seguridad**

- La cuenta de dueño se crea solo desde el SQL Editor, con `private.crear_hacienda`. Desde la app no hay camino para
  ser `dueno`. Cualquiera puede pedir un código al correo, pero sin perfil no ve ni escribe nada.
- Todas las políticas pasan por `private.mi_hacienda()` y `private.mi_rol()`, que solo responden si `activo = true`. Leen
  `perfiles` sin pasar por su RLS, y por eso no hay recursión infinita.
- Un empleado que manda otro `status` no recibe error: el servidor conserva el del dueño. Así un teléfono atrasado no
  traba su cola.
- Las llaves foráneas incluyen la hacienda, para que nadie enlace un animal ajeno.
- La app nunca necesita `service_role`.

**Cómo se probó:** PostgreSQL 18 temporal en esta computadora, con una imitación mínima de `auth` y `storage` de
Supabase. Instalación nueva, paso desde la versión anterior con datos de ejemplo, repetir el archivo y
`supabase/pruebas_roles.sql`. **Falta correrlo en un proyecto real de Supabase.**

### 2.2 Dexie (teléfono)

| Tabla | Índices actuales (v3) | Propuesta (v4) |
|---|---|---|
| `animals` | `id, name, category, status, mother_id, birth_date, created_at, [status+category]` | Sin cambio de índices |
| `weight_records` | `id, animal_id, recorded_at, [animal_id+recorded_at]` | Sin cambio |
| `health_records` | `id, animal_id, category, event_date, next_due_date, group_application_id` | Sin cambio |
| `expenses` | `id, animal_id, health_record_id, expense_date` | Sin cambio |
| `reproductive_events` | `id, animal_id, event_type, event_date, estimated_birth_date` | Sin cambio |
| `milk_records` | `id, record_date` | Sin cambio |
| `photos` | `id, record_id` | Sin cambio |
| `sync_queue` | `++seq, status, [table+record_id], photo_id` | Sin cambio |
| `visual_signatures` | `ref` | Sin cambio |
| `meta` | No existe | **Nueva** (`key`): finca vinculada, rol guardado, nombre y hasta dónde se descargó cada tabla |
| `photo_cache` | No existe | **Nueva** (`path`): miniaturas bajadas de la nube, para reconocer animales sin señal |

Las filas viejas no se reescriben. Además, la v4 necesita tablas para lo nuevo de la nube: `registros_leche`,
`precios_leche`, `productos_salud`, `precios_productos_salud` y `solicitudes_baja`. Las de precios quedan vacías en el
teléfono de un empleado. `hacienda_id` no se manda: la pone el servidor.

## 3. Qué puede hacer cada rol

Así quedó en la base de datos. Las pantallas se adaptan en la Fase 2.

| Acción | `dueno` | `empleado` |
|---|---|---|
| Ver ganado, ficha, alertas, calendario | Sí | Sí |
| Registrar animales y nacimientos, editar datos y foto | Sí | Sí |
| Registrar salud, preñez y peso | Sí | Sí, sin costos |
| Registrar litros de leche | Sí | Sí, sin precio ni dinero |
| Dar de baja o volver a activo | Sí | No. Envía una solicitud |
| Borrar registros | Sí | No |
| Ver y registrar gastos, precios y cierres | Sí | No |
| Invitar, desactivar y reactivar empleados | Sí | No |

- **Leche cambia para el empleado.** Al separar las finanzas, su pestaña no podrá mostrar precio, dinero del mes ni esas
  columnas del Excel. Para el dueño puede quedar igual.
- **Sin señal:** el último rol conocido quedará guardado en el teléfono. Cerrar sesión **no** convierte a un empleado en
  dueño.
- **Límites al desactivar:** la nube se corta en la siguiente consulta. Lo ya descargado sigue en el teléfono hasta que la
  app lo quite, y los enlaces de fotos ya abiertos duran hasta 1 hora.
- **Dinero en las notas:** hoy una venta escribe comprador y precio en `animals.notes`, que el empleado puede leer. Hay que
  pasarlo a un lugar solo del dueño en la Fase 2.

## 4. Riesgos

### 4.1 Datos locales existentes (`Sin respaldo`)

| # | Riesgo | Qué haremos |
|---|---|---|
| 1 | **Los datos viven solo en ese navegador.** Borrar los datos del sitio los elimina. Tampoco pasan de `localhost:3000` al link de Vercel, porque cada dirección tiene su propia base | Antes de subir Dexie a v4, un respaldo en archivo con fotos y su opción de restaurar |
| 2 | **Se pierden ediciones hechas durante la subida.** Comprobado con una prueba temporal: si editas un animal mientras sube, la cola queda vacía y la nube se queda con la versión vieja. Cuando exista la descarga, esa versión vieja pisaría la buena | Quitar de la cola solo si la fila no cambió durante la subida. Se corrige **antes** de activar la descarga |
| 3 | **Entrar con la cuenta equivocada sube todo a esa cuenta.** La cola no guarda de quién son los datos. Un empleado con animales de prueba los metería en la finca del dueño | Si hay datos propios sin respaldar, detener la vinculación y preguntar. Nunca borrar ni mezclar sin confirmar |
| 4 | **La descarga puede pisar cambios sin subir** | No reemplazar filas que estén en `sync_queue` |
| 5 | **La subida manda la fila completa.** Un teléfono atrasado puede revivir un animal que el dueño ya vendió | Hecho en la base: un empleado no cambia el estado. En lo demás gana el último que sube, y queda en `actualizado_por` |
| 6 | **Leche doble.** "Un registro por día" solo se cumple dentro de un teléfono: dos teléfonos crean ids distintos y los litros se sumarían dos veces | Si ya existe ese día en la nube, la fila local toma ese id antes de subir. La base ya tiene el `unique` en `registros_leche` |
| 7 | **Días de leche repetidos en la nube** | Hecho: se copia el más reciente a `registros_leche`, el archivo avisa cuántos hay y los demás siguen en `milk_records` |
| 8 | **App nueva con esquema viejo.** Si faltan las columnas, todas las subidas fallan | Correr `schema.sql` antes de publicar y hacerlo repetible, como ahora |
| 9 | **Volver a una versión anterior.** En una prueba temporal con base simulada, los datos pasaron de v3 a v4 y se abrieron otra vez con v3 | Repetirlo en Chrome real antes de publicar |
| 10 | **Fotos sin señal.** No hay aretes, así que un empleado sin miniaturas no reconocería al animal | Tabla `photo_cache` |
| 11 | **Un teléfono atrasado puede revivir un animal borrado** al volver a subirlo | Descargar antes de subir y respetar `registros_borrados` |
| 12 | **Leche en dos tablas.** Hasta la Fase 2 la app sube a `milk_records` | Volver a correr `schema.sql` justo antes de publicar la Fase 2: copia solo lo nuevo |

El respaldo a la nube sigue necesitando correos. El servicio incluido en Supabase solo escribe a miembros del proyecto
y con un límite bajo (ver `DEPLOY.md`), así que **para que entre un empleado real hace falta configurar SMTP**.

### 4.2 Pruebas actuales

Estado al crear el plan: **51 de 51 pruebas de Vitest pasan**, y tipos y lint salen sin errores. En esta fase no se
corrieron el build ni Playwright.

| Prueba | Riesgo | Qué haremos |
|---|---|---|
| `tests/sync.test.ts` | Su backend falso no sabe descargar, y espera rutas `user-1/animals/...` | Ampliar el backend falso. La ruta se mantiene porque la finca usa el id del dueño |
| `e2e/offline.spec.ts` | Corre sin sesión y usa Venta, gastos, Excel y textos exactos | Sin sesión el rol es `dueno`, así que debería seguir igual. Se agrega un caso de empleado |
| `tests/health.test.ts`, `tests/export.test.ts` | Esperan el gasto ligado a salud y 6 hojas exactas en el Excel | No cambiar ese comportamiento para el dueño |
| `tests/milk.test.ts` | Cubre un solo teléfono | Agregar el caso de dos teléfonos en las pruebas de descarga |
| RLS | Vitest no puede comprobarla | Hecho: `supabase/pruebas_roles.sql` prueba dueño, empleado, desactivado, extraño y otra hacienda, y termina en `rollback` |
| `vitest.config.mts` | Solo entorno `node` y archivos `tests/**/*.test.ts`: no prueba pantallas | No se toca. Las pantallas se cubren con Playwright |
| `playwright.config.ts` | Usa el build de producción en el puerto 3123. En local reutiliza un servidor que ya esté ahí | No se toca. Verificar que el puerto esté libre para no probar un build viejo |

## 5. Archivos por fase

`(nuevo)` marca los que se crean. Lo que no aparece en una fase no se toca en esa fase. Cada una termina con
`npm run check` y `npm run e2e`, y espera tu confirmación antes de seguir.

### Fase 1: base de datos (hecha)

Solo `supabase/` y documentación. No cambió ninguna pantalla ni Dexie.

- `supabase/schema.sql`
- `supabase/pruebas_roles.sql` (nuevo)
- `docs/PLAN_ROLES_Y_MEJORAS.md`
- `DEPLOY.md`

### Fase 2: teléfono, sincronización en los dos sentidos y roles en la app

Es la más grande. Conviene hacerla en dos partes, con una revisión entre ellas.

**2a. Datos y sincronización**

- `src/lib/db/types.ts`
- `src/lib/db/dexie.ts`
- `src/lib/db/meta.ts` (nuevo)
- `src/lib/db/backup.ts` (nuevo)
- `src/lib/db/milk.ts`
- `src/lib/sync/sync-engine.ts`
- `src/lib/sync/pull.ts` (nuevo)
- `src/lib/sync/supabase-backend.ts`
- `src/lib/images/photo-url.ts`
- `src/components/sync-provider.tsx`
- `src/components/backup-panel.tsx` (nuevo)
- `src/app/cuenta/page.tsx`
- `tests/sync.test.ts`
- `tests/milk.test.ts`
- `tests/pull.test.ts` (nuevo)
- `tests/migration.test.ts` (nuevo)
- `tests/backup.test.ts` (nuevo)

**2b. Roles en las pantallas**

- `src/lib/auth/permissions.ts` (nuevo)
- `src/lib/auth/use-role.ts` (nuevo)
- `src/lib/sync/auth.ts`
- `src/lib/sync/members.ts` (nuevo)
- `src/components/cuenta/members-panel.tsx` (nuevo)
- `src/components/cuenta/link-farm.tsx` (nuevo)
- `src/components/sync-panel.tsx`
- `src/app/cuenta/page.tsx`
- `src/app/ganado/page.tsx`
- `src/app/ganado/ficha/page.tsx`
- `src/app/salud/page.tsx`
- `src/app/leche/page.tsx`
- `src/lib/export/milk-excel.ts`
- `src/components/ficha/status.tsx`
- `src/lib/db/animals.ts`
- `src/lib/db/health.ts`
- `tests/permissions.test.ts` (nuevo)
- `e2e/roles.spec.ts` (nuevo)
- `CLAUDE.md`
- `DEPLOY.md`

**Listo cuando:** los datos v3 siguen intactos en v4, un respaldo se puede restaurar, el empleado entra con su código y
registra sin señal, el dueño lo ve después, y el empleado no puede dar de baja ni ver dinero.

**Para no olvidar:** las solicitudes se suben con `ignoreDuplicates` (no se pueden actualizar), y al leer
`invitaciones_hacienda` hay que nombrar las columnas, porque `select *` falla a propósito por la huella.

### Fase 3: Búsqueda

Hoy el mismo filtro está copiado en 4 sitios y distingue tildes: "nata" no encuentra "Ñata". La búsqueda por foto
siempre muestra las 5 mejores, aunque el parecido sea bajo. Propuesta: un solo buscador que ignore tildes y un aviso
cuando ninguna foto se parezca lo suficiente.

- `src/lib/search/animals.ts` (nuevo)
- `src/app/page.tsx`
- `src/app/ganado/page.tsx`
- `src/components/animal-picker.tsx`
- `src/components/salud/select-animals.tsx`
- `src/components/home/visual-search.tsx`
- `src/lib/images/visual-search.ts`
- `tests/search.test.ts` (nuevo)
- `tests/visual.test.ts`
- `e2e/offline.spec.ts`

### Fase 4: Peso IA

Dos fallos vistos en el código: la vara no acepta coma decimal (`100,5`) aunque la cinta sí, y un error del primer paso
puede reaparecer en la foto de atrás. Propuesta: corregirlos y mostrar el último peso del animal junto al resultado.
La fórmula y el margen no cambian.

- `src/app/peso/page.tsx`
- `src/lib/weight/zoometry.ts`
- `tests/zoometry.test.ts`
- `e2e/offline.spec.ts`

### Fase 5: Ganado

Al tocar Vacas, Toros o Terneros en Inicio siempre se abre la lista completa. Propuesta: abrirla ya filtrada, mostrar
el semáforo en las tarjetas, avisar si falla al editar y mostrar en la ficha quién registró al animal.

- `src/app/ganado/page.tsx`
- `src/app/ganado/ficha/page.tsx`
- `src/app/page.tsx`
- `src/components/ficha/edit.tsx`
- `src/lib/sync/members.ts`
- `e2e/offline.spec.ts`

### Fase 6: Salud y cierre

Al guardar en grupo, cada animal se guarda por separado. Si algo falla a la mitad, unos quedan registrados y otros no,
y al repetir se duplican. Propuesta: guardar todo o nada, llenar Responsable con el nombre del usuario (editable) y
pedir primero qué se va a registrar antes de mostrar el resto. También se actualiza la documentación.

- `src/app/salud/page.tsx`
- `src/lib/db/health.ts`
- `src/lib/db/repro.ts`
- `tests/health.test.ts`
- `tests/milk.test.ts` (ahí están las pruebas de preñez)
- `e2e/offline.spec.ts`
- `README.md`
- `CLAUDE.md`
- `DEPLOY.md`

### Lo que no se toca en ninguna fase

`vitest.config.mts`, `playwright.config.ts`, `package.json`, `AGENTS.md` y el service worker (`src/app/sw.ts`). No hacen
falta librerías nuevas.

## 6. Por confirmar antes de la Fase 2

1. **Leche para el empleado:** ¿está bien que vea solo los litros, sin precio ni dinero?
2. **Respaldo en archivo:** no estaba en el pedido. Se recomienda porque protege los datos `Sin respaldo`.
3. **Fases 3 a 6:** ¿van estos ajustes o ya tienes otros definidos? Esto no bloquea la Fase 2.
