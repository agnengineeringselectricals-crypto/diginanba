-- DigiNanba local market and opportunity engine.
-- Additive only: keeps existing shop, service, delivery and location records intact.
-- Census/JJM household baselines are stored with source lineage; no estimated
-- household count is presented as an official figure.

BEGIN;

-- Urban ward and municipal geography types needed alongside rural hamlets.
ALTER TABLE marketplace_locations
  DROP CONSTRAINT IF EXISTS marketplace_locations_location_type_check;
ALTER TABLE marketplace_locations
  ADD CONSTRAINT marketplace_locations_location_type_check CHECK (
    location_type IN (
      'country','state','district','city','town','village','hamlet','locality',
      'neighbourhood','suburb','street','road','postal_code','other',
      'ward','zone','municipal_corporation','municipality','town_panchayat',
      'census_town','urban_agglomeration','enumeration_block'
    )
  );

-- Explicit location/category links allow ward-level counts instead of guessing
-- from city names or postal PIN codes.
ALTER TABLE marketplace_businesses
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES marketplace_locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS business_category_code TEXT,
  ADD COLUMN IF NOT EXISTS business_category_label TEXT;

ALTER TABLE marketplace_delivery_partners
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES marketplace_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS marketplace_businesses_location_category_idx
  ON marketplace_businesses(location_id,business_type,business_category_code,listing_status);
CREATE INDEX IF NOT EXISTS marketplace_delivery_partners_location_idx
  ON marketplace_delivery_partners(location_id,partner_status);

-- Official or reviewed household/population baselines, keyed to a precise
-- habitation, village, town, ward or other location node.
CREATE TABLE IF NOT EXISTS marketplace_location_household_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES marketplace_locations(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  source_reference TEXT NOT NULL DEFAULT '',
  reference_year SMALLINT NOT NULL,
  household_count BIGINT CHECK (household_count IS NULL OR household_count >= 0),
  population_count BIGINT CHECK (population_count IS NULL OR population_count >= 0),
  quality_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (quality_status IN ('unverified','reviewed','verified','superseded')),
  source_published_at DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(location_id,source_key,source_reference,reference_year)
);
CREATE INDEX IF NOT EXISTS marketplace_location_household_stats_latest_idx
  ON marketplace_location_household_stats(location_id,reference_year DESC,created_at DESC);

-- Configurable planning assumptions. A ratio is a planning benchmark, not a
-- promise of income or proof of demand. Retail categories remain unbenchmarked
-- until real local search/order evidence is available.
CREATE TABLE IF NOT EXISTS marketplace_opportunity_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code CHAR(2) NOT NULL,
  participant_type TEXT NOT NULL
    CHECK (participant_type IN ('business','service_agent','delivery_agent')),
  category_code TEXT NOT NULL,
  category_label TEXT NOT NULL,
  benchmark_basis TEXT NOT NULL
    CHECK (benchmark_basis IN ('households','population','searches','orders','footfall','manual')),
  units_per_registration NUMERIC(14,2)
    CHECK (units_per_registration IS NULL OR units_per_registration > 0),
  is_provisional BOOLEAN NOT NULL DEFAULT true,
  enabled BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(country_code,participant_type,category_code)
);
INSERT INTO marketplace_opportunity_policies
  (country_code,participant_type,category_code,category_label,benchmark_basis,units_per_registration,is_provisional,enabled,notes)
VALUES
  ('IN','service_agent','general_service_agent','General local service agent','households',200,true,true,
   'Initial planning assumption supplied for DigiNanba modelling. Must be configurable and validated against actual enquiries and service fulfilment.')
ON CONFLICT(country_code,participant_type,category_code) DO NOTHING;

-- Aggregated demand signals only. Do not store customer names, phone numbers,
-- addresses or free-text personal information in this table.
CREATE TABLE IF NOT EXISTS marketplace_opportunity_demand_events (
  id BIGSERIAL PRIMARY KEY,
  location_id UUID NOT NULL REFERENCES marketplace_locations(id) ON DELETE CASCADE,
  category_code TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('search_no_result','enquiry_unfulfilled','order_unserved','product_request','service_request')),
  event_date DATE NOT NULL DEFAULT CURRENT_DATE,
  event_count INTEGER NOT NULL DEFAULT 1 CHECK (event_count > 0),
  source_key TEXT NOT NULL DEFAULT 'marketplace',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(location_id,category_code,event_type,event_date,source_key)
);
CREATE INDEX IF NOT EXISTS marketplace_opportunity_demand_recent_idx
  ON marketplace_opportunity_demand_events(location_id,event_date DESC,category_code);

COMMENT ON TABLE marketplace_location_household_stats IS
  'Source-attributed household/population baselines for rural habitations and urban wards; keep Census/JJM vintage and quality status visible.';
COMMENT ON TABLE marketplace_opportunity_policies IS
  'Configurable category-specific planning assumptions; not guaranteed vacancies, earnings or customer demand.';
COMMENT ON TABLE marketplace_opportunity_demand_events IS
  'Aggregated local demand-gap counters used to identify missing shops, products and services without storing personal data.';

COMMIT;
