-- Codigos promocionales:
-- 1) Antes cada persona podia usar el mismo codigo una vez POR EVENTO (o sea,
--    infinitas veces). Ahora usos_por_persona (por defecto 1; NULL = sin limite)
--    cuenta los usos en eventos donde la persona llego a quedar inscrita, aunque
--    despues cancelara. Si el pago nunca paso, no cuenta. Reaplicar el codigo al
--    mismo evento (reintento de pago) devuelve el mismo descuento sin contar otro uso.
-- 2) El canje nunca se ligaba a la cita (appointment_id siempre NULL), por eso el
--    correo al admin nunca mostraba el codigo usado. Ahora un trigger lo liga.
alter table public.promo_codes add column if not exists usos_por_persona int default 1;
comment on column public.promo_codes.usos_por_persona is 'Cuantas veces puede usar el codigo cada persona (en cualquier evento). 1 = una sola vez. NULL = sin limite.';

CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_code text, p_user_id uuid, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_promo record;
  v_usados int;
begin
  if p_user_id is distinct from auth.uid() and not public.es_servidor_o_admin() then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;

  select * into v_promo
  from public.promo_codes
  where upper(code) = upper(trim(p_code))
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;

  if not v_promo.active then
    return jsonb_build_object('success', false, 'error', 'inactive');
  end if;

  if v_promo.expires_at is not null and v_promo.expires_at < now() then
    return jsonb_build_object('success', false, 'error', 'expired');
  end if;

  -- Mismo evento: ya lo habia aplicado (por ejemplo el pago fallo y reintenta).
  -- Se devuelve el mismo descuento sin contar otro uso.
  if exists (
    select 1 from public.promo_code_redemptions
    where promo_code_id = v_promo.id
      and user_id = p_user_id
      and event_id is not distinct from p_event_id
  ) then
    return jsonb_build_object('success', true, 'discount_percent', v_promo.discount_percent, 'label', v_promo.label, 'ya_aplicado', true);
  end if;

  -- Limite por persona: cuenta los usos en OTROS eventos donde la persona llego a
  -- quedar inscrita, aunque despues cancelara (si el pago nunca paso, no cuenta).
  if v_promo.usos_por_persona is not null then
    select count(*) into v_usados
      from public.promo_code_redemptions r
     where r.promo_code_id = v_promo.id
       and r.user_id = p_user_id
       and exists (select 1 from public.appointments a
                    where a.user_id = r.user_id and a.event_id = r.event_id);
    if v_usados >= v_promo.usos_por_persona then
      return jsonb_build_object('success', false, 'error', 'already_used');
    end if;
  end if;

  if v_promo.max_uses is not null and v_promo.current_uses >= v_promo.max_uses then
    return jsonb_build_object('success', false, 'error', 'max_uses_reached');
  end if;

  insert into public.promo_code_redemptions (promo_code_id, user_id, event_id, discount_percent_applied)
  values (v_promo.id, p_user_id, p_event_id, v_promo.discount_percent);

  update public.promo_codes
  set current_uses = current_uses + 1, updated_at = now()
  where id = v_promo.id;

  return jsonb_build_object('success', true, 'discount_percent', v_promo.discount_percent, 'label', v_promo.label);
end;
$function$;

create or replace function public.trg_vincular_canje_promo()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  update public.promo_code_redemptions
     set appointment_id = NEW.id
   where user_id = NEW.user_id
     and event_id = NEW.event_id
     and appointment_id is null;
  return NEW;
end;
$f$;
do $t$ begin
  if not exists (select 1 from pg_trigger where tgname='trg_vincular_canje_promo') then
    create trigger trg_vincular_canje_promo after insert or update of status, event_id on public.appointments
      for each row when (NEW.status = 'confirmada') execute function public.trg_vincular_canje_promo();
  end if;
end $t$;

update public.promo_code_redemptions r set appointment_id = a.id
  from public.appointments a
 where r.appointment_id is null and a.user_id = r.user_id and a.event_id = r.event_id;
