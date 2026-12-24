-- =====================================================================
-- Pruebas de permisos de schema.sql
-- ---------------------------------------------------------------------
-- Cómo usarlas: Supabase > SQL Editor > New query > pegar todo > Run.
-- Crea 9 cuentas falsas, prueba como cada una y al final hace ROLLBACK: no
-- queda nada guardado. Si algo falla, se detiene con un error que empieza
-- con "FALLA". Si termina sin errores, todo pasó.
--
-- Personas: a1 = dueña, b2 = empleado, c3 = extraño sin perfil,
--           d4 = dueño de OTRA hacienda, e5 = superadmin, f6 = pide ser dueño,
--           77 = nunca confirmó su correo, 88 = entró y no volvió, 99 = recién llegado
-- =====================================================================
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'duena@prueba.test'),
  ('00000000-0000-4000-8000-0000000000b2', 'empleado@prueba.test'),
  ('00000000-0000-4000-8000-0000000000c3', 'extrano@prueba.test'),
  ('00000000-0000-4000-8000-0000000000d4', 'otro@prueba.test');

select private.crear_hacienda('duena@prueba.test', 'Hacienda de prueba');
select private.crear_hacienda('otro@prueba.test', 'Otra hacienda');

-- ---- Extraño: tiene cuenta, pero no perfil ----------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.animals) <> 0 then raise exception 'FALLA: un extraño ve animales'; end if;
  begin
    insert into public.perfiles (user_id, hacienda_id, rol) values (auth.uid(), '00000000-0000-4000-8000-0000000000a1', 'dueno');
    raise exception 'FALLA: un extraño se hizo dueño';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.haciendas (id, nombre) values (auth.uid(), 'Mía');
    raise exception 'FALLA: un extraño creó una hacienda';
  exception when insufficient_privilege then null; end;
  begin
    perform private.crear_hacienda('extrano@prueba.test', 'Mía');
    raise exception 'FALLA: la app puede llamar a crear_hacienda';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.animals (hacienda_id, name, category) values ('00000000-0000-4000-8000-0000000000a1', 'Intrusa', 'vaca');
    raise exception 'FALLA: un extraño registró un animal';
  exception when insufficient_privilege then null; end;
  begin
    perform public.crear_invitacion('yo');
    raise exception 'FALLA: un extraño creó una invitación';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

-- ---- Otro dueño: datos que nadie más debe ver -------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
insert into public.animals (id, name, category) values ('00000000-0000-4000-8000-00000000d401', 'Ajena', 'vaca');
reset role;

-- ---- Dueña: registra, pone precios e invita ---------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
-- Igual que la app de hoy: sin mandar hacienda_id
insert into public.animals (id, name, category) values
  ('00000000-0000-4000-8000-00000000a101', 'Luna', 'vaca'),
  ('00000000-0000-4000-8000-00000000a102', 'Canela', 'vaca'),
  ('00000000-0000-4000-8000-00000000a103', 'Repetida', 'vaca');
insert into public.milk_records (record_date, liters, price_per_liter) values ('2026-10-01', 15, 0.45);
insert into public.precios_leche (precio_litro, vigente_desde) values (0.45, '2026-10-01'), (0.50, '2026-10-16');
insert into public.expenses (animal_id, category, amount, expense_date) values ('00000000-0000-4000-8000-00000000a101', 'otro', 20, '2026-10-01');
insert into public.productos_salud (id, nombre, categoria, ml_frasco) values ('00000000-0000-4000-8000-00000000a201', 'Ivermectina', 'desparasitacion', 50);
insert into public.precios_productos_salud (producto_id, precio_frasco, ml_frasco, vigente_desde)
  values ('00000000-0000-4000-8000-00000000a201', 10, 50, '2026-10-01');
do $$
declare
  v_codigo text;
  v_revocada record;
