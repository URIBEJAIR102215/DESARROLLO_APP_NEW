# Plan: roles (`dueno` / `empleado`) y mejoras. COMPLETADO

> **Estado: completado el 20-dic-2026** (Fases 0 a 6). Queda como registro de lo que se decidió y de dónde está cada
> cosa. Lo único que falta es la prueba contra un Supabase real: `DEPLOY.md`, sección 2.

Creado en la Fase 0 y actualizado en las Fases 1 a 6, el 20-dic-2026. Rama `feat/roles-y-mejoras`, creada desde `0f6d1a8`
(rama local `mejora-auditoria-ux`), que es `main` más el rediseño visual.

| Fase | Estado |
|---|---|
| 0. Plan | Hecha |
| 1. Base de datos: roles, finanzas aparte, solicitudes de baja | Hecha en el repo. **Falta correr `schema.sql` en Supabase** |
| 2. Datos del teléfono, sesión y sincronización | Hecha en el repo. **Falta probarla contra un Supabase real** |
| 3. Control de acceso por rol en la interfaz | Hecha en el repo. Probada con el esquema real en un PostgreSQL local, **no en Supabase** |
| 4. Búsqueda, Peso IA y registro de animales | Hecha en el repo. Probada con el esquema real en un PostgreSQL local, **no en Supabase** |
| 5. Salud: productos con costo por ml, vacunas y preñez | Hecha en el repo. Probada con el esquema real en un PostgreSQL local, **no en Supabase** |
| 6. Cierre y verificación | Hecha: revisión de llaves y fugas, Leche, pruebas y `DEPLOY.md` |

**Cómo leerlo.** La sección 1 describe la app como estaba al empezar. La 2.1 es lo que está en `supabase/schema.sql` y
la 2.2 lo que hace la app. La sección 5 lista lo hecho en cada fase; lo que no se hizo está marcado como propuesta.

## 1. Cómo estaba al empezar

- No existían los roles ni la hacienda: cada usuario veía solo lo suyo.
- La sincronización solo subía. Dos personas no podían ver los datos del otro.
- La app funcionaba sin sesión, y eso **se mantiene**: sin cuenta se trabaja en modo local.
- En esta copia no hay `.env.local`: la app local no está conectada a Supabase y por eso muestra `Sin respaldo`.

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

### 2.2 Dexie (teléfono, hecho en la Fase 2)

**Cada cuenta tiene su propia base.** `gestion-ganadera` guarda los datos sin cuenta, los de siempre. Al entrar, la app usa
`gestion-ganadera-<usuario>`. Por eso nada se mezcla solo y cerrar sesión borra una base sin tocar la otra.

**Versión 4.** Las tablas de la versión 3 no se borran.

| Grupo | Tablas | En el teléfono de un empleado |
|---|---|---|
| Operativas | `animals`, `weight_records`, `health_records`, `reproductive_events`, `registros_leche`, `productos_salud`, `solicitudes_baja` | Se descargan |
| Dinero | `expenses`, `precios_leche`, `precios_productos_salud`, `finanzas_leche`, `costos_salud` | Vacías: ni se piden a la nube ni se dejan guardar |
| Internas | `photos`, `sync_queue`, `visual_signatures`, `meta` (hasta dónde bajó cada tabla) | Igual |
| Copia vieja | `milk_records` | No aplica |

- **Leche:** la migración separa litros y precio, y guarda un precio solo cuando cambia. Un día que no tenía precio toma el
  último anterior, igual que en la nube.
- **Productos y costos de salud:** ya se guardan y se descargan, pero ninguna pantalla los usa todavía.
- **`photo_cache` no se hizo:** las fotos de otra persona necesitan señal para verse. Queda pendiente.

### 2.3 Sesión y sincronización (hecho en la Fase 2)

| Situación | Qué hace la app |
|---|---|
| Abrir sin señal | Usa la cuenta y el rol guardados en el teléfono |
| Antes de cada sincronización | Pregunta a la nube con `mi_acceso()`. Si está desactivado, no sube ni baja nada y conserva lo pendiente |
| Un dueño pasa a empleado | Borra el dinero de ese teléfono antes de seguir |
| Orden | Primero baja y luego sube, para no revivir animales borrados |
| Cambio local sin subir | La descarga no lo pisa. Si se edita mientras sube, se vuelve a subir |
| Mismo día de leche en dos teléfonos | Queda un registro: el que se editó al último |
| Primer ingreso del dueño con datos `Sin respaldo` | Pregunta si los vincula. Si dice que no, quedan aparte y puede hacerlo después en Respaldo |
| Primer ingreso de un empleado con datos en el teléfono | Nunca se vinculan. Quedan aparte |
| Cerrar sesión | Avisa si hay cambios sin subir. Al confirmar, borra la base de esa cuenta |
| Sesión vencida | Pide entrar otra vez con el mismo correo, sin perder nada |

