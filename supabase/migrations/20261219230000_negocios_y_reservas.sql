-- Directorio de negocios y tablero de reservas de eventos (pestana Negocios del admin).
-- Aplicada en produccion el 19 dic 2026.
CREATE TABLE IF NOT EXISTS public.negocios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  tipo text NOT NULL DEFAULT 'restaurante',
  zona text, direccion text, telefono text, contacto_nombre text,
  canal text DEFAULT 'whatsapp', instagram text, maps_link text, capacidad integer,
  estado text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','prospecto','descartado')),
  notas text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.reservas_negocio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  negocio_id uuid NOT NULL REFERENCES public.negocios(id) ON DELETE RESTRICT,
  estado text NOT NULL DEFAULT 'por_contactar' CHECK (estado IN ('por_contactar','contactado','confirmado','rechazado','cancelado')),
  gestiona text NOT NULL DEFAULT 'claude' CHECK (gestiona IN ('claude','johnatan')),
  personas integer, contactado_at timestamptz, respondido_at timestamptz, notas text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Nunca dos reservas abiertas o confirmadas para el mismo evento.
CREATE UNIQUE INDEX IF NOT EXISTS reservas_negocio_una_abierta_por_evento
  ON public.reservas_negocio(event_id) WHERE estado IN ('por_contactar','contactado','confirmado');
CREATE INDEX IF NOT EXISTS reservas_negocio_negocio_idx ON public.reservas_negocio(negocio_id);
ALTER TABLE public.negocios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservas_negocio ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocios_admins ON public.negocios FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()));
CREATE POLICY reservas_negocio_admins ON public.reservas_negocio FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = auth.uid()));
REVOKE ALL ON public.negocios, public.reservas_negocio FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.negocios, public.reservas_negocio TO authenticated;