begin
  if (select count(*) from public.animals) <> 3 then raise exception 'FALLA: la dueña no ve exactamente lo suyo'; end if;
  if exists (select 1 from public.animals where hacienda_id <> '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'FALLA: hacienda_id no se llenó sola';
  end if;
  select codigo into v_codigo from public.crear_invitacion('Pedro');
  perform set_config('prueba.codigo', v_codigo, true);
  select * into v_revocada from public.crear_invitacion('Nadie');
  update public.invitaciones_hacienda set revocada_at = now() where id = v_revocada.id;
  perform set_config('prueba.revocada', v_revocada.codigo, true);
  begin
    perform codigo_hash from public.invitaciones_hacienda;
    raise exception 'FALLA: se puede leer la huella del código';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.weight_records (animal_id, weight_kg, method) values ('00000000-0000-4000-8000-00000000d401', 300, 'bascula');
    raise exception 'FALLA: se pudo pesar un animal de otra hacienda';
  exception when foreign_key_violation then null; end;
end;
$$;
reset role;

-- ---- Empleado: entra con el código ------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.aceptar_invitacion(current_setting('prueba.revocada'));
    raise exception 'FALLA: sirvió un código revocado';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  -- Con minúsculas y sin guiones también vale
  perform public.aceptar_invitacion(lower(replace(current_setting('prueba.codigo'), '-', '')));
  if (select rol from public.mi_acceso()) <> 'empleado' then raise exception 'FALLA: el rol no es empleado'; end if;
  if (select hacienda_id from public.mi_acceso()) <> '00000000-0000-4000-8000-0000000000a1' then raise exception 'FALLA: hacienda equivocada'; end if;
end;
$$;

-- Trabajo normal, con el mismo "upsert" que usa la app
insert into public.animals (id, name, category, status) values ('00000000-0000-4000-8000-00000000b101', 'Nueva', 'vaca', 'vendido')
  on conflict (id) do update set name = excluded.name, status = excluded.status;
insert into public.animals (id, name, category, status) values ('00000000-0000-4000-8000-00000000a101', 'Luna bonita', 'vaca', 'vendido')
  on conflict (id) do update set name = excluded.name, status = excluded.status;
insert into public.weight_records (animal_id, weight_kg, method) values ('00000000-0000-4000-8000-00000000a101', 400, 'bascula');
insert into public.health_records (id, animal_id, category, product_name, event_date, producto_id, dosis_ml)
  values ('00000000-0000-4000-8000-00000000b201', '00000000-0000-4000-8000-00000000a101', 'desparasitacion', 'Ivermectina', '2026-10-05',
          '00000000-0000-4000-8000-00000000a201', 10);
insert into public.reproductive_events (animal_id, event_type, event_date) values ('00000000-0000-4000-8000-00000000a101', 'celo', '2026-10-05');
insert into public.reproductive_events (animal_id, event_type, event_date, bull_name_or_id, metodo_servicio)
  values ('00000000-0000-4000-8000-00000000a101', 'servicio_inseminacion', '2026-10-05', 'HO-1234', 'inseminacion');
-- El empleado agrega un producto al catálogo (sin precio) y le corrige los ml
insert into public.productos_salud (id, nombre, categoria, ml_frasco) values ('00000000-0000-4000-8000-00000000a202', 'Nutrimin', 'vitaminas', 250);
update public.productos_salud set ml_frasco = 500 where id = '00000000-0000-4000-8000-00000000a202';
insert into public.registros_leche (fecha, litros) values ('2026-10-01', 10), ('2026-10-20', 20);
insert into public.solicitudes_baja (id, animal_id, motivo, fecha, nota, estado, creada_por) values
  ('00000000-0000-4000-8000-00000000b301', '00000000-0000-4000-8000-00000000a101', 'venta', '2026-10-06', 'Se la llevó el vecino', 'aprobada', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-00000000b302', '00000000-0000-4000-8000-00000000a102', 'fallecimiento', '2026-10-06', null, 'pendiente', null),
  ('00000000-0000-4000-8000-00000000b303', '00000000-0000-4000-8000-00000000a103', 'error_registro', '2026-10-06', null, 'pendiente', null);
do $$
declare
  t text;
  n integer;
begin
  if (select name from public.animals where id = '00000000-0000-4000-8000-00000000a101') <> 'Luna bonita' then raise exception 'FALLA: el empleado no pudo editar'; end if;
  if exists (select 1 from public.animals where status <> 'activo') then raise exception 'FALLA: el empleado dio de baja un animal'; end if;
  if (select registrado_por from public.animals where id = '00000000-0000-4000-8000-00000000a101') <> '00000000-0000-4000-8000-0000000000a1' then
    raise exception 'FALLA: cambió el autor original';
  end if;
  if (select actualizado_por from public.animals where id = '00000000-0000-4000-8000-00000000a101') <> auth.uid() then
    raise exception 'FALLA: no quedó quién editó';
  end if;
  update public.weight_records set id = '00000000-0000-4000-8000-00000000b1ff', weight_kg = 401 where weight_kg = 400;
  if exists (select 1 from public.weight_records where id = '00000000-0000-4000-8000-00000000b1ff')
     or not exists (select 1 from public.weight_records where weight_kg = 401) then
    raise exception 'FALLA: el empleado cambió el id de un registro, o no pudo editarlo';
  end if;
  insert into public.reproductive_events (id, animal_id, event_type, event_date, actualizado_por)
    values ('00000000-0000-4000-8000-00000000b2ff', '00000000-0000-4000-8000-00000000a101', 'celo', '2026-10-07', '00000000-0000-4000-8000-0000000000a1');
  if (select actualizado_por from public.reproductive_events where id = '00000000-0000-4000-8000-00000000b2ff') is not null then
    raise exception 'FALLA: el empleado puso a otra persona como quien editó';
  end if;
  if exists (select 1 from public.animals where name = 'Ajena') then raise exception 'FALLA: ve animales de otra hacienda'; end if;

  foreach t in array array['expenses', 'milk_records', 'precios_leche', 'finanzas_leche', 'precios_productos_salud', 'costos_salud',
                           'invitaciones_hacienda', 'animal_expense_totals'] loop
    execute format('select count(*) from (select 1 from public.%I) x', t) into n;
    if n <> 0 then raise exception 'FALLA: el empleado lee %', t; end if;
  end loop;
  if (select count(*) from public.productos_salud) <> 2 then raise exception 'FALLA: el empleado no ve el catálogo'; end if;
  if (select ml_frasco from public.productos_salud where nombre = 'Nutrimin') <> 500 then raise exception 'FALLA: el empleado no editó el catálogo'; end if;
  delete from public.productos_salud;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: el empleado borró del catálogo'; end if;

  begin
    insert into public.precios_leche (precio_litro, vigente_desde) values (9, '2026-11-01');
    raise exception 'FALLA: el empleado puso un precio';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.expenses (category, amount, expense_date) values ('otro', 1, '2026-10-01');
    raise exception 'FALLA: el empleado registró un gasto';
  exception when insufficient_privilege then null; end;
  begin
    perform public.crear_invitacion('amigo');
    raise exception 'FALLA: el empleado invitó';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cerrar_mes_leche('2026-10-01');
    raise exception 'FALLA: el empleado cerró un mes';
  exception when insufficient_privilege then null; end;
  begin
    update public.perfiles set rol = 'dueno' where user_id = auth.uid();
    raise exception 'FALLA: el empleado cambió su rol';
  exception when insufficient_privilege then null; end;
  begin
    update public.animals set hacienda_id = auth.uid() where id = '00000000-0000-4000-8000-00000000a101';
    raise exception 'FALLA: el empleado se llevó un animal';
  exception when insufficient_privilege or foreign_key_violation then null; end;

  delete from public.animals;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: el empleado borró animales'; end if;

  if (select count(*) from public.solicitudes_baja where estado = 'pendiente' and creada_por = auth.uid()) <> 3 then
    raise exception 'FALLA: una solicitud no nació pendiente y a su nombre';
  end if;
  begin
    update public.solicitudes_baja set estado = 'aprobada';
    raise exception 'FALLA: el empleado aprobó su solicitud';
  exception when insufficient_privilege then null; end;
  begin
    perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b301', true);
    raise exception 'FALLA: el empleado aprobó por función';
  exception when insufficient_privilege then null; end;
end;
$$;

-- Fotos: puede subir a su hacienda y a ninguna otra
insert into storage.objects (bucket_id, name) values ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/x/1.jpg');
do $$
begin
  insert into storage.objects (bucket_id, name) values ('fotos', '00000000-0000-4000-8000-0000000000d4/animals/x/1.jpg');
  raise exception 'FALLA: subió una foto a otra hacienda';
exception when insufficient_privilege then null;
end;
$$;
reset role;

-- ---- El código ya se usó ----------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.aceptar_invitacion(current_setting('prueba.codigo'));
  raise exception 'FALLA: el código sirvió dos veces';
exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if;
end;
$$;
reset role;

-- ---- Dueña: costos, cierre, solicitudes y desactivar ------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  -- 10 ml de un frasco de 50 ml a $10 = $2
  if (select costo_total from public.costos_salud where health_record_id = '00000000-0000-4000-8000-00000000b201') is distinct from 2.00 then
    raise exception 'FALLA: costo de la aplicación';
  end if;
  update public.precios_productos_salud set precio_frasco = 100;
  if (select costo_total from public.costos_salud) <> 2.00 then raise exception 'FALLA: el costo no quedó congelado'; end if;
  if (select (precio_frasco, ml_frasco) from public.costos_salud) is distinct from (10.00::numeric(10,2), 50.00::numeric(8,2)) then
    raise exception 'FALLA: no quedó la foto fija del precio y del frasco';
  end if;

  -- 10 L × 0,45 + 20 L × 0,50 = 14,50
  perform public.cerrar_mes_leche('2026-10-15');
  update public.precios_leche set precio_litro = 9;
  if (select monto_total from public.finanzas_leche) <> 14.50 then raise exception 'FALLA: cierre de leche'; end if;
  begin
    update public.finanzas_leche set monto_total = 0;
    raise exception 'FALLA: se pudo editar un cierre';
  exception when insufficient_privilege then null; end;

  perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b301', true, 'ok');
  if (select (status, status_date)::text from public.animals where id = '00000000-0000-4000-8000-00000000a101') <> '(vendido,2026-10-06)' then
    raise exception 'FALLA: la venta no se aplicó';
  end if;
  if not exists (select 1 from public.weight_records) then raise exception 'FALLA: la baja borró historial'; end if;
  perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b302', false, 'Sigue viva');
  if (select status from public.animals where id = '00000000-0000-4000-8000-00000000a102') <> 'activo' then raise exception 'FALLA: el rechazo cambió el animal'; end if;
  begin
    perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b302', true);
    raise exception 'FALLA: se resolvió dos veces';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b303', true);
    raise exception 'FALLA: borró sin confirmar';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  perform public.resolver_solicitud_baja('00000000-0000-4000-8000-00000000b303', true, null, true);
  if exists (select 1 from public.animals where name = 'Repetida') then raise exception 'FALLA: no borró el registro repetido'; end if;
  if not exists (select 1 from public.registros_borrados where tabla = 'animals' and registro_id = '00000000-0000-4000-8000-00000000a103') then
    raise exception 'FALLA: no quedó la marca de borrado';
  end if;
  if (select animal_nombre from public.solicitudes_baja where id = '00000000-0000-4000-8000-00000000b303') <> 'Repetida' then
    raise exception 'FALLA: se perdió la solicitud del animal borrado';
  end if;

  update public.perfiles set activo = false where user_id = auth.uid();
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: la dueña se desactivó sola'; end if;
  update public.perfiles set activo = false where rol = 'empleado';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA: no se pudo desactivar al empleado'; end if;
end;
$$;
reset role;

-- ---- Historial, fotos sin uso y sesión cerrada desde otro teléfono -----
-- Si una tabla nueva guarda fotos, hay que sumarla a fotos_sin_uso() (si no, se borrarían)
do $$
begin
  if (select count(*) from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name ~ '(photo|foto|thumbnail|miniatura).*_url|_url$') <> 12 then
    raise exception 'FALLA: cambió el número de columnas con fotos: revisa fotos_sin_uso()';
  end if;
end;
$$;
insert into storage.objects (bucket_id, name, created_at) values
  ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a103/borrada.jpg', now()),
  ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a102/vieja.jpg', now() - interval '40 days'),
  ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a102/actual.jpg', now() - interval '40 days'),
  ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a102/reciente.jpg', now()),
  ('fotos', '00000000-0000-4000-8000-0000000000d4/animals/00000000-0000-4000-8000-00000000d401/ajena.jpg', now() - interval '40 days');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000aaaa', '00000000-0000-4000-8000-0000000000a1');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated","session_id":"00000000-0000-4000-8000-00000000aaaa"}', true);
set local role authenticated;
do $$
declare
  h public.historial;
begin
  update public.animals set photo_url = '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a102/actual.jpg', notes = 'Mansa'
    where id = '00000000-0000-4000-8000-00000000a102';
  if (select array_agg(split_part(f, '/', 4) order by f) from public.fotos_sin_uso() f) is distinct from array['vieja.jpg', 'borrada.jpg'] then
    raise exception 'FALLA: la lista de fotos sin uso está mal: %', (select array_agg(f) from public.fotos_sin_uso() f);
  end if;

  select * into h from public.historial where registro_id = '00000000-0000-4000-8000-00000000a102' order by id desc limit 1;
  if h.accion <> 'cambio' or h.user_id <> auth.uid() or h.despues ->> 'notes' <> 'Mansa' or h.despues ? 'updated_at' or h.nombre is null then
    raise exception 'FALLA: el historial no anotó bien el cambio: %', h;
  end if;
  if not exists (select 1 from public.historial where accion = 'borro' and nombre = 'Repetida' and tabla = 'animals') then
    raise exception 'FALLA: el historial no anotó el borrado';
  end if;
  if not exists (select 1 from public.historial where user_id = '00000000-0000-4000-8000-0000000000b2') then
    raise exception 'FALLA: el historial no anotó lo del empleado';
  end if;
  if exists (select 1 from public.historial where hacienda_id <> '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'FALLA: se ve el historial de otra hacienda';
  end if;
  begin
    delete from public.historial;
    raise exception 'FALLA: la dueña borró el historial';
  exception when insufficient_privilege then null; end;
  begin
    update public.historial set nombre = 'x';
    raise exception 'FALLA: la dueña cambió el historial';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

-- Se cierra esa sesión desde otro teléfono: el permiso que quedaba ya no sirve
delete from auth.sessions where id = '00000000-0000-4000-8000-00000000aaaa';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.animals) or exists (select 1 from public.historial) or exists (select 1 from public.fotos_sin_uso())
     or exists (select 1 from storage.objects where bucket_id = 'fotos') then
    raise exception 'FALLA: una sesión cerrada todavía ve datos';
  end if;
end;
$$;
reset role;

-- Un empleado activo no ve el historial (trae dinero) ni la lista de fotos por borrar
update public.perfiles set activo = true where user_id = '00000000-0000-4000-8000-0000000000b2';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if not exists (select 1 from public.animals) then raise exception 'FALLA: el empleado activo no ve animales'; end if;
  if exists (select 1 from public.historial) then raise exception 'FALLA: un empleado ve el historial'; end if;
  if exists (select 1 from public.fotos_sin_uso()) then raise exception 'FALLA: un empleado ve las fotos por borrar'; end if;
end;
$$;
reset role;
update public.perfiles set activo = false where user_id = '00000000-0000-4000-8000-0000000000b2';

-- ---- Empleado desactivado: con la misma sesión, ya no ve nada ---------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  t text;
  n integer;
begin
  foreach t in array array['haciendas', 'perfiles', 'animals', 'weight_records', 'health_records', 'reproductive_events',
                           'registros_leche', 'productos_salud', 'solicitudes_baja', 'registros_borrados', 'historial'] loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'FALLA: un empleado desactivado lee %', t; end if;
  end loop;
  if (select count(*) from storage.objects where bucket_id = 'fotos') <> 0 then raise exception 'FALLA: un desactivado ve fotos'; end if;
  begin
    insert into public.animals (hacienda_id, name, category) values ('00000000-0000-4000-8000-0000000000a1', 'Tarde', 'vaca');
    raise exception 'FALLA: un desactivado registró';
  exception when insufficient_privilege then null; end;
  if (select activo from public.mi_acceso()) then raise exception 'FALLA: mi_acceso no avisa que está desactivado'; end if;
end;
$$;
reset role;

-- ---- Su historial sigue, incluso si se borra su cuenta ----------------
do $$
begin
  if not exists (select 1 from public.registros_leche where registrado_por = '00000000-0000-4000-8000-0000000000b2') then
    raise exception 'FALLA: se perdió el historial del empleado';
  end if;
  perform set_config('request.jwt.claims', '', true);
  delete from auth.users where id = '00000000-0000-4000-8000-0000000000b2';
  if (select count(*) from public.registros_leche where hacienda_id = '00000000-0000-4000-8000-0000000000a1') <> 2 then
    raise exception 'FALLA: borrar la cuenta borró su historial';
  end if;
end;
$$;

-- ---- Superadmin y solicitudes de dueño --------------------------------
insert into auth.users (id, email, email_confirmed_at, created_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000000e5', 'admin@prueba.test', now(), now() - interval '90 days', now() - interval '60 days'),
  ('00000000-0000-4000-8000-0000000000f6', 'nuevo@prueba.test', now(), now() - interval '90 days', now() - interval '60 days'),
  ('00000000-0000-4000-8000-000000000077', 'bot@prueba.test', null, now() - interval '2 days', null),
  ('00000000-0000-4000-8000-000000000088', 'viejo@prueba.test', now(), now() - interval '30 days', now() - interval '20 days'),
  ('00000000-0000-4000-8000-000000000099', 'reciente@prueba.test', null, now(), null);
do $$
begin
  begin
    perform private.hacer_superadmin('duena@prueba.test');
    raise exception 'FALLA: una dueña quedó de superadmin';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
end;
$$;
select private.hacer_superadmin('admin@prueba.test');

-- Ni un extraño, ni una dueña, pueden usar las funciones del superadmin
do $$
declare
  v_quien text;
  v_orden text;
begin
  foreach v_quien in array array['00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a1'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', v_quien, 'role', 'authenticated')::text, true);
    set local role authenticated;
    foreach v_orden in array array[
      'select * from public.admin_solicitudes()', 'select * from public.admin_haciendas()', 'select * from public.admin_correos_sin_uso()',
      'select public.admin_resolver_solicitud(gen_random_uuid(), true)',
      'select public.admin_suspender_hacienda(''00000000-0000-4000-8000-0000000000d4'', true)',
      'select public.admin_borrar_correos(array[''00000000-0000-4000-8000-000000000077'']::uuid[])',
      'select private.hacer_superadmin(''extrano@prueba.test'')', 'select * from private.correos_sin_uso()',
      'insert into private.superadmins (user_id) values (auth.uid())', 'select * from private.superadmins',
      'select * from public.solicitudes_hacienda',
      'insert into public.solicitudes_hacienda (user_id, nombre, hacienda, telefono, estado) values (auth.uid(), ''Yo'', ''Mía'', ''0999999999'', ''aprobada'')',
      'update public.haciendas set suspendida_at = null'] loop
      begin
        execute v_orden;
        raise exception 'FALLA: % pudo hacer: %', v_quien, v_orden;
      exception when insufficient_privilege then null; end;
    end loop;
    if (select superadmin from public.mi_registro()) then raise exception 'FALLA: mi_registro dice superadmin'; end if;
    reset role;
  end loop;
end;
$$;

-- El superadmin sin el código de su app de autenticación (aal1, o sin aal) no puede usar nada
do $$
declare
  v_aal text;
  v_orden text;
begin
  foreach v_aal in array array['{"aal":"aal1"}', '{}'] loop
    perform set_config('request.jwt.claims',
      ('{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated"}'::jsonb || v_aal::jsonb)::text, true);
    set local role authenticated;
    if not (select superadmin from public.mi_registro()) then raise exception 'FALLA: no se le puede pedir el segundo factor'; end if;
    foreach v_orden in array array[
      'select * from public.admin_solicitudes()', 'select * from public.admin_haciendas()', 'select * from public.admin_correos_sin_uso()',
      'select public.admin_resolver_solicitud(gen_random_uuid(), true)',
      'select public.admin_suspender_hacienda(''00000000-0000-4000-8000-0000000000d4'', true)',
      'select public.admin_borrar_correos(array[''00000000-0000-4000-8000-000000000077'']::uuid[])',
      'select public.admin_eliminar_hacienda(''00000000-0000-4000-8000-0000000000d4'', ''Otra hacienda'')',
      'select public.admin_fotos_eliminadas()'] loop
      begin
        execute v_orden;
        raise exception 'FALLA: superadmin sin segundo factor pudo hacer: %', v_orden;
      exception when insufficient_privilege then
        if sqlerrm not like 'Falta el código%' then raise exception 'FALLA: otro error en %: %', v_orden, sqlerrm; end if;
      end;
    end loop;
    reset role;
  end loop;
end;
$$;

-- Pide su hacienda: datos malos no pasan, y solo hay un pedido pendiente a la vez
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.solicitar_hacienda('Rosa', 'El Rosal', 'no tengo');
    raise exception 'FALLA: aceptó un teléfono malo';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    perform public.solicitar_hacienda('Rosa', '   ', '0991234567');
    raise exception 'FALLA: aceptó una hacienda sin nombre';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  perform public.solicitar_hacienda(' Rosa  Vera ', 'El  Rosal', '+593 99-123-4567');
  if (select (estado, nombre, hacienda, telefono)::text from public.mi_registro()) <> '(pendiente,"Rosa Vera","El Rosal",+593991234567)' then
    raise exception 'FALLA: la solicitud no quedó bien guardada';
  end if;
  begin
    perform public.solicitar_hacienda('Rosa', 'Otra', '0991234567');
    raise exception 'FALLA: dos solicitudes pendientes';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  if exists (select 1 from public.mi_acceso()) then raise exception 'FALLA: entró sin que la acepten'; end if;
end;
$$;
reset role;

-- El superadmin rechaza con motivo, y al segundo pedido acepta
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
do $$
declare
  t text;
  n integer;
  v_id uuid;
begin
  if not (select superadmin from public.mi_registro()) then raise exception 'FALLA: no reconoce al superadmin'; end if;
  -- No ve nada del trabajo de las haciendas
  foreach t in array array['haciendas', 'perfiles', 'animals', 'weight_records', 'health_records', 'reproductive_events', 'expenses',
                           'milk_records', 'registros_leche', 'precios_leche', 'finanzas_leche', 'productos_salud',
                           'precios_productos_salud', 'costos_salud', 'solicitudes_baja', 'registros_borrados', 'animal_expense_totals'] loop
    execute format('select count(*) from (select 1 from public.%I) x', t) into n;
    if n <> 0 then raise exception 'FALLA: el superadmin lee %', t; end if;
  end loop;
  if (select count(*) from storage.objects where bucket_id = 'fotos') <> 0 then raise exception 'FALLA: el superadmin ve fotos'; end if;
  begin
    perform public.solicitar_hacienda('Admin', 'Mía', '0991234567');
    raise exception 'FALLA: el superadmin pidió ser dueño';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;

  select id into v_id from public.admin_solicitudes() where estado = 'pendiente' and correo = 'nuevo@prueba.test';
  begin
    perform public.admin_resolver_solicitud(v_id, false, '  ');
    raise exception 'FALLA: rechazó sin motivo';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  perform public.admin_resolver_solicitud(v_id, false, 'No contesta el teléfono');
  begin
    perform public.admin_resolver_solicitud(v_id, true);
    raise exception 'FALLA: respondió dos veces';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select (estado, motivo)::text from public.mi_registro()) <> '(rechazada,"No contesta el teléfono")' then raise exception 'FALLA: no ve el motivo'; end if;
  perform public.solicitar_hacienda('Rosa Vera', 'El Rosal', '0991234567');
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
do $$
begin
  perform public.admin_resolver_solicitud((select id from public.admin_solicitudes() where estado = 'pendiente' and correo = 'nuevo@prueba.test'), true);
  if (select (nombre, dueno, correo, telefono, empleados)::text from public.admin_haciendas() where id = '00000000-0000-4000-8000-0000000000f6')
     <> '("El Rosal","Rosa Vera",nuevo@prueba.test,0991234567,0)' then
    raise exception 'FALLA: la hacienda aceptada no quedó bien';
  end if;

  -- Limpieza: salen el que no confirmó y el que no volvió; no el reciente, ni dueños, ni el superadmin
  if (select array_agg(correo order by correo) from public.admin_correos_sin_uso() where correo like '%@prueba.test')
     is distinct from array['bot@prueba.test', 'viejo@prueba.test'] then
    raise exception 'FALLA: la lista de correos sin uso está mal';
  end if;
  if public.admin_borrar_correos(array['00000000-0000-4000-8000-000000000077', '00000000-0000-4000-8000-000000000099',
       '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5']::uuid[]) <> 1 then
    raise exception 'FALLA: borró correos que no debía';
  end if;

  perform public.admin_suspender_hacienda('00000000-0000-4000-8000-0000000000f6', true);
  perform public.admin_suspender_hacienda('00000000-0000-4000-8000-0000000000a1', true);
  if (select count(*) from public.admin_haciendas() where suspendida_at is not null and id::text like '00000000-0000-4000-8000-%') <> 2 then
    raise exception 'FALLA: no quedaron suspendidas';
  end if;
end;
$$;
reset role;

-- Hacienda suspendida: la dueña no lee, no escribe y no se reactiva sola
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  if (select (activo, suspendida)::text from public.mi_acceso()) <> '(f,t)' then raise exception 'FALLA: mi_acceso no avisa la suspensión'; end if;
  if exists (select 1 from public.animals) or exists (select 1 from public.expenses) or exists (select 1 from public.haciendas) then
    raise exception 'FALLA: una hacienda suspendida lee datos';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'fotos') then raise exception 'FALLA: una hacienda suspendida ve fotos'; end if;
  begin
    insert into public.animals (hacienda_id, name, category) values ('00000000-0000-4000-8000-0000000000a1', 'Tarde', 'vaca');
    raise exception 'FALLA: una hacienda suspendida registró';
  exception when insufficient_privilege then null; end;
  begin
    perform public.crear_invitacion('Nuevo');
    raise exception 'FALLA: una hacienda suspendida invitó';
  exception when insufficient_privilege then null; end;
  update public.haciendas set nombre = 'Otro';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: una hacienda suspendida cambió su nombre'; end if;
end;
$$;
reset role;

-- Reactivada: todo sigue como estaba
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select public.admin_suspender_hacienda('00000000-0000-4000-8000-0000000000a1', false);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select (activo, suspendida)::text from public.mi_acceso()) <> '(t,f)' then raise exception 'FALLA: no se reactivó'; end if;
  if not exists (select 1 from public.animals) or not exists (select 1 from public.expenses) then raise exception 'FALLA: suspender borró datos'; end if;
  perform set_config('prueba.codigo2', (select codigo from public.crear_invitacion('Luis')), true);
