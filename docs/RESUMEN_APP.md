# Alquiler Vectra · KLN989 — resumen de arquitectura, alcance y evolución

_Actualizado: 28/12/2026_

## 1. En una línea

Aplicación web responsive (escritorio y celular) que administra el **contrato de alquiler del Chevrolet Vectra KLN989**: alquiler semanal en UF, plan de deuda, pagos, intereses punitorios y alertas contractuales. **Dueño administra; conductor consulta en tiempo real y en solo lectura.** Está publicada, funcionando contra Supabase real y cuesta $0 al mes en su estado actual.

| | |
|---|---|
| **App en línea** | https://walterpasky.github.io/alquiler-vectra/ |
| **Código** | https://github.com/walterpasky/alquiler-vectra (público) |
| **Supabase** | proyecto `alquiler-vectra` · ref `zlntmipnmqxtemavhwat` · us-east-1 · plan Free |
| **Usuarios** | `walter` (dueño/administrador), `jonathan` (conductor/solo lectura) |
| **Documentación** | [README](../README.md) · [Reglas y decisiones](REGLAS_Y_DECISIONES.md) · [Instancia publicada](INSTANCIA_PUBLICADA.md) · [Pruebas](PRUEBAS.md) |

**Estado de los datos al 27–28/12/2026:** 52 semanas cargadas; semanas 1–5 pagas ($2.143.493 devengado = cobrado; $0 de saldo; 5/5 en fecha; 5/27 cuotas). Semana 6 (31/12) pendiente por $407.400. Semanas 7 en adelante quedan “a confirmar” hasta cargar la UF de cada bimestre.

---

## 2. Infraestructura

```
                    HTTPS                            API / Auth / Realtime
Celular / PC  ─────────────▶  GitHub Pages  ─────────────▶  Supabase (us-east-1)
 (Chrome, Safari)               React SPA estática              PostgreSQL 17 + RLS
                                      ▲                         Auth (GoTrue)
                                      │ push a main              PostgREST + Realtime
                               GitHub Actions (CI/CD)
                               build + test + deploy
```

| Capa | Implementación |
|---|---|
| **Frontend** | SPA con React 19, Vite 8 y TypeScript 7. Según build: 594 KB JS (169 KB gzip) y 57 KB CSS (14 KB gzip), más fuentes autoalojadas (sin pedidos a Google). |
| **Hosting** | GitHub Pages (CDN global, HTTPS, repo público). Ruteo por hash (`/#/semanas/6`), sin reglas de rewrite. PWA instalable (manifest + íconos), sin service worker/offline. |
| **CI/CD** | GitHub Actions (`deploy.yml`): en cada push a `main` o manual → verifica variables → `pnpm install --frozen-lockfile` → tests → `pnpm build` → deploy Pages. Concurrency `pages`; permisos OIDC. Último run: success. |
| **Base / API** | Supabase: PostgreSQL 17, PostgREST, Auth y Realtime. No hay servidor propio ni Edge Functions: el cliente lee por REST y calcula. |
| **Modelo** | 6 tablas: `profiles`, `contracts` (singleton), `uf_rates`, `interest_rates`, `weeks` (52), `payments`. Datos derivados (saldos, intereses, estados) se calculan en el cliente; no se guardan. |
| **Auth** | Supabase Auth usuario+contraseña. El usuario `walter` se mapea internamente a `walter@alquiler.local` (dominio `VITE_AUTH_EMAIL_DOMAIN`); los usuarios no ven correos. Cuentas creadas por Admin API. Registro público **desactivado**; anónimos desactivados. |
| **Autorización** | RLS en las 6 tablas. Lectura: sólo usuario autenticado **con perfil** (`public.is_member()`, roles owner/driver). Escritura: sólo `owner` (`public.is_owner()`). `anon` recibe 42501. |
| **Realtime** | Publicación `supabase_realtime` sobre las 5 tablas de datos. El cliente refresca al recibir eventos; el conductor ve los cambios del dueño sin recargar. |
| **Secretos** | Publishable key en el build (pública). Secret key / DB URL / PAT / contraseñas viven sólo en `_secrets/` y `.env.*.local` (fuera de git; escaneo automático antes de publicar). |
| **Observabilidad** | Logs de Actions + logs/advisors del dashboard Supabase. Sin Sentry/APM/analítica de producto. |
| **Costos / límites actuales** | $0/mes: Supabase Free (500 MB DB, 5 GB egress/mes, 50.000 MAU, pausa por inactividad), GitHub Pages free. Sin SLA. No hay backup propio implementado. |

**Endurecimiento reciente (28/12):** se detectó que el registro público estaba habilitado y que RLS de lectura usaba sólo “autenticado”. Se desactivó `disable_signup` y se cambió la lectura a “miembro con perfil”. Se probó con un usuario de Auth sin perfil: 0 filas en las 6 tablas y escrituras rechazadas. SMOKE y prueba de producción completos volvieron a pasar.

---

## 3. Funcional

