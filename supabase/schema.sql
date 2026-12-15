-- =====================================================================
-- Gestión Ganadera PWA · Esquema completo para Supabase (PostgreSQL)
-- ---------------------------------------------------------------------
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar todo > Run.
-- Es idempotente: se puede volver a ejecutar sin romper nada.
--
-- Reglas que respeta este esquema:
--   * El peso se guarda SOLO en kilogramos (weight_kg). Las libras se
--     calculan en la interfaz (lb = kg * 2.20462).
--   * Fechas separadas: event_date (cuándo pasó), created_at (cuándo se
--     registró en la app) y photo_taken_at (fecha EXIF de la foto).
--   * Los IDs (uuid) los genera el teléfono con crypto.randomUUID() para
--     poder crear registros sin internet y subirlos después sin choques.
--   * Cada fila pertenece a un usuario (owner_id) y RLS impide que un
--     usuario vea datos de otro.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Función genérica para mantener updated_at al día
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =====================================================================
-- 1. ANIMALES
-- =====================================================================
create table if not exists public.animals (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  category        text not null check (category in ('vaca', 'toro', 'ternero')),
  sex             text check (sex in ('hembra', 'macho')),          -- útil para terneros
  origin          text not null default 'inventario'
                    check (origin in ('nacimiento', 'inventario')), -- los 2 modos de registro
  birth_date      date,
  photo_url       text,
  thumbnail_url   text,
  photo_taken_at  timestamptz,                                       -- EXIF de la foto de ficha
  mother_id       uuid references public.animals(id) on delete set null,
  status          text not null default 'activo'
                    check (status in ('activo', 'vendido', 'fallecido', 'salida')),
  status_date     date,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint animals_not_own_mother check (mother_id is null or mother_id <> id)
);

create index if not exists animals_owner_idx       on public.animals (owner_id);
create index if not exists animals_mother_idx      on public.animals (mother_id);
create index if not exists animals_status_cat_idx  on public.animals (owner_id, status, category);
create index if not exists animals_name_idx        on public.animals (owner_id, lower(name));

