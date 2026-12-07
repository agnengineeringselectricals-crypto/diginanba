import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

function cleanQuery(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('en-IN')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ').slice(0, 100);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const locationId = (url.searchParams.get('locationId') || '').trim();
  const query = cleanQuery((url.searchParams.get('q') || '').trim());

  try {
    if (!locationId) {
      if (query.length < 2) return NextResponse.json({ suggestions: [] });
      const result = await db.query(
        `SELECT location_id,name,location_type,city,town,village,district,state,country,postal_code
         FROM marketplace_location_search
         WHERE country_code='IN'
           AND (normalized_name ILIKE $1 || '%' OR search_document ILIKE '%' || $1 || '%')
           AND location_type IN ('ward','locality','neighbourhood','suburb','hamlet','village','town','city','municipal_corporation','municipality','town_panchayat','census_town')
         ORDER BY CASE WHEN normalized_name=$1 THEN 0
                       WHEN normalized_name ILIKE $1 || '%' THEN 1
                       ELSE 2 END,
                  CASE location_type WHEN 'ward' THEN 0 WHEN 'neighbourhood' THEN 1
                    WHEN 'locality' THEN 2 WHEN 'hamlet' THEN 3 WHEN 'village' THEN 4
                    WHEN 'town' THEN 5 WHEN 'city' THEN 6 ELSE 7 END,
                  name
         LIMIT 12`,
        [query]
      );
      return NextResponse.json({ suggestions: result.rows });
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(locationId)) {
      return NextResponse.json({ error: 'Select a valid location.' }, { status: 400 });
    }

    const locationResult = await db.query(
      `SELECT location_id,name,location_type,city,town,village,district,state,country,postal_code
       FROM marketplace_location_search WHERE location_id=$1 LIMIT 1`,
      [locationId]
    );
    if (!locationResult.rowCount) return NextResponse.json({ error: 'Location not found in the active location directory.' }, { status: 404 });
    const location = locationResult.rows[0];

    const [householdResult, businessResult, serviceResult, deliveryResult, demandResult, policyResult] = await Promise.all([
      db.query(
        `SELECT source_key,source_reference,reference_year,household_count,population_count,quality_status,source_published_at
         FROM marketplace_location_household_stats
         WHERE location_id=$1 AND quality_status <> 'superseded'
         ORDER BY reference_year DESC,created_at DESC LIMIT 1`,
        [locationId]
      ),
      db.query(
        `SELECT COALESCE(business_category_code,'uncategorized') AS category_code,
                COALESCE(MAX(business_category_label),MAX(business_category_code),'Other / not classified') AS category_label,
                COUNT(DISTINCT id)::int AS registered_count
         FROM marketplace_businesses
         WHERE location_id=$1 AND business_type='shop' AND listing_status='published' AND verification_status='verified'
         GROUP BY COALESCE(business_category_code,'uncategorized')
         ORDER BY registered_count DESC,category_label`,
        [locationId]
      ),
      db.query(
        `SELECT COUNT(*)::int AS registered_count
         FROM marketplace_businesses
         WHERE location_id=$1 AND business_type IN ('service','professional')
           AND listing_status='published' AND verification_status='verified'`,
        [locationId]
      ),
      db.query(
        `SELECT COUNT(DISTINCT a.id)::int AS registered_count
         FROM marketplace_delivery_partners p
         JOIN marketplace_delivery_agents a ON a.partner_id=p.id
         WHERE p.location_id=$1 AND p.partner_status='active'
           AND p.verification_status='verified'
           AND a.agent_status IN ('available','busy') AND a.verification_status='verified'`,
        [locationId]
      ),
      db.query(
        `SELECT category_code,event_type,SUM(event_count)::int AS event_count
         FROM marketplace_opportunity_demand_events
         WHERE location_id=$1 AND event_date >= CURRENT_DATE - INTERVAL '30 days'
         GROUP BY category_code,event_type
         ORDER BY SUM(event_count) DESC`,
        [locationId]
      ),
      db.query(
        `SELECT participant_type,category_code,category_label,benchmark_basis,
                units_per_registration,is_provisional
         FROM marketplace_opportunity_policies
         WHERE country_code='IN' AND enabled=true`,
        []
      )
    ]);

    const household = householdResult.rows[0] || null;
    const serviceAgents = Number(serviceResult.rows[0]?.registered_count || 0);
    const servicePolicy = policyResult.rows.find((p: any) => p.participant_type === 'service_agent' &&
      p.category_code === 'general_service_agent' && p.benchmark_basis === 'households');
    const householdCount = household?.household_count == null ? null : Number(household.household_count);
    const verifiedHouseholdCount = household && ['reviewed','verified'].includes(household.quality_status) ? householdCount : null;
    const unitsPerAgent = servicePolicy?.units_per_registration == null ? null : Number(servicePolicy.units_per_registration);
    const serviceTarget = verifiedHouseholdCount !== null && unitsPerAgent ? Math.ceil(verifiedHouseholdCount / unitsPerAgent) : null;
    const demandByCategory = new Map<string, number>();
    for (const row of demandResult.rows) {
      demandByCategory.set(row.category_code, (demandByCategory.get(row.category_code) || 0) + Number(row.event_count || 0));
    }
    const businessCategories = businessResult.rows.map((row: any) => ({
      categoryCode: row.category_code,
      categoryLabel: row.category_label,
      registeredCount: Number(row.registered_count || 0),
      demandSignals30d: demandByCategory.get(row.category_code) || 0
    }));
    for (const [categoryCode, demandSignals30d] of demandByCategory.entries()) {
      if (!businessCategories.some((item: any) => item.categoryCode === categoryCode)) {
        businessCategories.push({ categoryCode, categoryLabel: categoryCode.replace(/_/g,' '), registeredCount: 0, demandSignals30d });
      }
    }

    return NextResponse.json({
      location,
      householdBaseline: household ? {
        source: household.source_key,
        sourceReference: household.source_reference,
        year: Number(household.reference_year),
        households: householdCount,
        population: household.population_count == null ? null : Number(household.population_count),
        qualityStatus: household.quality_status,
        sourcePublishedAt: household.source_published_at
      } : null,
      businessCategories,
      serviceAgents: {
        registered: serviceAgents,
        target: serviceTarget,
        remaining: serviceTarget === null ? null : Math.max(0, serviceTarget - serviceAgents),
        householdsPerAgent: unitsPerAgent,
        provisional: Boolean(servicePolicy?.is_provisional)
      },
      deliveryAgents: { registered: Number(deliveryResult.rows[0]?.registered_count || 0), target: null, remaining: null },
      demandSignals30d: demandResult.rows.reduce((sum: number, row: any) => sum + Number(row.event_count || 0), 0),
      demandEvents: demandResult.rows
    }, { headers: { 'Cache-Control': 'private, max-age=60, stale-while-revalidate=300' } });
  } catch (error) {
    console.error('Local market opportunity summary failed', error);
    return NextResponse.json({
      error: 'Local opportunity data is temporarily unavailable. Confirm that the local market opportunity migration has been applied.'
    }, { status: 503 });
  }
}