| Módulo | Dueño | Conductor |
|---|---|---|
| **Inicio** | Saldo pendiente, próximo vencimiento, devengado / cobrado / intereses, avance de semanas y cuotas, alertas, semana en curso, últimos pagos. | Igual vista, sin acciones de escritura. |
| **Semanas** | Listado de las 52 semanas con filtros, tabla en escritorio y tarjetas en celular. | Solo lectura. |
| **Detalle de semana** | Desglose (110 × UF, cuota, peajes, cargos, descuentos, interés, total, pagado, saldo), estado/mora, pagos imputados y edición de conceptos. | Solo lectura. |
| **Pagos** | Alta, edición y baja con fecha, monto, medio, referencia y notas. Vista previa de imputación. | Historial y semanas cubiertas, sin editar. |
| **Tarifas** | Historial de UF por bimestre y tasas de mora con vigencia; carga anual ÷365 o mensual ÷30. | Sin acceso (redirige al inicio). |
| **Análisis** | KPIs, evolución mensual, comportamiento de pago, avance del plan de deuda. | Sin acceso desde menú (ruta directa redirige). |
| **Cuenta** | Perfil, cambio de contraseña, resumen del contrato y ayuda de cálculo. | Igual. |

**Reglas implementadas:** alquiler 110 × UF del jueves (UF por bimestre: 1/1, 1/3, 1/5, 1/7, 1/9, 1/11; sin UF → “a confirmar”); plan 1 × $193.468 + 26 × $150.000; vencimiento el jueves; interés diario simple = 2 × tasa publicada ÷ base (30 mensual / 365 anual), con tasas por fecha de vigencia; pagos FIFO (interés primero, luego capital, permitiendo prepago/saldo a favor); alertas por >7 días (suspensión), >14 (resolución), 2 cuotas vencidas (caducidad) y 2 períodos cerrados impagos (cláusula 14).

**Pendiente operativo:** cargar la UF de enero–febrero 2027 (fecha 01/01/2027) y revisar la tasa de mora cuando cambie. La tasa inicial es 2,361 % **mensual**, tomada de la planilla (`J = 0,02361`); conviene validar con asesor si corresponde esa u otra publicada (anual ÷365).

**Fuera de alcance v1:** múltiples vehículos/contratos/conductores, notificaciones email/WhatsApp/push, comprobantes adjuntos, siniestros/actas/renovación, scraping automático de UF/BNA, portal público.

---

## 4. Técnico

- **Arquitectura de código**
  - `src/lib/engine.ts`: motor puro y testeado (fechas ISO sin TZ, UF por bimestre, simulación día por día, pagos FIFO, alertas). Única fuente de verdad; ninguna pantalla recalcula por su cuenta.
  - `src/lib/seed.ts`, `dates.ts`, `money.ts`, `presentation.ts`, `types.ts`.
  - `src/data/`: interfaz `Repository` con dos implementaciones: `SupabaseRepository` y `DemoRepository` (localStorage). La UI no distingue.
  - `src/state/AppContext.tsx`: sesión, datos, ledger derivado, Realtime debounced, toasts.
  - `src/pages/` y `src/components/ui.tsx` + `styles.css` con sistema de diseño propio.
  - Cálculo local de 52×365 días → ~19k iteraciones: costo despreciable; sin estado derivado duplicado.
- **Decisiones útiles:** `HashRouter` para Pages; fechas planas ISO en UTC y “hoy” en `America/Buenos_Aires`; montos en `number` con redondeo a 2 decimales sólo para mostrar; RLS como frontera de seguridad; RPC no usado; `pnpm-lock.yaml` congelado; build con verificación previa de variables.
- **Calidad:** `tsc --noEmit` estricto sin errores; **12 tests unitarios** (Vitest) que reproducen literalmente las semanas 1–5 de la planilla; E2E de demo y E2E real contra la URL pública (login de ambos, pago, Realtime, borrado, permisos); smoke REST de RLS; **0 errores/warnings de consola**; sin overflow horizontal a 390 px; capturas en `docs/img/` y `screenshots/`.
- **Datos y seguridad:** RLS de membresía; `is_owner`/`is_member` security definer con `search_path=''`; triggers `updated_at`; constraints de montos, fechas y cuota; grants restrictivos. El conductor no tiene políticas de escritura. No hay auditoría de cambios de negocio (sólo `payments.created_by`).
- **Scripts de operación (locales):** `apply-sql.mjs` (esquema+seed), `provision-users.mjs` (Auth+profiles), `supabase-smoke.mjs`, `rls-nonmember-test.mjs`, `verify-db.mjs`, `deploy-github.mjs`, `push-github-changes.mjs`, scripts de pruebas visuales/ E2E.
- **Deuda técnica actual:** sin ESLint; tests de RLS/Realtime no corren en CI (necesitan secretos); sin migraciones versionadas (un `01_schema.sql` idempotente y `02_seed.sql`; cambios futuros deberían ir a `supabase/migrations`); sin monitoreo de errores ni backups propios; la lógica de negocio vive en el cliente (RLS protege escritura, pero el dueño es confiable); PWA sin cache offline.

---

## 5. Escalabilidad y crecimiento

### Dónde está hoy

