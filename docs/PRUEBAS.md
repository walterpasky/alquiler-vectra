# Pruebas y evidencia de verificación

Fecha: 27/12/2026. Todo lo que sigue se ejecutó sobre el build de producción (`vite build`) servido por `vite preview` en `http://127.0.0.1:4173`, con Chrome 159 headless y viewport de escritorio 1440×1000 y de celular 390×844.

## 1. Tests unitarios del motor

Comando: `pnpm test` (Vitest 5, pool `threads` para poder correr en este sandbox).
Archivo: `src/lib/engine.test.ts`. Resultado: **12 / 12 OK**.

Cubren:

1. Fechas: suma de días, diferencia, día de Argentina con `Intl` aun cuando en UTC ya es otro día, parseo de importes argentinos (`$ 257.400,50`).
2. Reproducción exacta de la planilla `AlquilerContrato` al 26/12/2026:
   - 52 semanas (26/11/2026 → 24/11/2027, primera semana termina 02/12).
   - Semana 1: 2340 UF → $257.400; cuota $193.468; total $450.868; pago $450.868; pagada en fecha; saldo 0.
   - Semanas 2–5: bases y pagos $429.765, $417.887, $425.891, $419.082; interés $0; todas pagadas en fecha.
   - Totales: devengado y cobrado $2.143.493; 5/5 semanas en fecha; 5/27 cuotas; próxima semana 6 por $407.400; 46 semanas a confirmar (desde la 7); alerta de UF pendiente.
3. UF por bimestre: cargar 2500 desde 01/01/2027 → semana 6 sigue con $257.400 (2340 × 110) y semana 7 pasa a $275.000; semana 14 (25/02) aún 2500; desde la 15 (04/03) vuelve a “falta UF”.
4. Semana 5 impaga al 27/12: 3 días de mora, interés = 419.082 × (2 × 2,361 % / 30) × 3; estado en curso; alerta de mora; sin alerta de suspensión (3 ≤ 7).
5. Pago único de $1.000.000 el 01/12: cubre semana 2 completa, semana 3 completa y $152.348 de la 4 (FIFO); semana 4 queda parcial por $273.543; semana 2 y 3 pagadas en fecha; correcto el “aplicado por adelantado”.
6. Caducidad: con pagos sólo de semanas 1 y 2 al 19/12 hay 2 cuotas impagas y 9 días de atraso → alertas de caducidad y suspensión; al 24/12 ya hay 2 períodos cerrados → alerta de causal de resolución; al 04/01 más de 14 días → alerta de resolución.
7. Tasa por vigencia: cambio de 2,361 % a 3 % el 26/12 → días 25/12 con tasa vieja, 26 y 27 con nueva; interés exacto.
8. `dailyPunitiveRate`: anual 23,61 % → 2×0,2361/365; mensual 2,361 % → 2×0,02361/30.
9. Pago tardío que cancela capital + 3 días de interés el 27/12 → semana “pagada con mora”, `onTime=false`, saldo 0, interés incluido.
10. Sobrepago enorme → todas las semanas pagas y crédito a favor > $40 M (sin interés adicional).
11. `formatARS` / parseo y `todayISO`.

También se ejecutó `pnpm typecheck` (TypeScript 7.1.2) sin errores y `pnpm build` correctamente (Vite 8.4.6; bundle aprox. 368 KB JS / 57 KB CSS + fuentes; gzip ≈ 112 KB JS).

## 2. E2E funcional (dueño + conductor) — OK

Script: `scripts/e2e-check.mjs` (conectado por CDP a Chrome headless, contexto nuevo con `localStorage` limpio). Resultado: **17 pasos, todos los asserts OK, 0 errores y 0 warnings de consola**.

| # | Acción | Verificación |
|---|---|---|
| 1 | Login demo dueño | aparece “Hola, Walter.” |
| 2 | Estado inicial | hero: Semana 6 y $407.400 |
| 3 | Abrir “Registrar pago” | monto precargado 407400; vista previa menciona Semana 6; guardar |
| 3b | Tras guardar | el próximo vencimiento pasa a **Semana 7 · A confirmar** (falta UF); toast de pago registrado |
| 4 | Ir a Semana 6 | estado **Pagada en fecha**; totales $407.400 |
| 5 | Ir a Pagos | 6 pagos; el primero es $407.400 del 27 de diciembre de 2026; eliminarlo con confirmación → vuelven a 5 y el primero es $419.082 |
| 6 | Semana 6 otra vez | vuelve a “Todavía no vence”; ya no muestra el cartel de interés diario (era futuro) |
| 7 | Tarifas → Agregar UF | fecha propuesta 2027-01-01; vista previa 110×2500=$275.000; guardar; historial muestra “enero–febrero 2027” |
| 8 | Semana 7 | alquiler $275.000; total $425.000 |
| 9 | Eliminar UF de prueba | desaparece del historial |
| 10 | Semana 7 | vuelve a “Falta la UF” |
| 11 | Semana 6: peajes 5000 → guardar | total $412.400 |
| 12 | Semana 6: peajes 0 → guardar | total $407.400 |
| 13 | Cerrar sesión → entrar como conductor | sidebar sin Tarifas ni Análisis |
| 14 | Conductor intenta `/#/tarifas` | redirige a `/#/` (Hola, Jonathan.) |
| 15 | Conductor en Semana 6 | sin “Editar conceptos…”, sin botón “Registrar pago” |
| 16 | Conductor en Pagos | sin botón “Nuevo pago”, sin botones editar/eliminar |
| 17 | Conductor en Inicio | sin botón “Registrar pago” |

