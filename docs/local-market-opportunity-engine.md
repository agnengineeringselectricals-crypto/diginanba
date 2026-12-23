# My Local Market & Opportunities

## Purpose

Provide a locality- and ward-level view of household/population baseline, registered local businesses, service-agent coverage, delivery-agent coverage, and aggregated unmet demand. The feature supports two outcomes:

1. Help customers compare real local businesses using verified listings, prices, availability, service and customer feedback.
2. Help local shop owners, freelancers, service providers and delivery agents identify underserved areas where registration may be useful.

The feature applies to both branches of DigiNanba's location hierarchy:

- Rural: State/UT → District → Block → Gram Panchayat → Village → Habitation/Hamlet.
- Urban: State/UT → District → Urban Local Body → Zone → Ward → Locality/Neighbourhood/Enumeration area.

## Source-of-truth and data rules

- Household and population figures must be stored in `marketplace_location_household_stats` with source key, source reference, reference year and quality status.
- Census PCA-TV 2011 ward/village counts and JJM habitation household counts are separate source records. Do not sum a village PCA household count on top of its JJM habitation children.
- A record marked `unverified` is visible with that qualification; only reviewed/verified sources should be used for public opportunity calculations.
- Never manufacture ward names from ward numbers. Keep the Census ward label and any verified current municipal ward name in separate fields on the location records / source data.
- Businesses and delivery partners must be explicitly linked to a `marketplace_locations.id`. City text, postal PIN or a nearby ward is not sufficient evidence for a ward-level count.
- Existing business records without a location link are excluded from ward totals until reconciled. Do not imply that an empty ward total means no businesses exist there.

## Opportunity calculations

### Service agents

The initial India planning assumption is one general local service agent per 200 households. It is seeded as a provisional, configurable policy:

`target = CEIL(verified_household_count / households_per_registration)`

`remaining = MAX(0, target - verified_active_registered_agents)`

The 200-household assumption was supplied as an initial planning example by the product owner. It is not a government standard, an employment guarantee, or a claim that the agent will earn a particular amount. Admins should validate and adjust the ratio by service category and local fulfilment data before broad public promotion.

### Delivery agents

Do not calculate delivery-agent openings from household count alone. Use fulfilled orders, delivery volume, merchant coverage, service radius and travel-time data. Until an approved policy exists, show registered verified active delivery agents and mark the target as not configured.

### Shops and other businesses

Do not publish artificial shop vacancies from a universal households-per-shop ratio. Show:
- published shops explicitly linked to the selected ward/locality, grouped by business category;
- aggregated 30-day demand-gap signals (no-result searches, unfulfilled enquiries, unserved orders and product/service requests);
- customer-facing comparisons based on actual listing prices, availability, fulfilment and verified customer feedback.

A retail opportunity target can be enabled later only after reliable local business inventory and demand data are available.

## Privacy and trust

- Demand signals are aggregated. Do not store names, phone numbers, exact customer addresses or free-text personal data in the opportunity event table.
- Do not disclose competitor private sales, customer lists, enquiries or confidential merchant data.
- Verification status must be honoured when counting active service and delivery providers.
- Ratings, badges and comparisons must be based on authentic, auditable platform activity; no paid or fabricated rankings.
- Opportunity figures are estimates for planning and must not be represented as guaranteed jobs, income, orders or business success.

## Implementation files

- Migration: `db/migrations/20261207_local_market_opportunity_engine.sql`
- API: `app/api/marketplace/opportunities/route.ts`
- Page: `app/local-opportunities/page.tsx`
- Client dashboard: `app/local-opportunities/LocalMarketOpportunities.tsx`

## Rollout prerequisites

1. Apply the additive migration to the intended preview Neon branch.
2. Backfill / verify the location search projection for supported ward, locality, town, village and hamlet nodes.
3. Import Census/JJM household baselines into `marketplace_location_household_stats`, retaining provenance and year.
4. Match existing shops and delivery partners to exact location IDs; do not infer ward membership from city names.
5. Update registration flows to capture the exact location and business category.
6. Connect privacy-safe aggregated demand events to search, enquiry and order flows.
7. Validate calculations, duplicate handling, source-year display and role-specific counts before enabling public recruitment messages.

## Current implementation boundary

The initial dashboard and read API are additive. They do not rewrite existing marketplace, shop, delivery, or location records. Existing businesses without `location_id` are intentionally not assigned to a ward automatically. The database migration must be applied before the API can return opportunity summaries.
