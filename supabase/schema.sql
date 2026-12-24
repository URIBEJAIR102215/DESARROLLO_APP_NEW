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
--   * Cada fila pertenece a una hacienda (hacienda_id). Hay dos roles,
--     'dueno' y 'empleado', y RLS exige siempre un perfil activo.
--   * Lo financiero vive en tablas aparte, solo para el dueño: RLS protege
--     filas, no columnas.
--   * Nadie se vuelve 'dueno' solo: pide su hacienda en la app y el superadmin
--     la acepta (o se crea aquí con private.crear_hacienda).
--   * El superadmin acepta dueños, suspende y elimina haciendas, pero no lee ganado,
--     fotos, leche ni dinero. Ese permiso se da solo desde el SQL Editor (ver
--     private.hacer_superadmin).
--
-- Necesita PostgreSQL 15 o más nuevo. Corre completo o no corre nada
-- (begin ... commit). Pruebas: supabase/pruebas_roles.sql
-- =====================================================================

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Función genérica para mantener updated_at al día
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =====================================================================
-- 0a. PASO DESDE LA VERSIÓN ANTERIOR
--     owner_id (quién guardó la fila) pasa a llamarse registrado_por.
--     Si se borra esa cuenta, el historial se conserva (antes se borraba).
-- =====================================================================
drop view if exists public.animal_expense_totals;

do $$
declare
  t text;
begin
  foreach t in array array['animals', 'weight_records', 'health_records', 'expenses', 'reproductive_events', 'milk_records']
  loop
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = t and column_name = 'owner_id') then
      execute format('drop policy if exists "%s_owner_all" on public.%I', t, t);
      execute format('alter table public.%I rename column owner_id to registrado_por', t);
      execute format('alter table public.%I alter column registrado_por drop not null', t);
      execute format('alter table public.%I drop constraint if exists %I', t, t || '_owner_id_fkey');
      execute format(
        'alter table public.%I add constraint %I foreign key (registrado_por) references auth.users(id) on delete set null',
        t, t || '_registrado_por_fkey');
    end if;
  end loop;
end;
$$;

