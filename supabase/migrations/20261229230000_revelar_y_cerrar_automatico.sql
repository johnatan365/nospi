-- Revelar el lugar y cerrar inscripciones automaticamente (decision de Johnatan, 29 dic 2026).
-- Aplicada en produccion el 29 dic 2026 por execute_sql.
-- Apagar: update app_config set value='false' where key='auto_revelar_eventos';
-- Cambiar la anticipacion: app_config.auto_revelar_horas_antes (por defecto 34).

create table if not exists public.eventos_auto_log (
  id bigserial primary key,
  event_id uuid references public.events(id) on delete cascade,
  accion text not null,
  detalle text,
  created_at timestamptz not null default now()
);
alter table public.eventos_auto_log enable row level security;
do $p$ begin
  if not exists (select 1 from pg_policies where tablename='eventos_auto_log' and policyname='eventos_auto_log_admin_lee') then
    create policy eventos_auto_log_admin_lee on public.eventos_auto_log for select to authenticated using (public.is_admin());
  end if;
end $p$;

insert into public.app_config(key, value, description) values
 ('auto_revelar_eventos','true','Revela el lugar y cierra inscripciones solo (true/false).'),
 ('auto_revelar_horas_antes','34','Horas antes del evento en que se revela el lugar y se cierran inscripciones (si cae de noche, se adelanta a las 8 p. m. anteriores).')
on conflict (key) do nothing;

-- N horas antes del evento (34 = 10 horas para cancelar sin falta antes del limite de 24 h).
-- Si cae entre 9 p. m. y 8 a. m. (Colombia), se adelanta a las 8 p. m. de la noche anterior.
create or replace function public.hora_revelar_evento(p_fecha timestamptz)
returns timestamptz language plpgsql stable set search_path to 'public' as $f$
declare
  v_horas int := coalesce((select nullif(value,'')::int from public.app_config where key='auto_revelar_horas_antes'), 34);
  v_lim timestamptz := p_fecha - make_interval(hours => v_horas);
  v_local timestamp := v_lim at time zone 'America/Bogota';
begin
  if extract(hour from v_local) < 8 then
    return ((v_local::date - 1) + time '20:00') at time zone 'America/Bogota';
  elsif extract(hour from v_local) >= 21 then
    return (v_local::date + time '20:00') at time zone 'America/Bogota';
  end if;
  return v_lim;
end;
$f$;

-- Al revelar el lugar (a mano o automatico) se cierran las inscripciones.
create or replace function public.cerrar_inscripciones_al_revelar()
returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if NEW.is_location_revealed = true and coalesce(OLD.is_location_revealed, false) = false
     and coalesce(NEW.type, '') <> 'virtual' then
    NEW.is_full := true;
  end if;
  return NEW;
end;
$f$;
do $t$ begin
  if not exists (select 1 from pg_trigger where tgname='trg_cerrar_inscripciones_al_revelar') then
    create trigger trg_cerrar_inscripciones_al_revelar before update of is_location_revealed on public.events
      for each row execute function public.cerrar_inscripciones_al_revelar();
  end if;
end $t$;

create or replace function public.auto_revelar_eventos()
returns void language plpgsql security definer set search_path to 'public' as $f$
declare r record;
begin
  if coalesce((select value from public.app_config where key = 'auto_revelar_eventos'), 'true') <> 'true' then
    return;
  end if;
  for r in
    select * from public.events e
    where e.event_status = 'published'
      and coalesce(e.type, '') <> 'virtual'
      and e.dividido_at is null
      and coalesce(e.is_location_revealed, false) = false
      and e.date > now()
      and now() >= public.hora_revelar_evento(e.date)
  loop
    if coalesce(trim(r.location_name), '') <> '' and coalesce(trim(r.location_address), '') <> ''
       and coalesce(trim(r.maps_link), '') <> '' and r.latitude is not null and r.longitude is not null then
      -- trigger_send_email_reminders_on_reveal manda correo y push;
      -- trg_cerrar_inscripciones_al_revelar cierra las inscripciones.
      update public.events
         set is_location_revealed = true,
             location = concat_ws(' — ', nullif(trim(location_name), ''), nullif(trim(location_address), ''))
       where id = r.id;
      insert into public.eventos_auto_log(event_id, accion, detalle)
      values (r.id, 'revelado', 'Lugar revelado e inscripciones cerradas automaticamente');
    elsif not coalesce(r.is_full, false) then
      update public.events set is_full = true where id = r.id;
      insert into public.eventos_auto_log(event_id, accion, detalle)
      values (r.id, 'cerrado_sin_lugar', 'Faltan datos del lugar: se cerraron las inscripciones pero NO se revelo el lugar');
    end if;
  end loop;
end;
$f$;

select cron.schedule('auto-revelar-eventos', '*/5 * * * *', 'SELECT public.auto_revelar_eventos();');