- El service worker ya no guarda respuestas de Supabase: ahí habrían quedado los precios después de cerrar sesión.
- El selector `Dueño` / `Empleado` aparece en Respaldo solo con `npm run dev` y sin Supabase.

## 3. Qué puede hacer cada rol

Así quedó en la base de datos y en la app.

| Acción | `dueno` | `empleado` |
|---|---|---|
| Ver ganado, ficha, alertas, calendario | Sí | Sí |
| Registrar animales y nacimientos, editar datos y foto | Sí | Sí |
| Registrar salud, preñez y peso | Sí | Sí, sin costos |
| Registrar litros de leche | No en la app | Sí, sin precio ni dinero |
| Dar de baja o volver a activo | Sí | No. Envía una solicitud |
| Borrar registros | Sí, animales desde la ficha | No |
| Ver y registrar gastos, precios y cierres | Sí | No |
| Invitar, desactivar y reactivar empleados | Sí | No |

- **Leche cambia para el empleado.** Su pestaña no muestra precio, total, resumen del mes ni Excel. Para el dueño
  se ve igual.
- **Sin señal:** el último rol conocido queda guardado en el teléfono. Al cerrar sesión, el teléfono vuelve al modo local,
  ya sin los datos de la hacienda.
- **Límites al desactivar:** la nube se corta en la siguiente consulta. Lo ya descargado sigue en el teléfono hasta que la
  app lo quite, y los enlaces de fotos ya abiertos duran hasta 1 hora.
- **Dinero en las notas:** el detalle de una venta se guarda en `animals.notes`, que el empleado descarga. El formulario ya
  no sugiere escribir el precio, pero **los precios escritos antes ahí siguen visibles** para los empleados.

## 4. Riesgos

### 4.1 Datos locales existentes (`Sin respaldo`)

| # | Riesgo | Qué haremos |
|---|---|---|
| 1 | **Los datos viven solo en ese navegador.** Borrar los datos del sitio los elimina. Tampoco pasan de `localhost:3000` al link de Vercel, porque cada dirección tiene su propia base | La migración a v4 no borra nada. El respaldo en archivo no se pidió en la Fase 2 y sigue pendiente |
| 2 | **Se pierden ediciones hechas durante la subida.** Comprobado con una prueba temporal: si editas un animal mientras sube, la cola queda vacía y la nube se queda con la versión vieja. Cuando exista la descarga, esa versión vieja pisaría la buena | Hecho: solo sale de la cola si la fila no cambió durante la subida |
| 3 | **Entrar con la cuenta equivocada sube todo a esa cuenta.** La cola no guarda de quién son los datos. Un empleado con animales de prueba los metería en la finca del dueño | Hecho: cada cuenta tiene su base y vincular siempre se pregunta |
| 4 | **La descarga puede pisar cambios sin subir** | Hecho: no reemplaza filas que estén en `sync_queue` |
| 5 | **La subida manda la fila completa.** Un teléfono atrasado puede revivir un animal que el dueño ya vendió | Hecho en la base: un empleado no cambia el estado. En lo demás gana el último que sube, y queda en `actualizado_por` |
| 6 | **Leche doble.** "Un registro por día" solo se cumple dentro de un teléfono: dos teléfonos crean ids distintos y los litros se sumarían dos veces | Hecho: la fila local toma el id de la nube antes de subir. La base tiene el `unique` |
| 7 | **Días de leche repetidos en la nube** | Hecho: se copia el más reciente a `registros_leche`, el archivo avisa cuántos hay y los demás siguen en `milk_records` |
| 8 | **App nueva con esquema viejo.** Si faltan las columnas, todas las subidas fallan | Correr `schema.sql` antes de publicar y hacerlo repetible, como ahora |
| 9 | **Volver a una versión anterior.** En una prueba temporal con base simulada, los datos pasaron de v3 a v4 y se abrieron otra vez con v3 | Hecho en Chromium real: la v3 vuelve a abrir la base. Lo registrado en v4 no se vería en v3 |
| 10 | **Fotos sin señal.** No hay aretes, así que un empleado sin miniaturas no reconocería al animal | Pendiente: tabla `photo_cache` |
| 11 | **Un teléfono atrasado puede revivir un animal borrado** al volver a subirlo | Hecho: descarga antes de subir y respeta `registros_borrados` |
| 12 | **Leche en dos tablas.** La app publicada hoy todavía sube a `milk_records` | Volver a correr `schema.sql` justo antes de publicar esta versión: copia solo lo nuevo |

