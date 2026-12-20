# Cómo publicar Mi Ganado

Esta guía lleva la app desde el repositorio hasta un link `https://...` que se instala en el celular.
Todo sale gratis con los planes free de Supabase y Vercel. Tiempo aproximado: 30–40 minutos la primera vez.

> Revisado el 14-dic-2026 contra la documentación de Supabase y probado con `npm run build` + `npm run e2e`.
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
   - Comprueba en *Table Editor* que existen `animals`, `registros_leche`, `perfiles` y `solicitudes_baja` (son 17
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
   - Authentication → URL Configuration → **Site URL**: pon el link de Vercel cuando lo tengas (paso 2).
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

6. **Crear la cuenta del dueño** (una sola vez, no hace falta si ya tenía datos en la nube). La app no permite hacerse
   dueño, se hace aquí:
   1. El dueño entra una vez en la app con su correo y su código. Le dirá que no está en ninguna hacienda.
   2. En SQL Editor, con su correo y el nombre de la finca:

      ```sql
      select private.crear_hacienda('correo-del-dueno@ejemplo.com', 'Hacienda La Esperanza');
      ```

   3. En la app recarga Respaldo y toca *Continuar*. Si el teléfono ya tenía datos, pregunta si los vincula a la finca.

   Los empleados entrarán con un código de un solo uso que crea el dueño. La base ya lo permite, pero **todavía falta la
   pantalla para invitar**: ver `docs/PLAN_ROLES_Y_MEJORAS.md`.

**Prueba local con la nube:** copia `.env.example` a `.env.local`, pega las dos llaves y corre
`npm run build && npm start`. En **Respaldo** entra con tu correo (uno del equipo del proyecto), escribe el código
y toca *Subir ahora*. En Supabase → Table Editor deben aparecer tus animales y en Storage → `fotos` sus fotos.

## 2. Vercel (el link público)

1. Vercel → **Add New → Project** → importa `DESARROLLO_APP_NEW` desde GitHub.
2. Framework: **Next.js** (lo detecta solo). Build Command y Output: déjalos por defecto.
3. **Environment Variables:** agrega `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   para *Production* y *Preview*.
4. **Deploy.** Al terminar te da un link como `https://mi-ganado.vercel.app`.
5. Copia ese link en Supabase → Authentication → URL Configuration → **Site URL**.
6. Rama de producción: Settings → Git → **Production Branch = `main`**. Cada PR genera su propio link de prueba
   (*Preview*), útil para revisar una fase antes de fusionarla.

> **Ojo con las variables:** Next las mete en el código al momento del build. Si las cambias en Vercel, haz
> *Redeploy* para que tomen efecto.

**Alternativa Netlify:** Add new site → Import from Git → mismas dos variables → Deploy. Netlify detecta Next.js
con su runtime oficial. No la probamos en este proyecto: Vercel es la opción recomendada.

## 3. Comprobar que quedó bien (5 minutos)

En el celular, con datos móviles:

1. Abre el link. Debe salir *Mi Ganado* con las 5 pestañas.
2. Navega por Inicio, Ganado, Salud, Peso IA y Respaldo (así quedan guardadas).
3. Pon **modo avión** y recarga: la app abre igual y deja registrar un animal con foto.
4. Quita el modo avión: el indicador "N por subir" baja a 0 en menos de un minuto (con sesión iniciada).
5. En Peso IA toca *Abrir cámara con silueta*: debe pedir permiso de cámara (solo funciona con `https`).

## 4. Instalar en el celular

- **Android (Chrome):** menú ⋮ → **Instalar app** (o "Agregar a pantalla principal").
- **iPhone (Safari):** botón Compartir → **Agregar a pantalla de inicio**. En iPhone tiene que ser Safari.

Queda con ícono propio y abre a pantalla completa, sin barra del navegador.

## 5. Actualizaciones

- Fusionar un PR a `main` → Vercel publica solo.
- El service worker se actualiza solo: la próxima vez que el teléfono abra la app con señal baja la versión nueva.
  Los datos guardados en el teléfono **no se borran** al actualizar.
- **Al publicar la versión con roles:** corre `supabase/schema.sql` justo antes de fusionar, aunque ya lo hayas corrido.
  Así se copia la leche que subió la versión anterior. Quien ya tenía sesión debe abrir Respaldo y tocar *Continuar*.
- Si se cambia `supabase/schema.sql`, corre el archivo otra vez en el SQL Editor **antes** de fusionar (el PR lo avisa).

## 6. Si algo sale mal

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Respaldo dice "La nube todavía no está conectada" | Faltan las variables en Vercel | Agrégalas y haz *Redeploy* |
| No llega el código al correo | Límite de 2/hora o correo fuera del equipo | Configura SMTP propio (paso 1.4) |
| Llega un link en vez de código | Plantilla sin `{{ .Token }}` | Edita las 2 plantillas (paso 1.3) |
| Respaldo muestra un error de permisos o de "row-level security" | `schema.sql` no se corrió completo, o la cuenta no tiene hacienda | Córrelo otra vez, revisa el paso 1.6 y toca *Reintentar lo que falló* |
| Se ve una versión vieja | Caché del service worker | Cierra y abre la app; en PC, Ctrl+Shift+R |
| La cámara no abre | Sitio sin `https` o permiso negado | Usa el link de Vercel; revisa permisos del navegador |
| Una versión nueva salió mal | | Vercel → Deployments → la anterior → **Promote to Production** |
