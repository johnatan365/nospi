-- Vista de conversaciones del numero Nospi Avisos en el admin (Comunicacion > WhatsApp avisos).
alter table public.wa_log add column if not exists texto text;

create or replace function public.admin_wa_conversaciones()
returns table (telefono text, nombre text, user_id uuid, ultimo_texto text, ultimo_at timestamptz, total int, entrantes int, ultimo_entrante_at timestamptz)
language sql stable security definer set search_path to 'public' as $f$
  with m as (
    select regexp_replace(destino, '\D', '', 'g') tel, created_at, accion,
           coalesce(texto, case when accion = 'entrante' then detalle->>'texto' end,
                    case when plantilla is not null then '[Plantilla ' || plantilla || ']' end) txt
      from public.wa_log
     where accion in ('enviar', 'enviar_prueba', 'entrante', 'respuesta_soporte')
       and destino is not null and coalesce(ok, true)
  ), ult as (
    select distinct on (tel) tel, txt, created_at from m order by tel, created_at desc
  )
  select m.tel, max(u.name), max(u.id::text)::uuid,
         max(ult.txt), max(m.created_at), count(*)::int,
         count(*) filter (where m.accion = 'entrante')::int,
         max(m.created_at) filter (where m.accion = 'entrante')
    from m
    join ult on ult.tel = m.tel
    left join public.users u on public.wa_telefono(u.phone) = m.tel
   where public.es_servidor_o_admin()
   group by m.tel
   order by max(m.created_at) desc;
$f$;
revoke all on function public.admin_wa_conversaciones() from public, anon;
grant execute on function public.admin_wa_conversaciones() to authenticated;

create or replace function public.admin_wa_mensajes(p_tel text)
returns table (created_at timestamptz, entrante boolean, accion text, plantilla text, texto text, estado text, evento text)
language sql stable security definer set search_path to 'public' as $f$
  select l.created_at, l.accion = 'entrante', l.accion, l.plantilla,
         coalesce(l.texto, case when l.accion = 'entrante' then coalesce(l.detalle->>'texto', '[' || coalesce(l.detalle->>'tipo', 'mensaje') || ']') end,
                  case when l.plantilla is not null then '[Plantilla ' || l.plantilla || ']' end),
         coalesce(l.estado_entrega, case when l.ok is false then 'failed' end),
         btrim(e.name)
    from public.wa_log l
    left join public.events e on e.id = l.event_id
   where public.es_servidor_o_admin()
     and regexp_replace(l.destino, '\D', '', 'g') = regexp_replace(p_tel, '\D', '', 'g')
     and l.accion in ('enviar', 'enviar_prueba', 'entrante', 'respuesta_soporte')
   order by l.created_at;
$f$;
revoke all on function public.admin_wa_mensajes(text) from public, anon;
grant execute on function public.admin_wa_mensajes(text) to authenticated;
