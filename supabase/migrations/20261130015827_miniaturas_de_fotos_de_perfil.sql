-- Copia pequena (400 px) de cada foto de perfil. Ver lib/miniatura.ts.
--
-- El 29 de noviembre de 2026 Supabase bloqueo el proyecto entero por gastar
-- los 5 GB de trafico de imagenes del plan gratis: la app bajaba la foto
-- completa (~250 KB) para pintar avatares de 34 a 120 puntos. Estos
-- disparadores le piden a la funcion `miniatura-foto` la copia pequena apenas
-- entra una foto, sin importar la version de la app que la subio.
--
-- Dos puertas, porque las fotos entran por dos lados:
--   * user_photos: el perfil (hasta 6 fotos).
--   * users.profile_photo_url: el registro guarda ahi la foto sin pasar por
--     user_photos.
-- Si las dos se disparan por la misma foto, la funcion ve que la copia ya
-- existe y no hace nada.
--
-- La llave anonima se lee de app_config, como en los demas disparadores: es
-- publica (va dentro de la app), pero no se escribe en el .sql.

create or replace function public.pedir_miniatura_foto()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  c_marca constant text := '/storage/v1/object/public/profile-photos/';
  v_ruta text;
begin
  if tg_table_name = 'user_photos' then
    v_ruta := new.storage_path;
  elsif position(c_marca in coalesce(new.profile_photo_url, '')) > 0 then
    v_ruta := split_part(split_part(new.profile_photo_url, c_marca, 2), '?', 1);
  end if;

  if v_ruta is null or v_ruta = '' or v_ruta ~* '_m\.jpg$' then
    return new;
  end if;

  perform net.http_post(
    url := 'https://wjdiraurfbawotlcndmk.supabase.co/functions/v1/miniatura-foto',
    body := jsonb_build_object('path', v_ruta),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select value from public.app_config where key = 'anon_key')
    ),
    timeout_milliseconds := 20000
  );
  return new;
exception when others then
  -- Que falte la copia no es grave (la app cae a la original); que no se
  -- pueda guardar una foto si lo es. Nunca se bloquea el guardado.
  return new;
end;
$$;

revoke all on function public.pedir_miniatura_foto() from public, anon, authenticated;

drop trigger if exists pedir_miniatura_user_photos on public.user_photos;
create trigger pedir_miniatura_user_photos
  after insert on public.user_photos
  for each row
  when (new.storage_path is not null)
  execute function public.pedir_miniatura_foto();

drop trigger if exists pedir_miniatura_users_insert on public.users;
create trigger pedir_miniatura_users_insert
  after insert on public.users
  for each row
  when (new.profile_photo_url is not null)
  execute function public.pedir_miniatura_foto();

drop trigger if exists pedir_miniatura_users_update on public.users;
create trigger pedir_miniatura_users_update
  after update of profile_photo_url on public.users
  for each row
  when (new.profile_photo_url is not null and new.profile_photo_url is distinct from old.profile_photo_url)
  execute function public.pedir_miniatura_foto();
