# Cómo publicar Mi Ganado

Esta guía lleva la app desde el repositorio hasta un link `https://...` que se instala en el celular.
Todo sale gratis con los planes free de Supabase y Vercel. Tiempo aproximado: 30–40 minutos la primera vez.

> Revisado el 20-dic-2026 (roles, costos de salud y preñez) y probado con `npm run check`, `npm run e2e` y el esquema real
> en un PostgreSQL 18 local. **Todavía no se ha probado contra un proyecto real de Supabase**: la sección 2 es esa prueba.
> Los menús de Supabase y Vercel cambian seguido: si un nombre no coincide, busca la opción parecida.

## 0. Antes de empezar

- Node 20 o más nuevo (`node -v`).
- Una cuenta de GitHub con este repo, una de [Supabase](https://supabase.com) y una de [Vercel](https://vercel.com)
  (puedes entrar a Vercel con la misma cuenta de GitHub).
- En tu compu, todo verde:

```bash
npm ci
npm run check   # tipos + lint + pruebas + build
npm run e2e     # prueba completa sin internet (la 1.ª vez: npx playwright install chromium)
```

## 1. Supabase (la nube)

1. **Crear el proyecto:** New project → nombre `mi-ganado` → región más cercana (para Ecuador, `South America (São Paulo)`
   o `East US`) → guarda la contraseña de la base en un lugar seguro.
2. **Crear tablas, seguridad y bucket:** SQL Editor → New query → pega TODO `supabase/schema.sql` → Run.
   Debe terminar sin errores. Se puede correr más de una vez sin dañar nada.
   - Comprueba en *Table Editor* que existen `animals`, `registros_leche`, `perfiles` y `solicitudes_baja` (son 18
     tablas en total), y en *Storage* el bucket privado `fotos`.
   - **Si ya tenías datos en la nube**, baja antes un respaldo de la base. El archivo los conserva y deja a cada cuenta
     que ya tenía registros como dueña de su propia hacienda.
   - **Comprobar los permisos (opcional):** en otra consulta pega `supabase/pruebas_roles.sql` → Run. Debe decir "Todas
     las pruebas de roles pasaron". Usa cuentas falsas y no guarda nada.
3. **Inicio de sesión con código (no con link):**
   - Authentication → Sign In / Providers → **Email** activado.
   - Authentication → Email Templates → plantilla **Magic link or OTP** y también **Confirm sign up**: cambia el
     cuerpo para que muestre el código y no el link. Por ejemplo:

     ```html
     <h2>Tu código para Mi Ganado</h2>
     <p>Escribe este código en la app: <strong>{{ .Token }}</strong></p>
     <p>Vence en 1 hora. Si no lo pediste, ignora este correo.</p>
     ```

     Si alguna plantilla deja el link, el usuario puede entrar por ahí y en iPhone eso abre Safari en vez de la app.
   - Authentication → URL Configuration → **Site URL**: pon el link de Vercel cuando lo tengas (sección 3).
   Entrar con cédula necesita además la función `entrar-con-cedula` (`supabase/functions/`): publícala con ese nombre y con
   *Verify JWT* apagado, después de correr `schema.sql` y antes de publicar la app.

4. **Correo para usuarios reales (importante):** el servidor de correo que trae Supabase **solo envía a miembros del
   equipo del proyecto y máximo 2 correos por hora**. Sirve para probar tú, pero no para el ganadero.
   Antes de entregarla, configura un SMTP propio en Authentication → Emails → SMTP Settings (Resend, Brevo, etc.
   tienen plan gratis).
5. **Llaves:** Project Settings → API Keys. Copia:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **Publishable key** (`sb_publishable_...`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   La *Secret key* (`sb_secret_...`) y la *service_role* **nunca** van en la app ni en Vercel: se saltan la seguridad.
   Si tu proyecto es viejo y solo ves la *anon key*, sirve igual en `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (Supabase la retira en 2027, conviene pasarse a la publishable).

6. **Superadmin** (acepta a los dueños nuevos). Usa un correo que no sea dueño ni empleado:
   1. En la app toca *Entrar como administrador* y entra una vez con ese correo y su código. Dirá que todavía no es de administrador.
   2. En SQL Editor:

      ```sql
      select private.hacer_superadmin('correo-del-superadmin@ejemplo.com');
      ```

   3. En la app toca *Usar otro correo*, luego *Entrar como administrador*, y entra otra vez con ese correo: se abre su panel, con *Solicitudes*, *Haciendas* y *Correos*.
      La app no avisa cuando llega una solicitud: hay que abrir el panel para verla.

   4. La primera vez, el panel pide conectar una app de autenticación (Google Authenticator, Contraseñas del iPhone u otra). Hazlo
      enseguida: desde entonces, al entrar pide el código del correo y además el de esa app.

   **Al publicar el segundo factor**, en este orden: primero la app, luego conecta tu app de autenticación en el panel y, cuando ya
   abra, corre `supabase/schema.sql`. Así nunca te quedas afuera.

   **Si pierdes la app de autenticación**, en SQL Editor (te pedirá conectar una nueva):
   `delete from auth.mfa_factors where user_id = (select user_id from private.superadmins where user_id = (select id from auth.users where email = '...'));`

   Para quitarle el permiso:
   `delete from private.superadmins where user_id = (select id from auth.users where email = '...');`

   **Cuentas de dueño:** la persona entra con *Soy el dueño*, envía su nombre, hacienda y teléfono, y espera a que el superadmin
   la acepte. También se puede crear a mano, sin solicitud:
   1. El dueño entra una vez en la app con su correo y su código. Le saldrá el formulario de solicitud: no hace falta llenarlo.
   2. En SQL Editor, con su correo y el nombre de la finca:

      ```sql
      select private.crear_hacienda('correo-del-dueno@ejemplo.com', 'Hacienda La Esperanza');
      ```

   3. En la app cierra y vuelve a abrir, y toca *Continuar*. Si el teléfono ya tenía datos, pregunta si los vincula a la finca.
   4. El nombre se puede cambiar después: el dueño lo hace en *Respaldo > Cambiar nombre*. Si quedó el
      texto de ejemplo, la app se lo pregunta al entrar.

   Los empleados entran con un código de un solo uso: el dueño lo crea en *Respaldo > Colaboradores > Invitar colaborador* y vence
   en 7 días. Se usa solo la primera vez: si cambia de teléfono, entra con su mismo correo y ya.

**Prueba local con la nube:** copia `.env.example` a `.env.local`, pega las dos llaves y corre
`npm run build && npm start`. En **Respaldo** entra con tu correo (uno del equipo del proyecto), escribe el código
y toca *Subir ahora*. En Supabase → Table Editor deben aparecer tus animales y en Storage → `fotos` sus fotos.

## 2. Prueba de punta a punta: PC y celular con túnel HTTPS

Esto prueba dueño y empleado en dos aparatos antes de publicar. El celular necesita `https` (cámara y modo sin internet),
por eso se usa un túnel. Hazlo con los pasos 1.1 a 1.5 ya listos.

1. **Esquema:** SQL Editor → pega TODO `supabase/schema.sql` → Run, aunque ya lo hayas corrido: las Fases 4 y 5 agregaron
   `animals.nacimiento_aprox`, el origen `compra`, `reproductive_events.metodo_servicio`, la foto fija de precio en
   `costos_salud` y los permisos del catálogo de salud. Luego, en otra consulta, `supabase/pruebas_roles.sql` → Run →
   debe decir "Todas las pruebas de roles pasaron".
2. **Correos de prueba:** necesitas dos correos, uno para ti (dueño) y otro para el empleado. Con el correo que trae
   Supabase, los dos deben ser miembros del equipo del proyecto (Organization → Team → Invite) y llegan máximo 2 por hora.
   Si no, configura el SMTP del paso 1.4.
3. **App en la PC, versión de producción:** copia `.env.example` a `.env.local` con tus dos llaves y corre:

   ```bash
   npm run build
   npm start          # queda en http://localhost:3000
   ```

   Usa `npm start` y no `npm run dev`: con `dev` no hay modo sin internet y Next bloquea pedidos que llegan por el túnel.
4. **Túnel HTTPS** (otra terminal). Con Cloudflare, gratis y sin cuenta:

   ```bash
   winget install --id Cloudflare.cloudflared   # solo la primera vez (Windows)
   cloudflared tunnel --url http://localhost:3000
   ```

   Muestra un link `https://algo.trycloudflare.com`. Cambia cada vez que lo abres. Ese link solo sirve mientras la PC y la
   terminal sigan abiertas. No hace falta ponerlo en Supabase, porque se entra con código y no con link.
5. **Tu cuenta de dueño (en la PC):** abre `http://localhost:3000` → *Soy el dueño* → tu correo → código. Saldrá el
   formulario de solicitud. En SQL Editor:

   ```sql
   select private.crear_hacienda('tu-correo@ejemplo.com', 'Hacienda La Esperanza');
   ```

   Recarga la app y toca *Continuar*: en *Respaldo* debe decir "Dueño de La Esperanza". Si ese navegador ya tenía datos `Sin respaldo`,
   pregunta si los vinculas.
6. **Invitar al empleado:** *Respaldo > Colaboradores > Invitar colaborador* → nombre → *Crear código*. Anota el código
   (un solo uso, vence en 7 días).
7. **Empleado en el celular:** abre el link del túnel → *Soy colaborador* → el otro correo → su código → cédula y contraseña →
   el código de invitación (solo la primera vez). Debe ver
   el ganado del dueño y en *Respaldo* "Colaborador de La Esperanza".
8. **Validar la sincronización** (en cada paso toca *Respaldo > Subir ahora* en el aparato que guardó):

   | Quién | Qué hace | Qué debe pasar |
   |---|---|---|
   | Dueño (PC) | Registra una vaca con foto y, en Salud, un desparasitante con 10 ml, 500 ml del frasco y precio 40 | En la ficha: "Costo: $0,80". En Table Editor, `costos_salud` tiene `costo_total` 0.80, `precio_frasco` 40 y `ml_frasco` 500 |
   | Empleado (celular) | Ve la vaca, registra el mismo producto (se sugieren la dosis y los ml) y litros de leche | No aparece ningún precio, costo, total de leche ni Excel de leche. En la nube el costo de su aplicación sale solo |
   | Empleado | Pone modo avión, pide la baja de un animal y quita el modo avión | Queda "Pendiente de subir" y luego "En revisión" |
   | Dueño | Abre Inicio | Ve la solicitud, la aprueba y el animal deja de contar como activo en los dos aparatos |

   En el celular del empleado no debe aparecer nada con `$`. El Table Editor de Supabase muestra todo porque entra como
   administrador: la prueba de que un empleado no lee dinero en la nube es `pruebas_roles.sql` (paso 2.1).
9. Al terminar, cierra la terminal del túnel. Para dejar de usar el empleado de prueba: *Respaldo > Colaboradores* → desactivarlo.

## 3. Vercel (el link público)

1. Vercel → **Add New → Project** → importa `DESARROLLO_APP_NEW` desde GitHub.
2. Framework: **Next.js** (lo detecta solo). Build Command y Output: déjalos por defecto.
3. **Environment Variables:** agrega `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   para *Production* y *Preview* (y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` si activas la sección 3.1).
4. **Deploy.** Al terminar te da un link como `https://mi-ganado.vercel.app`.
5. Copia ese link en Supabase → Authentication → URL Configuration → **Site URL**.
6. Rama de producción: Settings → Git → **Production Branch = `main`**. Cada PR genera su propio link de prueba
   (*Preview*), útil para revisar una fase antes de fusionarla.

> **Ojo con las variables:** Next las mete en el código al momento del build. Si las cambias en Vercel, haz
> *Redeploy* para que tomen efecto.

**Alternativa Netlify:** Add new site → Import from Git → mismas dos variables → Deploy. Netlify detecta Next.js
con su runtime oficial. No la probamos en este proyecto: Vercel es la opción recomendada.

### 3.1 Protección contra bots y correos (antes de abrir la app a todos)

Cualquiera puede pedir un código al correo (sin invitación no ve nada, pero gasta tus correos). Haz estos tres pasos:

1. **Turnstile (casilla "No soy un robot", gratis):**
   - Cloudflare → **Turnstile → Add widget**. Dominio: el de Vercel (por ejemplo `mi-ganado.vercel.app`) y, para probar
     en tu PC, `localhost`. Modo: *Managed*.
   - Copia la **Site key** en Vercel como `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (Production y Preview) y haz *Redeploy*.
   - Supabase → **Authentication → Attack Protection → Enable Captcha protection** → proveedor *Turnstile* → pega la
     **Secret key** de Cloudflare. La Secret key va solo en Supabase, nunca en Vercel ni en `.env`.
   - Hazlo en ese orden: si activas el captcha en Supabase sin la variable en Vercel, nadie podrá pedir el código.
   - Sin la variable, la casilla no aparece y el inicio de sesión funciona igual (así se prueba en local).
2. **SMTP propio:** el correo de prueba de Supabase manda muy pocos mensajes por hora. Supabase → **Authentication →
   Emails → SMTP Settings** con un proveedor (Resend, Brevo, etc.) y un remitente de tu dominio.
3. **Límites de Auth:** Supabase → **Authentication → Rate Limits**. Valores sugeridos: correos por hora según tu
   SMTP (por ejemplo 30), verificaciones de código 30 cada 5 minutos por IP, y deja el intervalo mínimo entre
   códigos al mismo correo en 60 segundos.

### 3.2 Cabeceras de seguridad

`next.config.ts` manda en todas las rutas `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options`,
`Referrer-Policy` y `Permissions-Policy: camera=(self), microphone=(), geolocation=()`. Vercel las respeta porque la app
no es export estático. Para revisarlas: `curl -I https://TU-LINK.vercel.app/` o DevTools → Network → el documento →
*Response Headers*. Si usas un dominio propio para Supabase, la CSP ya lo incluye al leer `NEXT_PUBLIC_SUPABASE_URL`.

## 4. Comprobar que quedó bien (5 minutos)

En el celular, con datos móviles:

1. Abre el link. Debe salir *Mi Ganado* con las 4 pestañas y, al tocar *En línea*, el botón *Peso IA* al final.
2. Navega por Inicio, Ganado, Salud, Peso IA y Respaldo (así quedan guardadas).
3. Pon **modo avión** y recarga: la app abre igual y deja registrar un animal con foto.
4. Quita el modo avión: el indicador "N por subir" baja a 0 en menos de un minuto (con sesión iniciada).
5. En Peso IA toca *Abrir cámara con silueta*: debe pedir permiso de cámara (solo funciona con `https`).

## 5. Instalar en el celular

- **Android (Chrome):** menú ⋮ → **Instalar app** (o "Agregar a pantalla principal").
- **iPhone (Safari):** botón Compartir → **Agregar a pantalla de inicio**. En iPhone tiene que ser Safari.

Queda con ícono propio y abre a pantalla completa, sin barra del navegador.

## 6. Actualizaciones

- Fusionar un PR a `main` → Vercel publica solo.
- El service worker se actualiza solo: la próxima vez que el teléfono abra la app con señal baja la versión nueva.
  Los datos guardados en el teléfono **no se borran** al actualizar.
- **Al publicar la versión con roles:** corre `supabase/schema.sql` justo antes de fusionar, aunque ya lo hayas corrido.
  Así se copia la leche que subió la versión anterior. Quien ya tenía sesión debe abrir Respaldo y tocar *Continuar*.
- Si se cambia `supabase/schema.sql`, corre el archivo otra vez en el SQL Editor **antes** de fusionar (el PR lo avisa).

- **Al publicar la versión con superadmin:** corre `supabase/schema.sql` **antes** de fusionar. La app nueva pregunta a la nube por
  `mi_registro()`, y sin esa función un correo sin hacienda ve un error. La versión anterior de la app sigue funcionando con el esquema nuevo.
- **Al publicar la versión con historial de cambios:** corre `supabase/schema.sql` **antes** de fusionar. Agrega el historial, la lista
  de fotos sin uso y el corte inmediato de sesiones cerradas. La versión anterior de la app sigue funcionando con el esquema nuevo.
- **Al publicar la versión con Eliminar hacienda:** corre `supabase/schema.sql` **antes** de fusionar. Sin eso, el botón Eliminar da un error y no
  borra nada. La versión anterior de la app sigue funcionando con el esquema nuevo.

## 7. Si algo sale mal

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Respaldo dice "La nube todavía no está conectada" | Faltan las variables en Vercel | Agrégalas y haz *Redeploy* |
| No llega el código al correo | Límite de 2/hora o correo fuera del equipo | Configura SMTP propio (paso 1.4) |
| Llega un link en vez de código | Plantilla sin `{{ .Token }}` | Edita las 2 plantillas (paso 1.3) |
| Respaldo muestra un error de permisos o de "row-level security" | `schema.sql` no se corrió completo, o la cuenta no tiene hacienda | Córrelo otra vez, revisa el paso 1.6 y toca *Reintentar lo que falló* |
| Se ve una versión vieja | Caché del service worker | Cierra y abre la app; en PC, Ctrl+Shift+R |
| La cámara no abre | Sitio sin `https` o permiso negado | Usa el link de Vercel; revisa permisos del navegador |
| El link del túnel no abre o da error 502 | `npm start` no está corriendo o se cerró la terminal | Vuelve a correr los dos comandos del paso 2.3 y 2.4 |
| El empleado no ve el ganado | La invitación se canjeó con otro correo o el dueño no subió | *Subir ahora* en el dueño y luego en el empleado |
| Una versión nueva salió mal | | Vercel → Deployments → la anterior → **Promote to Production** |
