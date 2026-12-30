-- WhatsApp Cloud API (numero Nospi Avisos +57 312 804 7187, WABA 1880408203270474).
-- La funcion edge "whatsapp" es la unica que envia. El token vive en el secreto
-- NOSPI_WA_TOKEN; la clave interna y el PIN de dos pasos viven en Vault.
create table if not exists public.wa_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  accion text not null,
  destino text,
  plantilla text,
  event_id uuid,
  user_id uuid,
  ok boolean,
  wa_message_id text,
  estado_entrega text,
  detalle jsonb
);
alter table public.wa_log enable row level security;
create index if not exists wa_log_created_idx on public.wa_log(created_at desc);
create index if not exists wa_log_msg_idx on public.wa_log(wa_message_id);

do $v$ begin
  if not exists (select 1 from vault.secrets where name='nospi_wa_clave_interna') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24),'hex'), 'nospi_wa_clave_interna', 'Clave para llamar la funcion whatsapp desde la base');
  end if;
end $v$;

create or replace function public.wa_clave_interna() returns text
language sql security definer set search_path to 'public' as $f$
  select decrypted_secret from vault.decrypted_secrets where name='nospi_wa_clave_interna' limit 1;
$f$;
revoke all on function public.wa_clave_interna() from public, anon, authenticated;
grant execute on function public.wa_clave_interna() to service_role;

create or replace function public.wa_pin() returns text
language plpgsql security definer set search_path to 'public' as $f$
declare p text;
begin
  select decrypted_secret into p from vault.decrypted_secrets where name='nospi_wa_pin' limit 1;
  if p is null then
    p := lpad((floor(random()*1000000))::int::text, 6, '0');
    perform vault.create_secret(p, 'nospi_wa_pin', 'PIN de verificacion en dos pasos del numero de WhatsApp de Nospi Avisos');
  end if;
  return p;
end;
$f$;
revoke all on function public.wa_pin() from public, anon, authenticated;
grant execute on function public.wa_pin() to service_role;

create or replace function public.wa_llamar(p_accion text, p_datos jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path to 'public' as $f$
declare rid bigint;
begin
  select net.http_post(
    url := 'https://wjdiraurfbawotlcndmk.supabase.co/functions/v1/whatsapp',
    headers := jsonb_build_object('Content-Type','application/json','x-nospi-clave', public.wa_clave_interna()),
    body := jsonb_build_object('accion', p_accion) || coalesce(p_datos,'{}'::jsonb),
    timeout_milliseconds := 30000
  ) into rid;
  return rid;
end;
$f$;
revoke all on function public.wa_llamar(text, jsonb) from public, anon, authenticated;

insert into public.app_config(key, value) values
 ('wa_phone_number_id','1532707159924682'),
 ('wa_business_account_id','1880408203270474'),
 ('wa_app_id','1191021796842360'),
 ('wa_numero_visible','+57 312 804 7187'),
 ('wa_envios_activos','false'),
 ('wa_numeros_prueba','+573192099123')
on conflict (key) do nothing;
