# Reglas de negocio, fórmulas y decisiones de implementación

Documento de referencia para entender **cómo calcula la app** y qué hubo que interpretar del contrato y de la planilla.

Fuentes:

- Contrato de locación de automotor y reconocimiento de deuda v3 (26/11/2026), `E:\Documentos\Autos\Contrato de locación de automotor v3.pdf`.
- Documento funcional `PROYECTO_Alquiler_Auto.docx`.
- Planilla Google "Autos 2024" → hoja **AlquilerContrato** (descargada el 26/12/2026) y su hoja descriptiva "Alquiler" histórica.
- Respuestas del usuario (26/12/2026): alcance de un solo contrato; cuentas Supabase + GitHub; usuario y contraseña; tasa anual o mensual configurable con vigencia.

---

## 1. Datos iniciales cargados

| Concepto | Valor | Origen |
|---|---|---|
| Contrato | 26/11/2026 · 12 meses | Cláusula 4 |
| Vehículo | Chevrolet Vectra GLS 2.0 · dominio KLN989 | Cláusula 2 |
| Periodicidad | Semanal, jueves a miércoles | Cláusula 5 |
| Fórmula de alquiler | **110 × UF** del jueves de inicio | Cláusula 5 |
| UF inicial | **2340** (bimestre nov–dic 2026, vigente desde 1/11/2026) | Contrato: “a la fecha actual (26/11/2026), equivalente a $257.400 por semana” → 257.400 ÷ 110 = 2340 |
| Cuota 1 del plan | **$193.468** (semana 1) | Cláusula 9 |
| Cuotas 2–27 | **$150.000** semanales | Cláusula 9 |
| Deuda reconocida | **$4.093.468** = 193.468 + 26 × 150.000 | Cláusula 9 |
| Tasa inicial | **2,361 % mensual** (J = 0,02361) desde 26/11/2026 | Hoja AlquilerContrato (columna J “BcoC”) |
| Peajes semanas 1–5 | 0 · 22.365 · 10.487 · 18.491 · 11.682 | Hoja AlquilerContrato |
| Pagos iniciales | 450.868 (26/11) · 429.765 (02/12) · 417.887 (09/12) · 425.891 (17/12) · 419.082 (24/12) | Hoja AlquilerContrato |

**Resultado verificado al 26–27/12/2026:**

- Devengado = cobrado = **$2.143.493**; intereses $0; saldo $0.
- 5 de 5 semanas pagadas en fecha; 5 de 27 cuotas canceladas.
- Semana 6 (31/12/2026): $257.400 + $150.000 = **$407.400**, pendiente y aún sin vencer.
- Semanas 7 en adelante: “falta UF” hasta cargar el valor de enero–febrero 2027.

Los importes coinciden centavo a centavo con la hoja AlquilerContrato para las semanas 1–5. Hay test automático que lo verifica (`src/lib/engine.test.ts`).

---

## 2. Cómo se calcula cada semana

```
Alquiler      = 110 × UF vigente del bimestre al que pertenece el jueves start_date
Base          = Alquiler + Cuota del plan + Peajes + Otros cargos − Descuentos
Interés       = suma diaria sobre el capital pendiente desde el día siguiente al vencimiento
Total         = Base + Interés acumulado
Pagado        = pagos imputados (interés primero, luego capital)
Saldo         = Total − Pagado  (también = capital pendiente + interés pendiente)
```

### Vencimiento y días

- El vencimiento es el **primer día de la semana** (jueves). El pago puede hacerse antes.
- No hay interés si se paga **hasta el mismo jueves**.
- Si se paga el viernes (o después), hay 1 día de interés; es decir, se cuentan días corridos `fecha_pago − vencimiento` (coincide con la fórmula de la planilla `I − B`).
- Si sigue impaga, el interés se devenga hasta la fecha de hoy. Si se termina de pagar, se congela en la fecha de cancelación.
- No hay feriados ni días hábiles: son días corridos.

### Unidad Fija por bimestre

La UF no es un valor único que quede congelado: la cláusula quinta fija la agenda de actualización (1/1, 1/3, 1/5, 1/7, 1/9, 1/11) y dice que rige para el bimestre correspondiente. Implementación:

