-- Renovaciones de suscripcion agrupadas por mes (hora Colombia), para la
-- tarjeta "Renovaciones del mes" de la pestana Suscripciones del admin.
-- Misma fuente y mismos filtros que get_subscription_revenue_for_admin:
-- subscription_charges APPROVED, kind renovacion/reingreso, sin cuentas internas.
CREATE OR REPLACE FUNCTION public.get_subscription_renewals_by_month_for_admin()
RETURNS TABLE(mes text, total_renovaciones numeric, cobros bigint, personas bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admins WHERE public.admins.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    to_char(COALESCE(c.charged_at, c.created_at) AT TIME ZONE 'America/Bogota', 'YYYY-MM') AS mes,
    COALESCE(sum(c.amount), 0),
    count(*),
    count(DISTINCT c.user_id)
  FROM public.subscription_charges c
  JOIN public.users u ON u.id = c.user_id
  WHERE c.status = 'APPROVED'
    AND NOT u.is_internal
    AND c.kind IN ('renovacion','reingreso')
  GROUP BY 1
  ORDER BY 1 DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_subscription_renewals_by_month_for_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_subscription_renewals_by_month_for_admin() TO authenticated;
