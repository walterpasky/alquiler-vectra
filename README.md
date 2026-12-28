# Alquiler Vectra · KLN989

Aplicación web responsive para administrar el contrato de alquiler del **Chevrolet Vectra GLS 2.0, dominio KLN989** (locación semanal con reconocimiento de deuda del 26/11/2026).

Hecha para usarse desde la computadora y desde el celular. El dueño administra; el conductor consulta el mismo estado en tiempo real y no puede modificar nada.

> **🌐 En línea:** **https://walterpasky.github.io/alquiler-vectra/** · [Código en GitHub](https://github.com/walterpasky/alquiler-vectra)
>
> **Estado:** v1.0 publicada y verificada de punta a punta contra Supabase real (login, RLS, Realtime y la URL pública). Ver [Instancia publicada](docs/INSTANCIA_PUBLICADA.md).

📄 **[Resumen de arquitectura, alcance, escalabilidad y roadmap](docs/RESUMEN_APP.md)**

---

## Vistas

![Inicio del dueño en escritorio — app publicada](docs/img/inicio-publicado.png)

| Semanas (escritorio) | Detalle de semana |
|---|---|
| ![Semanas](docs/img/semanas-desktop.png) | ![Semana 6](docs/img/semana6-desktop.png) |

| Inicio (celular) | Semanas (celular) | Semana (celular) |
|---|---|---|
| ![Inicio móvil](docs/img/inicio-dueno-mobile.png) | ![Semanas móvil](docs/img/semanas-mobile.png) | ![Semana móvil](docs/img/semana5-mobile.png) |

Más capturas: login, tarifas, análisis, pagos, modal de pago y vista del conductor en [`docs/img/`](docs/img/).

![Conductor en celular: la semana 6 se paga y se actualiza en vivo por Realtime](docs/img/conductor-mobile-publicado.png)

---

## Qué incluye

| Área | Detalle |
|---|---|
| **Inicio** | Saldo pendiente, próximo vencimiento, devengado/cobrado/intereses, avance de semanas y cuotas, alertas contractuales, semana en curso y últimos pagos. |
| **Semanas** | Las 52 semanas del contrato (jueves a miércoles), con filtros y estados (pagada, en curso, vencida, parcial, pendiente, falta UF). Tabla en escritorio y tarjetas en celular. |
| **Detalle de semana** | Desglose: alquiler (110 × UF), cuota de deuda, peajes, otros cargos, descuentos, interés, total, pagado y saldo. Pagos imputados, estado, días de mora y edición de conceptos para el dueño. |
| **Pagos** | Alta/edición/baja (sólo dueño), fecha, monto, medio, referencia y notas. Vista previa de imputación. Historial con links a las semanas cubiertas. |
| **Tarifas** | Valores de UF por bimestre y tasas de mora con vigencia. La tasa se puede cargar **mensual (÷30)** o **anual (÷365)**; la app usa el doble de la publicada y liquidación diaria. |
| **Análisis** | KPIs, evolución mensual devengado/cobrado, comportamiento de pago y avance del plan de deuda. |
| **Cuenta** | Perfil, cambio de contraseña, resumen del contrato y ayuda de cálculo. |
| **Conductor** | Solo lectura: inicio, semanas, detalle, pagos y su cuenta. Sin botones de escritura ni acceso a Tarifas/Análisis. |

**Incluye además:** login con usuario y contraseña (Supabase Auth), actualización en vivo (Supabase Realtime), RLS por rol, PWA instalable (manifest + íconos), diseño 390 px–1440 px, foco visible y textos de accesibilidad.

---

## Probar ya mismo (modo demostración)

Requisitos: **Node 24+** y **pnpm 11+**.

```powershell
cd alquiler-vectra
pnpm install
# El repo no incluye .env.local: crealo con esta línea
'VITE_DEMO=true' | Set-Content .env.local -Encoding utf8
pnpm dev
```

Abrí la URL que muestre Vite (por defecto `http://localhost:5173`). En el login, botón **Entrar como dueño** o **Entrar como conductor**.

| Rol | Usuario | Contraseña |
|---|---|---|
| Dueño | `walter` | `demo` |
| Conductor | `jonathan` | `demo` |

En modo demo **todo se guarda en el `localStorage` de ese navegador**, no en internet. Sirve para probar y mostrar. Los datos iniciales se cargan de la planilla:

- Contrato desde 26/11/2026, 52 semanas, 110 UF semanales.
- UF 2340 para nov–dic 2026 (contrato: 110 UF = $257.400).
- Tasa inicial 2,361 % mensual (J = 0,02361 de la planilla).
- Semanas 1 a 5 con peajes $0, $22.365, $10.487, $18.491 y $11.682.
- Cinco pagos: $450.868 (26/11), $429.765 (02/12), $417.887 (09/12), $425.891 (17/12) y $419.082 (24/12).
- Resultado al 27/12/2026: **devengado = cobrado = $2.143.493; intereses $0; saldo $0; 5/5 semanas en fecha; 5/27 cuotas.** La próxima semana (31/12) es la 6 por **$407.400**. Desde la semana 7 falta cargar la UF de enero-febrero.

### Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo (también escucha en la red local). |
| `pnpm build` | Typecheck + build de producción en `dist/`. |
| `pnpm preview` | Sirve el build de producción. |
| `pnpm test` | Tests unitarios del motor (Vitest, 12 tests). |
| `pnpm typecheck` | Sólo TypeScript. |

---

## Arquitectura

```
┌───────────────────────────────┐         ┌──────────────────────────────────────┐
│  GitHub Pages                 │  HTTPS  │  Supabase                            │
│  React 19 + Vite + TypeScript │ ──────▶ │  · Auth (email sintético/usuario)    │
│  SPA estática (HashRouter)    │         │  · Postgres + PostgREST + RLS        │
│  Cálculos en el cliente       │ ◀────── │  · Realtime (postgres_changes)       │
└───────────────────────────────┘         └──────────────────────────────────────┘
```

- **Frontend estático**: sin servidor propio. Se publica gratis en GitHub Pages (o Netlify/Vercel si se prefiere).
- **Base y auth**: Supabase. La seguridad se aplica en la base con **Row Level Security**: ambos leen; sólo `role = 'owner'` escribe.
- **Motor de dominio puro** (`src/lib/engine.ts`): semanas, UF, cuotas, peajes/cargos/descuentos, imputación FIFO de pagos, interés diario por vigencia y alertas. Es la única fuente de verdad; el resto de las pantallas derivan de él.
- **Dos implementaciones de datos** (`src/data/`): `SupabaseRepository` (producción) y `DemoRepository` (localStorage). La UI no distingue.
- **Diseño**: Hoja de estilos propia (variables CSS), tipografías Fraunces + Manrope incluidas por npm (sin pedidos a Google Fonts). Sin librería de UI pesada.
- **Ruteo**: `HashRouter` para que GitHub Pages sirva cualquier ruta sin configuración de rewrites.

### Estructura

```
alquiler-vectra/
├─ src/
│  ├─ lib/            engine.ts (motor), types.ts, seed.ts, dates.ts, money.ts, presentation.ts, engine.test.ts
│  ├─ data/           repository.ts (interfaz), supabaseRepository.ts, demoRepository.ts, index.ts
│  ├─ state/          AppContext.tsx (sesión, datos, ledger, realtime, toasts)
│  ├─ components/     Layout, ui, feedback, PaymentDialog
│  ├─ pages/          Login, Overview, Weeks, WeekDetail, Payments, Rates, Analytics, Account, NotFound
│  ├─ App.tsx, main.tsx, styles.css
├─ supabase/          01_schema.sql (tablas+RLS+realtime) y 02_seed.sql (datos iniciales)
├─ scripts/           provision-users.mjs, apply-sql.mjs, visual/e2e checks, generate_icons.py
├─ .github/workflows/ deploy.yml   → build + GitHub Pages
├─ docs/              GUIA_DESPLIEGUE.md, REGLAS_Y_DECISIONES.md, PRUEBAS.md, img/
└─ public/            manifest.webmanifest, favicon.svg, iconos PWA
```

---

## Reglas de negocio (resumen)

- **Alquiler** = 110 × UF vigente al **jueves** de inicio de cada semana. La UF se carga por bimestre (1/1, 1/3, 1/5, 1/7, 1/9 y 1/11). Si falta la UF del bimestre, esas semanas quedan **“A confirmar”** y no se suman a los totales (no se inventa un valor).
- **Vencimiento**: primer día de la semana (jueves). El pago puede adelantarse. Pagar el mismo jueves no genera interés; el día siguiente ya cuenta como 1 día de mora.
- **Interés punitorio**: doble de la tasa publicada, simple y diario sobre el capital pendiente. Si la tasa se carga como **anual**, se divide por 365; si es **mensual**, por 30. Cada día usa la tasa cuya vigencia está activa. Se puede cargar una tasa nueva con fecha de vigencia cuando cambie.
- **Plan de deuda**: 1 cuota de $193.468 (semana 1) + 26 cuotas de $150.000 (semanas 2 a 27), además del alquiler.
- **Pagos**: se imputan a la semana pendiente más antigua, **primero al interés y después al capital**. Un pago puede cubrir varias semanas y puede quedar saldo a favor.
- **Peajes / cargos / descuentos**: se cargan por semana. Los peajes y otros cargos suman; los descuentos restan.
- **Alertas**: mora activa; >7 días → facilidad de suspensión; >14 → facultad de resolución; 2 cuotas vencidas del plan → caducidad de plazos; 2 períodos cerrados impagos → causal de resolución. Son avisos de la app; no modifican importes por sí solos.

El detalle completo —fórmulas, interpretación, casos borde, discrepancias con la planilla y puntos a validar con asesor— está en **[docs/REGLAS_Y_DECISIONES.md](docs/REGLAS_Y_DECISIONES.md)**.

---

## Conectar Supabase y publicar en internet

✅ **Ya está publicado** (ver [Instancia publicada](docs/INSTANCIA_PUBLICADA.md)): proyecto Supabase `alquiler-vectra` + repo `walterpasky/alquiler-vectra` + GitHub Pages. La guía paso a paso queda por si necesitás recrearlo o entender la configuración:

1. **Hacés vos los clics**: seguí [docs/GUIA_DESPLIEGUE.md](docs/GUIA_DESPLIEGUE.md). Son unos 10 minutos: crear proyecto Supabase, ejecutar dos archivos SQL, crear los dos usuarios y activar GitHub Pages.
2. **Automatizado**: se pueden aplicar los SQL con `scripts/apply-sql.mjs` (cadena Postgres), crear los usuarios con `scripts/provision-users.mjs` (service role key) y publicar con `scripts/deploy-github.mjs` (PAT temporal). Las claves nunca van al repo ni al frontend.

> Esta máquina no tiene git instalado; el deploy se hizo por la API de GitHub. Para cambios futuros alcanza con un `git push` desde otro equipo o volver a correr el script de publicación con un token nuevo.

Variables de entorno (`.env.example`):

| Variable | Dónde se usa | Ejemplo |
|---|---|---|
| `VITE_SUPABASE_URL` | frontend | `https://abcdefgh.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | frontend | clave pública (`anon` / publishable) |
| `VITE_AUTH_EMAIL_DOMAIN` | frontend | `alquiler.local` (el usuario `walter` → `walter@alquiler.local`) |
| `VITE_DEMO` | opcional | `true` para demo sin Supabase |
| `VITE_BASE_PATH` | build GitHub Pages | `/alquiler-vectra/` (el workflow lo calcula) |

Scripts de administración (se corren localmente, **no** en el sitio):

| Variable | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_PASSWORD`, `DRIVER_PASSWORD` (+ opcionales) | `provision-users.mjs` crea/actualiza Auth y `profiles`. |
| `SUPABASE_DB_URL` | `apply-sql.mjs` aplica esquema y seed por Postgres. |

---

## Seguridad

- La clave pública (`anon`/publishable) no da acceso por sí sola: **RLS** exige sesión autenticada. El conductor sólo tiene políticas de `SELECT`; cualquier escritura suya es rechazada por la base.
- `service_role` / secret key: **sólo** local y fuera de git (`.env.provision.local` está ignorado). Nunca va al repo, a GitHub Actions ni al navegador.
- El registro público está **desactivado** (`disable_signup = true`, verificado por API el 28/12/2026); los dos usuarios se crean por Admin API o en el dashboard. Además, RLS exige `public.is_member()`: una cuenta de Auth sin fila en `profiles` no lee ningún dato (probado con un usuario intruso temporal).
- Contraseñas: las maneja Supabase Auth (no se guardan en la app). Se cambian desde **Cuenta → Cambiar contraseña**.
- La app no pide datos sensibles adicionales ni almacena documentos/siniestros.

---

## Pruebas y verificación

- **12 tests unitarios** del motor (`pnpm test`): reproducen exactamente las semanas 1–5 de `AlquilerContrato`, UF por bimestre, interés por días, tasa por vigencia, pagos parciales/FIFO, prepago, crédito a favor y todas las alertas contractuales.
- **E2E en Chrome headless sobre la demo**: alta y baja de pago, semana pagada, agregar y quitar UF de enero, repercusión en la semana 7, edición de peajes y permisos de solo lectura del conductor. Todo OK, 0 errores/warnings de consola.
- **Supabase real**: smoke de RLS (anónimo denegado; dueño lee; conductor no puede escribir) y prueba de navegador contra la URL pública (login real, pago de semana 6, Realtime en dos contextos, borrado y restauración) — todo OK.
- **Capturas reales** de login, inicio, semanas, detalle, tarifas, análisis, pagos, cuenta, modal y vistas móviles 390×844 sin desborde horizontal.

Ver **[docs/PRUEBAS.md](docs/PRUEBAS.md)** y las imágenes en `docs/img/`.

---

## Alcance y próximos pasos

- Un solo contrato (Vectra KLN989). No es multi-vehículo/multi-contrato.
- Las tasas (UF y mora) se cargan **manualmente**, con historial de vigencia. No hay scraping automático del sitio del BNA/ARBA: es una fuente que puede cambiar y preferimos fecha + valor explícito.
- No incluye subida de comprobantes ni notificaciones por email/WhatsApp; las alertas son in-app.
- Renovación/terminación del contrato, acta de entrega y siniestros no se gestionan en esta v1.
- **Próximo paso operativo:** entrar como dueño a https://walterpasky.github.io/alquiler-vectra/ → **Tarifas → Agregar UF** y cargar la UF de **enero–febrero 2027** (fecha 01/01/2027). Hoy las semanas 7+ están “A confirmar”. Revisar la tasa de mora cuando cambie.
- **Credenciales:** usuario `walter` (dueño) y `jonathan` (conductor). Las contraseñas no están en el repo: en este equipo están en `..\_secrets\credenciales-app.json`. Se cambian desde la app (Cuenta). La instancia y los archivos sensibles están inventariados en [Instancia publicada](docs/INSTANCIA_PUBLICADA.md).

— Desarrollado con DeepSeek Harness · Diciembre 2026