end;
$$;
reset role;

-- Un correo = un rol: el superadmin no puede entrar como empleado, y quien
-- acepta una invitación deja de tener su pedido pendiente
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
do $$
begin
  perform public.aceptar_invitacion(current_setting('prueba.codigo2'));
  raise exception 'FALLA: el superadmin entró como empleado';
exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if;
end;
$$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.solicitar_hacienda('Luis', 'La Loma', '0987654321');
  perform public.aceptar_invitacion(current_setting('prueba.codigo2'));
  if (select estado from public.mi_registro()) is not null then raise exception 'FALLA: quedó un pedido pendiente de un empleado'; end if;
  begin
    perform public.solicitar_hacienda('Luis', 'La Loma', '0987654321');
    raise exception 'FALLA: un empleado pidió ser dueño';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
end;
$$;
reset role;

-- ---- Eliminar una hacienda --------------------------------------------
-- a1 tiene de todo: ganado, dinero, historial, invitaciones, fotos y un empleado (c3)
insert into storage.objects (bucket_id, name) values
  ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/00000000-0000-4000-8000-00000000a101/borrar.jpg');
select set_config('storage.allow_delete_query', 'true', true);   -- Supabase no deja borrar fotos por SQL sin esto

-- Ni la dueña de otra hacienda ni un extraño pueden
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_orden text;
  n integer;
