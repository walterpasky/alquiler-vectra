# Guía de despliegue: Supabase + GitHub Pages

Objetivo: dejar la app accesible desde internet (HTTPS) en tu computadora y en tu celular.

- **Frontend**: GitHub Pages (gratis).
- **Datos, login y tiempo real**: Supabase (plan gratuito).
- No hace falta servidor, VPS ni tarjeta de crédito.

Tiempo estimado: 10–15 minutos. Somos dos usuarios: **dueño** (`walter`) y **conductor** (`jonathan`).

> **✅ Ya aplicada (27/12/2026).** La instancia actual está publicada en **https://walterpasky.github.io/alquiler-vectra/** (repo `walterpasky/alquiler-vectra`, proyecto Supabase `zlntmipnmqxtemavhwat`). No hace falta repetir estos pasos para usar la app. Esta guía queda como documentación para recrearla o entender la configuración; ver también [INSTANCIA_PUBLICADA.md](INSTANCIA_PUBLICADA.md).

---

## Antes de empezar

Necesitás:

- Una cuenta de **Supabase** (https://supabase.com/dashboard).
- Una cuenta de **GitHub** (https://github.com).
- **Node 24+** y **pnpm 11+** para probar localmente y, si usás los scripts, para provisionar usuarios/datos.
- Git instalado (o GitHub Desktop) para subir el repo. En este equipo no estaba instalado: se puede instalar con `winget install Git.Git` o bajar https://git-scm.com/download/win.

> Los nombres de botones de Supabase pueden variar levemente con el tiempo; las secciones son **Project Settings → API**, **SQL Editor**, **Authentication → Users** y **Authentication → Providers**.

---

## Paso 1 — Crear el proyecto Supabase

1. Entrá a https://supabase.com/dashboard → **New project**.
2. Nombre sugerido: `alquiler-vectra`.
3. Elegí una región cercana (por ejemplo, São Paulo / `sa-east-1`).
4. Generá una **Database Password** larga y guardala en tu gestor de contraseñas (la vas a usar sólo para la conexión Postgres; no es la contraseña de los usuarios de la app).
5. **Create new project** y esperá 1–2 minutos hasta que el proyecto esté activo.

### 1.1 Ejecutar el esquema y los datos iniciales

#### Opción A — Desde el SQL Editor (la más simple)

1. Abrí **SQL Editor → New query**.
2. Copiá todo el contenido de [`supabase/01_schema.sql`](../supabase/01_schema.sql) → pegá → **Run**.
   - Debe terminar en `Success`. Crea tablas, triggers, políticas RLS y agrega las tablas a la publicación de Realtime.
3. Abrí **New query** de nuevo, copiá [`supabase/02_seed.sql`](../supabase/02_seed.sql) → **Run**.
   - Debe terminar en `Success`. Inserta:
     - el contrato,
     - la UF 2340 (nov–dic 2026),
     - la tasa 2,361 % mensual,
     - las 52 semanas con sus cuotas y los peajes iniciales,
     - los 5 pagos de las semanas 1–5.
4. Los dos archivos son idempotentes: se pueden volver a ejecutar sin perder datos.

#### Opción B — Script local por Postgres

1. En Supabase: botón **Connect** (arriba) → **Connection strings** → **Session pooler** (usa IPv4; recomendado).
2. Copiá la URI que empieza con `postgresql://postgres.xxxx:...@aws-...pooler.supabase.com:5432/postgres`. Reemplazá `[YOUR-PASSWORD]` por la contraseña de la base (si tiene caracteres como `@ : /`, hay que URL-encodeados).
3. Creá un archivo **`.env.provision.local`** en la raíz del proyecto (está ignorado por git) con:

```dotenv
SUPABASE_DB_URL=postgresql://postgres.xxxx:CLAVE@aws-...pooler.supabase.com:5432/postgres
```

4. Corré:

```powershell
node --env-file=.env.provision.local scripts/apply-sql.mjs
```

Tiene que mostrar `Aplicado: supabase/01_schema.sql`, `02_seed.sql` y los conteos: `weeks 52, payments 5, uf_rates 1, interest_rates 1`.

### 1.2 Configurar Authentication

En Supabase → **Authentication**:

1. **Providers → Email**: debe estar habilitado (viene así por defecto).
2. Desactivá **Allow new users to sign up** (que nadie se registre solo).
3. No hace falta configurar Email/SMTP ni confirmación: los dos usuarios se crean con la Admin API/panel y quedan confirmados.
4. En **URL Configuration** no hace falta cambiar nada: usamos usuario/contraseña, no enlaces mágicos.

> **Usuario + contraseña, sin email visible:** la app convierte el usuario `walter` en el email interno `walter@alquiler.local` (el dominio se configura con `VITE_AUTH_EMAIL_DOMAIN`). Los usuarios nunca ven ni usan ese email. Si cambiás de dominio, el dominio debe quedar igual para crear usuarios y para el login.

### 1.3 Crear los usuarios de la app

#### Opción A — Script (recomendada)

En Supabase → **Project Settings → API** copiá:

- **Project URL**
- **service_role** (en *Project API keys*; es secreta; también puede aparecer como *Secret keys*).

Creá **`.env.provision.local`** (ignorado por git) con:

```dotenv
SUPABASE_URL=https://xxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
AUTH_EMAIL_DOMAIN=alquiler.local

OWNER_USERNAME=walter
OWNER_NAME=Walter Pascual
OWNER_PASSWORD=ELEGILA_VOS_AL_MENOS_8_CARACTERES

DRIVER_USERNAME=jonathan
DRIVER_NAME=Jonathan Torrel
DRIVER_PASSWORD=OTRA_CLAVE_DISTINTA_AL_MENOS_8_CARACTERES
```

> Si ya tenías `SUPABASE_DB_URL` en el archivo (Opción B del paso 1.1), agregá las líneas nuevas al mismo archivo.

Corré:

```powershell
node --env-file=.env.provision.local scripts/provision-users.mjs
```

El script crea/actualiza los dos usuarios en Auth (confirmados) y hace upsert de sus filas en `public.profiles` con el rol correcto. **No imprime las contraseñas.**

#### Opción B — Por panel, sin script

1. **Authentication → Users → Add user → Create new user**:
   - Email: `walter@alquiler.local` · contraseña: la del dueño · tildá **Auto Confirm User** (o el equivalente a confirmar).
   - Repetí con `jonathan@alquiler.local` y otra contraseña.
2. En **SQL Editor** ejecutá (después de crear ambos usuarios en Auth):

```sql
insert into public.profiles (id, username, display_name, role)
select id, 'walter', 'Walter Pascual', 'owner'
from auth.users where email = 'walter@alquiler.local'
on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, role = excluded.role;

insert into public.profiles (id, username, display_name, role)
select id, 'jonathan', 'Jonathan Torrel', 'driver'
from auth.users where email = 'jonathan@alquiler.local'
on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, role = excluded.role;
```

> Si el usuario de Auth existe pero no tiene fila en `profiles`, la app lo desloguea y avisa. La fila es obligatoria.

### 1.4 Copiar las claves públicas al frontend

En **Project Settings → API** copiá:

- **Project URL** → variable `VITE_SUPABASE_URL`
- **anon / public / publishable key** → variable `VITE_SUPABASE_ANON_KEY`
  (según la versión de Supabase puede llamarse *anon public* o *Publishable key*; sirve cualquiera de esas claves **públicas**).

**Nunca** pongas acá la `service_role` / secret key.

### 1.5 Probar en local contra Supabase

En la raíz del proyecto creá **`.env.local`**:

```dotenv
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...clave_publica...
VITE_AUTH_EMAIL_DOMAIN=alquiler.local
```

Asegurate de **no** tener `VITE_DEMO=true` (si existe, borralo o comentalo).

```powershell
pnpm install
pnpm dev
```

Abrí http://localhost:5173 → ingresá con `walter` y la contraseña elegida.
Si no carga el contrato, revisá la consola y que hayas ejecutado `02_seed.sql`.
Para probar al conductor, cerrá sesión y entrá con `jonathan`.

También verificá que en el celular conectado a la misma red funcione con la IP local (Vite escucha en `0.0.0.0:5173`; el firewall de Windows puede pedir permiso).

---

## Paso 2 — Subir el código a GitHub

1. Creá un repositorio **público** en GitHub, por ejemplo `alquiler-vectra` (https://github.com/new).
   - GitHub Pages gratuito requiere repo público (o plan que lo permita).
   - `node_modules`, `dist`, `.env.local` y `.env.provision.local` ya están en `.gitignore`.
2. En la carpeta del proyecto (con Git instalado):

```powershell
git init -b main
git add .
git commit -m "Alquiler Vectra KLN989 · v1.0"
git remote add origin https://github.com/TU-USUARIO/alquiler-vectra.git
git push -u origin main
```

> Con GitHub Desktop: Add local repository → elegí la carpeta `alquiler-vectra` → Publish repository → destildá "Keep this code private".
> Tu cuenta de GitHub nunca se comparte con la app: los usuarios de la app son sólo `walter` y `jonathan` en Supabase.

## Paso 3 — Configurar GitHub Pages

En el repositorio → **Settings**:

### 3.1 Source

**Pages → Build and deployment → Source: GitHub Actions**.
(Si aparece "Static HTML", cambialo a **GitHub Actions**.)

### 3.2 Variables o Secrets

**Settings → Secrets and variables → Actions → New repository variable** (o *New repository secret*, el workflow acepta ambos):

| Nombre | Valor |
|---|---|
| `VITE_SUPABASE_URL` | https://xxxxxxxx.supabase.co |
| `VITE_SUPABASE_ANON_KEY` | la clave pública (anon/publishable) |
| `VITE_AUTH_EMAIL_DOMAIN` | opcional; por defecto `alquiler.local` |
| `VITE_BASE_PATH` | opcional; por defecto el workflow usa `/<nombre-del-repo>/` |

- Si tu repositorio se llama `TU-USUARIO.github.io` (sitio de usuario), agregá la variable `VITE_BASE_PATH` con valor `/`.
- Si usás un dominio propio, dejá `VITE_BASE_PATH=/` (o el subdirectorio que corresponda).
- El workflow **falla a propósito** si faltan `VITE_SUPABASE_URL` o `VITE_SUPABASE_ANON_KEY`, para no publicar una app sin configurar.

### 3.3 Disparar el deploy

Al hacer `git push` a `main` ya corre solo (o **Actions → Deploy a GitHub Pages → Run workflow**).
Esperá que termine el job verde. La URL queda en:

- **Actions** → último run → job **deploy** → link de `github-pages`;
- o **Settings → Pages → Your site is live at**: `https://TU-USUARIO.github.io/alquiler-vectra/`.

> El primer deploy puede tardar unos minutos. Si el job falla en `pnpm install --frozen-lockfile`, avisá: hay que actualizar el lockfile.

## Paso 4 — Verificación de humo en producción

Abrí la URL desde el celular (usando datos móviles, no wifi) y desde la computadora:

1. Login del dueño (`walter`). Tiene que verse **Hola, Walter.** y $0 de saldo, 5/5 semanas en fecha y próximo vencimiento **Semana 6 · $407.400**.
2. Abrí Semanas → Semana 5 → tiene que decir **Pagada en fecha**.
3. Abrí la consola del navegador (F12) y verificá que no haya errores rojos.
4. En **Tarifas**, cargá la UF vigente del bimestre siguiente (desde el 1/1: enero–febrero; el valor lo publica ARBA en `infraccionesba.gba.gob.ar/unidad-fija-detalle`).
5. Cargá la tasa de mora que corresponda cuando cambie (en **Tarifas → Agregar tasa**, indicá si es mensual o anual).
6. Probá registrar un pago de $407.400 para la semana 6 → debe quedar **Pagada en fecha** y la próxima a confirmar sería Semana 7.
7. Cerrá sesión y entrá como **conductor**: no tiene que ver botones para modificar nada. Abrí `/tarifas` por URL: te redirige al inicio.
8. Si el conductor está logueado en otro celular, los cambios que haga el dueño aparecen en segundos (Realtime).

### Si algo falla

| Síntoma | Causa probable |
|---|---|
| “Falta configurar la aplicación” | No llegaron `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` al build. Revisá las Variables/Secrets y volvé a correr el workflow. |
| “No se pudo conectar con Supabase” | URL incorrecta o proyecto pausado (los proyectos gratuitos pueden pausarse por inactividad: se reactivan desde el panel). |
| “Usuario o contraseña incorrectos” | Usuario mal escrito, contraseña distinta o el usuario no fue creado. Reejecutá `provision-users.mjs`. |
| “El usuario existe en Auth pero no tiene perfil asignado” | Falta la fila en `profiles`. Reejecutá `provision-users.mjs` o el SQL del paso 1.3B. |
| “La base no tiene contrato…” | Falta ejecutar `02_seed.sql`. |
| Los cambios del dueño no aparecen en el otro dispositivo | Realtime: revisá que las tablas estén en la publicación `supabase_realtime` (lo hace `01_schema.sql`). Recargá la página; el botón **Actualizar** también recarga datos. |
| Error de permisos al guardar | La sesión no es del dueño o `profiles.role` no es `owner`. |

## Paso 5 — Operación y mantenimiento

- **UF**: se carga en **Tarifas → Agregar UF** con fecha de vigencia el 1° del bimestre (1/1, 1/3, 1/5, 1/7, 1/9, 1/11). La app marca las semanas que quedan “a confirmar” si falta el bimestre. El valor de UNIDAD FIJA se consulta en https://infraccionesba.gba.gob.ar/unidad-fija-detalle
- **Tasa de mora**: **Tarifas → Agregar tasa** cuando cambie. Fuente: https://www.bna.com.ar/home/informacionalusuariofinanciero o la página de tasa del BCRA. Cargá la tasa publicada (en %) y elegí mensual (÷30) o anual (÷365). La app usa el doble y la aplica día por día.
- **Backups**: Supabase guarda backups del plan; podés exportar tablas desde el panel. No hay backup propio del frontend porque no guarda datos.
- **Contraseñas**: cada uno puede cambiarla desde **Cuenta → Cambiar contraseña**.
- **Baja de usuario**: Authentication → Users → eliminar. Su perfil se borra por cascada (`profiles.id references auth.users`).
- **Renovación del contrato**: esta v1 tiene 52 semanas desde 26/11/2026. Cuando corresponda renovar hay que decidir cómo modelar el nuevo período (hoy no está previsto en la app).
- **Seguridad de claves**: la `service_role`/secret nunca se sube al repo ni se pega en el chat. Si se filtró, rotala en Supabase. La clave pública puede estar en el bundle: está protegida por RLS.

## Alternativa de hosting

Es una SPA estática (`dist/`). Si preferís Vercel/Netlify/Render, configurá el mismo `pnpm build` y las mismas variables `VITE_*`; con `HashRouter` no hacen falta reglas de rewrite. Para Vercel/Netlify usá `VITE_BASE_PATH=/`. GitHub Pages es la opción recomendada porque ya tenés la cuenta y no requiere servidor.