El respaldo a la nube sigue necesitando correos. El servicio incluido en Supabase solo escribe a miembros del proyecto
y con un límite bajo (ver `DEPLOY.md`), así que **para que entre un empleado real hace falta configurar SMTP**.

### 4.2 Pruebas

| Prueba | Qué cubre |
|---|---|
| `tests/migration.test.ts` | Paso de v3 a v4 sin perder datos, fotos ni pendientes |
| `tests/pull.test.ts` | Dos teléfonos con una nube falsa: roles, acceso, choques y solicitudes |
| `tests/session.test.ts` | Primer ingreso, vínculo, cierre de sesión y selector de rol |
| `e2e/roles.spec.ts` | En Chromium: base v3 real y un empleado sin señal |
| `e2e/offline.spec.ts` y las demás | Lo que ya existía, que sigue pasando |
| `supabase/pruebas_roles.sql` | Permisos en la base. Vitest no puede comprobarlos |
| `tests/permisos.test.ts` | Eliminar, responder solicitudes, empleados e invitaciones |

En la Fase 3 también se probó con dos navegadores (dueño y empleado) contra `schema.sql` en un PostgreSQL local, con los
correos y las fotos simulados. Esa prueba no quedó en el repo porque necesita PostgreSQL instalado.

**Lo que falta:** la app nunca se ha conectado a un Supabase real con este esquema.

## 5. Archivos por fase

`(nuevo)` marca los que se crean. Lo que no aparece en una fase no se toca en esa fase. Cada una termina con
`npm run check` y `npm run e2e`, y espera tu confirmación antes de seguir.

### Fase 1: base de datos (hecha)

Solo `supabase/` y documentación. No cambió ninguna pantalla ni Dexie.

- `supabase/schema.sql`
- `supabase/pruebas_roles.sql` (nuevo)
- `docs/PLAN_ROLES_Y_MEJORAS.md`
- `DEPLOY.md`

### Fase 2: datos del teléfono, sesión y sincronización (hecha)

Sin rediseño. Las pantallas solo cambiaron de dónde leen y qué se oculta al empleado.

- **Nuevos:** `src/lib/auth/session.ts`, `src/lib/auth/access.ts`, `src/lib/db/milk-migration.ts`, `src/lib/db/solicitudes.ts`,
  `src/lib/sync/pull.ts`, `src/components/cuenta/session-panel.tsx`, `src/components/ficha/baja-request.tsx`
- **Datos y sincronización:** `src/lib/db/` (`types`, `dexie`, `repository`, `milk`, `animals`, `health`), `src/lib/sync/`
  (`sync-engine`, `supabase-backend`, `auth`, `queue-view`), `src/app/sw.ts`
- **Pantallas:** `src/app/` (`cuenta`, `leche`, `salud`, `ganado/ficha`), `src/components/` (`sync-provider`, `sync-panel`,
  `sync-indicator`, `ficha/status`, `export/excel-button`), `src/lib/export/` (`excel`, `milk-excel`)
- **Pruebas:** las de la sección 4.2 y `tests/fake-cloud.ts`

### Fase 3: control de acceso por rol en la interfaz (hecha)

| Pantalla | `dueno` | `empleado` |
|---|---|---|
| Acceso (al abrir, si la nube está conectada y nadie ha entrado) | Entra con su correo. Si hay datos `Sin respaldo`, se le pregunta si los vincula | Entra con su correo; la primera vez canjea su código |
| Inicio | Resumen y bandeja de solicitudes: aprobar o rechazar con nota | Resumen |
| Ganado | Baja (venta, muerte, salida) y **Eliminar definitivamente** | **Solicitar baja** con motivo, fecha, nota y foto, y la lista **Mis solicitudes de baja** |
| Leche | Resumen, detalle de cada día, Excel y precio por litro con su fecha. No registra litros (23-dic-2026) | Solo día, litros, foto y notas |
| Respaldo | Empleados: crear y anular códigos, desactivar y activar | Su cuenta |

- **Nadie se registra como dueño.** Un correo sin hacienda no entra; la hacienda la crea quien administra Supabase.
- **Ya no existe "Seguir sin cuenta"** (23-dic-2026, pedido del dueño): con la nube conectada siempre se entra con correo. Los datos
  de antes siguen en el teléfono y el dueño puede vincularlos al entrar.