Un solo contrato, 2 usuarios, ~110 filas de datos. Los límites gratuitos están lejísimos. El diseño sirve cómodamente para **varias decenas de contratos** (p. ej. 100 contratos × 52 semanas = 5.200 filas de semanas, < 50 MB) con cambios acotados.

### Cuellos de botella que aparecen al crecer

1. **Modelo mono-contrato:** `contracts` singleton y cuotas/alquiler atados a la tabla `weeks`; hay que introducir `organizations`, `members`, `vehicles`, `contracts` (N), `contract_payments`, etc. y RLS por organización/contrato.
2. **Cálculo en cliente:** con cientos de contratos y usuarios de distintas organizaciones conviene mover el motor a Postgres (funciones/vistas) o Edge Functions y exponer sólo resultados; hoy el “dueño confiable” justifica el cliente.
3. **Carga de datos:** hoy se traen todas las semanas/pagos en cada carga. Con volumen: paginar, filtrar por contrato, vistas agregadas e índices (`weeks(contract_id, start_date)`, `payments(contract_id, payment_date)`).
4. **Egress / cómputo:** Free 5 GB/mes; el JS pesa 594 KB (169 KB gzip) y se cachea. Para uso intensivo/multi-equipo → Supabase Pro (sin pausa, backups, más cuotas) o similar.
5. **Concurrencia/auditoría:** si hay más de un administrador, agregar bloqueo optimista (`updated_at`), historial de cambios y roles más finos (owner/admin/contador/lector).
6. **Realtime:** hoy refresca todo al recibir cualquier evento; con muchos contratos, filtrar `postgres_changes` por `contract_id` y mantener un store por contrato.

### Camino de crecimiento sugerido

| Fase | Qué agrega | Esfuerzo aprox. | Stack |
|---|---|---|---|
| **0. Actual** | 1 contrato, dueño + conductor, operación manual de tarifas. | — | GitHub Pages + Supabase Free |
| **1. Operación sólida** | Recordatorios de UF/tasa, recibos/estado de cuenta en PDF, audit trail, backups/export, monitoreo de errores, CI con lint + tests de RLS, dominio propio. | Días–2 semanas | Se mantiene el stack |
| **2. Multi-vehículo / multi-contrato** | Modelo con `vehicles`, `contracts` múltiples, pagos por contrato, RLS por contrato/organización; UI con selector; vistas agregadas. | 3–6 semanas | Supabase (mismo proyecto o `migrations`) |
| **3. SaaS chico** | Multi-organización, invitaciones, roles, notificaciones push/email/WhatsApp, Storage para comprobantes/actas, jobs programados (UF/BNA, alertas), facturación, tablero multi-contrato, auditoría completa. | 2–4+ meses | Supabase Pro + Edge Functions/pg_cron + Resend/Meta + Sentry |

### Mejoras priorizadas (impacto / esfuerzo)

**Ahora (P0, operativo):** cargar UF enero–feb 2027; validar tasa; cambiar contraseñas iniciales; revocar el PAT temporal de GitHub cuando no se necesite.

**Quick wins (1–2 semanas):**
- Recordatorios automáticos de carga de UF (antes de cada 1/1, 1/3…) y de revisión de tasa.
- Recibo PDF / estado de cuenta descargable; exportación CSV igual a la planilla.
- Audit log de cambios (quién, cuándo, antes/después) con triggers.
- Backup programado y probar restauración; alertas de fallos (Sentry/uptime).
- Panel de “tareas”: qué falta cargar, próximos vencimientos, contratos a renovar.
- CI: lint + typecheck + tests; reglas de branch protection; Dependabot.

**Mediano plazo (1–2 meses):**
- Multi-vehículo/multi-contrato (rediseño de modelo y RLS).
- Notificaciones: push PWA, email y WhatsApp (recordatorios y avisos); registrar envíos.
- Comprobantes: fotos/PDF en Supabase Storage; conciliación de pagos (importar CSV de Mercado Pago/banco).
- Registro de eventos del contrato: acta de entrega/devolución, siniestros, infracciones, seguros, mantenimiento; vencimientos (VTV, seguro, patente).
- Portal del conductor más rico: avisar pago con comprobante, reportar siniestro/desperfecto; sigue sin editar el libro.
- Simulador: qué pasa si pago X el día Y; proyección de saldo y UF estimada.

**Largo plazo (producto):**
- SaaS multi-organización con onboarding, roles (admin/gestor/contador), facturación y planes.
- Integraciones: automatización de UF/BNA, WhatsApp Business, pagos (Mercado Pago), OCR de comprobantes.
- Mover el motor de cálculo al servidor (Postgres/Edge) con snapshots firmados y auditoría, para múltiples administradores y defensa legal.
- PWA offline de consulta y app móvil empaquetada si se necesita push nativo.
- Accesibilidad WCAG AA auditada y modo alto contraste.

### Recomendación

La v1 ya cubre el contrato actual de punta a punta. El mayor retorno inmediato no es más infraestructura sino **automatizar recordatorios y recibos + auditoría + backups**. Si el plan es administrar más autos, el salto relevante es pasar del modelo mono-contrato al multi-contrato con RLS por organización; el resto del stack (Supabase + hosting estático) acompaña sin rehacerlo.
