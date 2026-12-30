-- Avisos automaticos por WhatsApp (numero Nospi Avisos) a los inscritos:
--   inscripcion : al quedar confirmada la cita
--   lugar       : al revelarse el lugar (o al inscribirse si ya estaba revelado)
--   hoy         : 5 h antes del evento (nunca antes de las 8:00 a. m.)
--   division    : 9:00 p. m. de la vispera, a Johnatan, si hay 11+ inscritos
-- Mientras app_config.wa_envios_activos <> 'true' solo se envia a los numeros
-- de app_config.wa_numeros_prueba (accion enviar_prueba). Nunca bloquea una
-- inscripcion: cualquier error se traga y queda en wa_log/postgres.

create table if not exists public.wa_avisos (
  id bigserial primary key,
  user_id uuid not null,
  event_id uuid not null,
  tipo text not null,
  valido boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.wa_avisos enable row level security;
create unique index if not exists wa_avisos_unico on public.wa_avisos(user_id, event_id, tipo) where valido;

insert into public.app_config(key, value) values
  ('wa_plantilla_inscripcion', 'nospi_quedaste_dentro'),
  ('wa_plantilla_division', 'nospi_alerta_division'),
  ('wa_numero_admin', '+573192099123'),
  ('wa_admin_user_id', 'b29137cb-9c16-4c50-9aa5-adb726a9cebe')
on conflict (key) do nothing;

create or replace function public.wa_cfg(p_key text) returns text
language sql stable security definer set search_path to 'public' as $f$
  select value from public.app_config where key = p_key;
$f$;

create or replace function public.wa_telefono(p text) returns text
language sql immutable as $f$
  select case
    when d is null or length(d) < 10 then null
    when length(d) = 10 and left(d,1) = '3' then '57' || d
    else d end
  from (select nullif(regexp_replace(coalesce(p,''), '\D', '', 'g'), '') d) x;
$f$;

-- "7:00 p. m."
create or replace function public.wa_hora_texto(ts timestamptz) returns text
language sql stable as $f$
  select ltrim(to_char(ts at time zone 'America/Bogota', 'FMHH12:MI'), '0')
         || case when extract(hour from ts at time zone 'America/Bogota') < 12 then ' a. m.' else ' p. m.' end;
$f$;

-- "viernes, 8 de enero a las 7:00 p. m."
create or replace function public.wa_fecha_texto(ts timestamptz) returns text
language sql stable as $f$
  select (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from l)::int + 1]
         || ', ' || extract(day from l)::int || ' de '
         || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from l)::int]
         || ' a las ' || public.wa_hora_texto(ts)
  from (select ts at time zone 'America/Bogota' l) x;
$f$;

create or replace function public.wa_enviar_aviso(p_user uuid, p_event uuid, p_tipo text) returns text
language plpgsql security definer set search_path to 'public' as $f$
declare
  u record; e record;
  v_inicio timestamptz; v_tel text; v_activo boolean; v_prueba text[];
  v_plantilla text; v_vars jsonb; v_coords text; v_nombre text; v_evento text;
  v_lugar text; v_limite timestamptz; v_hoy date; v_txt_limite text; v_marca text;
  v_id bigint;