- **Un correo = una cuenta = un rol.** El código de invitación se pide solo si el correo no está en ninguna hacienda. En otro
  teléfono basta el correo. Si se toca el botón del otro rol, la app avisa y entra con el rol registrado.
- **Responder una solicitud necesita señal.** Antes se sube lo pendiente, para que una edición atrasada no deshaga la baja.
- **Aprobar un error de registro borra el animal** con su historial, después de confirmar.
- **Empleado desactivado:** la app se le bloquea cuando su teléfono se conecta. Lo descargado sigue guardado en ese teléfono
  hasta que cierre sesión.
- Estos permisos guían a la persona. La protección real está en la base.

Archivos nuevos: `src/components/cuenta/` (`access-gate`, `access-panel`, `empleados-panel`), `src/components/solicitud.tsx`,
`src/components/home/solicitudes-bandeja.tsx`, `src/components/ficha/delete-animal.tsx`, `src/lib/db/borrar.ts`,
`src/lib/sync/` (`empleados`, `resolver`) y `tests/permisos.test.ts`.

### Fase 4: búsqueda, Peso IA y registro de animales (hecha)

**Búsqueda (Inicio).** Sin filtro por edad. Queda urgencia y tres órdenes: Nombre (A–Z), Edad: más joven primero y Edad:
mayor primero. Los que no tienen fecha de nacimiento van al final. La lista aparece al abrir los filtros.

**Peso IA.** Es una calculadora: no pide el animal ni guarda fotos o resultados. Muestra una guía antes de las fotos, y al
final lb, kg, margen y una edad aproximada. El cálculo se hace en el teléfono, así que funciona sin internet.