drop trigger if exists animals_updated_at on public.animals;
create trigger animals_updated_at before update on public.animals
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 2. REGISTROS DE PESO
-- =====================================================================
create table if not exists public.weight_records (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  animal_id        uuid not null references public.animals(id) on delete cascade,
  weight_kg        numeric(7, 2) not null check (weight_kg > 0 and weight_kg < 2000),
  method           text not null check (method in ('ia_foto', 'bascula')),
  -- Datos del cálculo zoométrico (solo cuando method = 'ia_foto')
  photo_side_url   text,
  photo_rear_url   text,
  reference_cm     numeric(6, 2) check (reference_cm is null or reference_cm > 0),
  chest_girth_cm   numeric(6, 2) check (chest_girth_cm is null or chest_girth_cm > 0),
  body_length_cm   numeric(6, 2) check (body_length_cm is null or body_length_cm > 0),
  formula          text,                                   -- ej. 'schaeffer'
  error_margin_kg  numeric(6, 2) check (error_margin_kg is null or error_margin_kg >= 0),
  recorded_at      timestamptz not null default now(),     -- cuándo se pesó
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists weight_animal_idx on public.weight_records (animal_id, recorded_at);
create index if not exists weight_owner_idx  on public.weight_records (owner_id);

drop trigger if exists weight_records_updated_at on public.weight_records;
create trigger weight_records_updated_at before update on public.weight_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 3. SALUD Y CUIDADOS (desparasitación, vacunación, vitaminas, tratamiento)
--    El control reproductivo NO va aquí: tiene su propia tabla.
-- =====================================================================
create table if not exists public.health_records (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null default auth.uid() references auth.users(id) on delete cascade,
  animal_id              uuid not null references public.animals(id) on delete cascade,
  group_application_id   uuid,              -- mismo valor para una aplicación en grupo
  category               text not null
                           check (category in ('desparasitacion', 'vacunacion', 'vitaminas', 'tratamiento')),
  product_name           text not null check (length(trim(product_name)) > 0),
  batch_lot              text,
  responsible            text,
  withdrawal_days_milk   integer check (withdrawal_days_milk is null or withdrawal_days_milk >= 0),
  withdrawal_days_meat   integer check (withdrawal_days_meat is null or withdrawal_days_meat >= 0),
  event_date             date not null,     -- fecha real de aplicación (editable)
  next_due_date          date,              -- la define el usuario, nunca la IA
  completed_at           timestamptz,       -- cuando se registró el siguiente control
  photo_url              text,
  thumbnail_url          text,
  photo_taken_at         timestamptz,       -- EXIF
  notes                  text,
  created_at             timestamptz not null default now(),  -- fecha de carga
  updated_at             timestamptz not null default now(),
  constraint health_next_after_event check (next_due_date is null or next_due_date >= event_date)
);

-- Qué toca en el próximo control si no es lo mismo que se aplicó
-- (ej.: hoy desparasitante y la próxima semana la vitamina). null = lo mismo.
alter table public.health_records add column if not exists next_category text
  check (next_category is null or next_category in ('desparasitacion', 'vacunacion', 'vitaminas', 'tratamiento'));

create index if not exists health_animal_idx  on public.health_records (animal_id, event_date desc);
create index if not exists health_due_idx      on public.health_records (owner_id, next_due_date)
  where next_due_date is not null and completed_at is null;
create index if not exists health_group_idx    on public.health_records (group_application_id);

drop trigger if exists health_records_updated_at on public.health_records;
create trigger health_records_updated_at before update on public.health_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 4. GASTOS
-- =====================================================================
create table if not exists public.expenses (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  animal_id         uuid references public.animals(id) on delete cascade,        -- null = gasto general
  health_record_id  uuid references public.health_records(id) on delete set null,
  category          text not null check (category in ('salud', 'alimentacion', 'otro')),
  amount            numeric(12, 2) not null check (amount >= 0),
  expense_date      date not null,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists expenses_animal_idx on public.expenses (animal_id, expense_date desc);
create index if not exists expenses_owner_idx  on public.expenses (owner_id, expense_date desc);
create index if not exists expenses_health_idx on public.expenses (health_record_id);

drop trigger if exists expenses_updated_at on public.expenses;
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5. CONTROL REPRODUCTIVO
-- =====================================================================
create table if not exists public.reproductive_events (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null default auth.uid() references auth.users(id) on delete cascade,
  animal_id             uuid not null references public.animals(id) on delete cascade,
  event_type            text not null
                          check (event_type in ('celo', 'servicio_inseminacion', 'confirmacion_gestacion', 'parto')),
  bull_name_or_id       text,
  event_date            date not null,
  estimated_birth_date  date,               -- la escribe el usuario o su veterinario
  calf_id               uuid references public.animals(id) on delete set null,
  notes                 text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists repro_animal_idx on public.reproductive_events (animal_id, event_date desc);
create index if not exists repro_birth_idx  on public.reproductive_events (owner_id, estimated_birth_date)
  where estimated_birth_date is not null;

drop trigger if exists reproductive_events_updated_at on public.reproductive_events;
create trigger reproductive_events_updated_at before update on public.reproductive_events
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5b. LECHE: litros de la finca por día, con precio y foto de evidencia
-- =====================================================================
create table if not exists public.milk_records (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  record_date      date not null,                 -- el día del ordeño
  liters           numeric(8, 2) not null check (liters > 0 and liters < 100000),
  price_per_liter  numeric(8, 4) check (price_per_liter is null or price_per_liter >= 0),  -- USD
  photo_url        text,                          -- báscula o marca del tacho
  thumbnail_url    text,
  photo_taken_at   timestamptz,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists milk_owner_date_idx on public.milk_records (owner_id, record_date);

drop trigger if exists milk_records_updated_at on public.milk_records;
create trigger milk_records_updated_at before update on public.milk_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 6. VISTA DE APOYO: gasto total por animal (para la ficha)
-- =====================================================================
create or replace view public.animal_expense_totals
with (security_invoker = true) as
select
  a.id   as animal_id,
  a.owner_id,
  coalesce(sum(e.amount), 0)::numeric(12, 2) as total_amount,
  coalesce(sum(e.amount) filter (where e.category = 'salud'), 0)::numeric(12, 2)        as total_salud,
  coalesce(sum(e.amount) filter (where e.category = 'alimentacion'), 0)::numeric(12, 2) as total_alimentacion,
  coalesce(sum(e.amount) filter (where e.category = 'otro'), 0)::numeric(12, 2)         as total_otro
from public.animals a
left join public.expenses e on e.animal_id = a.id
group by a.id, a.owner_id;

-- =====================================================================
-- 7. SEGURIDAD (Row Level Security): cada usuario solo ve lo suyo
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array['animals', 'weight_records', 'health_records', 'expenses', 'reproductive_events', 'milk_records']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s_owner_all" on public.%I', t, t);
    execute format(
      'create policy "%s_owner_all" on public.%I for all to authenticated
         using (owner_id = (select auth.uid()))
         with check (owner_id = (select auth.uid()))',
      t, t
    );
  end loop;
end;
$$;

-- =====================================================================
-- 8. STORAGE: bucket privado para fotos
--    Ruta de cada archivo: <owner_id>/<tabla>/<record_id>/<archivo>.jpg
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "fotos_select_own" on storage.objects;
create policy "fotos_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fotos_insert_own" on storage.objects;
create policy "fotos_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fotos_update_own" on storage.objects;
create policy "fotos_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fotos_delete_own" on storage.objects;
create policy "fotos_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