Capturas generadas: `screenshots/e2e-01-owner-after-payment.png`, `e2e-02-week6-paid.png`, `e2e-03-week7-with-jan-uf.png`, `e2e-04-week6-tolls.png`, `e2e-05-driver-week6-desktop.png`, `e2e-06-driver-payments-desktop.png`, `e2e-07-driver-overview-desktop.png`.

## 3. Revisión visual

Scripts: `scripts/visual-cdp-check.mjs` (capturas finales) y `scripts/visual-check.mjs` (primera versión por lanzamiento directo de Playwright).

- **Desktop 1440×1000**: Login, Inicio dueño, Semanas, Semana 6, Tarifas, Análisis, Pagos, Cuenta, Modal de pago. Capturas en `screenshots/01-…` a `09-…`.
- **Móvil 390×844**: Login, Inicio dueño, Semanas, Semana 5, Tarifas, Pagos, Cuenta, Inicio conductor, Pagos conductor, Semana 6 conductor. Capturas `11-…` a `20-…`.
- **Sin overflow horizontal** en móvil: `document.documentElement.scrollWidth === clientWidth` en Inicio, Semanas, Semana, Tarifas (390/390).
- **0 errores/warnings de consola** en todas las pasadas.
- Ajustes aplicados después de mirar las capturas: se eliminó el cartel de interés diario en semanas futuras; filtros móviles en dos filas para que no queden ocultos; estadísticas del hero en fila; gráfico mensual a ancho completo; “Actualizar” con texto visible (nombre accesible); fallback “Semana 7 · A confirmar · Cargar UF” tras pagar la semana 6.

> Nota: en las capturas `fullPage` la barra de navegación inferior fija aparece a la altura del viewport (es el comportamiento normal de `position: fixed` en una captura de página completa); en el dispositivo queda siempre abajo al hacer scroll.

## 4. Lo que NO se pudo probar todavía (depende de credenciales)

- **Supabase real**: aplicar `01_schema.sql` + `02_seed.sql`, login con usuarios Auth reales, políticas RLS en vivo y Realtime entre dos dispositivos. El código y el esquema están listos, pero falta crear el proyecto/otorgar acceso. En cuanto se configuren, se debe ejecutar el smoke test de la [Guía de despliegue](GUIA_DESPLIEGUE.md) (paso 4).
- **GitHub Pages**: el workflow está escrito y valida el lockfile localmente, pero falta subir el repo y activar Pages.
- **Prueba de RLS**: conviene iniciar sesión como `jonathan` y comprobar que no ve controles; además, desde la consola del navegador (o PostgREST) un `insert` del conductor debe devolver error de RLS. No es posible ejecutarlo sin el proyecto real.
- Scraping automático de UF/BNA (no implementado a propósito) y notificaciones email/WhatsApp (fuera de alcance v1).

## 5. Cómo reproducir

```powershell
cd alquiler-vectra
pnpm install
pnpm test
pnpm typecheck
pnpm build
# para ver la demo:
'VITE_DEMO=true' | Set-Content .env.local -Encoding utf8
pnpm dev
```

Los scripts de navegador requieren Chrome instalado y (en este entorno) lanzar Chrome headless con `--remote-debugging-port` por las restricciones de spawn del sandbox. En una máquina normal alcanza con `playwright-core` y Chrome; ver `scripts/visual-cdp-check.mjs` y `scripts/e2e-check.mjs`.

### Cómo correr el E2E localmente (ejemplo PowerShell)

```powershell
# 1) build y preview
pnpm build
pnpm preview --host 127.0.0.1 --port 4173

# 2) en otra terminal: Chrome headless con puerto CDP
$profile = Join-Path $env:TEMP 'alquiler-e2e-profile'
Start-Process 'C:\Program Files\Google\Chrome\Application\chrome.exe' @(
  '--headless=new','--remote-debugging-port=9227','--remote-allow-origins=*',
  "--user-data-dir=$profile",'--no-first-run','--no-default-browser-check','--disable-gpu',
  'about:blank'
)

# 3) correr el script apuntando al puerto
$env:E2E_CDP='http://127.0.0.1:9227'
node scripts/e2e-check.mjs
```

El E2E usa el modo demo (VITE_DEMO=true al momento del build) y **no** debe correrse contra producción con datos reales.
