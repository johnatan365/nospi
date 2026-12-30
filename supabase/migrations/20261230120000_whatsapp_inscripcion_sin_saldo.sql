-- WhatsApp de inscripcion para quien no tiene saldo que conservar.
--
-- La confirmacion decia a todos "cancelas hasta 24 h antes y conservas tu
-- saldo / pierdes el saldo". Eso no aplica a quien entro con suscripcion,
-- cortesia o codigo al 100%: cancelar_mi_cita solo devuelve lo pagado. A ellos
-- se les manda nospi_inscripcion_sin_saldo, que solo habla de la falta.
--
-- La plantilla se toma de app_config.wa_plantilla_inscripcion_sin_saldo. Mientras
-- esa clave este vacia (Meta aun no la aprueba) se sigue mandando la normal.

insert into public.app_config(key, value)
values ('wa_plantilla_inscripcion_sin_saldo', '')
on conflict (key) do nothing;

create or replace function public.wa_enviar_aviso(p_user uuid, p_event uuid, p_tipo text)
 returns text
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  u record; e record;
  v_inicio timestamptz; v_tel text; v_activo boolean; v_prueba text[];
  v_plantilla text; v_vars jsonb; v_coords text; v_nombre text; v_evento text;
  v_lugar text; v_limite timestamptz; v_hoy date; v_txt_limite text; v_marca text;
  v_id bigint; v_pm text; v_monto numeric; v_sin_saldo boolean; v_pl_sin_saldo text;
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
    -- Sin saldo: suscripcion, cortesia o lo que entro sin plata (igual que cancelar_mi_cita).
    select lower(coalesce(a.payment_method,'')), a.amount_paid_cop into v_pm, v_monto
      from public.appointments a where a.user_id = p_user and a.event_id = p_event;
    v_sin_saldo := v_pm in ('subscription','free') or (v_monto is not null and v_monto <= 0);
    v_pl_sin_saldo := nullif(btrim(coalesce(public.wa_cfg('wa_plantilla_inscripcion_sin_saldo'),'')), '');
    if v_sin_saldo and v_pl_sin_saldo is not null then
      v_plantilla := v_pl_sin_saldo;
    end if;
    v_vars := jsonb_build_array(v_nombre, v_evento, public.wa_fecha_texto(v_inicio));
  elsif p_tipo = 'lugar' then
    if not coalesce(e.is_location_revealed,false) or v_lugar = '' or v_coords is null then return 'sin_lugar'; end if;
    v_plantilla := coalesce(public.wa_cfg('wa_plantilla_lugar'), 'nospi_lugar_revelado');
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
$function$;
