-- DigiNanba unified location master extension.
-- Additive only: marketplace_locations remains the single source of truth;
-- marketplace_location_search remains its denormalized autocomplete projection.
-- Apply to production only after staging verification and data-import approval.

BEGIN;

ALTER TABLE public.marketplace_locations
  DROP CONSTRAINT IF EXISTS marketplace_locations_location_type_check;

ALTER TABLE public.marketplace_locations
  ADD CONSTRAINT marketplace_locations_location_type_check
  CHECK (location_type = ANY (ARRAY[
    'country','state','district','subdistrict','block','city','town','village',
    'hamlet','habitation','ward','locality','neighbourhood','suburb','street',
    'road','postal_code','post_office','other'
  ]::text[]));

ALTER TABLE public.marketplace_location_search
  ADD COLUMN IF NOT EXISTS subdistrict text,
  ADD COLUMN IF NOT EXISTS block text,
  ADD COLUMN IF NOT EXISTS hamlet text,
  ADD COLUMN IF NOT EXISTS habitation text,
  ADD COLUMN IF NOT EXISTS ward text,
  ADD COLUMN IF NOT EXISTS locality text,
  ADD COLUMN IF NOT EXISTS neighbourhood text;

CREATE TABLE IF NOT EXISTS public.marketplace_location_source_refs (
  id bigserial PRIMARY KEY,
  source_name text NOT NULL,
  source_ref text NOT NULL,
  location_id uuid NOT NULL
    REFERENCES public.marketplace_locations(id) ON DELETE CASCADE,
  source_license text,
  source_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(source_name, source_ref)
);

CREATE INDEX IF NOT EXISTS marketplace_location_source_refs_location_idx
  ON public.marketplace_location_source_refs(location_id);

CREATE OR REPLACE FUNCTION public.sync_marketplace_location_search_projection()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.marketplace_location_search WHERE location_id = OLD.id;
    RETURN OLD;
  END IF;

  IF NOT NEW.is_active THEN
    DELETE FROM public.marketplace_location_search WHERE location_id = NEW.id;
    RETURN NEW;
  END IF;

  WITH RECURSIVE ancestry AS (
    SELECT id,parent_id,name,location_type,0 AS depth
    FROM public.marketplace_locations WHERE id=NEW.id
    UNION ALL
    SELECT p.id,p.parent_id,p.name,p.location_type,a.depth+1
    FROM ancestry a
    JOIN public.marketplace_locations p ON p.id=a.parent_id
    WHERE a.depth<12
  ),
  hierarchy AS (
    SELECT
      max(name) FILTER (WHERE location_type='city') AS city,
      max(name) FILTER (WHERE location_type='town') AS town,
      max(name) FILTER (WHERE location_type='village') AS village,
      max(name) FILTER (WHERE location_type='district') AS district,
      max(name) FILTER (WHERE location_type='subdistrict') AS subdistrict,
      max(name) FILTER (WHERE location_type='block') AS block,
      max(name) FILTER (WHERE location_type='hamlet') AS hamlet,
      max(name) FILTER (WHERE location_type='habitation') AS habitation,
      max(name) FILTER (WHERE location_type='ward') AS ward,
      max(name) FILTER (WHERE location_type='locality') AS locality,
      max(name) FILTER (WHERE location_type='neighbourhood') AS neighbourhood,
      max(name) FILTER (WHERE location_type='state') AS state,
      max(name) FILTER (WHERE location_type='country') AS country
    FROM ancestry
  )
  INSERT INTO public.marketplace_location_search (
    location_id,country_code,location_type,name,normalized_name,normalized_aliases,
    city,town,village,district,subdistrict,block,hamlet,habitation,ward,locality,
    neighbourhood,state,country,postal_code,latitude,longitude,search_document,
    source_updated_at,projected_at
  )
  SELECT NEW.id,NEW.country_code,NEW.location_type,NEW.name,NEW.normalized_name,
    ARRAY(
      SELECT DISTINCT lower(unaccent(trim(alias_value)))
      FROM unnest(COALESCE(NEW.aliases,ARRAY[]::text[])) AS alias_value
      WHERE trim(alias_value)<>''
    ),
    h.city,h.town,h.village,h.district,h.subdistrict,h.block,h.hamlet,h.habitation,
    h.ward,h.locality,h.neighbourhood,h.state,h.country,
    NEW.postal_code,NEW.latitude,NEW.longitude,
    lower(unaccent(concat_ws(' ',NEW.name,array_to_string(NEW.aliases,' '),
      h.city,h.town,h.village,h.district,h.subdistrict,h.block,h.hamlet,
      h.habitation,h.ward,h.locality,h.neighbourhood,h.state,h.country,NEW.postal_code))),
    NEW.source_updated_at,now()
  FROM hierarchy h
  ON CONFLICT (location_id) DO UPDATE SET
    country_code=EXCLUDED.country_code,
    location_type=EXCLUDED.location_type,
    name=EXCLUDED.name,
    normalized_name=EXCLUDED.normalized_name,
    normalized_aliases=EXCLUDED.normalized_aliases,
    city=EXCLUDED.city,town=EXCLUDED.town,village=EXCLUDED.village,
    district=EXCLUDED.district,subdistrict=EXCLUDED.subdistrict,block=EXCLUDED.block,
    hamlet=EXCLUDED.hamlet,habitation=EXCLUDED.habitation,ward=EXCLUDED.ward,
    locality=EXCLUDED.locality,neighbourhood=EXCLUDED.neighbourhood,
    state=EXCLUDED.state,country=EXCLUDED.country,
    postal_code=EXCLUDED.postal_code,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,
    search_document=EXCLUDED.search_document,
    source_updated_at=EXCLUDED.source_updated_at,projected_at=now();

  RETURN NEW;
END;
$function$;

COMMIT;