begin
  select * into u from public.users where id = p_user;
  select * into e from public.events where id = p_event;
  if u.id is null or e.id is null then return 'sin_datos'; end if;
  if coalesce(e.type,'') = 'virtual' then return 'virtual'; end if;

  v_tel := public.wa_telefono(u.phone);
  if v_tel is null then return 'sin_telefono'; end if;

  v_activo := coalesce(public.wa_cfg('wa_envios_activos'), 'false') = 'true';
  v_prueba := array(select public.wa_telefono(x) from unnest(string_to_array(coalesce(public.wa_cfg('wa_numeros_prueba'),''), ',')) x);
  if not v_activo and not (v_tel = any(v_prueba)) then return 'apagado'; end if;

  v_inicio := coalesce(e.start_time, e.date);
  v_nombre := coalesce(nullif(split_part(btrim(coalesce(u.name,'')), ' ', 1), ''), 'hola');
  v_evento := btrim(e.name);
  v_lugar := btrim(coalesce(e.location_name,'') || case when coalesce(e.location_address,'') <> '' then ' — ' || e.location_address else '' end);
  v_coords := case when e.latitude is not null and e.longitude is not null then e.latitude::text || ',' || e.longitude::text end;

  if p_tipo = 'inscripcion' then
    v_plantilla := coalesce(public.wa_cfg('wa_plantilla_inscripcion'), 'nospi_quedaste_dentro');
    v_vars := jsonb_build_array(v_nombre, v_evento, public.wa_fecha_texto(v_inicio));
  elsif p_tipo = 'lugar' then
    if not coalesce(e.is_location_revealed,false) or v_lugar = '' or v_coords is null then return 'sin_lugar'; end if;
    v_plantilla := 'nospi_lugar_revelado';
    v_limite := v_inicio - interval '24 hours';
    v_hoy := (now() at time zone 'America/Bogota')::date;
    v_txt_limite := case
      when v_limite <= now() then 'lo antes posible'
      when (v_limite at time zone 'America/Bogota')::date = v_hoy then 'hoy antes de las ' || public.wa_hora_texto(v_limite)
      when (v_limite at time zone 'America/Bogota')::date = v_hoy + 1 then 'mañana antes de las ' || public.wa_hora_texto(v_limite)
      else 'antes del ' || public.wa_fecha_texto(v_limite) end;
    v_vars := jsonb_build_array(v_nombre, v_evento, public.wa_fecha_texto(v_inicio), v_lugar, v_txt_limite);
  elsif p_tipo = 'hoy' then
    if v_lugar = '' or v_coords is null then return 'sin_lugar'; end if;
    v_plantilla := 'nospi_hoy_es';
    v_marca := coalesce('Nospi Mesa ' || (regexp_match(e.name, 'mesa\s*(\d+)', 'i'))[1], 'Nospi');
    v_vars := jsonb_build_array(v_nombre, v_evento, public.wa_hora_texto(v_inicio), v_lugar, v_marca);
  else
    return 'tipo_desconocido';
  end if;

  insert into public.wa_avisos(user_id, event_id, tipo) values (p_user, p_event, p_tipo)
  on conflict (user_id, event_id, tipo) where valido do nothing
  returning id into v_id;
  if v_id is null then return 'ya_enviado'; end if;

  perform public.wa_llamar(case when v_activo then 'enviar' else 'enviar_prueba' end,
    jsonb_build_object('destino', '+' || v_tel, 'plantilla', v_plantilla, 'variables', v_vars,
                       'coordenadas', v_coords, 'event_id', p_event, 'user_id', p_user));
  return 'enviado';
exception when others then
  raise warning 'wa_enviar_aviso(%, %, %): %', p_user, p_event, p_tipo, sqlerrm;
  return 'error';
end;
$f$;
revoke all on function public.wa_enviar_aviso(uuid, uuid, text) from public, anon, authenticated;

-- Al quedar confirmada una cita: confirmacion, y el lugar si ya estaba revelado.
create or replace function public.trg_wa_inscripcion() returns trigger
language plpgsql security definer set search_path to 'public' as $f$
begin
  if NEW.status = 'confirmada' and (TG_OP = 'INSERT' or OLD.status is distinct from 'confirmada') then
    perform public.wa_enviar_aviso(NEW.user_id, NEW.event_id, 'inscripcion');
    if exists (select 1 from public.events where id = NEW.event_id and is_location_revealed) then
      perform public.wa_enviar_aviso(NEW.user_id, NEW.event_id, 'lugar');
    end if;
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$f$;
do $t$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_wa_inscripcion') then
    create trigger trg_wa_inscripcion after insert or update of status on public.appointments
      for each row execute function public.trg_wa_inscripcion();
  end if;