begin
  foreach v_orden in array array[
    'select public.admin_eliminar_hacienda(''00000000-0000-4000-8000-0000000000a1'', ''Hacienda de prueba'')',
    'select public.admin_fotos_eliminadas()', 'select * from private.haciendas_eliminadas',
    'insert into private.haciendas_eliminadas (id) values (''00000000-0000-4000-8000-0000000000a1'')'] loop
    begin
      execute v_orden;
      raise exception 'FALLA: un dueño pudo hacer: %', v_orden;
    exception when insufficient_privilege then null; end;
  end loop;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
do $$
declare
  v_nombre text;
  n integer;
begin
  select nombre into v_nombre from public.admin_haciendas() where id = '00000000-0000-4000-8000-0000000000a1';
  begin
    perform public.admin_eliminar_hacienda('00000000-0000-4000-8000-0000000000a1', 'Otro nombre');
    raise exception 'FALLA: borró con el nombre equivocado';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    perform public.admin_eliminar_hacienda('00000000-0000-4000-8000-0000000000a1', null);
    raise exception 'FALLA: borró sin nombre';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  -- Antes de eliminarla, el superadmin no puede borrar sus fotos
  perform set_config('storage.operation', 'storage.object.delete_many', true);
  delete from storage.objects where bucket_id = 'fotos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: el superadmin borró fotos de una hacienda viva'; end if;

  perform public.admin_eliminar_hacienda('00000000-0000-4000-8000-0000000000a1', v_nombre);

  if exists (select 1 from public.admin_haciendas() where id = '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'FALLA: la hacienda sigue en la lista';
  end if;
  begin
    perform public.admin_eliminar_hacienda('00000000-0000-4000-8000-0000000000a1', v_nombre);
    raise exception 'FALLA: la borró dos veces';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;

  -- Fotos: salen en la lista solo las de esa hacienda, no se pueden ver y sí borrar
  if not exists (select 1 from public.admin_fotos_eliminadas())
     or exists (select 1 from public.admin_fotos_eliminadas() f where f not like '00000000-0000-4000-8000-0000000000a1/%') then
    raise exception 'FALLA: la lista de fotos por borrar está mal';
  end if;
  perform set_config('storage.operation', 'storage.object.get_authenticated', true);
  if exists (select 1 from storage.objects where bucket_id = 'fotos') then raise exception 'FALLA: el superadmin puede abrir fotos'; end if;
  perform set_config('storage.operation', 'storage.object.list', true);
  if exists (select 1 from storage.objects where bucket_id = 'fotos') then raise exception 'FALLA: el superadmin puede listar fotos'; end if;
  perform set_config('storage.operation', 'storage.object.delete_many', true);
  -- Sin el segundo factor no borra ninguna
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal1"}', true);
  delete from storage.objects where bucket_id = 'fotos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: sin segundo factor borró fotos'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
  delete from storage.objects where bucket_id = 'fotos';
  if exists (select 1 from public.admin_fotos_eliminadas()) then raise exception 'FALLA: quedaron fotos'; end if;
  perform set_config('storage.operation', '', true);
end;
$$;
reset role;

-- No queda nada suyo en ninguna tabla, y lo de las demás sigue igual
do $$
declare
  t record;
  n integer;
begin
  for t in select c.table_schema, c.table_name from information_schema.columns c
           join information_schema.tables x using (table_schema, table_name)
           where c.column_name = 'hacienda_id' and c.table_schema in ('public', 'private') and x.table_type = 'BASE TABLE' loop
    execute format('select count(*) from %I.%I where hacienda_id = %L', t.table_schema, t.table_name, '00000000-0000-4000-8000-0000000000a1') into n;
    if n <> 0 then raise exception 'FALLA: quedaron % filas en %', n, t.table_name; end if;
  end loop;
  if exists (select 1 from auth.users where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c3')) then
    raise exception 'FALLA: quedaron las cuentas de la hacienda eliminada';
  end if;
  if not exists (select 1 from public.animals where id = '00000000-0000-4000-8000-00000000d401')
     or not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000d4')
     or not exists (select 1 from storage.objects where name like '%/ajena.jpg')
     or not exists (select 1 from public.haciendas where id = '00000000-0000-4000-8000-0000000000f6')
     or not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000e5') then
    raise exception 'FALLA: se borró algo de otra hacienda';
  end if;
end;
$$;

-- Un teléfono que la tenía, con el permiso que le quedaba, ya no sube nada
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.mi_acceso()) then raise exception 'FALLA: sigue entrando a una hacienda eliminada'; end if;
  begin
    insert into public.animals (hacienda_id, name, category) values ('00000000-0000-4000-8000-0000000000a1', 'Tarde', 'vaca');
    raise exception 'FALLA: subió datos a una hacienda eliminada';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('fotos', '00000000-0000-4000-8000-0000000000a1/animals/x/tarde.jpg');
    raise exception 'FALLA: subió una foto a una hacienda eliminada';
  exception when insufficient_privilege then null; end;
  if not public.hacienda_eliminada('00000000-0000-4000-8000-0000000000a1') then raise exception 'FALLA: no avisa que se eliminó'; end if;
end;
$$;
reset role;

-- ---- Cédula y contraseña ----------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.mis_datos_acceso() where cedula is null and not tiene_clave) <> 1 then raise exception 'FALLA: datos de acceso de más'; end if;
  begin
    perform public.guardar_cedula('1710034066');
    raise exception 'FALLA: aceptó una cédula mal escrita';
  exception when raise_exception then if sqlerrm like 'FALLA%' then raise; end if; end;
  if public.guardar_cedula('171003406-5') <> 'ok' then raise exception 'FALLA: no guardó la cédula'; end if;
  perform public.clave_creada();
  if not exists (select 1 from public.mis_datos_acceso() where cedula = '1710034065' and tiene_clave) then raise exception 'FALLA: no se ve lo propio'; end if;
  begin
    perform public.correo_de_cedula('1710034065');
    raise exception 'FALLA: la app puede sacar correos con una cédula';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from private.datos_acceso;
    raise exception 'FALLA: se pueden leer cédulas';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
