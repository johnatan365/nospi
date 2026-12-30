-- Revelar el lugar 30 h antes del evento: 6 h antes de que se cumpla el
-- limite de 24 h para cancelar, el mismo dia. Ej.: cafe sabado 3:00 p. m. ->
-- viernes 9:00 a. m.; cena viernes 7:00 p. m. -> jueves 1:00 p. m.
-- De noche nunca: si cae antes de las 8:00 a. m., se revela a las 8:00 a. m. de
-- ese dia siempre que queden al menos 2 h antes del limite de 24 h; si no,
-- a las 8:00 p. m. de la noche anterior. Si cae despues de las 9:00 p. m., a
-- las 8:00 p. m. de ese mismo dia.
update public.app_config set value = '30' where key = 'auto_revelar_horas_antes';

create or replace function public.hora_revelar_evento(p_fecha timestamp with time zone)
 returns timestamp with time zone
 language plpgsql stable
 set search_path to 'public'
as $function$
declare
  v_horas int := coalesce((select nullif(value,'')::int from public.app_config where key='auto_revelar_horas_antes'), 30);
  v_lim timestamptz := p_fecha - make_interval(hours => v_horas);
  v_local timestamp := v_lim at time zone 'America/Bogota';
  v_ocho timestamptz;
begin
  if extract(hour from v_local) < 8 then
    v_ocho := (v_local::date + time '08:00') at time zone 'America/Bogota';
    if v_ocho <= p_fecha - interval '26 hours' then
      return v_ocho;
    end if;
    return ((v_local::date - 1) + time '20:00') at time zone 'America/Bogota';
  elsif extract(hour from v_local) >= 21 then
    return (v_local::date + time '20:00') at time zone 'America/Bogota';
  end if;
  return v_lim;
end;
$function$;
