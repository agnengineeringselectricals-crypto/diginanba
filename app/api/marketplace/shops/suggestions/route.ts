import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

const INDIA_REGION_NAMES: Record<string, string> = {
  AN: 'Andaman and Nicobar Islands', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh',
  AS: 'Assam', BR: 'Bihar', CH: 'Chandigarh', CG: 'Chhattisgarh', DN: 'Dadra and Nagar Haveli and Daman and Diu',
  DL: 'Delhi', GA: 'Goa', GJ: 'Gujarat', HR: 'Haryana', HP: 'Himachal Pradesh',
  JK: 'Jammu and Kashmir', JH: 'Jharkhand', KA: 'Karnataka', KL: 'Kerala',
  LA: 'Ladakh', LD: 'Lakshadweep', MP: 'Madhya Pradesh', MH: 'Maharashtra',
  MN: 'Manipur', ML: 'Meghalaya', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha',
  PY: 'Puducherry', PB: 'Punjab', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu',
  TS: 'Telangana', TR: 'Tripura', UP: 'Uttar Pradesh', UK: 'Uttarakhand',
  WB: 'West Bengal',
};

function short(value: string | null, max = 120) {
  return (value ?? '').trim().slice(0, max) || null;
}


// Expand common English spellings of Tamil names into a small set of
// phonetic variants. This is deliberately conservative: fuzzy candidates are
// still ranked and thresholded in PostgreSQL, never blindly substituted.
const PUTTAPARTHI_PIN = '515134';
const PUTTAPARTHI_MUNICIPAL_OFFICES = new Set([
  'puttaparthi b.o',
  'puttaparthy main bazar ndtso',
  'prasanthigram s.o',
  'prasanthinilayam s.o',
  'yenumulapalli b.o',
]);

function currentIndianPostalHierarchy(
  officeName: unknown,
  pincode: unknown,
  fallbackDistrict: unknown,
) {
  const pin = String(pincode || '');
  const name = String(officeName || '').trim().toLocaleLowerCase('en-IN');
  const isPuttaparthiMunicipalArea =
    pin === PUTTAPARTHI_PIN && PUTTAPARTHI_MUNICIPAL_OFFICES.has(name);
  return {
    district: pin === PUTTAPARTHI_PIN ? 'Sri Sathya Sai' : fallbackDistrict || null,
    city: isPuttaparthiMunicipalArea ? 'Puttaparthi' : null,
    town: isPuttaparthiMunicipalArea ? 'Puttaparthi Municipality' : null,
  };
}

function romanizedLocationVariants(value: string): string[] {
  const variants = new Set<string>([value]);
  // South Indian place names are often romanized with a final -i or -e
  // (for example, Brahmanapalli / Brahmanapalle). Keep this as an additional
  // indexed prefix candidate rather than running a table-wide fuzzy scan.
  const terminalIVariant = value.replace(/i$/, 'e');
  if (terminalIVariant.length >= 3 && terminalIVariant !== value) variants.add(terminalIVariant);
  // Handle common Tamil romanisation where two adjacent vowel sounds are
  // represented differently by non-local users (e.g. tiruvarembur ->
  // tiruverumbur). Apply both substitutions in one pass so a newly-created
  // "e" is not accidentally transformed a second time.
  const shiftedVowels = value.replace(/[ae]/g, (letter) => letter === 'a' ? 'e' : 'u');
  if (shiftedVowels.length >= 3 && shiftedVowels !== value) variants.add(shiftedVowels);
  const rules: Array<[RegExp, string]> = [
    [/th(?=[aeiou])/g, 't'],
    [/zh/g, 'l'],
    [/zh/g, 'z'],
    [/aa/g, 'a'],
    [/ee/g, 'i'],
    [/oo/g, 'u'],
    [/ou/g, 'au'],
    [/w/g, 'v'],
    // Common vowel substitutions in phonetic spellings. Applying these
    // incrementally lets a partial query such as "tiruvare" also try
    // "tiruveru", without maintaining a place-by-place alias list.
    [/a/g, 'e'],
    [/e/g, 'u'],
    [/o/g, 'u'],
    [/u/g, 'o'],
  ];

  for (const [pattern, replacement] of rules) {
    for (const current of Array.from(variants)) {
      const candidate = current.replace(pattern, replacement);
      if (candidate.length >= 3) variants.add(candidate);
      if (variants.size >= 10) return Array.from(variants);
    }
  }
  return Array.from(variants);
}

// Built-in Indian city directory keeps city discovery independent of registered shops.
// Extend this with a maintained global geodata source as marketplace coverage expands.
const INDIAN_CITIES: Array<{ value: string; region: string }> = [
  { value: 'Chennai', region: 'Tamil Nadu' },
  { value: 'Salem', region: 'Tamil Nadu' },
  { value: 'Coimbatore', region: 'Tamil Nadu' },
  { value: 'Madurai', region: 'Tamil Nadu' },
  { value: 'Tiruchirappalli', region: 'Tamil Nadu' },
  { value: 'Tirunelveli', region: 'Tamil Nadu' },
  { value: 'Thoothukudi', region: 'Tamil Nadu' },
  { value: 'Erode', region: 'Tamil Nadu' },
  { value: 'Tiruppur', region: 'Tamil Nadu' },
  { value: 'Vellore', region: 'Tamil Nadu' },
  { value: 'Thanjavur', region: 'Tamil Nadu' },
  { value: 'Dindigul', region: 'Tamil Nadu' },
  { value: 'Karur', region: 'Tamil Nadu' },
  { value: 'Nagercoil', region: 'Tamil Nadu' },
  { value: 'Hosur', region: 'Tamil Nadu' },
  { value: 'Kanchipuram', region: 'Tamil Nadu' },
  { value: 'Cuddalore', region: 'Tamil Nadu' },
  { value: 'Kumbakonam', region: 'Tamil Nadu' },
  { value: 'Rajapalayam', region: 'Tamil Nadu' },
  { value: 'Sivakasi', region: 'Tamil Nadu' },
  { value: 'Bengaluru', region: 'Karnataka' },
  { value: 'Mysuru', region: 'Karnataka' },
  { value: 'Mangaluru', region: 'Karnataka' },
  { value: 'Hubballi', region: 'Karnataka' },
  { value: 'Mumbai', region: 'Maharashtra' },
  { value: 'Pune', region: 'Maharashtra' },
  { value: 'Nagpur', region: 'Maharashtra' },
  { value: 'Nashik', region: 'Maharashtra' },
  { value: 'New Delhi', region: 'Delhi' },
  { value: 'Hyderabad', region: 'Telangana' },
  { value: 'Warangal', region: 'Telangana' },
  { value: 'Kochi', region: 'Kerala' },
  { value: 'Thiruvananthapuram', region: 'Kerala' },
  { value: 'Kozhikode', region: 'Kerala' },
  { value: 'Thrissur', region: 'Kerala' },
  { value: 'Vijayawada', region: 'Andhra Pradesh' },
  { value: 'Visakhapatnam', region: 'Andhra Pradesh' },
  { value: 'Guntur', region: 'Andhra Pradesh' },
  { value: 'Kolkata', region: 'West Bengal' },
  { value: 'Howrah', region: 'West Bengal' },
  { value: 'Ahmedabad', region: 'Gujarat' },
  { value: 'Surat', region: 'Gujarat' },
  { value: 'Vadodara', region: 'Gujarat' },
  { value: 'Jaipur', region: 'Rajasthan' },
  { value: 'Jodhpur', region: 'Rajasthan' },
  { value: 'Udaipur', region: 'Rajasthan' },
  { value: 'Lucknow', region: 'Uttar Pradesh' },
  { value: 'Kanpur', region: 'Uttar Pradesh' },
  { value: 'Varanasi', region: 'Uttar Pradesh' },
  { value: 'Agra', region: 'Uttar Pradesh' },
  { value: 'Noida', region: 'Uttar Pradesh' },
  { value: 'Gurugram', region: 'Haryana' },
  { value: 'Chandigarh', region: 'Chandigarh' },
  { value: 'Bhopal', region: 'Madhya Pradesh' },
  { value: 'Indore', region: 'Madhya Pradesh' },
  { value: 'Patna', region: 'Bihar' },
  { value: 'Ranchi', region: 'Jharkhand' },
  { value: 'Bhubaneswar', region: 'Odisha' },
  { value: 'Guwahati', region: 'Assam' },
  { value: 'Raipur', region: 'Chhattisgarh' },
  { value: 'Dehradun', region: 'Uttarakhand' },
  { value: 'Shimla', region: 'Himachal Pradesh' },
  { value: 'Srinagar', region: 'Jammu and Kashmir' },
];