do $$
begin
  -- Sin cédula también puede tener contraseña, y no queda unida a la de nadie
  if public.guardar_cedula('1710034065') <> 'en_uso' then raise exception 'FALLA: dos cuentas con la misma cédula'; end if;
  perform public.clave_creada();
  if not exists (select 1 from public.mis_datos_acceso() where cedula is null and tiene_clave) then raise exception 'FALLA: quedó con una cédula ajena'; end if;
  for i in 1..4 loop
    if public.guardar_cedula('1710034065') <> 'en_uso' then raise exception 'FALLA: dos cuentas con la misma cédula'; end if;
  end loop;
  if public.guardar_cedula('1710034065') <> 'muchos' then raise exception 'FALLA: se pueden probar cédulas sin límite'; end if;
  if exists (select 1 from public.mis_datos_acceso() where cedula is not null) then raise exception 'FALLA: ve la cédula de otro'; end if;
end;
$$;
reset role;
-- Los cambios que salen bien también cuentan, y repetir la propia no
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.guardar_cedula('0102030400') <> 'ok' or public.guardar_cedula('0102030418') <> 'ok' or public.guardar_cedula('0102030426') <> 'ok'
     or public.guardar_cedula('1710034065') <> 'ok' then raise exception 'FALLA: no dejó corregir la cédula'; end if;
  if public.guardar_cedula('0102030400') <> 'muchos' then raise exception 'FALLA: se pueden probar cédulas libres sin límite'; end if;
  if public.guardar_cedula('1710034065') <> 'ok' then raise exception 'FALLA: la propia no debe contar'; end if;
