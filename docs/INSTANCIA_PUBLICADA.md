# Instancia publicada (27/12/2026)

## URLs

| | |
|---|---|
| **Aplicación** | **https://walterpasky.github.io/alquiler-vectra/** |
| Código (repo público) | https://github.com/walterpasky/alquiler-vectra |
| Supabase | Proyecto `alquiler-vectra` · ref `zlntmipnmqxtemavhwat` · https://zlntmipnmqxtemavhwat.supabase.co · región us-east-1 · org Wallp (Free) |

Podés abrir la app desde cualquier computadora o celular con internet. El repo es público (código y anon key son públicos por diseño); los datos y las acciones están protegidos por Supabase Auth + RLS.

## Usuarios

| Rol | Usuario | Quién |
|---|---|---|
| Dueño (administrador) | `walter` | Walter Pascual |
| Conductor (solo lectura) | `jonathan` | Jonathan Torrel |

Las contraseñas actuales son **frases-pase fáciles de recordar** (cuatro palabras comunes más un número, en minúsculas y separadas por guiones), generadas aleatoriamente. **No están en el repositorio ni en esta guía.** En este equipo están en:

`C:\Users\Walter\OneDrive\Documentos\deepseek-harness\default-workspace\_secrets\credenciales-app.json` y en la versión de lectura fácil `C:\Users\Walter\OneDrive\Documentos\deepseek-harness\default-workspace\_secrets\credenciales-app.txt`.

Se pueden cambiar desde la app: **Cuenta → Cambiar contraseña**. Para pedir acceso, el dueño entrega usuario y contraseña por un canal privado.

> Si el archivo de credenciales se pierde: el dueño puede restablecer la contraseña de ambos desde Supabase (Authentication → Users) o volver a ejecutar `scripts/provision-users.mjs` con contraseñas nuevas.

## Datos iniciales cargados

- Contrato Vectra KLN989 desde 26/11/2026, 52 semanas.
- UF 2340 para nov–dic 2026; tasa 2,361 % **mensual** desde 26/11/2026.
- Semanas 1–5 con peajes de la planilla y 5 pagos por **$2.143.493**.
- Los 2 perfiles en `profiles`, ambos usuarios en `auth.users` (confirmados).
- La base quedó en ese estado exacto después de las pruebas (5 pagos, semana 6 sin pagar con peajes 0).

## Configuración de publicación

- **Workflow**: `.github/workflows/deploy.yml` → build con `pnpm build`, tests y deploy a Pages.
- **Variables de Actions** (Settings → Secrets and variables → Actions → Variables): `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (publishable key).
- **Base path**: el workflow arma `/alquiler-vectra/` automáticamente a partir del nombre del repo (`VITE_BASE_PATH`); no hace falta configurarlo.
- **Pages**: Settings → Pages → Source: **GitHub Actions** (habilitado por API con `build_type: workflow`).
- Run de publicación verificado: https://github.com/walterpasky/alquiler-vectra/actions/runs/52200521816 — **success**. Los commits posteriores de documentación también quedaron en verde.
- Un push a `main` vuelve a construir y publicar automáticamente. No hace falta instalar nada localmente.

## Verificaciones contra producción real

- `scripts/supabase-smoke.mjs` (REST con la publishable key): anónimo denegado; login de `walter` y `jonathan` OK; datos sembrados OK; el conductor NO puede insertar/actualizar/eliminar (RLS) — incluidos `payments`, `weeks` y `uf_rates`.
- **Endurecimiento (28/12/2026):** `disable_signup = true` (registro público apagado, verificado con `/auth/v1/settings`); `anonymous_users = false`. Las políticas de lectura ahora exigen `public.is_member()` (perfil autorizado en `profiles`), no sólo estar autenticado. Se probó con un usuario de Auth sin perfil: 0 filas en las 6 tablas y escrituras rechazadas (`scripts/rls-nonmember-test.mjs`); el usuario de prueba fue eliminado.
- `scripts/real-supabase-check.mjs` contra **la URL pública de GitHub Pages**: login real de ambos, pago de semana 6 por $407.400, **Realtime** propagó el pago al navegador móvil del conductor sin recargar, borrado del pago, Realtime propagó la vuelta a pendiente, y permisos de solo lectura del conductor. **0 errores/warnings de consola.** La base quedó restaurada.
- Capturas de esa prueba: [`docs/img/inicio-publicado.png`](img/inicio-publicado.png) y [`docs/img/conductor-mobile-publicado.png`](img/conductor-mobile-publicado.png) (copias también en `screenshots/`, ignorado por git).

## Archivos locales sensibles (NO están en el repo)

Están fuera del repositorio o en archivos ignorados por git. No los subas, no los pegues en mensajes ni en issues:

- `..\_secrets\credenciales-app.json` y `..\_secrets\credenciales-app.txt` — usuarios y contraseñas de la app (el `.txt` es la versión legible).
- `..\_secrets\supabase-secret-key.txt` — secret key de Supabase (sólo administración).
- `..\_secrets\supabase-db-password.txt` — contraseña de Postgres.
- `..\_secrets\github-token.txt` — PAT clásico de GitHub con `repo, workflow`, creado para el deploy (expira ~26/01/2027). Se puede revocar en GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) cuando no se necesite más.
- `alquiler-vectra\.env.provision.local` — URL/secret key/DB URL y contraseñas para los scripts de provisión.
- `alquiler-vectra\.env.production.local` — URL + publishable key para el build local no-demo.
- `alquiler-vectra\.env.local` — `VITE_DEMO=true` para desarrollo/demostración local.

## Próximos pasos operativos (importantes)

1. Entrar como **walter** a la URL pública.
2. En **Tarifas → Agregar UF**, cargar el valor de la UF de **enero–febrero 2027** con fecha 01/01/2027 (hoy las semanas 7 a 52 están “A confirmar” hasta cargar cada bimestre).
3. Revisar la **tasa de mora** vigente: hoy está la de la planilla (2,361 % mensual). Cuando cambie, cargar la nueva con su fecha de vigencia y la base correcta (mensual ÷30 o anual ÷365).
4. Confirmar si la tasa inicial de 2,361 % mensual es la que se debe aplicar (ver `REGLAS_Y_DECISIONES.md`, punto 3.9). Las semanas 1–5 no generaron intereses, así que aún no afecta saldos iniciales.
5. Opcional: cambiar las contraseñas iniciales desde Cuenta y revocar el PAT temporal.

## Nota sobre Supabase

- El proyecto anterior `AlquilerAuto` (pausado, us-east-1, de un intento previo) **no se tocó**. La app usa el proyecto nuevo `alquiler-vectra`.
- El plan es gratuito. Los proyectos gratuitos pueden pausarse por inactividad; si la app dejara de conectar, reactivalo desde el dashboard de Supabase.
- Las claves usan el formato nuevo `sb_publishable_...` (pública) y `sb_secret_...` (secreta). La app recibe la publishable en `VITE_SUPABASE_ANON_KEY`.
