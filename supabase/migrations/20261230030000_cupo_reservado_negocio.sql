-- Cupo reservado con el negocio: nunca puede haber mas inscritos que las
-- personas que el negocio acepto. Al llenarse se cierran las inscripciones
-- (is_full) ANTES de revelar el lugar; si alguien cancela antes de revelar, se
-- reabren. reservar_evento ademas rechaza con 'evento_lleno' (aplicado en la
-- base con un reemplazo sobre la definicion existente, ver abajo).

alter table public.events add column if not exists cupo_reservado int;
comment on column public.events.cupo_reservado is 'Maximo de personas que el negocio acepto en la reserva. Al llegar a este numero de inscritos confirmados se cierran las inscripciones (is_full) para que nunca haya mas gente que la reservada.';

create or replace function public.ajustar_cupo_evento(p_event_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare
  ev record;
  n int;
begin
  select id, cupo_reservado, is_full, is_location_revealed, event_status, date into ev from public.events where id = p_event_id;
  if not found or ev.cupo_reservado is null then return; end if;
  select count(*) into n from public.appointments where event_id = p_event_id and status = 'confirmada';
  if n >= ev.cupo_reservado and not coalesce(ev.is_full, false) then
    update public.events set is_full = true where id = p_event_id;
    insert into public.eventos_auto_log(event_id, accion, detalle) values (p_event_id, 'cupo_lleno', 'Se lleno el cupo reservado con el negocio (' || n || '/' || ev.cupo_reservado || '): inscripciones cerradas');
  elsif n < ev.cupo_reservado and coalesce(ev.is_full, false) and not coalesce(ev.is_location_revealed, false)
        and ev.event_status = 'published' and now() < public.hora_revelar_evento(ev.date) then
    update public.events set is_full = false where id = p_event_id;
    insert into public.eventos_auto_log(event_id, accion, detalle) values (p_event_id, 'cupo_reabierto', 'Se libero cupo (' || n || '/' || ev.cupo_reservado || '): inscripciones abiertas de nuevo');
  end if;
end;
$f$;

create or replace function public.trg_ajustar_cupo_evento()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' then
    perform public.ajustar_cupo_evento(OLD.event_id);
    return OLD;
  end if;
  perform public.ajustar_cupo_evento(NEW.event_id);
  if tg_op = 'UPDATE' and OLD.event_id is distinct from NEW.event_id then
    perform public.ajustar_cupo_evento(OLD.event_id);
  end if;
  return NEW;
end;
$f$;

do $t$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_ajustar_cupo_evento') then
    create trigger trg_ajustar_cupo_evento after insert or update of status, event_id or delete on public.appointments
      for each row execute function public.trg_ajustar_cupo_evento();
  end if;
end $t$;

create or replace function public.trg_cupo_cambiado()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if NEW.cupo_reservado is distinct from OLD.cupo_reservado then
    perform public.ajustar_cupo_evento(NEW.id);
  end if;
  return NEW;
end;
$f$;
do $t$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_cupo_cambiado') then
    create trigger trg_cupo_cambiado after update of cupo_reservado on public.events
      for each row execute function public.trg_cupo_cambiado();
  end if;
end $t$;

-- reservar_evento: rechazar inscripciones con el cupo cerrado.
do $d$
declare
  def text := pg_get_functiondef('public.reservar_evento'::regproc);
  anchor text := E'''appointment_id'', v_cita.id);\n  end if;\n';
  guard text := E'\n  -- Cupo cerrado (lugar revelado o cupo reservado con el negocio lleno): no se aceptan mas inscripciones.\n  if coalesce(v_evento.is_full, false)\n     or (v_evento.cupo_reservado is not null and (select count(*) from public.appointments a where a.event_id = p_event_id and a.status = ''confirmada'') >= v_evento.cupo_reservado) then\n    return jsonb_build_object(''success'', false, ''error'', ''evento_lleno'');\n  end if;\n';
begin
  if position('evento_lleno' in def) > 0 then return; end if;
  if position(anchor in def) = 0 then raise exception 'anchor no encontrado'; end if;
  execute replace(def, anchor, anchor || guard);
end $d$;