- Cada valor de UF tiene `effective_from` (fecha desde la que aplica).
- Una semana usa el valor más reciente cuya `effective_from` sea ≤ el jueves de inicio **y que pertenezca al mismo bimestre** que ese jueves.
- Si no existe un valor cargado para ese bimestre, la semana queda **“Falta UF / A confirmar”**: no se estima el alquiler ni se suma al total. El dueño debe cargar el valor.
- Consecuencia práctica: la **semana 6 (jueves 31/12/2026) usa UF 2340** (sigue en nov–dic); la **semana 7 (07/01/2027) usa la UF de enero–febrero** que se cargue con fecha 01/01/2027. Si se carga 01/03/2027, rige para weeks que empiecen desde esa fecha en el bimestre mar–abr.
- En la app: **Tarifas → Agregar UF**. La fecha sugerida es el 1° del próximo bimestre. Se puede eliminar un valor; si se elimina, las semanas afectadas pasan a “falta UF” (la app avisa cuántas antes de confirmar).

### Interés punitorio diario (cláusula sexta)

El contrato: *“El saldo vencido devengará, desde la fecha de mora y hasta su efectivo pago, un interés punitorio equivalente al doble de la Tasa Activa Cartera General (Préstamos) Nominal Anual Vencida a treinta (30) días del Banco de la Nación Argentina, calculado proporcionalmente por día sobre la base de 365 días.”*

Implementación (`dailyPunitiveRate` + simulación diaria en `engine.ts`):

```
tasa_diaria = 2 × (tasa_publicada / 100) ÷ días_base
   días_base = 30  si la tasa se cargó como MENSUAL
   días_base = 365 si la tasa se cargó como ANUAL
interés del día = capital pendiente × tasa_diaria del día
```

- La carga de la tasa es **editable y con vigencia**: cada registro tiene `effective_from`, `rate_percent`, `basis` (`monthly`/`annual`) y nota. Cada día de mora usa la tasa vigente ese día (la última con `effective_from` ≤ ese día). Si una tasa cambia el 15, los días 1–14 usan la anterior y desde el 15 la nueva.
- **Tasa inicial**: se tomó J = 2,361 % **mensual** de la planilla (columna “BcoC” = 0,02361). El contrato menciona una tasa del BNA “nominal anual vencida a 30 días”; el usuario aclaró que en la página del BCRA se publican ambas (anual ÷365 y mensual ÷30) y que debe poder cargarse según corresponda. Por eso la app admite las dos bases. **Con los datos iniciales (todo pagado en fecha) el interés es $0, así que la elección no afectó los números de las semanas 1–5.**
- **Diferencia con la planilla**: la planilla calcula `(fecha_pago − vencimiento) × (2 × J / 30) × (alquiler + cuota + peajes − gastos)` para toda la base, aunque haya pagos parciales. La app usa el capital efectivamente pendiente y devenga día por día con la tasa vigente. Para pagos totales y a tasa constante, el resultado es equivalente (con base 30 mensual). Cuando se cargue una tasa anual, la app usa base 365.
- **Sin capitalización**: el interés se calcula sobre el capital impagado, no sobre intereses ya devengados. El total de la semana = base + interés devengado; el interés no pasa a integrar el capital que genera nuevo interés.
- **Tasa = 0 / sin tasa**: si no hay tasa vigente, no se calcula interés y se muestra una alerta para cargarla.

### Imputación de pagos

- Los pagos se ordenan por fecha (y por hora de carga si coinciden).
- Cada pago se imputa a la **semana pendiente más antigua** (FIFO), empezando por su **interés acumulado** y después por su **capital**.
- Un pago puede cubrir varias semanas; un pago parcial deja saldo pendiente y el interés sigue corriendo sobre lo que queda de capital.
- Se permite **prepago**: un pago puede cubrir semanas futuras (incluso antes de su vencimiento) y queda como pagado en fecha.
- Si un pago excede todas las obligaciones conocidas, queda como **saldo a favor / crédito**. Se muestra en Inicio y en Pagos.
- No se exige “asociar” el pago a una semana: la imputación es automática. En la lista de pagos se muestran los chips “Aplicado a Semana X”.

Ejemplo de la vida real: pagar $407.400 el 27/12 cubre la semana 6 (vence 31/12) entera y queda **pagada en fecha**. Si el pago fuera de $300.000, la semana 6 quedaría parcial por $107.400 y el interés recién empieza el 1/1/2027 (un día después del vencimiento).

### Plan de deuda reconocida (cláusula novena)