export async function GET(request: Request) {
  const requestStartedAt = performance.now();
  const url = new URL(request.url);
  const type = url.searchParams.get('type');
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  const resultOffset = Math.max(0, Math.min(5000, Number.parseInt(url.searchParams.get('offset') || '0', 10) || 0));
  const resultPageSize = Math.max(10, Math.min(100, Number.parseInt(url.searchParams.get('limit') || '50', 10) || 50));
  const requestedCountry = (url.searchParams.get('country') || 'IN').trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(requestedCountry) ? requestedCountry : 'IN';
  const requestedRegion = (url.searchParams.get('region') || '').trim().toUpperCase().slice(0, 12);
  const regionCode = requestedRegion.split('-').pop() || requestedRegion;
  const geoCity = short(url.searchParams.get('geoCity'), 100) || '';
  const rawGeoLatitude = url.searchParams.get('geoLat');
  const rawGeoLongitude = url.searchParams.get('geoLon');
  const geoLatitudeValue = rawGeoLatitude ? Number(rawGeoLatitude) : Number.NaN;
  const geoLongitudeValue = rawGeoLongitude ? Number(rawGeoLongitude) : Number.NaN;
  const geoLatitude = Number.isFinite(geoLatitudeValue) && Math.abs(geoLatitudeValue) <= 90 ? geoLatitudeValue : null;
  const geoLongitude = Number.isFinite(geoLongitudeValue) && Math.abs(geoLongitudeValue) <= 180 ? geoLongitudeValue : null;
  const geoCityNormalized = geoCity.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '');
  const cityRegion = countryCode === 'IN'
    ? INDIAN_CITIES.find((item) =>
        item.value.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '') === geoCityNormalized
      )?.region || ''
    : '';
  const geoState = countryCode === 'IN'
    ? (INDIA_REGION_NAMES[regionCode] || requestedRegion || cityRegion)
    : requestedRegion;
  // Use the nationwide Neon postal-office cache for both five-digit prefixes
  // and exact six-digit PIN searches. This avoids ten external API requests for
  // a five-digit prefix and returns every office mapped to the entered PIN.
  if (type === 'locations' && countryCode === 'IN' && /^\d{5,6}$/.test(q)) {
    try {
      const postalResult = await db.query(
        `SELECT name AS office_name, CASE WHEN normalized_name ~ 'bo$' THEN 'BO' WHEN normalized_name ~ 'so$' THEN 'SO' WHEN normalized_name ~ 'ho$' THEN 'HO' WHEN normalized_name ~ 'mdg$' THEN 'MDG' ELSE NULL END AS office_type,
                district AS district_name, state AS state_name,
                postal_code AS pincode, NULL::text AS division_name
         FROM public.marketplace_location_search
         WHERE country_code = 'IN' AND location_type = 'post_office'
           AND postal_code LIKE $1 || '%'
         ORDER BY CASE WHEN postal_code = $1 THEN 0 ELSE 1 END,
                  state, district, name
         LIMIT 60`,
        [q]
      );
      const puttaparthiOfficeNames = new Set([
        'puttaparthi b.o',
        'puttaparthy main bazar ndtso',
        'prasanthigram s.o',
        'prasanthinilayam s.o',
        'yenumulapalli b.o',
      ]);
      const suggestions = postalResult.rows.map((office) => {
        const officeName = String(office.office_name || '').trim().toLocaleLowerCase('en-IN');
        const isPuttaparthiMunicipalArea =
          office.pincode === '515134' && puttaparthiOfficeNames.has(officeName);
        return {
          value: office.office_name || '',
          kind: office.office_type ? `Locality · Post office · ${office.office_type}` : 'Locality · Post office',
          // A postal division is a mail-routing unit, not a town.
          // Apply the verified current municipal hierarchy for Puttaparthi PIN 515134.
          city: isPuttaparthiMunicipalArea ? 'Puttaparthi' : null,
          town: isPuttaparthiMunicipalArea ? 'Puttaparthi Municipality' : null,
          village: null,
          district: office.pincode === '515134' ? 'Sri Sathya Sai' : office.district_name || null,
          state: office.state_name || null,
          region: office.state_name || null,
          country: 'India',
          country_code: 'IN',
          postal_code: office.pincode || q,
        };
      });
      const response = NextResponse.json({
        suggestions,
        has_more: false,
        next_offset: null,
        postal_code: q.length === 6 ? q : undefined,
        postal_code_prefix: q.length === 5 ? q : undefined,
        country_code: 'IN',
      });
      response.headers.set('Server-Timing', `total;dur=${(performance.now() - requestStartedAt).toFixed(1)}`);
      return response;
    } catch (postalError) {
      console.error('Neon India PIN-code lookup failed', postalError);
      return NextResponse.json({
        error: 'PIN-code lookup is temporarily unavailable. You can still search by locality or village name.',
        suggestions: [],
      }, { status: 503 });
    }
  }
  if (q.length < 2) return NextResponse.json({ suggestions: [] });
  try {
    if (type === 'shops') {
      const result = await db.query(
        `SELECT business_name, public_id, city, district, region
         FROM marketplace_businesses
         WHERE business_type='shop' AND listing_status='published'
           AND (business_name ILIKE '%' || $1 || '%'
             OR upper(COALESCE(public_id,'')) LIKE '%' || upper($1) || '%')
         ORDER BY CASE WHEN business_name ILIKE $1 || '%' THEN 0 ELSE 1 END,
                  business_name
         LIMIT 10`,
        [q]
      );
      return NextResponse.json({ suggestions: result.rows });
    }
    if (type === 'products') {
      const result = await db.query(
        `SELECT l.title, l.category
         FROM marketplace_listings l
         JOIN marketplace_businesses b ON b.id = l.business_id
         WHERE l.listing_status = 'published'
           AND b.listing_status = 'published'
           AND b.business_type = 'shop'
           AND (l.title ILIKE '%' || $1 || '%' OR l.category ILIKE '%' || $1 || '%')
         GROUP BY l.title, l.category
         ORDER BY CASE WHEN l.title ILIKE $1 || '%' THEN 0 ELSE 1 END, l.title
         LIMIT 10`,
        [q]
      );
      return NextResponse.json({ suggestions: result.rows });
    }
    if (type === 'locations') {
      // Keep GPS relevance, but resolve it concurrently with autocomplete queries.
      // The GiST geography index makes nearest-post-office lookup bounded and fast.
      let visitorGeoDistrict = '';
      let visitorGeoState = '';
      let effectiveGeoState = geoState;
      const gpsContextPromise: Promise<{ district_name?: string | null; state_name?: string | null } | null> =
        countryCode === 'IN' && geoLatitude !== null && geoLongitude !== null
          ? db.query(
              `SELECT s.district AS district_name, s.state AS state_name
               FROM (
                 SELECT id
                 FROM public.marketplace_locations
                 WHERE country_code = 'IN'
                   AND location_type = 'post_office'
                   AND geom IS NOT NULL
                 ORDER BY geom <-> ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography
                 LIMIT 1
               ) nearest
               JOIN public.marketplace_location_search s ON s.location_id = nearest.id`,
              [geoLatitude, geoLongitude]
            ).then((result) => result.rows[0] || null).catch((error) => {
              console.warn('GPS district lookup skipped', error);
              return null;
            })
          : Promise.resolve(null);

      const normalized = q.toLocaleLowerCase('en-IN').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const commaParts = normalized.split(',').map((part) => part.trim()).filter(Boolean);
      // Accept both "area, town" and natural typing such as "area town".
      // When there is no comma, use the final word as parent-place context
      // and search the preceding words as the locality name.
      const words = normalized.split(/\s+/).filter(Boolean);
      // A trailing 5- or 6-digit PIN is postal context, not part of the
      // locality name or district. This supports searches like
      // "Ariyamangalam 62001" and keeps the locality match intact.
      const hasPostalContext = words.length >= 2 && /^\d{5,6}$/.test(words[words.length - 1]);
      // Preserve the complete multi-word locality name. Only split parent
      // context when the user explicitly separates it with a comma, or when
      // a PIN code is appended to the locality query.
      let nameQuery = commaParts.length > 1
        ? commaParts[0]
        : hasPostalContext ? words.slice(0, -1).join(' ')
        : normalized;
      let contextQuery = commaParts.length > 1
        ? commaParts.slice(1).join(' ')
        : '';
      const postalContext = hasPostalContext ? words[words.length - 1] : '';

      // Search India Post by office name as well as by PIN. The LGD village
      // directory does not contain every postal locality (including
      // Prasanthigram), so postal offices must be a first-class source for
      // partial locality searches rather than relying on fuzzy village names.
      // Start the postal-office name lookup alongside the other independent
      // directory queries below. Do not make every keystroke wait for this query
      // to finish before nationwide location matching can begin.
      const postalNamePromise: Promise<Array<Record<string, unknown>>> =
        countryCode === 'IN' && !hasPostalContext && nameQuery.length >= 4 && /[a-z0-9]/i.test(nameQuery)
          ? (() => {
              const target = nameQuery.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '');
              return db.query(
                `SELECT name AS office_name, CASE WHEN normalized_name ~ 'bo$' THEN 'BO' WHEN normalized_name ~ 'so$' THEN 'SO' WHEN normalized_name ~ 'ho$' THEN 'HO' WHEN normalized_name ~ 'mdg$' THEN 'MDG' ELSE NULL END AS office_type,
                        district AS district_name, state AS state_name,
                        postal_code AS pincode, NULL::text AS block_name
                 FROM public.marketplace_location_search
                 WHERE country_code = 'IN' AND location_type = 'post_office'
                   AND (
                     normalized_name = $1
                     OR normalized_name LIKE $1 || '%'
                     OR (
                       NOT $4
                       AND normalized_name % $1
                       AND similarity(normalized_name, $1) >= 0.42
                     )
                   )
                 ORDER BY CASE WHEN normalized_name = $1 THEN 0
                               WHEN normalized_name LIKE $1 || '%' THEN 1
                               WHEN normalized_name LIKE '%' || $1 || '%' THEN 2
                               ELSE 3 END,
                          GREATEST(similarity(normalized_name, $1),
                                   word_similarity($1, normalized_name)) DESC,
                          CASE WHEN $2 <> '' AND regexp_replace(lower(state), '[^a-z0-9]+', '', 'g') = regexp_replace(lower($2), '[^a-z0-9]+', '', 'g') THEN 0 ELSE 1 END,
                          CASE WHEN $3 <> '' AND lower(district) LIKE '%' || lower($3) || '%' THEN 0 ELSE 1 END,
                          name
                 LIMIT 100`,
                [target, effectiveGeoState, geoCity, nameQuery.includes(' ')]
              ).then((cachedOffices) => cachedOffices.rows.map((office: Record<string, unknown>) => {
                const hierarchy = currentIndianPostalHierarchy(
                  office.office_name, office.pincode, office.district_name
                );
                return {
                  value: office.office_name || '',
                  kind: office.office_type ? `Post Office · ${office.office_type}` : 'Post Office',
                  city: hierarchy.city,
                  town: hierarchy.town,
                  village: null,
                  district: hierarchy.district,
                  state: office.state_name || null,
                  region: office.state_name || null,
                  country: 'India',
                  country_code: 'IN',
                  postal_code: office.pincode || null,
                  context_rank: 0,
                };
              })).catch((postalNameError) => {
                console.warn('India Post office-name lookup skipped', postalNameError);
                return [];
              });
            })()
          : Promise.resolve([]);

      // Resolve locality + six-digit PIN from Neon, not a per-keystroke external API call.
      let postalContextRows: Array<Record<string, unknown>> = [];
      if (countryCode === 'IN' && postalContext.length === 6) {
        try {
          const targetName = nameQuery.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '');
          const cachedPostalContext = await db.query(
            `SELECT name AS office_name, CASE WHEN normalized_name ~ 'bo$' THEN 'BO' WHEN normalized_name ~ 'so$' THEN 'SO' WHEN normalized_name ~ 'ho$' THEN 'HO' WHEN normalized_name ~ 'mdg$' THEN 'MDG' ELSE NULL END AS office_type,
                    district AS district_name, state AS state_name,
                    postal_code AS pincode
             FROM public.marketplace_location_search
             WHERE country_code = 'IN' AND location_type = 'post_office'
               AND postal_code = $1
               AND ($2 = '' OR normalized_name = $2
                 OR normalized_name LIKE $2 || '%' OR normalized_name LIKE '%' || $2 || '%')
             ORDER BY CASE WHEN normalized_name = $2 THEN 0
                           WHEN normalized_name LIKE $2 || '%' THEN 1 ELSE 2 END, name
             LIMIT 30`,
            [postalContext, targetName]
          );
          postalContextRows = cachedPostalContext.rows.map((office: Record<string, unknown>) => {
            const hierarchy = currentIndianPostalHierarchy(office.office_name, office.pincode, office.district_name);
            return {
              value: office.office_name || '',
              kind: office.office_type ? `Post Office · ${office.office_type}` : 'Post Office',
              city: hierarchy.city, town: hierarchy.town, village: null,
              district: hierarchy.district, state: office.state_name || null,
              region: office.state_name || null, country: 'India', country_code: 'IN',
              postal_code: office.pincode || postalContext,
              context_rank: 0,
            };
          });
        } catch (postalContextError) {
          console.warn('Neon locality and PIN lookup skipped', postalContextError);
        }
      }

      // Keep unseparated multi-word text intact as a locality name. Parent
      // context is inferred only when the user explicitly enters a comma,
      // avoiding an additional database round-trip on every autocomplete key.
      // Common exonyms, historic names and regional nicknames. These map
      // search terms to canonical directory names without changing stored data.
      const aliases: Record<string, string> = {
        trichy: 'tiruchirappalli', tiruchy: 'tiruchirappalli', tiruchi: 'tiruchirappalli', tiruchirap: 'tiruchirappalli', tiruchirapalli: 'tiruchirappalli', tiruchirappally: 'tiruchirappalli',
        kovai: 'coimbatore', koyamuthur: 'coimbatore',
        nellai: 'tirunelveli', tanjore: 'thanjavur',
        tuticorin: 'thoothukudi', kayalpatnam: 'thoothukudi',
        pondicherry: 'puducherry', madras: 'chennai',
        bangalore: 'bengaluru', bombay: 'mumbai', calcutta: 'kolkata',
      };
      const canonicalQuery = aliases[nameQuery] || nameQuery;
      const compactQuery = canonicalQuery.replace(/[^a-z0-9]/g, '');
      // For Latin input, expand conservative romanisation variants. For
      // native-script input, search the same script directly (exact/prefix
      // first); never transliterate it into Latin or compare it with Latin names.
      const hasLatinSearchText = /[a-z0-9]/i.test(canonicalQuery);
      const fuzzySearchTerms = hasLatinSearchText
        ? Array.from(new Set([
            ...romanizedLocationVariants(canonicalQuery),
            ...romanizedLocationVariants(compactQuery),
          ])).slice(0, 16)
        : [canonicalQuery];
      const cityMatches = (countryCode === 'IN' ? INDIAN_CITIES : [])
        .filter((item) => item.value.toLocaleLowerCase('en-IN').includes(canonicalQuery)
          || item.value.toLocaleLowerCase('en-IN').startsWith(canonicalQuery))
        .slice(0, 8)
        .map((item) => ({
          value: item.value,
          kind: item.value === 'Tiruchirappalli' && ['trichy','tiruchy','tiruchi'].includes(normalized)
            ? 'City · Trichy' : 'City',
          city: item.value,
          district: null,
          region: item.region,
        }));
      const databaseQueriesStartedAt = performance.now();
      const [shopLocationResult, geographicResult, postalNameRows, gpsContext] = await Promise.all([
        db.query(
          `WITH location_values AS (
             SELECT city AS value, 'City / town' AS kind, city, district, region FROM marketplace_businesses WHERE business_type='shop' AND listing_status='published'
             UNION ALL
             SELECT locality, 'Local area / village', city, district, region FROM marketplace_businesses WHERE business_type='shop' AND listing_status='published'
             UNION ALL
             SELECT district, 'District', city, district, region FROM marketplace_businesses WHERE business_type='shop' AND listing_status='published'
             UNION ALL
             SELECT address_line, 'Street / address', city, district, region FROM marketplace_businesses WHERE business_type='shop' AND listing_status='published'
             UNION ALL
             SELECT postal_code, 'Postal code', city, district, region FROM marketplace_businesses WHERE business_type='shop' AND listing_status='published'
           )
           SELECT value, kind, city, district, region
           FROM (
             SELECT DISTINCT
               CASE WHEN lower($1) IN ('trichy','tiruchy','tiruchi')
                         AND lower(COALESCE(city,'')) LIKE '%tiruchirappalli%'
                    THEN 'Tiruchirappalli' ELSE value END AS value,
               CASE WHEN lower($1) IN ('trichy','tiruchy','tiruchi')
                         AND lower(COALESCE(city,'')) LIKE '%tiruchirappalli%'
                    THEN 'City / town · Trichy' ELSE kind END AS kind,
               city, district, region
             FROM location_values
             WHERE COALESCE(value,'') <> ''
               AND ((kind = 'Street / address' AND value ILIKE $1 || '%')
                 OR (kind <> 'Street / address' AND value ILIKE '%' || $1 || '%')
                 OR (lower($1) IN ('trichy','tiruchy','tiruchi')
                     AND lower(COALESCE(city,'')) LIKE '%tiruchirappalli%'))
           ) matches
           ORDER BY CASE WHEN value ILIKE $1 || '%' THEN 0 ELSE 1 END, value
           LIMIT 12`,
          [q]
        ),
        countryCode === 'IN'
          ? db.query(
              `WITH candidates AS (
                 SELECT location_id, name, location_type, normalized_name,
                        normalized_aliases, city, town, village, district,
                        subdistrict, block, hamlet, habitation, ward, locality,
                        neighbourhood, state, country, postal_code, latitude,
                        longitude, country_code,
                        CASE
                          WHEN normalized_name = ANY($1::text[]) THEN 0
                          WHEN normalized_name LIKE ANY($2::text[]) THEN 1
                          WHEN normalized_aliases && $1::text[] THEN 2
                          ELSE 3
                        END AS match_rank,
                        GREATEST(
                          (SELECT MAX(GREATEST(similarity(normalized_name, term),
                                               word_similarity(term, normalized_name)))
                           FROM unnest($1::text[]) AS term),
                          COALESCE((
                            SELECT MAX(GREATEST(similarity(alias, term),
                                                word_similarity(term, alias)))
                            FROM unnest(normalized_aliases) AS alias
                            CROSS JOIN unnest($1::text[]) AS term
                          ), 0)
                        ) AS match_score
                 FROM marketplace_location_search
                 WHERE country_code = 'IN'
                   AND location_type NOT IN ('road','street')
                   AND (
                     normalized_name = ANY($1::text[])
                     OR normalized_name LIKE ANY($2::text[])
                     OR normalized_aliases && $1::text[]
                     OR normalized_name % ANY($1::text[])
                   )
               )
               SELECT location_id, name AS value, country_code,
                      CASE location_type
                        WHEN 'state' THEN 'State'
                        WHEN 'district' THEN 'District'
                        WHEN 'city' THEN 'City'
                        WHEN 'town' THEN 'Town'
                        WHEN 'subdistrict' THEN 'Taluk / subdistrict'
                        WHEN 'block' THEN 'Block'
                        WHEN 'village' THEN 'Village'
                        WHEN 'hamlet' THEN 'Hamlet'
                        WHEN 'habitation' THEN 'Habitation'
                        WHEN 'ward' THEN 'Ward'
                        WHEN 'locality' THEN 'Locality'
                        WHEN 'neighbourhood' THEN 'Neighbourhood'
                        WHEN 'suburb' THEN 'Suburb'
                        WHEN 'post_office' THEN 'Post Office'
                        WHEN 'postal_code' THEN 'PIN code'
                        ELSE 'Place'
                      END AS kind,
                      city,
                      COALESCE(town,subdistrict,block) AS town,
                      village, district, subdistrict, block, hamlet, habitation,
                      ward, locality, neighbourhood, state, state AS region,
                      country, postal_code, latitude, longitude,
                      CASE WHEN $3 <> '' AND lower(concat_ws(' ',city,town,subdistrict,block,
                           village,district,state,country)) LIKE '%' || lower($3) || '%'
                           THEN 0 ELSE 1 END AS context_rank
               FROM candidates
               WHERE match_rank < 3 OR match_score >= 0.48
               ORDER BY context_rank, match_rank, match_score DESC,
                        CASE location_type
                          WHEN 'city' THEN 0 WHEN 'village' THEN 1
                          WHEN 'habitation' THEN 2 WHEN 'hamlet' THEN 3
                          WHEN 'locality' THEN 4 WHEN 'ward' THEN 5
                          WHEN 'neighbourhood' THEN 6 WHEN 'suburb' THEN 7
                          WHEN 'town' THEN 8 WHEN 'subdistrict' THEN 9
                          WHEN 'post_office' THEN 10 WHEN 'district' THEN 11 ELSE 12
                        END,
                        name
               LIMIT 5000`,
              [fuzzySearchTerms, fuzzySearchTerms.map((term) => `${term}%`), contextQuery]
            )
          : db.query(
          `WITH matched AS (
             SELECT location_id AS id, name, location_type, normalized_name,
                    normalized_aliases AS aliases, postal_code, latitude, longitude,
                    city, town, village, district, state, country,
                    country_code,
                    CASE WHEN country_code = $2 THEN 0 ELSE 1 END AS country_rank,
                    CASE WHEN normalized_name = $1 THEN 0
                         WHEN normalized_name LIKE $1 || '%' THEN 1
                         WHEN $1 = ANY(normalized_aliases) THEN 2
                         WHEN EXISTS (
                           SELECT 1 FROM unnest(normalized_aliases) a
                           WHERE a LIKE '%' || $1 || '%'
                         ) THEN 3
                         ELSE 4 END AS rank_order
             FROM marketplace_location_search
             WHERE country_code = $2
               AND location_type NOT IN ('road', 'street')
               AND NOT (
                 location_type = 'district'
                 AND EXISTS (
                   SELECT 1 FROM marketplace_location_search preferred_place
                   WHERE preferred_place.country_code = $2
                     AND preferred_place.normalized_name = marketplace_location_search.normalized_name
                     AND preferred_place.location_type IN ('city', 'town')
                 )
               )
               AND NOT (
                 location_type = 'city'
                 AND EXISTS (
                   SELECT 1 FROM marketplace_location_search preferred_town
                   WHERE preferred_town.country_code = $2
                     AND preferred_town.normalized_name = marketplace_location_search.normalized_name
                     AND preferred_town.location_type = 'town'
                     AND (preferred_town.district IS NOT NULL OR preferred_town.state IS NOT NULL)
                 )
               )
               AND (
                 normalized_name = $1
                 OR normalized_name LIKE $1 || '%'
                 OR normalized_aliases @> ARRAY[$1]::text[]

               )
               AND NOT EXISTS (
                 SELECT 1
                 FROM marketplace_location_search preferred
                 WHERE preferred.country_code = $2
                   AND preferred.normalized_name = marketplace_location_search.normalized_name
                   AND COALESCE(preferred.district, '') = COALESCE(marketplace_location_search.district, '')
                   AND COALESCE(preferred.state, '') = COALESCE(marketplace_location_search.state, '')
                   AND COALESCE(preferred.country, '') = COALESCE(marketplace_location_search.country, '')
                   AND preferred.location_id <> marketplace_location_search.location_id
                   AND (
                     (
                       (preferred.district IS NOT NULL OR preferred.state IS NOT NULL OR preferred.country IS NOT NULL)
                       AND (marketplace_location_search.district IS NULL AND marketplace_location_search.state IS NULL AND marketplace_location_search.country IS NULL)
                     )
                     OR CASE preferred.location_type
                          WHEN 'city' THEN 0 WHEN 'town' THEN 1 WHEN 'village' THEN 2
                          WHEN 'hamlet' THEN 3 WHEN 'locality' THEN 4 WHEN 'suburb' THEN 5 ELSE 9
                        END
                        <
                        CASE marketplace_location_search.location_type
                          WHEN 'city' THEN 0 WHEN 'town' THEN 1 WHEN 'village' THEN 2
                          WHEN 'hamlet' THEN 3 WHEN 'locality' THEN 4 WHEN 'suburb' THEN 5 ELSE 9
                        END
                   )
               )
             ORDER BY country_rank, rank_order,
                      similarity(normalized_name, $1) DESC,
                      name
             LIMIT 80
           )
           SELECT m.id AS location_id, m.name AS value, m.country_code,
                  CASE m.location_type
                    WHEN 'state' THEN 'State'
                    WHEN 'district' THEN 'District'
                    WHEN 'city' THEN 'City'
                    WHEN 'town' THEN 'Town'
                    WHEN 'village' THEN 'Village'
                    WHEN 'hamlet' THEN 'Hamlet'
                    WHEN 'locality' THEN 'Locality'
                    WHEN 'neighbourhood' THEN 'Neighbourhood'
                    WHEN 'suburb' THEN 'Suburb'
                    WHEN 'street' THEN 'Street'
                    WHEN 'road' THEN 'Road'
                    WHEN 'postal_code' THEN 'PIN code'
                    ELSE 'Place' END AS kind,
                  CASE WHEN lower(COALESCE(m.city, '')) = m.normalized_name THEN NULL ELSE m.city END AS city,
                  CASE WHEN lower(COALESCE(m.town, '')) = m.normalized_name THEN NULL ELSE m.town END AS town,
                  CASE WHEN lower(COALESCE(m.village, '')) = m.normalized_name THEN NULL ELSE m.village END AS village,
                  m.district, m.state,
                  m.state AS region, m.country, m.postal_code,
                  m.latitude, m.longitude,
                  CASE WHEN $3 <> '' AND NOT EXISTS (
                    SELECT 1 FROM regexp_split_to_table($3, '\\s+') AS context_token
                    WHERE context_token <> '' AND
                      lower(concat_ws(' ',m.city,m.town,m.village,m.district,m.state,m.country))
                      NOT LIKE '%' || lower(context_token) || '%'
                  ) THEN 0 ELSE 1 END AS context_rank
           FROM matched m
           ORDER BY m.country_rank, context_rank, m.rank_order,
                    CASE m.location_type
                      WHEN 'city' THEN 0 WHEN 'village' THEN 1 WHEN 'hamlet' THEN 2
                      WHEN 'locality' THEN 3 WHEN 'neighbourhood' THEN 4 WHEN 'suburb' THEN 5
                      WHEN 'town' THEN 6 WHEN 'street' THEN 7 WHEN 'road' THEN 8 ELSE 9 END,
                    m.city NULLS LAST, m.district NULLS LAST, m.name, m.id
           LIMIT 20`,

          [canonicalQuery, countryCode, contextQuery]
        ),
        postalNamePromise,
        gpsContextPromise,
      ]);
      visitorGeoDistrict = String(gpsContext?.district_name || '');
      visitorGeoState = String(gpsContext?.state_name || '');
      effectiveGeoState = visitorGeoState || geoState;
      const databaseQueriesDuration = performance.now() - databaseQueriesStartedAt;
      // Run bounded typo-tolerant matching for every location query once it
      // is long enough to be meaningful. This runs alongside prefix matching,
      // because a partial prefix may return unrelated places and otherwise
      // prevent the intended typo-tolerant result from ever being considered.
      // pg_trgm similarity handles misspellings; word_similarity also handles
      // a correctly typed beginning of a longer place name.
      const fuzzyGeographyRows = countryCode !== 'IN' && canonicalQuery.length >= 5
        ? (await db.query(
            `WITH candidates AS (
               SELECT location_id, name, location_type, normalized_name,
                      normalized_aliases, city, town, village, district, state,
                      country, postal_code, latitude, longitude,
                      GREATEST(
                        (SELECT MAX(GREATEST(
                           similarity(normalized_name, term),
                           word_similarity(term, normalized_name)
                         )) FROM unnest($3::text[]) AS term),
                        COALESCE((
                          SELECT MAX(GREATEST(
                            similarity(alias, term),
                            word_similarity(term, alias)
                          ))
                          FROM unnest(normalized_aliases) AS alias
                          CROSS JOIN unnest($3::text[]) AS term
                        ), 0)
                      ) AS match_score
               FROM marketplace_location_search
               WHERE country_code = $2
                 AND location_type NOT IN ('road', 'street')
                 AND (
                   normalized_name % ANY($3::text[])
                   OR EXISTS (
                     SELECT 1 FROM unnest($3::text[]) AS term
                     WHERE term <% normalized_name
                   )
                   OR EXISTS (
                     SELECT 1
                     FROM unnest(normalized_aliases) AS alias
                     WHERE alias % ANY($3::text[])
                        OR EXISTS (
                          SELECT 1 FROM unnest($3::text[]) AS term
                          WHERE term <% alias
                        )
                   )
                 )
             ),
             ranked AS (
               SELECT *,
                      ROW_NUMBER() OVER (
                        PARTITION BY normalized_name, COALESCE(district, ''), COALESCE(state, ''), COALESCE(country, '')
                        ORDER BY
                          (district IS NOT NULL OR state IS NOT NULL OR country IS NOT NULL) DESC,
                          match_score DESC,
                          CASE location_type
                            WHEN 'city' THEN 0 WHEN 'town' THEN 1 WHEN 'village' THEN 2
                            WHEN 'hamlet' THEN 3 WHEN 'locality' THEN 4 WHEN 'suburb' THEN 5 ELSE 9
                          END
                      ) AS duplicate_rank
               FROM candidates
               WHERE match_score >= 0.50
             )
             SELECT location_id AS location_id, name AS value, country_code,
                    CASE location_type
                      WHEN 'state' THEN 'State'
                      WHEN 'district' THEN 'District'
                      WHEN 'city' THEN 'City'
                      WHEN 'town' THEN 'Town'
                      WHEN 'village' THEN 'Village'
                      WHEN 'hamlet' THEN 'Hamlet'
                      WHEN 'locality' THEN 'Locality'
                      WHEN 'neighbourhood' THEN 'Neighbourhood'
                      WHEN 'suburb' THEN 'Suburb'
                      ELSE 'Place' END AS kind,
                    city, town, village, district, state, state AS region,
                    country, postal_code, latitude, longitude, 1 AS context_rank
             FROM ranked
             WHERE duplicate_rank = 1
             ORDER BY match_score DESC, name
             LIMIT 20`,
            [canonicalQuery, countryCode, fuzzySearchTerms]
          )).rows
        : [];
      // Keep exact matches first, then introduce fuzzy matches before the
      // potentially noisy tail of prefix results. Existing location identity
      // de-duplication below still preserves same-name places in different areas.
      const exactGeographyRows = geographicResult.rows.filter((place) =>
        String(place.value).toLocaleLowerCase('en-IN') === canonicalQuery
      );
      const fuzzyKeys = new Set(fuzzyGeographyRows.map((place) =>
        [place.value, place.state || place.region, place.district, place.country_code]
          .map((part) => String(part || '').trim().toLocaleLowerCase('en-IN')).join('|')
      ));
      const geographyRows = [
        ...exactGeographyRows,
        ...fuzzyGeographyRows,
        ...geographicResult.rows.filter((place) =>
          !exactGeographyRows.includes(place)
          && !fuzzyKeys.has([place.value, place.state || place.region, place.district, place.country_code]
            .map((part) => String(part || '').trim().toLocaleLowerCase('en-IN')).join('|'))
        ),
      ];
      // Promote a matching Indian directory city using the richer geographic
      // row when available, so a long list of similarly named towns cannot hide it.
      const promotedCities = cityMatches.map((item) => {
        const matchingPlace = geographyRows.find((place) =>
          String(place.value).toLocaleLowerCase('en-IN') === item.value.toLocaleLowerCase('en-IN')
        );
        // The built-in directory is the canonical city classification. A
        // same-name geographic Town row may provide the verified hierarchy,
        // but must not downgrade the city suggestion back to "Town".
        return matchingPlace ? { ...matchingPlace, kind: item.kind } : item;
      });
      const promotedGeographyRows = new Set(
        promotedCities.filter((item) => geographyRows.includes(item))
      );
      const orderedGeography = [
        ...postalNameRows,
        ...postalContextRows,
        ...promotedCities,
        ...geographyRows.filter((item) => !promotedGeographyRows.has(item)),
      ];
      const result = { rows: [...orderedGeography, ...shopLocationResult.rows] };
      const merged = new Map<string, (typeof cityMatches)[number] | (typeof result.rows)[number]>();
      // Preserve distinct places that share a name. A locality's full ancestry
      // is part of its identity; name + type alone incorrectly collapsed every
      // "Sai Nagar" into a single suggestion.
      const locationKey = (item: Record<string, unknown>) => [
        item.value,
        String(item.kind || '').toLocaleLowerCase('en-IN').includes('post office') ? 'post office' : item.kind,
        item.state || item.state_name || item.region,
        item.district || item.district_name,
        item.city || item.city_name,
        item.town || item.town_name || item.subdistrict || item.subdistrict_name || item.block || item.block_name,
        item.village || item.village_name || item.parent_village_name,
        item.postal_code,
        item.country_code || countryCode,
      ].map((part) => String(part || '').trim().toLocaleLowerCase('en-IN')).join('|');
      for (const item of orderedGeography) {
        const key = locationKey(item as Record<string, unknown>);
        const existing = merged.get(key);
        if (!existing) {
          merged.set(key, item);
        } else {
          const existingKind = String((existing as Record<string, unknown>).kind || '');
          const incomingKind = String((item as Record<string, unknown>).kind || '');
          merged.set(key, {
            ...existing,
            ...item,
            // Retain the richer post-office label while merging coordinates
            // and location_id from the indexed geographic record.
            kind: existingKind.includes('Post Office') ? existingKind : incomingKind || existingKind,
          });
        }
      }
      for (const item of shopLocationResult.rows) {
        const key = locationKey(item as Record<string, unknown>);
        if (!merged.has(key)) merged.set(key, item);
      }
      // Rank the combined India-wide result set by locality-name relevance.
      // This prevents a fuzzy Tamil Nadu hit from appearing above a much
      // closer national LGD match, and prefers a village whose own subdistrict
      // has the same name when several states contain the same village name.
      const candidates = Array.from(merged.values());
      const normalize = (value: unknown) => String(value || '')
        .toLocaleLowerCase('en-IN')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
      const target = normalize(canonicalQuery);
      const compactTarget = target.replace(/[^\p{L}\p{N}]+/gu, '');
      const matchScore = (item: Record<string, unknown>): [number, number, number] => {
        const value = normalize(item.value);
        const isPostalOffice = String(item.kind || '').toLocaleLowerCase('en-IN').includes('post office');
        const postalStem = isPostalOffice ? value.replace(/\s+(b o|s o|h o|m d g)$/, '') : value;
        // Prefix strength is compared before geography. The next character
        // is a final alphabetical tie-break, not a stronger text match.
        const nextCharacterRank = (candidate: string, prefix: string) =>
          candidate.startsWith(prefix) && candidate.length > prefix.length
            ? candidate.codePointAt(prefix.length) ?? 0
            : 0;
        // Prefer an exact canonical locality over a suffix-stripped post-office match.
        if (isPostalOffice && postalStem === target) return [0, 0.15, 0];
        if (value === target) return [0, 0, 0];
        if (isPostalOffice && postalStem.startsWith(target)) {
          return [1, 0, nextCharacterRank(postalStem, target)];
        }
        if (value.startsWith(target)) {
          return [1, 0, nextCharacterRank(value, target)];
        }
        const compactValue = value.replace(/[^\p{L}\p{N}]+/gu, '');
        if (compactTarget.length >= 5 && compactValue.startsWith(compactTarget)) {
          return [1, 0, nextCharacterRank(compactValue, compactTarget)];
        }
        const previous = Array.from({ length: value.length + 1 }, (_, i) => i);
        for (let i = 1; i <= target.length; i++) {
          let diagonal = previous[0];
          previous[0] = i;
          for (let j = 1; j <= value.length; j++) {
            const above = previous[j];
            previous[j] = Math.min(
              previous[j] + 1,
              previous[j - 1] + 1,
              diagonal + (target[i - 1] === value[j - 1] ? 0 : 1)
            );
            diagonal = above;
          }
        }
        const distance = previous[value.length];
        const ratio = distance / Math.max(target.length, value.length, 1);
        return [ratio <= 0.35 ? 3 : 4, ratio, 0];
      };
      const compareMatch = (left: Record<string, unknown>, right: Record<string, unknown>) => {
        const l = matchScore(left);
        const r = matchScore(right);
        return l[0] - r[0] || l[1] - r[1];
      };
      // Select one strongest name match first. GPS is retained as a tie-breaker
      // for equally strong matches; it must not scramble the alphabetical list.
      const distanceKm = (item: Record<string, unknown>) => {
        if (geoLatitude === null || geoLongitude === null) return Number.POSITIVE_INFINITY;
        const latitude = Number(item.latitude);
        const longitude = Number(item.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return Number.POSITIVE_INFINITY;
        const radians = (degrees: number) => degrees * Math.PI / 180;
        const dLat = radians(latitude - geoLatitude);
        const dLon = radians(longitude - geoLongitude);
        const aValue = Math.sin(dLat / 2) ** 2
          + Math.cos(radians(geoLatitude)) * Math.cos(radians(latitude)) * Math.sin(dLon / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(aValue), Math.sqrt(1 - aValue));
      };
      const bestFirst = [...candidates].sort((a, b) => {
        const leftItem = a as Record<string, unknown>;
        const rightItem = b as Record<string, unknown>;
        const matchOrder = compareMatch(leftItem, rightItem);
        if (matchOrder !== 0) return matchOrder;
        // For equally strong text matches, geographic relevance is the
        // tie-breaker before entity type. This lets the GPS district's
        // Thuvakkudi beat a same-prefix post office elsewhere in India.
        const districtOrder = (item: Record<string, unknown>) =>
          visitorGeoDistrict && normalize(item.district || item.district_name) === normalize(visitorGeoDistrict) ? 0 : 1;
        const stateOrder = (item: Record<string, unknown>) =>
          effectiveGeoState && normalize(item.state || item.state_name || item.region).replace(/\s+/g, '') === normalize(effectiveGeoState).replace(/\s+/g, '') ? 0 : 1;
        const entityPriority = (item: Record<string, unknown>) => {
          const kind = String(item.kind || '').toLocaleLowerCase('en-IN');
          if (kind.includes('city')) return 0;
          if (kind.includes('post office')) return 1;
          return 2;
        };
        const canonicalCityPriority = (item: Record<string, unknown>) =>
          String(item.kind || '').toLocaleLowerCase('en-IN').includes('city') ? 0 : 1;
        const nextCharacterOrder = matchScore(leftItem)[2] - matchScore(rightItem)[2];
        return districtOrder(leftItem) - districtOrder(rightItem)
          || stateOrder(leftItem) - stateOrder(rightItem)
          || canonicalCityPriority(leftItem) - canonicalCityPriority(rightItem)
          || nextCharacterOrder
          || entityPriority(leftItem) - entityPriority(rightItem)
          || distanceKm(leftItem) - distanceKm(rightItem);
      });
      const strongestMatch = bestFirst[0];
      const remaining = candidates.filter((item) => item !== strongestMatch);
      const rawState = (item: Record<string, unknown>) =>
        String(item.state || item.state_name || item.region || '').trim();
      const rawDistrict = (item: Record<string, unknown>) =>
        String(item.district || item.district_name || '').trim();
      const rawPlace = (item: Record<string, unknown>) =>
        String(item.value || '').trim();
      const key = (value: string) => normalize(value);
      const alpha = (a: string, b: string) =>
        a.localeCompare(b, 'en-IN', { sensitivity: 'base', numeric: true });
      const gpsStateKey = key(visitorGeoState || effectiveGeoState);
      const gpsDistrictKey = key(visitorGeoDistrict);
      const sameGpsDistrict = (item: Record<string, unknown>) =>
        Boolean(gpsDistrictKey)
        && key(rawDistrict(item)) === gpsDistrictKey
        && (!gpsStateKey || !rawState(item) || key(rawState(item)) === gpsStateKey);
      const sameGpsState = (item: Record<string, unknown>) =>
        Boolean(gpsStateKey) && key(rawState(item)) === gpsStateKey;
      const compareWithinDistrict = (a: Record<string, unknown>, b: Record<string, unknown>) =>
        alpha(rawPlace(a), rawPlace(b))
        || alpha(String(a.kind || ''), String(b.kind || ''));

      // Build explicit geographic groups instead of relying on a single
      // multi-field comparator: GPS district, rest of GPS state, then each
      // other state/UT alphabetically. Within every state, district and place
      // names are alphabetical. GPS is a preference only, never a filter.
      const gpsDistrictRows = remaining
        .filter((item) => sameGpsDistrict(item as Record<string, unknown>))
        .sort((a, b) => compareWithinDistrict(a as Record<string, unknown>, b as Record<string, unknown>));
      const gpsStateRows = remaining
        .filter((item) => !sameGpsDistrict(item as Record<string, unknown>) && sameGpsState(item as Record<string, unknown>))
        .sort((a, b) => alpha(rawDistrict(a as Record<string, unknown>), rawDistrict(b as Record<string, unknown>))
          || compareWithinDistrict(a as Record<string, unknown>, b as Record<string, unknown>));
      const otherRows = remaining.filter((item) =>
        !sameGpsDistrict(item as Record<string, unknown>) && !sameGpsState(item as Record<string, unknown>)
      );
      const stateBuckets = new Map<string, typeof remaining>();
      const unassignedRows: typeof remaining = [];
      for (const item of otherRows) {
        const state = rawState(item as Record<string, unknown>);
        if (!state) {
          unassignedRows.push(item);
          continue;
        }
        const bucket = stateBuckets.get(state) || [];
        bucket.push(item);
        stateBuckets.set(state, bucket);
      }
      const otherStateRows = Array.from(stateBuckets.entries())
        .sort(([left], [right]) => alpha(left, right))
        .flatMap(([, rows]) => rows.sort((a, b) =>
          alpha(rawDistrict(a as Record<string, unknown>), rawDistrict(b as Record<string, unknown>))
          || compareWithinDistrict(a as Record<string, unknown>, b as Record<string, unknown>)
        ));
      unassignedRows.sort((a, b) =>
        alpha(rawDistrict(a as Record<string, unknown>), rawDistrict(b as Record<string, unknown>))
        || compareWithinDistrict(a as Record<string, unknown>, b as Record<string, unknown>)
      );
      const rankedSuggestions = [
        ...(strongestMatch ? [strongestMatch] : []),
        ...gpsDistrictRows,
        ...gpsStateRows,
        ...otherStateRows,
        ...unassignedRows,
      ];
      const response = NextResponse.json({
        suggestions: rankedSuggestions.slice(resultOffset, resultOffset + resultPageSize),
        has_more: rankedSuggestions.length > resultOffset + resultPageSize,
        next_offset: rankedSuggestions.length > resultOffset + resultPageSize ? resultOffset + resultPageSize : null,
      });
      response.headers.set(
        'Server-Timing',
        `db;dur=${databaseQueriesDuration.toFixed(1)}, total;dur=${(performance.now() - requestStartedAt).toFixed(1)}`
      );
      return response;
    }
    return NextResponse.json({ error: 'Unknown suggestion type.' }, { status: 400 });
  } catch (error) {
    console.error('Shop discovery suggestions failed', error);
    return NextResponse.json({ error: 'Suggestions are temporarily unavailable.', suggestions: [] }, { status: 503 });
  }
}