end;
$$;
reset role;
do $$
begin
  if public.correo_de_cedula('1710034065') is distinct from 'otro@prueba.test' then raise exception 'FALLA: el servidor no encuentra el correo'; end if;
  if (select count(*) from private.datos_acceso where cedula = '1710034065') <> 1 then raise exception 'FALLA: cédula repetida'; end if;
  if has_function_privilege('anon', 'public.guardar_cedula(text)', 'execute') or has_function_privilege('anon', 'public.correo_de_cedula(text)', 'execute')
     or not has_function_privilege('service_role', 'public.correo_de_cedula(text)', 'execute') then raise exception 'FALLA: permisos de cédula'; end if;
end;
$$;

-- ---- Sin sesión (anon) ------------------------------------------------
set local role anon;
do $$
begin
  begin
    perform 1 from public.animals;
    raise exception 'FALLA: sin sesión se puede leer';
  exception when insufficient_privilege then null; end;
  begin
    perform public.mi_acceso();
    raise exception 'FALLA: sin sesión se pueden llamar funciones';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_haciendas();
    raise exception 'FALLA: sin sesión se llama al superadmin';
  exception when insufficient_privilege then null; end;
  begin
    perform public.solicitar_hacienda('X', 'Y', '0999999999');
    raise exception 'FALLA: sin sesión se pide una hacienda';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_eliminar_hacienda('00000000-0000-4000-8000-0000000000d4', 'Otra hacienda');
    raise exception 'FALLA: sin sesión se elimina una hacienda';
  exception when insufficient_privilege then null; end;
  if not public.hacienda_eliminada('00000000-0000-4000-8000-0000000000a1') or public.hacienda_eliminada('00000000-0000-4000-8000-0000000000d4') then
    raise exception 'FALLA: hacienda_eliminada contesta mal';
  end if;
end;
$$;
reset role;

rollback;

select 'Todas las pruebas de roles pasaron' as resultado;
