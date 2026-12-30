-- Publicar borradores automaticamente N dias antes del evento (decision de Johnatan, 29 dic 2026).
-- Aplicada en produccion el 29 dic 2026 por execute_sql.
-- Apagar: update app_config set value='false' where key='auto_publicar_eventos';
-- Cambiar la anticipacion: app_config.auto_publicar_dias_antes (por defecto 14).
-- Corre todos los dias a las 9:03 a. m. hora Colombia (14:03 UTC).

insert into public.app_config(key, value, description) values
 ('auto_publicar_eventos','true','Publica solos los borradores cuando faltan N dias para el evento (true/false).'),
 ('auto_publicar_dias_antes','14','Dias antes del evento en que se publica el borrador.')
on conflict (key) do nothing;

create or replace function public.auto_publicar_eventos()
returns void language plpgsql security definer set search_path to 'public' as $f$
declare
  r record;
  v_dias int;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if coalesce((select value from public.app_config where key = 'auto_publicar_eventos'), 'true') <> 'true' then
    return;
  end if;
  v_dias := coalesce((select nullif(value, '')::int from public.app_config where key = 'auto_publicar_dias_antes'), 14);
  for r in
    select * from public.events e
    where e.event_status = 'draft'
      and e.dividido_at is null
      and e.date > now()
      and (e.date at time zone 'America/Bogota')::date <= v_hoy + v_dias
      and coalesce(e.name, '') not ilike 'BORRAR%'
      and (coalesce(e.type, '') <> 'virtual' or coalesce(trim(e.meet_link), '') <> '')
  loop
    update public.events set event_status = 'published' where id = r.id;
    insert into public.eventos_auto_log(event_id, accion, detalle)
    values (r.id,
            case when coalesce(trim(r.location_name), '') = '' then 'publicado_sin_lugar' else 'publicado' end,
            case when coalesce(trim(r.location_name), '') = '' then 'Publicado automaticamente SIN lugar cargado: falta reservar' else 'Publicado automaticamente' end);
  end loop;
end;
$f$;

select cron.schedule('auto-publicar-eventos', '3 14 * * *', 'SELECT public.auto_publicar_eventos();');
