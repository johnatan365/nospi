-- Confirmar o cancelar desde el WhatsApp de "Ya tenemos el lugar"
-- (plantilla nospi_lugar_confirmar con botones; respuestas en whatsapp-entrante).
alter table public.appointments add column if not exists asistencia_confirmada_at timestamptz;

-- Misma logica que cancelar_mi_cita (la de la app), pero la llama el webhook
-- de WhatsApp con el usuario ya verificado por su telefono. Solo service role.
create or replace function public.cancelar_cita_whatsapp(p_appointment_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_cita record;
  v_reembolso numeric := 0;
  v_saldo numeric;
  v_en_ventana boolean;
begin
  select a.*, coalesce(e.start_time, e.date) as inicio, e.date as fecha
    into v_cita
    from public.appointments a join public.events e on e.id = a.event_id
   where a.id = p_appointment_id and a.user_id = p_user_id
   for update of a;
  if not found then
    return jsonb_build_object('success', false, 'error', 'no_existe');
  end if;
  if v_cita.status = 'cancelada' then
    return jsonb_build_object('success', true, 'ya_cancelada', true, 'reembolso', 0);
  end if;
  if v_cita.inicio <= now() then
    return jsonb_build_object('success', false, 'error', 'ya_empezo');
  end if;

  v_en_ventana := v_cita.payment_method is distinct from 'subscription'
                  and (v_cita.fecha is null or v_cita.inicio > now() + interval '24 hours');

  update public.appointments
     set status = 'cancelada',
         payment_status = case
           when v_cita.payment_method = 'subscription' then v_cita.payment_status
           when v_en_ventana then 'refunded'
           else 'completed' end,
         updated_at = now()
   where id = p_appointment_id;

  if v_en_ventana and v_cita.payment_status = 'completed' then
    v_reembolso := coalesce(v_cita.amount_paid_cop, public.precio_cupo_cop(v_cita.event_id));
    if v_reembolso > 0 then
      update public.users set virtual_balance = coalesce(virtual_balance, 0) + v_reembolso, updated_at = now()
       where id = p_user_id returning virtual_balance into v_saldo;
      insert into public.saldo_movimientos (user_id, monto, saldo_despues, motivo, appointment_id, event_id)
      values (p_user_id, v_reembolso, v_saldo, 'reembolso_cancelacion', p_appointment_id, v_cita.event_id);
    end if;
  end if;

  return jsonb_build_object('success', true, 'reembolso', v_reembolso,
                            'tarde', v_cita.inicio <= now() + interval '24 hours');
end;
$function$;
revoke all on function public.cancelar_cita_whatsapp(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancelar_cita_whatsapp(uuid, uuid) to service_role;

insert into public.app_config(key, value) values ('wa_plantilla_lugar', 'nospi_lugar_revelado')
on conflict (key) do nothing;

do $d$
declare def text := pg_get_functiondef('public.wa_enviar_aviso(uuid,uuid,text)'::regprocedure);
begin
  if position('wa_plantilla_lugar' in def) = 0 then
    def := replace(def, $$v_plantilla := 'nospi_lugar_revelado';$$,
                        $$v_plantilla := coalesce(public.wa_cfg('wa_plantilla_lugar'), 'nospi_lugar_revelado');$$);
    execute def;
  end if;
end $d$;
-- (admin_wa_conversaciones / admin_wa_mensajes: ver la migracion aplicada en la base,
--  que agrega 'respuesta_boton' a las acciones listadas.)
