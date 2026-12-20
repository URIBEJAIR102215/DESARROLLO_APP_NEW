-- =====================================================================
-- Pruebas de permisos de schema.sql
-- ---------------------------------------------------------------------
-- Cómo usarlas: Supabase > SQL Editor > New query > pegar todo > Run.
-- Crea 4 cuentas falsas, prueba como cada una y al final hace ROLLBACK: no
-- queda nada guardado. Si algo falla, se detiene con un error que empieza
-- con "FALLA". Si termina sin errores, todo pasó.
--
-- Personas: a1 = dueña, b2 = empleado, c3 = extraño sin perfil,
--           d4 = dueño de OTRA hacienda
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

-- ---- Empleado desactivado: con la misma sesión, ya no ve nada ---------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  t text;
  n integer;
begin
  foreach t in array array['haciendas', 'perfiles', 'animals', 'weight_records', 'health_records', 'reproductive_events',
                           'registros_leche', 'productos_salud', 'solicitudes_baja', 'registros_borrados'] loop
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
end;
$$;
reset role;

rollback;

select 'Todas las pruebas de roles pasaron' as resultado;
