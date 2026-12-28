-- =====================================================================
--  Alquiler Vectra · KLN989 — datos iniciales
--  Contrato v3 del 26/11/2026 + hoja "AlquilerContrato" (semanas 1–5 pagas).
--  Ejecutar DESPUÉS de 01_schema.sql. Es idempotente.
-- =====================================================================

-- Contrato (singleton)
insert into public.contracts (
  id, title, start_date, term_months, weekly_uf_units,
  debt_first_installment, debt_regular_installment, debt_regular_count, notes
) values (
  'c0000000-0000-4000-8000-000000000001',
  'Chevrolet Vectra GLS 2.0 · KLN989',
  date '2026-11-26',
  12,
  110,
  193468,
  150000,
  26,
  'Contrato de locación de automotor y reconocimiento de deuda del 26/11/2026. Locador: Javier Walter Pascual. Locatario: Jonathan Ezequiel Torrel. Titular: Emmanuel Damian Pascual.'
)
on conflict (id) do nothing;

-- Unidad Fija vigente del bimestre nov–dic 2026 (valor de referencia del contrato).
insert into public.uf_rates (id, effective_from, value, note)
values (
  'b0000000-0000-4000-8000-000000000001',
  date '2026-11-01',
  2340,
  'Valor de referencia del contrato: 110 UF = $257.400 por semana.'
)
on conflict (effective_from) do nothing;

-- Tasa de mora inicial: representa el valor J = 2,361 % de la planilla AlquilerContrato.
insert into public.interest_rates (id, effective_from, rate_percent, basis, note)
values (
  'e0000000-0000-4000-8000-000000000001',
  date '2026-11-26',
  2.361,
  'monthly',
  'Tasa BcoC tomada de la planilla AlquilerContrato (2,361 % mensual).'
)
on conflict (effective_from) do nothing;

-- 52 semanas del contrato (jueves a miércoles) desde el 26/11/2026.
-- Cuota 1 = $193.468 (semana 1). Cuotas 2 a 27 = $150.000. Después, sin cuota.
insert into public.weeks (
  id, week_no, start_date, end_date, debt_installment, tolls, extra_charges, discounts, notes
)
select
  ('a0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
  g + 1,
  date '2026-11-26' + (g * 7),
  date '2026-11-26' + (g * 7) + 6,
  case
    when g = 0 then 193468
    when g between 1 and 26 then 150000
    else 0
  end,
  case g + 1
    when 2 then 22365
    when 3 then 10487
    when 4 then 18491
    when 5 then 11682
    else 0
  end,
  0,
  0,
  null
from generate_series(0, 51) as g
on conflict (week_no) do nothing;

-- Pagos de las semanas 1 a 5 cargados en la planilla AlquilerContrato.
insert into public.payments (id, payment_date, amount, method, reference, notes, created_at)
values
  ('d0000000-0000-4000-8000-000000000001', date '2026-11-26', 450868, null, null,
   'Importe y fecha según planilla AlquilerContrato (semana 1).', '2026-11-26 12:00:00-03'),
  ('d0000000-0000-4000-8000-000000000002', date '2026-12-02', 429765, null, null,
   'Importe y fecha según planilla AlquilerContrato (semana 2).', '2026-12-02 12:00:00-03'),
  ('d0000000-0000-4000-8000-000000000003', date '2026-12-09', 417887, null, null,
   'Importe y fecha según planilla AlquilerContrato (semana 3).', '2026-12-09 12:00:00-03'),
  ('d0000000-0000-4000-8000-000000000004', date '2026-12-17', 425891, null, null,
   'Importe y fecha según planilla AlquilerContrato (semana 4).', '2026-12-17 12:00:00-03'),
  ('d0000000-0000-4000-8000-000000000005', date '2026-12-24', 419082, null, null,
   'Importe y fecha según planilla AlquilerContrato (semana 5).', '2026-12-24 12:00:00-03')
on conflict (id) do nothing;