end $t$;

-- Al revelarse el lugar: aviso a todos los inscritos.
create or replace function public.trg_wa_lugar_revelado() returns trigger
language plpgsql security definer set search_path to 'public' as $f$
declare a record;
begin
  if NEW.is_location_revealed and not coalesce(OLD.is_location_revealed, false)
     and coalesce(NEW.start_time, NEW.date) > now() then
    for a in select user_id from public.appointments where event_id = NEW.id and status = 'confirmada' loop
      perform public.wa_enviar_aviso(a.user_id, NEW.id, 'lugar');
    end loop;
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$f$;
do $t$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_wa_lugar_revelado') then
    create trigger trg_wa_lugar_revelado after update of is_location_revealed on public.events
      for each row execute function public.trg_wa_lugar_revelado();
  end if;
end $t$;

-- "Hoy es...": 5 h antes del evento, nunca antes de las 8:00 a. m. (cron cada 10 min).
create or replace function public.wa_avisos_hoy() returns int
language plpgsql security definer set search_path to 'public' as $f$
declare e record; a record; n int := 0;
begin
  for e in
    select id, coalesce(start_time, date) inicio from public.events
     where coalesce(start_time, date) > now()
       and coalesce(start_time, date) <= now() + interval '5 hours'
       and (now() at time zone 'America/Bogota')::time >= time '08:00'
       and is_location_revealed and coalesce(type,'') <> 'virtual'
       and coalesce(name,'') not ilike 'BORRAR%'
  loop
    for a in select user_id from public.appointments where event_id = e.id and status = 'confirmada' loop
      if public.wa_enviar_aviso(a.user_id, e.id, 'hoy') = 'enviado' then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end;
$f$;

-- 9:00 p. m.: alerta a Johnatan para dividir mesas de los eventos de manana con 11+ inscritos.
create or replace function public.wa_alerta_division() returns int
language plpgsql security definer set search_path to 'public' as $f$
declare e record; v_n int; v_admin uuid; v_tel text; v_activo boolean; v_id bigint; v_env int := 0;
begin
  v_admin := public.wa_cfg('wa_admin_user_id')::uuid;
  v_tel := public.wa_telefono(public.wa_cfg('wa_numero_admin'));
  v_activo := coalesce(public.wa_cfg('wa_envios_activos'), 'false') = 'true';
  if v_tel is null then return 0; end if;
  for e in
    select id, name from public.events
     where (coalesce(start_time, date) at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date + 1
       and dividido_at is null and event_status = 'published'
       and coalesce(type,'') <> 'virtual' and coalesce(name,'') not ilike 'BORRAR%'
  loop
    select count(*) into v_n from public.appointments where event_id = e.id and status = 'confirmada';
    continue when v_n < 11;
    insert into public.wa_avisos(user_id, event_id, tipo) values (v_admin, e.id, 'division')
    on conflict (user_id, event_id, tipo) where valido do nothing returning id into v_id;
    continue when v_id is null;
    perform public.wa_llamar(case when v_activo then 'enviar' else 'enviar_prueba' end,
      jsonb_build_object('destino', '+' || v_tel,
        'plantilla', coalesce(public.wa_cfg('wa_plantilla_division'), 'nospi_alerta_division'),
        'variables', jsonb_build_array('Johnatan', btrim(e.name), v_n::text,
           'Mesa 10 con ' || ceil(v_n / 2.0)::int || ' personas y Mesa 20 con ' || floor(v_n / 2.0)::int || ' personas'),
        'event_id', e.id, 'user_id', v_admin));
    v_env := v_env + 1;
  end loop;
  return v_env;
end;
$f$;

select cron.schedule('wa-avisos-hoy', '*/10 * * * *', $$select public.wa_avisos_hoy();$$);
select cron.schedule('wa-alerta-division', '0 2 * * *', $$select public.wa_alerta_division();$$);