- Se carga dentro de cada semana como `debt_installment`: semana 1 = $193.468; semanas 2 a 27 = $150.000; de la 28 en adelante = 0. Es un cargo adicional al alquiler corriente, con el mismo vencimiento semanal.
- Deuda total = **$4.093.468**.
- No devenga intereses si está al día. Si se atrasa, sigue las mismas reglas de mora.
- **Caducidad de plazos**: falta de pago de 2 cuotas (consecutivas o alternadas) → alerta crítica: “la totalidad del saldo es exigible”. La app **no reescribe el plan** por sí sola: es un aviso para que el dueño reclame/negocie. Se cuentan cuotas con vencimiento anterior a hoy y saldo pendiente.
- **Causal de resolución** (cláusula 14): 2 períodos semanales cerrados impagos → alerta crítica independiente de la anterior. No cuenta la semana en curso hasta que termina (miércoles).
- **Suspensión / resolución por días** (cláusula sexta): `maxDaysLate` = mayor atraso actual entre las semanas vencidas impagas. `>7` días → alerta de suspensión; `>14` → alerta de facultad de resolución. Si ya se regularizó, deja de mostrarse.
- Las cuotas canceladas son las semanas con cuota > 0 que están totalmente pagas (en fecha o tarde). El panel muestra `pagadas / 27`.

### Peajes, otros cargos y descuentos

- **Peajes**: monto semanal (la planilla tenía un único número por semana). En el contrato, se suman los de la semana previa si el Telepeaje está a cargo del locador (cláusula 5). En la implementación se cargan como un importe del período correspondiente, sin fechas individuales.
- **Otros cargos** (extra_charges): suman (gastos a cargo del locatario: p. ej. infracciones, acarreo, cargos que correspondan).
- **Descuentos** (discounts): restan (p. ej. inmovilización >48 h por falla a cargo del locador: cláusula séptima). La app sugiere en el formulario `alquiler ÷ 7 × días`; no lo calcula automáticamente. El campo “Notas de la semana” explica el ajuste.
- La columna **H “Gastos”** de `AlquilerContrato` venía restándose en la fórmula `E+F+G−H`. Interpretamos ese signo como descuento a favor del conductor (por eso en la app el campo se llama **Descuentos**). Si en realidad esos importes se hubieran querido sumar, corresponde cargarlos como **Otros cargos**. En las semanas 1–5 la columna era 0, por lo que no hay impacto en los saldos iniciales.
- Los cargos y descuentos **no generan intereses propios separados**: integran la base de la semana y el interés se calcula sobre el saldo de esa semana (capital pendiente).

### Estados y “pagado en fecha”

| Estado | Significado |
|---|---|
| **Pagada** | Semana totalmente cancelada (capital + interés) en fecha (el mismo jueves o antes). |
| **Pagada con mora** | Totalmente cancelada después del vencimiento; incluye interés. |
| **Parcial** | Tiene pagos imputados pero aún queda saldo. Si pasó el vencimiento se muestra como “Parcial vencida”. |
| **En curso** | Es la semana que contiene la fecha de hoy (jueves a miércoles) y no está paga. Si ya pasó el jueves, el botón/tarjeta avisa “en mora” y se devenga interés igual. |
| **Vencida** | Pasó la semana (miércoles) y no hay pagos; se devenga interés. |
| **Pendiente** | Semana futura aún no vencida. |
| **Falta UF** | No hay UF cargada para su bimestre; no se calcula el alquiler. Las cuotas/peajes quedan en el registro. |

“Pagadas en fecha” (`weeksOnTime / weeksStarted`) cuenta semanas con `onTime === true` sobre el total de semanas iniciadas. “Cumplimiento” = cobrado / (devengado + intereses) sobre las semanas iniciadas. “Último pago” = pago de fecha más reciente.

---

## 3. Otras decisiones y puntos a validar