- **Edad:** sale del peso y su margen, comparados con las tablas de terneras lecheras de EE. UU. de
  [Penn State Extension](https://extension.psu.edu/growth-charts-for-dairy-heifers). La edad menor usa las Holstein que más
  crecen y la mayor, las Jersey promedio. No hay una tabla propia de ganado ecuatoriano: en pastoreo puede tener más edad.
- Los pesos estimados que ya estaban guardados siguen en la ficha. Se quitó el ajuste con báscula, que necesitaba guardarlos.
- Se corrigieron la vara con coma decimal (`100,5`) y el error de un paso que aparecía en otro.

**Ganado.** Un solo botón, Registrar Animal, para nacimiento, compra o lo que ya estaba.

| Dato | Cómo se llena |
|---|---|
| Sexo | Vaca es hembra y toro es macho. En terneros es obligatorio elegir |
| Estado | `activo` por defecto. Solo el dueño puede elegir otro |
| Edad | Obligatoria: fecha exacta o edad aproximada, que se muestra con "Aprox." |
| Precio de compra | Opcional y solo del dueño. Se guarda en `expenses` como gasto del animal |

**Base de datos:** `animals.origin` acepta `compra` y hay una columna nueva, `nacimiento_aprox`. Hay que correr `schema.sql`
antes de publicar esta versión; si no, la subida de animales falla.

Archivos nuevos: `src/lib/search/ordenar.ts`, `src/lib/weight/edad.ts`, `src/components/ficha/nacimiento-field.tsx` y
`tests/ordenar.test.ts`.

### Propuestas que quedaron fuera

- **Búsqueda:** un solo buscador que ignore tildes ("nata" no encuentra "Ñata") y un aviso cuando ninguna foto se parezca.
- **Ganado:** abrir la lista ya filtrada al tocar Vacas, Toros o Terneros, y mostrar en la ficha quién registró al animal.

### Fase 5: Salud (hecha)

**Pantalla.** Los 3 apartados son tarjetas cuadradas en una fila (Desparasitar / Vitamina, Vacunación, Preñez). Al elegir
uno aparece su título completo. Ningún apartado tiene ya el campo manual "Costo".

**Desparasitación y Vitamina.** Cada producto tiene su nombre "(coloca el nombre del producto)" y al lado los ml aplicados
(1 cc = 1 ml). En "Adicional" van los ml totales del frasco y el precio del frasco completo, este solo para el dueño.

| Pieza | Dónde queda |
|---|---|
| Catálogo con memoria | `productos_salud` (nombre, categoría, ml del frasco). El empleado también agrega y corrige ml |
| Precio | `precios_productos_salud`, solo el dueño. Vale desde la fecha de la aplicación |
| Aplicación | `health_records.product_name` (nombre_producto) y `dosis_ml` (ml_aplicados) |
| Foto fija del costo | `costos_salud`: `ml_frasco` (ml_frasco_snapshot), `precio_frasco` (precio_frasco_snapshot) y `costo_total` (costo_calculado) |

- **Fórmula:** `costo = precio_frasco / ml_frasco × ml_aplicados`. Sin precio, sin ml o con 0 ml queda `null` y se muestra
  "Pendiente de precio", nunca $0,00. Un precio nuevo no cambia lo ya calculado.
- El servidor calcula el costo (función `congelar_costo_salud`). En el teléfono del dueño se calcula igual para verlo sin
  señal; al bajar, manda el del servidor. Si el dueño pone el precio después, se completan las aplicaciones pendientes.
- Al escribir un producto ya usado se sugieren sus ml del frasco, la última dosis y (al dueño) su precio. **Repetir último
  producto** llena el último desparasitante y/o vitamina con su dosis.
- El costo de salud se suma en la sección Gastos de la ficha. Los gastos de salud viejos (costo manual) siguen en `expenses`.
- Si se pone el precio sin los ml totales, la app pide los ml en vez de perder el precio.

**Vacunación.** Lista sugerida en `src/lib/salud/vacunas.ts`, más las vacunas ya escritas; se puede escribir otra.

**Preñez.** Hembras activas de 15 meses o más (o vacas sin fecha). Selector Monta natural / Inseminación artificial (IA).
En monta, el toro debe ser un macho activo de 14 meses o más (o toro sin fecha); si no hay ninguno, se ofrece Registrar
Animal. En inseminación se escribe el código o nombre de la pajilla. Las dos edades están en `src/lib/salud/elegibles.ts`.

**Base de datos:** `reproductive_events.metodo_servicio`, `costos_salud.precio_frasco` y `ml_frasco`, la función de costo y
las políticas del catálogo cambiaron. Hay que correr `schema.sql` antes de publicar.

**No se hizo** (estaba como propuesta y no entró en lo pedido): guardar el grupo todo o nada y llenar Responsable solo.

Archivos nuevos: `src/lib/db/productos.ts`, `src/lib/salud/vacunas.ts`, `src/lib/salud/elegibles.ts`,
`src/components/salud/producto-field.tsx` y `tests/salud-productos.test.ts`.

### Lo que no se toca en ninguna fase

`vitest.config.mts`, `playwright.config.ts`, `package.json` y `AGENTS.md`. No hacen falta librerías nuevas.

### Fase 6: cierre y verificación (hecha)

- **Llaves:** no hay ninguna `service_role` ni `sb_secret_` en `src/`, `.env.example` ni en el build (`.next/static`). La
  única coincidencia en el build es el código de `@supabase/supabase-js`, que revisa el prefijo de la llave que recibe.
- **Dinero y empleado:** el precio de leche, sus totales y su Excel; el precio de compra; los gastos; y el precio del
  frasco y el costo de salud solo se muestran y se guardan con rol `dueno`. Lo protegen tres capas: la pantalla,
  `saveRecord` (rechaza `TABLAS_FINANCIERAS`) y RLS en la nube (`pruebas_roles.sql`). La descarga del empleado nunca pide
  esas tablas.
- **Leche** respecto a `0f6d1a8`: mismo diseño y mismos campos. Solo cambió el aislamiento (el empleado no ve precio,
  total del día, resumen del mes, lista de días ni Excel), los datos salen de `registros_leche` + `precios_leche`, y el
  dueño ve una línea más en la ayuda del precio ("El de este día rige desde el ...").
- **Pruebas nuevas:** aislamiento en Salud (`tests/salud-productos.test.ts` y `e2e/roles.spec.ts`). Ya estaban: fórmula y
  foto fija del costo, edades de Preñez, ordenamiento (`tests/ordenar.test.ts`), aislamiento por rol y cola de
  solicitudes sin señal (`tests/pull.test.ts`).
- `DEPLOY.md` sección 2: SQL, cuenta de dueño, empleado de prueba y PC + celular con túnel HTTPS.

## 6. Propuestas que quedan (opcionales)

1. Guardar el registro en grupo todo o nada y llenar Responsable con el nombre del usuario.
2. Respaldo en archivo para los datos `Sin respaldo`.
3. Vacunas: Ecuador dejó de vacunar contra la fiebre aftosa en enero de 2026. Sigue en la lista para registrar vacunas
   pasadas; se quita en `src/lib/salud/vacunas.ts`.
