-- Codigos promocionales tambien para la suscripcion (solo el PRIMER cobro).
-- aplica_a: 'evento' (como antes), 'suscripcion' o 'ambos'. Se elige en el admin.
-- El precio guardado en subscriptions.price sigue siendo el precio lleno, asi
-- las renovaciones salen normales; el descuento solo baja el primer cobro.
alter table public.promo_codes add column if not exists aplica_a text not null default 'evento';
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'promo_codes_aplica_a_check') then
    alter table public.promo_codes add constraint promo_codes_aplica_a_check check (aplica_a in ('evento','suscripcion','ambos'));
  end if;
end $c$;

alter table public.promo_code_redemptions add column if not exists tipo text not null default 'evento';
alter table public.promo_code_redemptions add column if not exists plan_type text;
alter table public.promo_code_redemptions add column if not exists monto_cobrado_cop int;
alter table public.promo_code_redemptions add column if not exists transaccion text;

-- Cobro de suscripcion con codigo que quedo en verificacion (3DS / PENDING):
-- wompi-finalize-subscription lo lee por la referencia de Wompi.
create table if not exists public.suscripcion_promo_pendiente (
  reference text primary key,
  user_id uuid not null,
  promo_code_id uuid not null references public.promo_codes(id),
  plan_type text not null,
  precio_lleno_cop int not null,
  monto_cop int not null,
  discount_percent int not null,
  created_at timestamptz not null default now()
);
alter table public.suscripcion_promo_pendiente enable row level security;

-- Usos de un codigo por una persona: eventos donde llego a quedar inscrita +
-- suscripciones que se cobraron con el codigo.
create or replace function public.promo_usos_persona(p_promo_id uuid, p_user_id uuid) returns int
language sql stable security definer set search_path to 'public' as $f$
  select count(*)::int from public.promo_code_redemptions r
   where r.promo_code_id = p_promo_id and r.user_id = p_user_id
     and (r.tipo = 'suscripcion'
          or exists (select 1 from public.appointments a where a.user_id = r.user_id and a.event_id = r.event_id));
$f$;
revoke all on function public.promo_usos_persona(uuid, uuid) from public, anon, authenticated;

-- Valida un codigo para la suscripcion SIN gastarlo (vista previa en la app y
-- chequeo en el servidor antes de cobrar).
create or replace function public.promo_validar_suscripcion(p_code text, p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare v record;
begin
  if p_user_id is distinct from auth.uid() and not public.es_servidor_o_admin() then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;
  select * into v from public.promo_codes where upper(code) = upper(trim(p_code));
  if not found or not v.active or (v.expires_at is not null and v.expires_at < now()) then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;
  if v.aplica_a not in ('suscripcion','ambos') or v.discount_percent >= 100 then
    return jsonb_build_object('success', false, 'error', 'no_aplica');
  end if;
  if v.max_uses is not null and v.current_uses >= v.max_uses then
    return jsonb_build_object('success', false, 'error', 'max_uses_reached');
  end if;
  if v.usos_por_persona is not null and public.promo_usos_persona(v.id, p_user_id) >= v.usos_por_persona then
    return jsonb_build_object('success', false, 'error', 'already_used');
  end if;
  return jsonb_build_object('success', true, 'promo_code_id', v.id, 'code', v.code, 'discount_percent', v.discount_percent, 'label', v.label);
end;
$f$;
revoke all on function public.promo_validar_suscripcion(text, uuid) from public, anon;
grant execute on function public.promo_validar_suscripcion(text, uuid) to authenticated, service_role;

-- Registra el uso del codigo en una suscripcion ya cobrada (lo llaman las
-- funciones de Wompi con service role). Idempotente por transaccion.
create or replace function public.promo_registrar_suscripcion(p_promo_id uuid, p_user_id uuid, p_plan text, p_monto int, p_descuento int, p_transaccion text) returns void
language plpgsql security definer set search_path to 'public' as $f$
begin
  if exists (select 1 from public.promo_code_redemptions where transaccion = p_transaccion) then return; end if;
  insert into public.promo_code_redemptions (promo_code_id, user_id, event_id, discount_percent_applied, tipo, plan_type, monto_cobrado_cop, transaccion)
  values (p_promo_id, p_user_id, null, p_descuento, 'suscripcion', p_plan, p_monto, p_transaccion);
  update public.promo_codes set current_uses = current_uses + 1, updated_at = now() where id = p_promo_id;
end;
$f$;
revoke all on function public.promo_registrar_suscripcion(uuid, uuid, text, int, int, text) from public, anon, authenticated;
grant execute on function public.promo_registrar_suscripcion(uuid, uuid, text, int, int, text) to service_role;

-- Eventos: un codigo solo de suscripcion no sirve para pagar un evento, y el
-- limite por persona cuenta tambien los usos en suscripcion.
CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_code text, p_user_id uuid, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_promo record;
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

  if v_promo.aplica_a = 'suscripcion' then
    return jsonb_build_object('success', false, 'error', 'solo_suscripcion');
  end if;

  -- Mismo evento: ya lo habia aplicado (por ejemplo el pago fallo y reintenta).
  -- Se devuelve el mismo descuento sin contar otro uso.
  if exists (
    select 1 from public.promo_code_redemptions
    where promo_code_id = v_promo.id
      and user_id = p_user_id
      and event_id is not distinct from p_event_id
      and tipo = 'evento'
  ) then
    return jsonb_build_object('success', true, 'discount_percent', v_promo.discount_percent, 'label', v_promo.label, 'ya_aplicado', true);
  end if;

  -- Limite por persona (por defecto 1 vez): eventos donde llego a quedar
  -- inscrita, aunque cancelara, mas suscripciones cobradas con el codigo.
  if v_promo.usos_por_persona is not null
     and public.promo_usos_persona(v_promo.id, p_user_id) >= v_promo.usos_por_persona then
    return jsonb_build_object('success', false, 'error', 'already_used');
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