-- =====================================================================
-- 0b. HACIENDAS, PERFILES E INVITACIONES
-- =====================================================================
-- Esquema que la API de Supabase no publica: funciones internas
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- El id de la hacienda es el id de usuario de quien la abrió. Así las fotos
-- que ya están en Storage (<id>/<tabla>/...) siguen sirviendo sin moverlas.
create table if not exists public.haciendas (
  id          uuid primary key,
  nombre      text not null check (length(trim(nombre)) > 0),
  creada_por  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
-- Con fecha = suspendida por el superadmin: nadie de la hacienda entra, no se borra nada
alter table public.haciendas add column if not exists suspendida_at timestamptz;
alter table public.haciendas add column if not exists suspendida_por uuid references auth.users(id) on delete set null;

-- Una persona = un perfil = una hacienda
create table if not exists public.perfiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  hacienda_id  uuid not null references public.haciendas(id) on delete restrict,
  rol          text not null check (rol in ('dueno', 'empleado')),
  nombre       text,
  activo       boolean not null default true,   -- false = sin acceso, con su historial intacto
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists perfiles_hacienda_idx on public.perfiles (hacienda_id);

drop trigger if exists perfiles_updated_at on public.perfiles;
create trigger perfiles_updated_at before update on public.perfiles
  for each row execute function public.set_updated_at();

-- Códigos de un solo uso. Se guarda solo la huella, nunca el código.
create table if not exists public.invitaciones_hacienda (
  id           uuid primary key default gen_random_uuid(),
  hacienda_id  uuid not null references public.haciendas(id) on delete cascade,
  codigo_hash  text not null unique,
  nombre       text,                            -- nombre del empleado invitado
  creada_por   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  vence_at     timestamptz not null default now() + interval '7 days',
  revocada_at  timestamptz,
  usada_at     timestamptz,
  usada_por    uuid references auth.users(id) on delete set null
);
create index if not exists invitaciones_hacienda_idx on public.invitaciones_hacienda (hacienda_id, created_at desc);

-- Quién administra la app. Está en "private", así que la API no la publica, y
-- ninguna función la escribe desde la app: solo private.hacer_superadmin.
create table if not exists private.superadmins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table private.superadmins enable row level security;
revoke all on private.superadmins from public, anon, authenticated;

-- Haciendas que el superadmin eliminó. Queda solo su id, sin nombre ni datos: sirve para
-- avisar a los teléfonos que la tenían y para terminar de borrar sus fotos de Storage.
create table if not exists private.haciendas_eliminadas (
  id            uuid primary key,
  eliminada_at  timestamptz not null default now()
);
alter table private.haciendas_eliminadas enable row level security;
revoke all on private.haciendas_eliminadas from public, anon, authenticated;

-- Cédula de cada persona y si ya creó su contraseña (la contraseña la guarda Supabase Auth,
-- nunca esta tabla). Es un dato personal: ni el dueño ni el superadmin la ven. Se borra
-- sola con la cuenta.
create table if not exists private.datos_acceso (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  cedula      text unique check (cedula ~ '^[0-9]{10}$'),
  clave_at    timestamptz,
  intentos    integer not null default 0,   -- cédulas distintas de la suya que mandó hoy
  intentos_el date not null default current_date
);
alter table private.datos_acceso enable row level security;
revoke all on private.datos_acceso from public, anon, authenticated;

-- Pedidos para ser dueño. La app no toca esta tabla: todo pasa por funciones.
create table if not exists public.solicitudes_hacienda (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  nombre        text not null check (length(trim(nombre)) between 2 and 80),
  hacienda      text not null check (length(trim(hacienda)) between 2 and 60),
  telefono      text not null check (telefono ~ '^\+?[0-9]{7,15}$'),
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  motivo        text check (motivo is null or length(motivo) <= 300),   -- por qué se rechazó
  created_at    timestamptz not null default now(),
  resuelta_at   timestamptz,
  resuelta_por  uuid references auth.users(id) on delete set null
);
create unique index if not exists solicitudes_hacienda_una_pendiente on public.solicitudes_hacienda (user_id) where estado = 'pendiente';
create index if not exists solicitudes_hacienda_user_idx on public.solicitudes_hacienda (user_id, created_at desc);
create index if not exists solicitudes_hacienda_estado_idx on public.solicitudes_hacienda (estado, created_at);

-- Al cerrar una sesión desde otro teléfono, su permiso (JWT) todavía dura hasta
-- una hora. Aquí se comprueba que la sesión siga abierta, para cortarlo al instante.
create or replace function private.sesion_viva()
returns boolean language sql stable security definer set search_path = ''
as $$
  select c.sesion is null or exists (select 1 from auth.sessions s where s.id = c.sesion::uuid)
  from (select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id' as sesion) c
$$;

-- Hacienda y rol de quien consulta. Dan null si no tiene perfil, si está
-- desactivado, si su sesión se cerró o si su hacienda está suspendida, y con null
-- ninguna política deja pasar. Qué pasa al suspender se decide aquí, en un solo lugar.
-- Son "security definer" para leer perfiles sin pasar por su propia RLS: por
-- eso las políticas que las usan no caen en recursión infinita.
create or replace function private.mi_hacienda()
returns uuid language sql stable security definer set search_path = ''
as $$
  select p.hacienda_id from public.perfiles p join public.haciendas h on h.id = p.hacienda_id
  where p.user_id = auth.uid() and p.activo and h.suspendida_at is null and private.sesion_viva()
$$;

create or replace function private.mi_rol()
returns text language sql stable security definer set search_path = ''
as $$
  select p.rol from public.perfiles p join public.haciendas h on h.id = p.hacienda_id
  where p.user_id = auth.uid() and p.activo and h.suspendida_at is null and private.sesion_viva()
$$;

-- =====================================================================
-- 1. ANIMALES
-- =====================================================================
create table if not exists public.animals (
  id              uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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

create index if not exists animals_mother_idx      on public.animals (mother_id);

drop trigger if exists animals_updated_at on public.animals;
create trigger animals_updated_at before update on public.animals
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 2. REGISTROS DE PESO
-- =====================================================================
create table if not exists public.weight_records (
  id               uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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

drop trigger if exists weight_records_updated_at on public.weight_records;
create trigger weight_records_updated_at before update on public.weight_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 3. SALUD Y CUIDADOS (desparasitación, vacunación, vitaminas, tratamiento)
--    El control reproductivo NO va aquí: tiene su propia tabla.
-- =====================================================================
create table if not exists public.health_records (
  id                     uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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
create index if not exists health_group_idx    on public.health_records (group_application_id);

drop trigger if exists health_records_updated_at on public.health_records;
create trigger health_records_updated_at before update on public.health_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 4. GASTOS
-- =====================================================================
create table if not exists public.expenses (
  id                uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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
create index if not exists expenses_health_idx on public.expenses (health_record_id);

drop trigger if exists expenses_updated_at on public.expenses;
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5. CONTROL REPRODUCTIVO
-- =====================================================================
create table if not exists public.reproductive_events (
  id                    uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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

-- Monta natural (bull_name_or_id = toro) o inseminación (bull_name_or_id = pajilla). null = datos viejos (monta).
alter table public.reproductive_events add column if not exists metodo_servicio text;
alter table public.reproductive_events drop constraint if exists reproductive_events_metodo_check;
alter table public.reproductive_events add constraint reproductive_events_metodo_check
  check (metodo_servicio is null or metodo_servicio in ('monta_natural', 'inseminacion'));

drop trigger if exists reproductive_events_updated_at on public.reproductive_events;
create trigger reproductive_events_updated_at before update on public.reproductive_events
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5b. LECHE, TABLA ANTERIOR (litros y precio juntos)
--     La app actual todavía sube aquí. Como trae el precio, es solo del
--     dueño. La sección 8 copia sus datos a registros_leche y precios_leche.
--     Se retira cuando la app use las tablas nuevas.
-- =====================================================================
create table if not exists public.milk_records (
  id               uuid primary key default gen_random_uuid(),
  registrado_por   uuid default auth.uid() references auth.users(id) on delete set null,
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


drop trigger if exists milk_records_updated_at on public.milk_records;
create trigger milk_records_updated_at before update on public.milk_records
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 6. HACIENDA Y DATOS DE CONTROL EN LAS TABLAS ANTERIORES
--    server_updated_at lo pone siempre el servidor: sirve para que cada
--    teléfono descargue solo lo nuevo (updated_at puede traer la hora del
--    teléfono y quedar en el pasado).
-- =====================================================================
alter table public.milk_records add column if not exists copiado_at timestamptz;  -- cuándo pasó a las tablas nuevas

do $$
declare
  t text;
begin
  foreach t in array array['animals', 'weight_records', 'health_records', 'expenses', 'reproductive_events', 'milk_records']
  loop
    execute format('alter table public.%I add column if not exists hacienda_id uuid references public.haciendas(id) on delete restrict', t);
    execute format('alter table public.%I add column if not exists actualizado_por uuid references auth.users(id) on delete set null', t);
    execute format('alter table public.%I add column if not exists server_updated_at timestamptz not null default now()', t);

    -- Quien ya tenía datos en la nube era su único dueño: conserva ese rol.
    -- Solo alcanza a filas sin hacienda, es decir, a las de la versión anterior.
    execute format(
      'insert into public.haciendas (id, nombre, creada_por)
         select distinct x.registrado_por, ''Mi hacienda'', x.registrado_por
         from public.%I x where x.hacienda_id is null and x.registrado_por is not null
       on conflict (id) do nothing', t);
    execute format(
      'insert into public.perfiles (user_id, hacienda_id, rol)
         select distinct x.registrado_por, x.registrado_por, ''dueno''
         from public.%I x where x.hacienda_id is null and x.registrado_por is not null
       on conflict (user_id) do nothing', t);
    -- Sin triggers: updated_at debe conservar la fecha real del último cambio
    execute format('alter table public.%I disable trigger user', t);
    execute format('update public.%I set hacienda_id = registrado_por where hacienda_id is null', t);
    execute format('alter table public.%I enable trigger user', t);

    execute format('alter table public.%I alter column hacienda_id set default private.mi_hacienda()', t);
    execute format('alter table public.%I alter column hacienda_id set not null', t);
  end loop;
end;
$$;

create index if not exists animals_hacienda_estado_idx on public.animals (hacienda_id, status, category);
create index if not exists animals_hacienda_nombre_idx on public.animals (hacienda_id, lower(name));
create index if not exists expenses_hacienda_fecha_idx on public.expenses (hacienda_id, expense_date desc);
create index if not exists health_hacienda_control_idx on public.health_records (hacienda_id, next_due_date)
  where next_due_date is not null and completed_at is null;
create index if not exists repro_hacienda_parto_idx on public.reproductive_events (hacienda_id, estimated_birth_date)
  where estimated_birth_date is not null;

-- Baja lógica: el estado es animals.status (activo, vendido, fallecido; 'salida'
-- queda por los datos que ya existen), la fecha es status_date y aquí el motivo.
-- Lo ve toda la hacienda: no escribir precios de venta.
alter table public.animals add column if not exists motivo_baja text;

-- Registrar Animal: nacimiento, compra o lo que ya estaba en la finca (inventario).
-- El precio de compra va en expenses, que solo ve el dueño.
alter table public.animals drop constraint if exists animals_origin_check;
alter table public.animals add constraint animals_origin_check check (origin in ('nacimiento', 'compra', 'inventario'));
-- true = birth_date se calculó de una edad aproximada
alter table public.animals add column if not exists nacimiento_aprox boolean not null default false;

-- =====================================================================
-- 7. TABLAS NUEVAS
-- =====================================================================

-- ---- 7a. Leche: lo operativo (sin dinero) -----------------------------
create table if not exists public.registros_leche (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null default private.mi_hacienda() references public.haciendas(id) on delete restrict,
  fecha              date not null,                 -- el día del ordeño
  litros             numeric(8, 2) not null check (litros > 0 and litros < 100000),
  foto_url           text,
  miniatura_url      text,
  foto_tomada_at     timestamptz,
  notas              text,
  registrado_por     uuid default auth.uid() references auth.users(id) on delete set null,
  actualizado_por    uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now(),
  constraint registros_leche_un_dia unique (hacienda_id, fecha)
);

-- ---- 7b. Leche: lo financiero (solo dueño) ----------------------------
-- El precio de un día es el último con vigente_desde <= ese día
create table if not exists public.precios_leche (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null default private.mi_hacienda() references public.haciendas(id) on delete restrict,
  precio_litro       numeric(8, 4) not null check (precio_litro >= 0),   -- USD
  vigente_desde      date not null,
  registrado_por     uuid default auth.uid() references auth.users(id) on delete set null,
  actualizado_por    uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now(),
  constraint precios_leche_una_fecha unique (hacienda_id, vigente_desde)
);

-- Cierre mensual: guarda una copia de litros y precios. Cambiar después un
-- precio o un registro no altera un mes cerrado.
create table if not exists public.finanzas_leche (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null references public.haciendas(id) on delete restrict,
  mes                date not null check (extract(day from mes) = 1),    -- primer día del mes
  litros_total       numeric(12, 2) not null,
  monto_total        numeric(12, 2) not null,                            -- USD
  detalle            jsonb not null,   -- [{fecha, litros, precio_litro, monto}]
  cerrado_por        uuid references auth.users(id) on delete set null,
  cerrado_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now(),
  constraint finanzas_leche_un_mes unique (hacienda_id, mes)
);

-- ---- 7c. Salud: catálogo operativo (sin dinero) -----------------------
create table if not exists public.productos_salud (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null default private.mi_hacienda() references public.haciendas(id) on delete restrict,
  nombre             text not null check (length(trim(nombre)) > 0),
  categoria          text not null check (categoria in ('desparasitacion', 'vacunacion', 'vitaminas', 'tratamiento')),
  ml_frasco          numeric(8, 2) check (ml_frasco is null or ml_frasco > 0),
  activo             boolean not null default true,
  registrado_por     uuid default auth.uid() references auth.users(id) on delete set null,
  actualizado_por    uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now(),
  constraint productos_salud_id_hacienda unique (id, hacienda_id)
);
create unique index if not exists productos_salud_nombre_idx
  on public.productos_salud (hacienda_id, categoria, lower(trim(nombre)));

-- Uso del producto en cada aplicación. product_name se conserva como texto.
alter table public.health_records add column if not exists producto_id uuid;
alter table public.health_records add column if not exists dosis_ml numeric(8, 2) check (dosis_ml is null or dosis_ml > 0);

-- ---- 7d. Salud: lo financiero (solo dueño) ----------------------------
create table if not exists public.precios_productos_salud (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null default private.mi_hacienda() references public.haciendas(id) on delete restrict,
  producto_id        uuid not null,
  precio_frasco      numeric(10, 2) not null check (precio_frasco >= 0),  -- USD, frasco completo
  ml_frasco          numeric(8, 2) not null check (ml_frasco > 0),        -- tamaño del frasco que se compró
  costo_ml           numeric(12, 6) generated always as (precio_frasco / ml_frasco) stored,
  vigente_desde      date not null,
  registrado_por     uuid default auth.uid() references auth.users(id) on delete set null,
  actualizado_por    uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now(),
  constraint precios_productos_una_fecha unique (producto_id, vigente_desde)
);

-- Costo congelado de cada aplicación. Lo calcula el servidor (sección 9).
create table if not exists public.costos_salud (
  health_record_id   uuid primary key references public.health_records(id) on delete cascade,
  hacienda_id        uuid not null references public.haciendas(id) on delete restrict,
  producto_id        uuid not null references public.productos_salud(id) on delete cascade,
  dosis_ml           numeric(8, 2) not null,
  costo_ml           numeric(12, 6) not null,
  costo_total        numeric(12, 2) not null,       -- USD
  calculado_at       timestamptz not null default now(),
  server_updated_at  timestamptz not null default now()
);
-- Foto fija del precio y del frasco con que se calculó cada costo
alter table public.costos_salud add column if not exists precio_frasco numeric(10, 2);
alter table public.costos_salud add column if not exists ml_frasco numeric(8, 2);
create index if not exists costos_salud_descarga_idx on public.costos_salud (hacienda_id, server_updated_at);
create index if not exists costos_salud_producto_idx on public.costos_salud (producto_id);

-- ---- 7e. Solicitudes de baja ------------------------------------------
create table if not exists public.solicitudes_baja (
  id                 uuid primary key default gen_random_uuid(),
  hacienda_id        uuid not null default private.mi_hacienda() references public.haciendas(id) on delete restrict,
  animal_id          uuid,                          -- queda vacío si el animal se borra
  animal_nombre      text,                          -- copia, para que la solicitud se siga entendiendo
  motivo             text not null check (motivo in ('fallecimiento', 'venta', 'error_registro')),
  fecha              date not null,
  nota               text,
  foto_url           text,
  miniatura_url      text,
  estado             text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  nota_dueno         text,
  creada_por         uuid default auth.uid() references auth.users(id) on delete set null,
  resuelta_por       uuid references auth.users(id) on delete set null,
  resuelta_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  server_updated_at  timestamptz not null default now()
);
create index if not exists solicitudes_baja_estado_idx on public.solicitudes_baja (hacienda_id, estado, created_at desc);
create index if not exists solicitudes_baja_animal_idx on public.solicitudes_baja (animal_id);
create index if not exists solicitudes_baja_creada_idx on public.solicitudes_baja (creada_por);

-- ---- 7f. Qué se borró -------------------------------------------------
-- Sin esto, los demás teléfonos no se enterarían de un borrado físico
create table if not exists public.registros_borrados (
  tabla        text not null,
  registro_id  uuid not null,
  hacienda_id  uuid not null references public.haciendas(id) on delete cascade,
  borrado_at   timestamptz not null default now(),
  primary key (tabla, registro_id)
);
create index if not exists registros_borrados_descarga_idx on public.registros_borrados (hacienda_id, borrado_at);

-- ---- 7g. Historial de cambios (solo lo lee el dueño) ------------------
-- Lo escribe el servidor (sección 9). Nadie puede editarlo ni borrarlo desde la app.
create table if not exists public.historial (
  id           bigint generated always as identity primary key,
  hacienda_id  uuid not null references public.haciendas(id) on delete cascade,
  tabla        text not null,
  registro_id  uuid not null,
  animal_id    uuid,                 -- sin llave foránea: queda aunque el animal se borre
  nombre       text,                 -- animal, producto o fecha, como se llamaba en ese momento
  accion       text not null check (accion in ('creo', 'cambio', 'borro')),
  antes        jsonb,                -- cambio: solo los campos que cambiaron; borro: la fila
  despues      jsonb,
  user_id      uuid references auth.users(id) on delete set null,   -- null = el servidor
  hecho_at     timestamptz not null default now()
);
create index if not exists historial_hacienda_idx on public.historial (hacienda_id, id desc);
create index if not exists historial_animal_idx on public.historial (animal_id, id desc) where animal_id is not null;
create index if not exists historial_user_idx on public.historial (user_id);

-- ---- 7h. Nada puede apuntar a otra hacienda ---------------------------
-- Las llaves foráneas no pasan por RLS: se comprueba también la hacienda
create unique index if not exists animals_id_hacienda_idx on public.animals (id, hacienda_id);
create unique index if not exists health_id_hacienda_idx  on public.health_records (id, hacienda_id);

alter table public.animals                 drop constraint if exists animals_madre_hacienda_fk;
alter table public.weight_records          drop constraint if exists weight_animal_hacienda_fk;
alter table public.health_records          drop constraint if exists health_animal_hacienda_fk;
alter table public.health_records          drop constraint if exists health_producto_hacienda_fk;
alter table public.expenses                drop constraint if exists expenses_animal_hacienda_fk;
alter table public.expenses                drop constraint if exists expenses_health_hacienda_fk;
alter table public.reproductive_events     drop constraint if exists repro_animal_hacienda_fk;
alter table public.reproductive_events     drop constraint if exists repro_cria_hacienda_fk;
alter table public.precios_productos_salud drop constraint if exists precios_producto_hacienda_fk;
alter table public.solicitudes_baja        drop constraint if exists solicitudes_animal_hacienda_fk;

alter table public.animals add constraint animals_madre_hacienda_fk
  foreign key (mother_id, hacienda_id) references public.animals (id, hacienda_id) on delete set null (mother_id);
alter table public.weight_records add constraint weight_animal_hacienda_fk
  foreign key (animal_id, hacienda_id) references public.animals (id, hacienda_id) on delete cascade;
alter table public.health_records add constraint health_animal_hacienda_fk
  foreign key (animal_id, hacienda_id) references public.animals (id, hacienda_id) on delete cascade;
alter table public.health_records add constraint health_producto_hacienda_fk
  foreign key (producto_id, hacienda_id) references public.productos_salud (id, hacienda_id) on delete set null (producto_id);
alter table public.expenses add constraint expenses_animal_hacienda_fk
  foreign key (animal_id, hacienda_id) references public.animals (id, hacienda_id) on delete cascade;
alter table public.expenses add constraint expenses_health_hacienda_fk
  foreign key (health_record_id, hacienda_id) references public.health_records (id, hacienda_id) on delete set null (health_record_id);
alter table public.reproductive_events add constraint repro_animal_hacienda_fk
  foreign key (animal_id, hacienda_id) references public.animals (id, hacienda_id) on delete cascade;
alter table public.reproductive_events add constraint repro_cria_hacienda_fk
  foreign key (calf_id, hacienda_id) references public.animals (id, hacienda_id) on delete set null (calf_id);
alter table public.precios_productos_salud add constraint precios_producto_hacienda_fk
  foreign key (producto_id, hacienda_id) references public.productos_salud (id, hacienda_id) on delete cascade;
alter table public.solicitudes_baja add constraint solicitudes_animal_hacienda_fk
  foreign key (animal_id, hacienda_id) references public.animals (id, hacienda_id) on delete set null (animal_id);

create index if not exists health_producto_idx on public.health_records (producto_id) where producto_id is not null;
create index if not exists repro_cria_idx on public.reproductive_events (calf_id) where calf_id is not null;

-- =====================================================================
-- 8. COPIA DE LA LECHE ANTERIOR A LAS TABLAS NUEVAS
--    milk_records no se borra. Volver a correr el archivo copia solo lo que
--    se agregó o cambió desde la última vez.
-- =====================================================================
do $$
declare
  repetidos integer;
begin
  select count(*) into repetidos from (
    select 1 from public.milk_records group by hacienda_id, record_date having count(*) > 1
  ) d;
  if repetidos > 0 then
    raise notice 'Leche: % día(s) tienen más de un registro. Se copió el más reciente; los demás siguen en milk_records.', repetidos;
  end if;
end;
$$;

insert into public.registros_leche as r
  (id, hacienda_id, fecha, litros, foto_url, miniatura_url, foto_tomada_at, notas, registrado_por, created_at, updated_at)
select distinct on (m.hacienda_id, m.record_date)
  m.id, m.hacienda_id, m.record_date, m.liters, m.photo_url, m.thumbnail_url, m.photo_taken_at, m.notes,
  m.registrado_por, m.created_at, m.updated_at
from public.milk_records m
where m.copiado_at is null or m.updated_at > m.copiado_at
order by m.hacienda_id, m.record_date, m.updated_at desc
on conflict (hacienda_id, fecha) do update
  set litros = excluded.litros, foto_url = excluded.foto_url, miniatura_url = excluded.miniatura_url,
      foto_tomada_at = excluded.foto_tomada_at, notas = excluded.notas
  where excluded.updated_at > r.updated_at;

-- Un precio nuevo solo los días en que cambió
insert into public.precios_leche (hacienda_id, precio_litro, vigente_desde, registrado_por)
select c.hacienda_id, c.price_per_liter, c.record_date, c.registrado_por
from (
  select d.*, lag(d.price_per_liter) over (partition by d.hacienda_id order by d.record_date) as anterior
  from (
    select distinct on (m.hacienda_id, m.record_date) m.*
    from public.milk_records m
    where m.price_per_liter is not null
    order by m.hacienda_id, m.record_date, m.updated_at desc
  ) d
) c
where c.price_per_liter is distinct from c.anterior
  and (c.copiado_at is null or c.updated_at > c.copiado_at)
on conflict (hacienda_id, vigente_desde) do update set precio_litro = excluded.precio_litro;

alter table public.milk_records disable trigger user;  -- marcar la copia no es editar el registro
update public.milk_records set copiado_at = now() where copiado_at is null or updated_at > copiado_at;
alter table public.milk_records enable trigger user;

-- =====================================================================
-- 9. TRIGGERS
-- =====================================================================

-- Quién y cuándo, según el servidor. auth.uid() es null en el SQL Editor.
create or replace function private.marcar_fila()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.server_updated_at = now();
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.registrado_por = auth.uid();
      new.actualizado_por = null;   -- nadie la ha editado todavía: no se acepta lo que mande el teléfono
    else
      new.id = old.id;   -- cambiarlo dejaría copias viejas en otros teléfonos y no saldría en el historial
      new.registrado_por = old.registrado_por;
      new.created_at = old.created_at;
      new.actualizado_por = auth.uid();
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.anotar_borrado()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from private.haciendas_eliminadas e where e.id = old.hacienda_id) then
    return old;   -- se está borrando la hacienda entera
  end if;
  insert into public.registros_borrados (tabla, registro_id, hacienda_id)
  values (tg_table_name, old.id, old.hacienda_id)
  on conflict (tabla, registro_id) do update set borrado_at = now();
  return old;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['animals', 'weight_records', 'health_records', 'expenses', 'reproductive_events', 'milk_records',
                           'registros_leche', 'precios_leche', 'productos_salud', 'precios_productos_salud']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_marcar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function private.marcar_fila()', t || '_marcar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_borrado', t);
    execute format('create trigger %I after delete on public.%I for each row execute function private.anotar_borrado()', t || '_borrado', t);
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('create index if not exists %I on public.%I (hacienda_id, server_updated_at)', t || '_descarga_idx', t);
  end loop;
end;
$$;

-- Historial: quién creó, cambió o borró cada registro
create or replace function private.anotar_historial()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  -- Lo que pone el servidor no es un cambio de la persona; la miniatura va con su foto
  v_fuera constant text[] := array['id', 'hacienda_id', 'registrado_por', 'actualizado_por', 'created_at', 'updated_at', 'server_updated_at',
                                   'costo_ml', 'thumbnail_url', 'miniatura_url', 'photo_taken_at', 'foto_tomada_at'];
  v_fila jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_antes jsonb;
  v_despues jsonb;
  v_animal uuid := case when tg_table_name = 'animals' then v_fila ->> 'id' else v_fila ->> 'animal_id' end;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(o.key, o.value), jsonb_object_agg(o.key, n.value) into v_antes, v_despues
    from jsonb_each(to_jsonb(old)) o join jsonb_each(v_fila) n on n.key = o.key
    where o.value is distinct from n.value and o.key <> all (v_fuera);
    if v_antes is null then return null; end if;
  elsif tg_op = 'DELETE' then
    if exists (select 1 from private.haciendas_eliminadas e where e.id = old.hacienda_id) then
      return null;   -- se está borrando la hacienda entera
    end if;
    v_antes = jsonb_strip_nulls(v_fila - v_fuera);
  end if;

  insert into public.historial (hacienda_id, tabla, registro_id, animal_id, nombre, accion, antes, despues, user_id)
  values ((v_fila ->> 'hacienda_id')::uuid, tg_table_name, (v_fila ->> 'id')::uuid, v_animal,
          coalesce(v_fila ->> 'name',
                   (select a.name from public.animals a where a.id = v_animal),
                   (select x.nombre from public.productos_salud x where x.id = (v_fila ->> 'producto_id')::uuid),
                   v_fila ->> 'nombre', v_fila ->> 'product_name', v_fila ->> 'fecha', v_fila ->> 'vigente_desde'),
          case tg_op when 'INSERT' then 'creo' when 'UPDATE' then 'cambio' else 'borro' end,
          v_antes, v_despues, (select u.id from auth.users u where u.id = auth.uid()));
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['animals', 'weight_records', 'health_records', 'expenses', 'reproductive_events',
                           'registros_leche', 'precios_leche', 'productos_salud', 'precios_productos_salud']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_historial', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.anotar_historial()', t || '_historial', t);
  end loop;
end;
$$;

-- Un empleado no puede dar de baja ni reactivar. No da error: conserva lo que
-- decidió el dueño, para que un teléfono atrasado no trabe su cola de subida.
create or replace function private.proteger_baja()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if private.mi_rol() = 'empleado' then
    if tg_op = 'INSERT' then
      new.status = 'activo';
      new.status_date = null;
      new.motivo_baja = null;
    else
      new.status = old.status;
      new.status_date = old.status_date;
      new.motivo_baja = old.motivo_baja;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists animals_proteger_baja on public.animals;
create trigger animals_proteger_baja before insert or update on public.animals
  for each row execute function private.proteger_baja();

-- Una solicitud siempre nace pendiente y a nombre de quien la crea
create or replace function private.preparar_solicitud()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.server_updated_at = now();
  new.updated_at = now();
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.creada_por = auth.uid();
    end if;
    new.estado = 'pendiente';
    new.nota_dueno = null;
    new.resuelta_por = null;
    new.resuelta_at = null;
    select a.name into new.animal_nombre
    from public.animals a where a.id = new.animal_id and a.hacienda_id = new.hacienda_id;
    if not found then
      raise exception 'El animal no existe en esta hacienda';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists solicitudes_baja_preparar on public.solicitudes_baja;
create trigger solicitudes_baja_preparar before insert or update on public.solicitudes_baja
  for each row execute function private.preparar_solicitud();

-- Costo de una aplicación = dosis × costo por ml vigente ese día. El costo por
-- ml queda congelado; si se corrige la dosis, solo se recalcula el total.
create or replace function private.congelar_costo_salud(p_registro uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  h public.health_records;
  v_costo numeric;
  v_precio numeric;
  v_ml numeric;
begin
  select * into h from public.health_records where id = p_registro;
  if h.id is null then return; end if;

  if h.producto_id is not null and h.dosis_ml is not null then
    select c.costo_ml, c.precio_frasco, c.ml_frasco into v_costo, v_precio, v_ml from public.costos_salud c
    where c.health_record_id = p_registro and c.producto_id = h.producto_id;
    if v_costo is null then
      select p.costo_ml, p.precio_frasco, p.ml_frasco into v_costo, v_precio, v_ml from public.precios_productos_salud p
      where p.producto_id = h.producto_id and p.vigente_desde <= h.event_date
      order by p.vigente_desde desc limit 1;
    end if;
  end if;

  if v_costo is null then  -- sin dosis o todavía sin precio: se calcula cuando el dueño lo ponga
    delete from public.costos_salud where health_record_id = p_registro;
    return;
  end if;

  insert into public.costos_salud (health_record_id, hacienda_id, producto_id, dosis_ml, costo_ml, costo_total, precio_frasco, ml_frasco)
  values (h.id, h.hacienda_id, h.producto_id, h.dosis_ml, v_costo, round(h.dosis_ml * v_costo, 2), v_precio, v_ml)
  on conflict (health_record_id) do update
    set producto_id = excluded.producto_id, dosis_ml = excluded.dosis_ml, costo_ml = excluded.costo_ml,
        precio_frasco = excluded.precio_frasco, ml_frasco = excluded.ml_frasco,
        costo_total = excluded.costo_total, calculado_at = now(), server_updated_at = now();
end;
$$;

create or replace function private.costo_al_aplicar()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.congelar_costo_salud(new.id);
  return null;
end;
$$;

drop trigger if exists health_records_costo on public.health_records;
create trigger health_records_costo after insert or update of producto_id, dosis_ml on public.health_records
  for each row execute function private.costo_al_aplicar();

-- Al poner un precio, completa las aplicaciones que estaban sin costo
create or replace function private.costo_al_poner_precio()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.congelar_costo_salud(h.id)
  from public.health_records h
  where h.producto_id = new.producto_id and h.dosis_ml is not null and h.event_date >= new.vigente_desde
    and not exists (select 1 from public.costos_salud c where c.health_record_id = h.id);
  return null;
end;
$$;

drop trigger if exists precios_productos_salud_costo on public.precios_productos_salud;
create trigger precios_productos_salud_costo after insert or update on public.precios_productos_salud
  for each row execute function private.costo_al_poner_precio();

-- Un correo = un rol. Quien ya entra a una hacienda deja de tener su pedido pendiente.
create or replace function private.preparar_perfil()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from private.superadmins s where s.user_id = new.user_id) then
    raise exception 'Este correo es del superadmin: no puede ser dueño ni empleado';
  end if;
  delete from public.solicitudes_hacienda where user_id = new.user_id and estado = 'pendiente';
  return new;
end;
$$;

drop trigger if exists perfiles_preparar on public.perfiles;
create trigger perfiles_preparar before insert on public.perfiles
  for each row execute function private.preparar_perfil();

-- =====================================================================
-- 10. FUNCIONES
--     Las de "public" las llama la app (supabase.rpc). Ninguna recibe el rol
--     ni la hacienda: los decide el servidor.
-- =====================================================================

-- SOLO SQL EDITOR. Crea la cuenta principal. Antes, esa persona debe entrar una
-- vez en la app con su correo (queda registrada, pero sin acceso a nada):
--   select private.crear_hacienda('correo@ejemplo.com', 'Hacienda La Esperanza');
create or replace function private.crear_hacienda(p_correo text, p_nombre text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_correo));
  if v_user is null then
    raise exception 'Ese correo todavía no ha entrado en la app';
  end if;
  if exists (select 1 from public.perfiles where user_id = v_user) then
    raise exception 'Esa cuenta ya pertenece a una hacienda';
  end if;
  insert into public.haciendas (id, nombre, creada_por) values (v_user, trim(p_nombre), v_user);
  insert into public.perfiles (user_id, hacienda_id, rol) values (v_user, v_user, 'dueno');
  return v_user;
end;
$$;

-- Acceso de quien llama. Es lo único que responde a un empleado desactivado o
-- a una hacienda suspendida, y solo con sus propios datos, para que la app le
-- explique qué pasó.
drop function if exists public.mi_acceso();   -- cambió lo que devuelve
create function public.mi_acceso()
returns table (hacienda_id uuid, hacienda text, rol text, nombre text, activo boolean, suspendida boolean)
language sql stable security definer set search_path = ''
as $$
  select p.hacienda_id, case when p.activo then h.nombre end, p.rol, p.nombre,
         p.activo and h.suspendida_at is null, p.activo and h.suspendida_at is not null
  from public.perfiles p join public.haciendas h on h.id = p.hacienda_id
  where p.user_id = auth.uid()
$$;

create or replace function private.huella_codigo(p_codigo text)
returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Za-z]', '', 'g')), 'UTF8')), 'hex') $$;

-- El dueño crea un código (48 bits al azar). Se muestra una sola vez.
create or replace function public.crear_invitacion(p_nombre text default null)
returns table (id uuid, codigo text, vence_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_codigo text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  if private.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede invitar' using errcode = '42501';
  end if;
  return query
    insert into public.invitaciones_hacienda as i (hacienda_id, codigo_hash, nombre, creada_por)
    values (private.mi_hacienda(), private.huella_codigo(v_codigo), nullif(trim(p_nombre), ''), auth.uid())
    returning i.id, substr(v_codigo, 1, 4) || '-' || substr(v_codigo, 5, 4) || '-' || substr(v_codigo, 9, 4), i.vence_at;
end;
$$;

-- Canjea el código. El rol está escrito aquí: siempre 'empleado'.
create or replace function public.aceptar_invitacion(p_codigo text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invitaciones_hacienda;
begin
  if auth.uid() is null then
    raise exception 'Primero entra con tu correo' using errcode = '42501';
  end if;
  if exists (select 1 from public.perfiles where user_id = auth.uid()) then
    raise exception 'Esta cuenta ya pertenece a una hacienda';
  end if;
  -- Buscar y marcar en un solo paso: dos personas no pueden usar el mismo código
  update public.invitaciones_hacienda
    set usada_at = now(), usada_por = auth.uid()
    where codigo_hash = private.huella_codigo(p_codigo)
      and usada_at is null and revocada_at is null and vence_at > now()
    returning * into v_inv;
  if v_inv.id is null then
    raise exception 'El código no es válido, ya se usó o venció';
  end if;
  if exists (select 1 from public.haciendas h where h.id = v_inv.hacienda_id and h.suspendida_at is not null) then
    raise exception 'Esa hacienda está suspendida. Habla con el dueño.';   -- el código no se gasta
  end if;
  insert into public.perfiles (user_id, hacienda_id, rol, nombre)
  values (auth.uid(), v_inv.hacienda_id, 'empleado', v_inv.nombre);
  return v_inv.hacienda_id;
end;
$$;

-- Aprobar o rechazar. 'error_registro' borra el animal y todo su historial,
-- por eso pide p_confirmar_borrado = true.
create or replace function public.resolver_solicitud_baja(
  p_solicitud uuid,
  p_aprobar boolean,
  p_nota text default null,
  p_confirmar_borrado boolean default false
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s public.solicitudes_baja;
begin
  if private.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede resolver solicitudes' using errcode = '42501';
  end if;
  if p_aprobar is null then
    raise exception 'Falta indicar si se aprueba o se rechaza';
  end if;
  select * into s from public.solicitudes_baja
    where id = p_solicitud and hacienda_id = private.mi_hacienda() for update;
  if s.id is null then raise exception 'La solicitud no existe'; end if;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta'; end if;

  if p_aprobar then
    if s.animal_id is null then
      raise exception 'El animal ya no existe: rechaza la solicitud';
    end if;
    if s.motivo = 'error_registro' then
      if p_confirmar_borrado is not true then
        raise exception 'Confirma el borrado: se pierde el animal con todo su historial';
      end if;
    elsif not exists (select 1 from public.animals where id = s.animal_id and status = 'activo') then
      raise exception 'El animal ya estaba dado de baja: rechaza la solicitud';
    end if;
  end if;

  update public.solicitudes_baja
    set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
        nota_dueno = nullif(trim(p_nota), ''), resuelta_por = auth.uid(), resuelta_at = now()
    where id = s.id;

  if p_aprobar and s.motivo = 'error_registro' then
    delete from public.animals where id = s.animal_id;
  elsif p_aprobar then
    update public.animals
      set status = case s.motivo when 'venta' then 'vendido' else 'fallecido' end,
          status_date = s.fecha, motivo_baja = coalesce(nullif(trim(s.nota), ''), s.motivo)
      where id = s.animal_id;
  end if;
end;
$$;

-- Cierra un mes ya terminado. Para corregirlo: borrar el cierre y cerrar otra vez.
create or replace function public.cerrar_mes_leche(p_mes date)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_hacienda uuid := private.mi_hacienda();
  v_mes date := date_trunc('month', p_mes)::date;
  v_id uuid;
  v_sin_precio integer;
  v_litros numeric;
  v_monto numeric;
  v_detalle jsonb;
begin
  if private.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cerrar el mes' using errcode = '42501';
  end if;
  if v_mes is null then raise exception 'Falta el mes'; end if;
  if v_mes >= date_trunc('month', now() at time zone 'America/Guayaquil')::date then
    raise exception 'Ese mes todavía no termina';
  end if;
  if exists (select 1 from public.finanzas_leche where hacienda_id = v_hacienda and mes = v_mes) then
    raise exception 'Ese mes ya está cerrado';
  end if;

  select count(*) filter (where d.precio is null), sum(d.litros), sum(round(d.litros * d.precio, 2)),
         jsonb_agg(jsonb_build_object('fecha', d.fecha, 'litros', d.litros, 'precio_litro', d.precio,
                                      'monto', round(d.litros * d.precio, 2)) order by d.fecha)
    into v_sin_precio, v_litros, v_monto, v_detalle
  from (
    select r.fecha, r.litros,
           (select p.precio_litro from public.precios_leche p
            where p.hacienda_id = v_hacienda and p.vigente_desde <= r.fecha
            order by p.vigente_desde desc limit 1) as precio
    from public.registros_leche r
    where r.hacienda_id = v_hacienda and r.fecha >= v_mes and r.fecha < (v_mes + interval '1 month')::date
  ) d;
  if v_detalle is null then raise exception 'No hay leche registrada en ese mes'; end if;
  if v_sin_precio > 0 then raise exception 'Faltan precios: % día(s) sin precio vigente', v_sin_precio; end if;

  insert into public.finanzas_leche (hacienda_id, mes, litros_total, monto_total, detalle, cerrado_por)
  values (v_hacienda, v_mes, v_litros, v_monto, v_detalle, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Fotos de la hacienda que ya nadie usa: las de registros borrados, y las que
-- llevan 30 días sin que ninguna fila las use (se reemplazaron). El margen es por
-- los teléfonos que subieron la foto y todavía no su registro. La app del dueño
-- las borra con la API de Storage: Supabase no deja hacerlo desde SQL.
-- OJO: si una tabla nueva guarda fotos, su columna va también aquí.
create or replace function public.fotos_sin_uso()
returns setof text language sql stable security definer set search_path = ''
as $$
  with mia as (select private.mi_hacienda() as id where private.mi_rol() = 'dueno'),
  usadas as (
    select unnest(array[x.photo_url, x.thumbnail_url]) as ruta from public.animals x, mia where x.hacienda_id = mia.id
    union all select unnest(array[x.photo_url, x.thumbnail_url]) from public.health_records x, mia where x.hacienda_id = mia.id
    union all select unnest(array[x.photo_side_url, x.photo_rear_url]) from public.weight_records x, mia where x.hacienda_id = mia.id
    union all select unnest(array[x.foto_url, x.miniatura_url]) from public.registros_leche x, mia where x.hacienda_id = mia.id
    union all select unnest(array[x.foto_url, x.miniatura_url]) from public.solicitudes_baja x, mia where x.hacienda_id = mia.id
    union all select unnest(array[x.photo_url, x.thumbnail_url]) from public.milk_records x, mia where x.hacienda_id = mia.id
  )
  select o.name from storage.objects o, mia
  where o.bucket_id = 'fotos' and (storage.foldername(o.name))[1] = mia.id::text
    and not exists (select 1 from usadas u where u.ruta = o.name)
    and (o.created_at < now() - interval '30 days'
         or exists (select 1 from public.registros_borrados b
                    where b.hacienda_id = mia.id and b.tabla = (storage.foldername(o.name))[2]
                      and b.registro_id::text = (storage.foldername(o.name))[3]))
  order by o.created_at limit 100
$$;

-- ---- 10b. Pedir una hacienda ------------------------------------------

-- Para quien entró con su correo y no está en ninguna hacienda: si es el
-- superadmin y cómo va su último pedido. Siempre devuelve una fila.
create or replace function public.mi_registro()
returns table (superadmin boolean, estado text, nombre text, hacienda text, telefono text, motivo text, enviada_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.superadmins a where a.user_id = auth.uid()),
         s.estado, s.nombre, s.hacienda, s.telefono, s.motivo, s.created_at
  from (select 1) uno
  left join lateral (
    select * from public.solicitudes_hacienda x where x.user_id = auth.uid() order by x.created_at desc limit 1
  ) s on true
$$;

create or replace function public.solicitar_hacienda(p_nombre text, p_hacienda text, p_telefono text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_hacienda text := regexp_replace(trim(coalesce(p_hacienda, '')), '\s+', ' ', 'g');
  v_telefono text := regexp_replace(coalesce(p_telefono, ''), '[\s().-]', '', 'g');
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Primero entra con tu correo' using errcode = '42501';
  end if;
  if exists (select 1 from private.superadmins s where s.user_id = auth.uid()) then
    raise exception 'Este correo es del superadmin: no puede ser dueño ni empleado';
  end if;
  if exists (select 1 from public.perfiles p where p.user_id = auth.uid()) then
    raise exception 'Esta cuenta ya pertenece a una hacienda';
  end if;
  if length(v_nombre) not between 2 and 80 then raise exception 'Escribe tu nombre'; end if;
  if length(v_hacienda) not between 2 and 60 then raise exception 'Escribe el nombre de tu hacienda (máximo 60 letras)'; end if;
  if v_telefono !~ '^\+?[0-9]{7,15}$' then raise exception 'El teléfono no es válido'; end if;
  if (select count(*) from public.solicitudes_hacienda s
      where s.user_id = auth.uid() and s.estado <> 'pendiente' and s.created_at > now() - interval '30 days') >= 3 then
    raise exception 'Ya enviaste 3 solicitudes este mes. Inténtalo más adelante.';
  end if;
  insert into public.solicitudes_hacienda (user_id, nombre, hacienda, telefono)
  values (auth.uid(), v_nombre, v_hacienda, v_telefono)
  on conflict (user_id) where estado = 'pendiente' do nothing
  returning id into v_id;
  if v_id is null then raise exception 'Ya tienes una solicitud en revisión'; end if;
  return v_id;
end;
$$;

-- ---- 10c. Superadmin --------------------------------------------------

-- SOLO SQL EDITOR. El correo debe haber entrado una vez en la app y no ser
-- dueño ni empleado:
--   select private.hacer_superadmin('correo@ejemplo.com');
-- Para quitarlo:
--   delete from private.superadmins where user_id = (select id from auth.users where email = 'correo@ejemplo.com');
create or replace function private.hacer_superadmin(p_correo text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_correo));
  if v_user is null then
    raise exception 'Ese correo todavía no ha entrado en la app';
  end if;
  if exists (select 1 from public.perfiles p where p.user_id = v_user) then
    raise exception 'Ese correo ya es dueño o empleado de una hacienda: usa otro';
  end if;
  delete from public.solicitudes_hacienda where user_id = v_user and estado = 'pendiente';
  insert into private.superadmins (user_id) values (v_user) on conflict do nothing;
  return v_user;
end;
$$;

-- El superadmin escribió el código de su app de autenticación en esta sesión. "aal" viene
-- dentro del permiso (JWT) firmado por Supabase Auth: el teléfono no lo puede inventar.
create or replace function private.con_segundo_factor()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'aal' = 'aal2', false) $$;

-- Todas las funciones admin_* empiezan por aquí
create or replace function private.exigir_superadmin()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.sesion_viva() or not exists (select 1 from private.superadmins s where s.user_id = auth.uid()) then
    raise exception 'Solo el superadmin puede hacer esto' using errcode = '42501';
  end if;
  if not private.con_segundo_factor() then
    raise exception 'Falta el código de tu app de autenticación. Cierra la app y vuelve a abrirla.' using errcode = '42501';
  end if;
end;
$$;

-- Las pendientes (la más antigua primero) y las 20 últimas respondidas
create or replace function public.admin_solicitudes()
returns table (id uuid, correo text, nombre text, hacienda text, telefono text, estado text, motivo text,
               enviada_at timestamptz, resuelta_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.exigir_superadmin();
  return query
    select s.id, u.email::text, s.nombre, s.hacienda, s.telefono, s.estado, s.motivo, s.created_at, s.resuelta_at
    from public.solicitudes_hacienda s join auth.users u on u.id = s.user_id
    where s.estado = 'pendiente'
       or s.id in (select x.id from public.solicitudes_hacienda x where x.estado <> 'pendiente' order by x.resuelta_at desc limit 20)
    order by s.estado <> 'pendiente', case when s.estado = 'pendiente' then s.created_at end, s.resuelta_at desc;
end;
$$;

-- Al aceptar se crea la hacienda con el nombre que puso la persona
create or replace function public.admin_resolver_solicitud(p_solicitud uuid, p_aprobar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s public.solicitudes_hacienda;
begin
  perform private.exigir_superadmin();
  if p_aprobar is null then raise exception 'Falta indicar si se acepta o se rechaza'; end if;
  if not p_aprobar and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo del rechazo'; end if;
  if length(trim(p_motivo)) > 300 then raise exception 'El motivo es muy largo: máximo 300 letras'; end if;
  select * into s from public.solicitudes_hacienda where id = p_solicitud for update;
  if s.id is null then raise exception 'La solicitud ya no existe'; end if;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue respondida'; end if;

  update public.solicitudes_hacienda
    set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
        motivo = case when p_aprobar then null else trim(p_motivo) end,
        resuelta_at = now(), resuelta_por = auth.uid()
    where id = s.id;
  if p_aprobar then
    insert into public.haciendas (id, nombre, creada_por) values (s.user_id, s.hacienda, s.user_id);
    insert into public.perfiles (user_id, hacienda_id, rol, nombre) values (s.user_id, s.user_id, 'dueno', s.nombre);
  end if;
end;
$$;

-- Solo de quién es y cuánta gente tiene: nada de ganado, fotos, leche ni dinero
create or replace function public.admin_haciendas()
returns table (id uuid, nombre text, dueno text, correo text, telefono text, empleados integer,
               creada_at timestamptz, suspendida_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.exigir_superadmin();
  return query
    select h.id, h.nombre, d.nombre, d.correo, t.telefono,
           (select count(*)::integer from public.perfiles e where e.hacienda_id = h.id and e.rol = 'empleado' and e.activo),
           h.created_at, h.suspendida_at
    from public.haciendas h
    left join lateral (
      select p.user_id, p.nombre, u.email::text as correo
      from public.perfiles p join auth.users u on u.id = p.user_id
      where p.hacienda_id = h.id and p.rol = 'dueno' order by p.created_at limit 1
    ) d on true
    left join lateral (
      select s.telefono from public.solicitudes_hacienda s
      where s.user_id = d.user_id and s.estado = 'aprobada' order by s.created_at desc limit 1
    ) t on true
    order by lower(h.nombre), h.id;
end;
$$;

create or replace function public.admin_suspender_hacienda(p_hacienda uuid, p_suspender boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform private.exigir_superadmin();
  if p_suspender is null then raise exception 'Falta indicar si se suspende o se reactiva'; end if;
  update public.haciendas
    set suspendida_at = case when p_suspender then coalesce(suspendida_at, now()) end,
        suspendida_por = case when p_suspender then auth.uid() end
    where id = p_hacienda;
  if not found then raise exception 'La hacienda no existe'; end if;
end;
$$;

-- Borra una hacienda con todo lo suyo y las cuentas de su gente. NO SE PUEDE DESHACER.
-- Todo pasa junto o no pasa nada. p_nombre es el que vio el superadmin en pantalla: si
-- no coincide, no se borra. Las fotos se borran después con la API de Storage (abajo).
-- OJO: si una tabla nueva tiene hacienda_id, va también aquí; si falta, no deja borrar.
create or replace function public.admin_eliminar_hacienda(p_hacienda uuid, p_nombre text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_nombre text;
  v_gente uuid[];
  t text;
begin
  perform private.exigir_superadmin();
  -- Con la fila tomada, un teléfono que esté subiendo algo espera y luego recibe un error
  select h.nombre into v_nombre from public.haciendas h where h.id = p_hacienda for update;
  if not found then raise exception 'La hacienda ya no existe'; end if;
  if p_nombre is distinct from v_nombre then
    raise exception 'El nombre no coincide: actualiza la lista y vuelve a intentarlo';
  end if;
  -- El id de la hacienda es el de quien la abrió, aunque ya no tenga perfil
  select array_agg(p.user_id) into v_gente from public.perfiles p where p.hacienda_id = p_hacienda;
  v_gente := array_append(v_gente, p_hacienda);

  insert into private.haciendas_eliminadas (id) values (p_hacienda) on conflict (id) do nothing;
  -- Primero lo que depende de otros. Desde aquí los triggers ya no anotan estos borrados.
  foreach t in array array['solicitudes_baja', 'costos_salud', 'expenses', 'weight_records', 'reproductive_events', 'health_records',
                           'precios_productos_salud', 'productos_salud', 'animals', 'milk_records', 'registros_leche', 'precios_leche',
                           'finanzas_leche', 'invitaciones_hacienda', 'historial', 'registros_borrados', 'perfiles']
  loop
    execute format('delete from public.%I where hacienda_id = $1', t) using p_hacienda;
  end loop;
  delete from public.haciendas where id = p_hacienda;
  -- Sus correos quedan libres: si vuelven, entran como personas nuevas
  delete from auth.users u
    where u.id = any (v_gente)
      and not exists (select 1 from public.perfiles p where p.user_id = u.id)
      and not exists (select 1 from private.superadmins s where s.user_id = u.id);
end;
$$;

-- Fotos que quedan de haciendas eliminadas: solo sus rutas, para borrarlas por tandas.
-- Si se corta la señal a la mitad, el panel sigue con las que falten al abrirse.
create or replace function public.admin_fotos_eliminadas()
returns setof text language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.exigir_superadmin();
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'fotos'
      and (storage.foldername(o.name))[1] in (select e.id::text from private.haciendas_eliminadas e)
    order by o.name limit 100;
end;
$$;

-- Para la política de Storage: solo el superadmin, y solo fotos de una hacienda ya eliminada
create or replace function private.foto_por_borrar(p_ruta text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.sesion_viva() and private.con_segundo_factor()
     and exists (select 1 from private.superadmins s where s.user_id = auth.uid())
     and exists (select 1 from private.haciendas_eliminadas e where e.id::text = (storage.foldername(p_ruta))[1])
$$;

-- Le contesta al teléfono que tenía esa hacienda. La puede llamar sin sesión, porque su
-- cuenta ya no existe: solo dice sí o no sobre un id que nadie puede adivinar.
create or replace function public.hacienda_eliminada(p_hacienda uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.haciendas_eliminadas e where e.id = p_hacienda) $$;

-- Correos que ocupan espacio sin usar la app: los que pidieron código y no lo
-- confirmaron en 1 día, y los que entraron pero llevan 7 días sin hacienda ni
-- pedido pendiente. Nunca un dueño, un empleado (ni desactivado) o un superadmin.
create or replace function private.correos_sin_uso()
returns table (id uuid, correo text, confirmado boolean, creado_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email::text, u.email_confirmed_at is not null, u.created_at
  from auth.users u
  where case when u.email_confirmed_at is null then u.created_at < now() - interval '1 day'
             else greatest(u.created_at, u.last_sign_in_at) < now() - interval '7 days' end
    and not exists (select 1 from public.perfiles p where p.user_id = u.id)
    and not exists (select 1 from public.haciendas h where h.id = u.id)
    and not exists (select 1 from private.superadmins a where a.user_id = u.id)
    and not exists (select 1 from public.solicitudes_hacienda s
                    where s.user_id = u.id and (s.estado = 'pendiente' or s.resuelta_at > now() - interval '7 days'))
$$;

create or replace function public.admin_correos_sin_uso()
returns table (id uuid, correo text, confirmado boolean, creado_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.exigir_superadmin();
  return query select c.id, c.correo, c.confirmado, c.creado_at from private.correos_sin_uso() c order by c.creado_at limit 500;
end;
$$;

-- Borra solo los que se vieron en la lista y que siguen sin uso en este momento
create or replace function public.admin_borrar_correos(p_ids uuid[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  perform private.exigir_superadmin();
  delete from auth.users u where u.id = any (p_ids) and u.id in (select c.id from private.correos_sin_uso() c);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---- 10d. Cédula y contraseña -----------------------------------------

create or replace function private.cedula_valida(p text)
returns boolean language sql immutable set search_path = ''
as $$
  select case when p ~ '^[0-9]{10}$' then
    (substr(p, 1, 2)::int between 1 and 24 or substr(p, 1, 2) = '30')
    and (10 - (select sum(case when i % 2 = 1 then (d * 2) - case when d > 4 then 9 else 0 end else d end)
               from (select i, substr(p, i, 1)::int as d from generate_series(1, 9) i) x) % 10) % 10 = substr(p, 10, 1)::int
  else false end
$$;

-- Lo propio de quien llama: su cédula y si ya creó su contraseña. Siempre una fila.
create or replace function public.mis_datos_acceso()
returns table (cedula text, tiene_clave boolean)
language sql stable security definer set search_path = ''
as $$
  select d.cedula, d.clave_at is not null
  from (select 1) uno left join private.datos_acceso d on d.user_id = auth.uid()
$$;

-- Guarda la cédula de quien llama. Contesta 'ok', 'en_uso' o 'muchos': no lanza error en
-- esos casos para que quede contado el intento. Cuenta todo cambio, también el que sale
-- bien: si no, se podría averiguar qué cédulas están libres sin límite. Repetir la propia no
-- cuenta. Dos cuentas nunca quedan con la misma: lo impide el unique de la tabla.
create or replace function public.guardar_cedula(p_cedula text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_cedula text := regexp_replace(coalesce(p_cedula, ''), '[\s.-]', '', 'g');
  v_yo uuid := auth.uid();
  v_intentos integer;
  v_actual text;
begin
  if v_yo is null or not private.sesion_viva() then
    raise exception 'Primero entra con tu correo' using errcode = '42501';
  end if;
  if not private.cedula_valida(v_cedula) then raise exception 'La cédula no es válida'; end if;
  insert into private.datos_acceso (user_id) values (v_yo) on conflict (user_id) do nothing;
  update private.datos_acceso
    set intentos = case when intentos_el = current_date then intentos else 0 end, intentos_el = current_date
    where user_id = v_yo returning intentos, cedula into v_intentos, v_actual;
  if v_actual = v_cedula then return 'ok'; end if;
  if v_intentos >= 5 then return 'muchos'; end if;
  update private.datos_acceso set intentos = intentos + 1 where user_id = v_yo;
  begin
    update private.datos_acceso set cedula = v_cedula where user_id = v_yo;
  exception when unique_violation then
    return 'en_uso';
  end;
  return 'ok';
end;
$$;

-- La app avisa que Supabase Auth ya aceptó la contraseña nueva
create or replace function public.clave_creada()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Primero entra con tu correo' using errcode = '42501'; end if;
  insert into private.datos_acceso (user_id, clave_at) values (auth.uid(), now())
    on conflict (user_id) do update set clave_at = now();
end;
$$;

-- SOLO EL SERVIDOR (función entrar-con-cedula). La app nunca puede llamarla: con ella
-- se podrían sacar correos ajenos probando cédulas.
create or replace function public.correo_de_cedula(p_cedula text)
returns text language sql stable security definer set search_path = ''
as $$
  select u.email::text from private.datos_acceso d join auth.users u on u.id = d.user_id where d.cedula = p_cedula
$$;

-- =====================================================================
-- 11. VISTA DE APOYO: gasto total por animal (solo dueño)
-- =====================================================================
create or replace view public.animal_expense_totals
with (security_invoker = true) as
select
  a.id   as animal_id,
  a.hacienda_id,
  coalesce(sum(e.amount), 0)::numeric(12, 2) as total_amount,
  coalesce(sum(e.amount) filter (where e.category = 'salud'), 0)::numeric(12, 2)        as total_salud,
  coalesce(sum(e.amount) filter (where e.category = 'alimentacion'), 0)::numeric(12, 2) as total_alimentacion,
  coalesce(sum(e.amount) filter (where e.category = 'otro'), 0)::numeric(12, 2)         as total_otro
from public.animals a
left join public.expenses e on e.animal_id = a.id
where (select private.mi_rol()) = 'dueno'   -- a un empleado le saldría un falso "0"
group by a.id, a.hacienda_id;

-- =====================================================================
-- 12. SEGURIDAD (permisos + Row Level Security)
--     mi_hacienda() y mi_rol() ya exigen activo = true. Van dentro de un
--     (select ...) para calcularse una vez por consulta y no por fila.
-- =====================================================================
do $$
declare
  t text;
  p record;
  hacienda constant text := 'hacienda_id = (select private.mi_hacienda())';
  dueno    constant text := 'hacienda_id = (select private.mi_hacienda()) and (select private.mi_rol()) = ''dueno''';
begin
  -- Se parte de cero: nadie tiene nada y luego se concede lo justo
  foreach t in array array['haciendas', 'perfiles', 'invitaciones_hacienda', 'solicitudes_hacienda', 'animals', 'weight_records', 'health_records',
                           'expenses', 'reproductive_events', 'milk_records', 'registros_leche', 'precios_leche', 'finanzas_leche',
                           'productos_salud', 'precios_productos_salud', 'costos_salud', 'solicitudes_baja', 'registros_borrados', 'historial']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    -- Las políticas se suman con "o": se quitan todas para que no quede ninguna vieja
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  -- Operativas: todos registran y corrigen; borrar, solo el dueño
  foreach t in array array['animals', 'weight_records', 'health_records', 'reproductive_events', 'registros_leche']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || '_ver', t, hacienda);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || '_crear', t, hacienda);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || '_editar', t, hacienda, hacienda);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || '_borrar', t, dueno);
  end loop;

  -- Financieras: solo el dueño, incluso para leer
  foreach t in array array['expenses', 'milk_records', 'precios_leche', 'precios_productos_salud']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)', t || '_dueno', t, dueno, dueno);
  end loop;

  -- Financieras que escribe el servidor: el dueño las lee (y reabre un mes borrando su cierre)
  execute format('create policy finanzas_leche_ver on public.finanzas_leche for select to authenticated using (%s)', dueno);
  execute format('create policy finanzas_leche_reabrir on public.finanzas_leche for delete to authenticated using (%s)', dueno);
  execute format('create policy costos_salud_ver on public.costos_salud for select to authenticated using (%s)', dueno);

  -- Historial: trae también cambios de dinero. Solo lectura, para que nadie lo altere
  execute format('create policy historial_ver on public.historial for select to authenticated using (%s)', dueno);

  -- Catálogo (sin dinero): todos lo leen y agregan productos al registrar; solo el dueño borra
  execute format('create policy productos_salud_ver on public.productos_salud for select to authenticated using (%s)', hacienda);
  execute format('create policy productos_salud_crear on public.productos_salud for insert to authenticated with check (%s)', hacienda);
  execute format('create policy productos_salud_editar on public.productos_salud for update to authenticated using (%s) with check (%s)', hacienda, hacienda);
  execute format('create policy productos_salud_borrar on public.productos_salud for delete to authenticated using (%s)', dueno);

  -- Invitaciones: el dueño las ve y las revoca. Se crean y se canjean por función.
  execute format('create policy invitaciones_ver on public.invitaciones_hacienda for select to authenticated using (%s)', dueno);
  execute format('create policy invitaciones_revocar on public.invitaciones_hacienda for update to authenticated using (%s) with check (%s)', dueno, dueno);

  -- Todos ven los nombres de su hacienda; el dueño desactiva empleados, no a un dueño
  execute format('create policy perfiles_ver on public.perfiles for select to authenticated using (%s)', hacienda);
  execute format('create policy perfiles_editar on public.perfiles for update to authenticated using (%s and rol = ''empleado'') with check (%s and rol = ''empleado'')', dueno, dueno);

  execute format('create policy registros_borrados_ver on public.registros_borrados for select to authenticated using (%s)', hacienda);
end;
$$;

grant select, delete on public.finanzas_leche to authenticated;
grant select on public.costos_salud, public.registros_borrados, public.historial to authenticated;
grant select, insert, update, delete on public.productos_salud to authenticated;

-- Por columnas: no se puede cambiar el rol ni la hacienda, ni leer la huella del código
grant select, update (nombre, activo) on public.perfiles to authenticated;
grant select (id, hacienda_id, nombre, creada_por, created_at, vence_at, revocada_at, usada_at, usada_por),
      update (revocada_at) on public.invitaciones_hacienda to authenticated;

grant select, update (nombre) on public.haciendas to authenticated;
create policy haciendas_ver on public.haciendas for select to authenticated
  using (id = (select private.mi_hacienda()));
create policy haciendas_editar on public.haciendas for update to authenticated
  using (id = (select private.mi_hacienda()) and (select private.mi_rol()) = 'dueno')
  with check (id = (select private.mi_hacienda()) and (select private.mi_rol()) = 'dueno');

-- Solicitudes: crear y leer las propias; el dueño lee todas. Sin update ni
-- delete: solo se resuelven con resolver_solicitud_baja().
grant select, insert on public.solicitudes_baja to authenticated;
create policy solicitudes_baja_ver on public.solicitudes_baja for select to authenticated
  using (hacienda_id = (select private.mi_hacienda())
         and (creada_por = (select auth.uid()) or (select private.mi_rol()) = 'dueno'));
create policy solicitudes_baja_crear on public.solicitudes_baja for insert to authenticated
  with check (hacienda_id = (select private.mi_hacienda()) and creada_por = (select auth.uid()) and estado = 'pendiente');

revoke all on public.animal_expense_totals from anon, authenticated;
grant select on public.animal_expense_totals to authenticated;

-- Funciones: las internas no se pueden llamar, salvo las tres que usan las políticas
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.mi_hacienda(), private.mi_rol(), private.foto_por_borrar(text) to authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.mi_acceso(), public.crear_invitacion(text), public.aceptar_invitacion(text),
  public.resolver_solicitud_baja(uuid, boolean, text, boolean), public.cerrar_mes_leche(date),
  public.mi_registro(), public.solicitar_hacienda(text, text, text), public.admin_solicitudes(),
  public.admin_resolver_solicitud(uuid, boolean, text), public.admin_haciendas(), public.admin_suspender_hacienda(uuid, boolean),
  public.admin_correos_sin_uso(), public.admin_borrar_correos(uuid[]), public.fotos_sin_uso(),
  public.admin_eliminar_hacienda(uuid, text), public.admin_fotos_eliminadas(), public.hacienda_eliminada(uuid) from public, anon;
grant execute on function public.mi_acceso(), public.crear_invitacion(text), public.aceptar_invitacion(text),
  public.resolver_solicitud_baja(uuid, boolean, text, boolean), public.cerrar_mes_leche(date),
  public.mi_registro(), public.solicitar_hacienda(text, text, text), public.fotos_sin_uso() to authenticated;
-- Las puede llamar cualquiera con sesión, pero cada una comprueba por dentro que sea el superadmin
grant execute on function public.admin_solicitudes(), public.admin_resolver_solicitud(uuid, boolean, text), public.admin_haciendas(),
  public.admin_suspender_hacienda(uuid, boolean), public.admin_correos_sin_uso(), public.admin_borrar_correos(uuid[]),
  public.admin_eliminar_hacienda(uuid, text), public.admin_fotos_eliminadas() to authenticated;
grant execute on function public.hacienda_eliminada(uuid) to anon, authenticated;
revoke all on function public.mis_datos_acceso(), public.guardar_cedula(text), public.clave_creada(),
  public.correo_de_cedula(text) from public, anon, authenticated;
grant execute on function public.mis_datos_acceso(), public.guardar_cedula(text), public.clave_creada() to authenticated;
grant execute on function public.correo_de_cedula(text) to service_role;

-- =====================================================================
-- 13. STORAGE: bucket privado para fotos
--     Ruta de cada archivo: <hacienda_id>/<tabla>/<record_id>/<archivo>.jpg
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Políticas de la versión anterior
drop policy if exists "fotos_select_own" on storage.objects;
drop policy if exists "fotos_insert_own" on storage.objects;
drop policy if exists "fotos_update_own" on storage.objects;
drop policy if exists "fotos_delete_own" on storage.objects;

drop policy if exists "fotos_ver" on storage.objects;
create policy "fotos_ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.mi_hacienda())::text);

drop policy if exists "fotos_subir" on storage.objects;
create policy "fotos_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.mi_hacienda())::text);

-- Un empleado solo reemplaza las fotos que él subió (para reintentar una subida)
drop policy if exists "fotos_reemplazar" on storage.objects;
create policy "fotos_reemplazar" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.mi_hacienda())::text
         and ((select private.mi_rol()) = 'dueno' or owner_id = (select auth.uid())::text))
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.mi_hacienda())::text);

drop policy if exists "fotos_borrar" on storage.objects;
create policy "fotos_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select private.mi_hacienda())::text
         and (select private.mi_rol()) = 'dueno');

-- El superadmin termina de borrar las fotos de una hacienda eliminada. Storage pide
-- también permiso de lectura para borrar: se da solo para esa operación, así que no
-- puede abrir, listar ni descargar ninguna foto.
drop policy if exists "fotos_eliminadas_ver" on storage.objects;
create policy "fotos_eliminadas_ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and storage.allow_only_operation('storage.object.delete_many') and private.foto_por_borrar(name));

drop policy if exists "fotos_eliminadas_borrar" on storage.objects;
create policy "fotos_eliminadas_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and storage.allow_only_operation('storage.object.delete_many') and private.foto_por_borrar(name));

commit;
