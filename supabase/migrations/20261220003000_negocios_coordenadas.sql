-- Coordenadas GPS en el directorio de negocios, para que al confirmar una
-- reserva el evento quede con nombre, direccion, link de Maps y coordenadas.
-- Aplicada en produccion el 19 dic 2026 (y rellenada desde eventos anteriores).
ALTER TABLE public.negocios ADD COLUMN IF NOT EXISTS latitude double precision, ADD COLUMN IF NOT EXISTS longitude double precision;