1. **Cantidad de semanas**: el contrato dice 12 meses desde el 26/11/2026. Generamos **52 semanas jueves–miércoles (26/11/2026 a 24/11/2027)**. El 25/11/2027 (jueves) quedaría fuera de la última semana; si se renueva el contrato, hay que decidir cómo modelarlo. El documento funcional hablaba de “27 semanas” porque probablemente contaba las cuotas del plan (1 + 26); la app separa las 52 semanas del contrato de las 27 cuotas de deuda.
2. **Interés sobre saldo “vencido”**: no se cobra interés por adelantado sobre semanas futuras. El cálculo diario comienza el día posterior al vencimiento. La semana en curso, a partir del viernes, ya está en mora aunque el estado visual diga “En curso”.
3. **Sin capitalización** y **redondeo a 2 decimales para mostrar** (cálculos internos en punto flotante; los importes se muestran en pesos con centavos si corresponde). Los totales se recalculan del mismo libro; no se guardan saldos derivados.
4. **Fecha de pago = día de mora**: el día en que se paga cuenta como día de interés. Ej.: vence 24/12, paga 25/12 → 1 día. Igual que la planilla.
5. **Prepago y saldo a favor**: un pago puede cubrir anticipadamente semanas futuras (aun con UF pendiente, porque la imputación se hace por semana/base en orden). Si después se cargan valores nuevos, el sistema recalcula.
6. **Alertas = información, no actos jurídicos**: la app no rescinde, no suspende ni intima por sí sola; sólo muestra el estado y las facultades que el contrato autoriza. La decisión y la comunicación fehaciente son del dueño.
7. **Datos del contrato**: no se editaron partes, DNI, domicilios ni cláusulas. El resumen visible sale de `contracts.notes` y de los campos del contrato. Los textos legales no se modifican en la app.
8. **No se importó el historial previo** (hoja “Alquiler” febrero–noviembre 2026): el contrato novena reemplaza ese período por el reconocimiento de deuda de $4.093.468 y su plan. La app muestra ese plan como cuotas dentro de las semanas 1–27; no repite la deuda histórica.
9. **La tasa es una decisión financiera/legal**: el seed usa 2,361 % mensual de la planilla. Si el valor correcto del BNA/BCRA es la tasa anual (por ejemplo 23,61 %), cargá una tasa con base **anual** y fecha de vigencia; la app cambiará los intereses futuros (y los ya devengados de semanas impagas) sin tocar el capital. Conviene validar con tu asesor.
10. **Dos bases de tasa**: una tasa cargada como mensual se divide por 30; una anual por 365. No se multiplica una tasa mensual por 12 ni se convierte a efectiva. La app usa exactamente lo que se carga, con el doble del contrato.
11. **La UF no se consulta automáticamente**: la página de ARBA puede cambiar o bloquear el scraping. El dueño carga valor + vigencia y queda registro. Si preferís automatizarlo, se puede agregar una Edge Function después; el contrato y la app exigen el dato explícito.
12. **Ajustes de la planilla al ser importada**: la hoja usaba `Hasta = inicio + 7` (jueves siguiente); la app guarda el miércoles real (`inicio + 6`) porque las semanas son jueves–miércoles. Los importes y fechas de pago de las semanas 1–5 no se modificaron.

---

## 4. Modelo de datos (Supabase)

| Tabla | Campos principales | Reglas |
|---|---|---|
| `profiles` | `id` (=auth.users), `username` unique, `display_name`, `role` (`owner`/`driver`) | Lo crea `provision-users.mjs` o SQL. Determina permisos. |
| `contracts` | `start_date`, `term_months`, `weekly_uf_units`, `debt_first_installment`, `debt_regular_installment`, `debt_regular_count`, `notes` | Fila única (índice singleton). |
| `uf_rates` | `effective_from` unique, `value`, `note` | Valor por bimestre; historial. |
| `interest_rates` | `effective_from` unique, `rate_percent`, `basis` (`monthly`/`annual`), `note` | Tasa por vigencia; historial. |
| `weeks` | `week_no` unique, `start_date` unique, `end_date`, `debt_installment`, `tolls`, `extra_charges`, `discounts`, `notes` | `end_date = start_date + 6`; hasta 104 semanas. Seed: 52. |
| `payments` | `payment_date`, `amount`, `method`, `reference`, `notes`, `created_by`, `created_at` | Monto > 0. Sin FK a semana: la imputación es calculada. |

**RLS** (activado en todas): `SELECT` sólo para un usuario autenticado que además tenga fila autorizada en `profiles` (`public.is_member()` → rol `owner` o `driver`). `profiles` se lee propio (o todo si es dueño). `INSERT/UPDATE/DELETE` sólo si `public.is_owner()` (función security definer que mira `profiles.role = 'owner'`). El conductor no tiene ninguna política de escritura. Los permisos se otorgan sólo al rol `authenticated`. `anon` no lee nada. El registro público de Auth está desactivado (`disable_signup = true`); así una cuenta sin perfil tampoco ve datos.

Triggers `set_updated_at` en `contracts`, `weeks`, `payments`. Realtime: publicación `supabase_realtime` con las 5 tablas.

---

## 5. Qué no está modelado (v1)

- Varios vehículos/contratos/conductores: sólo Vectra KLN989.
- Renovación, rescisión, restitución del vehículo, actas de entrega/devolución y siniestros: se consultan como información legal, no se cargan eventos.
- Comprobantes adjuntos / fotos / PDF.
- Notificaciones push, email o WhatsApp: sólo alertas dentro de la app.
- Mora sobre cuotas del plan por separado de la mora del alquiler: se calcula sobre la base semanal completa (alquiler + cuota + peajes + cargos − descuentos).
- Certificados de retención / impuestos.

Se pueden agregar en próximas iteraciones sin rehacer el modelo porque el motor es puro y la base ya está normalizada.
