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
      // Browser GPS is more precise than Vercel's IP-derived region. Resolve it
      // before starting state-filtered directory queries so a mobile carrier's
      // inaccurate IP region cannot exclude the visitor's actual state.
      let visitorGeoDistrict = '';
      let visitorGeoState = '';
      if (countryCode === 'IN' && geoLatitude !== null && geoLongitude !== null) {
        try {
          const nearestOffice = await db.query(
            `SELECT district AS district_name, state AS state_name
             FROM public.marketplace_location_search
             WHERE country_code = 'IN' AND location_type = 'post_office'
               AND latitude IS NOT NULL AND longitude IS NOT NULL
               AND latitude <> 0 AND longitude <> 0
               AND latitude BETWEEN $1 - 0.75 AND $1 + 0.75
               AND longitude BETWEEN $2 - 0.75 AND $2 + 0.75
             ORDER BY POWER(latitude - $1, 2)
                    + POWER((longitude - $2) * COS(RADIANS($1)), 2)
             LIMIT 1`,
            [geoLatitude, geoLongitude]
          );
          visitorGeoDistrict = String(nearestOffice.rows[0]?.district_name || '');
          visitorGeoState = String(nearestOffice.rows[0]?.state_name || '');
        } catch (geoLookupError) {
          console.warn('GPS district lookup skipped', geoLookupError);
        }
      }
      // Prefer GPS-resolved state for every directory query; use IP region only
      // when precise browser coordinates are unavailable or cannot be resolved.
      const effectiveGeoState = visitorGeoState || geoState;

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
                   AND (normalized_name = $1 OR normalized_name LIKE $1 || '%'
                     OR normalized_name LIKE '%' || $1 || '%' OR normalized_name % $1)
                 ORDER BY CASE WHEN normalized_name = $1 THEN 0
                               WHEN normalized_name LIKE $1 || '%' THEN 1
                               WHEN normalized_name LIKE '%' || $1 || '%' THEN 2
                               ELSE 3 END,
                          GREATEST(similarity(normalized_name, $1),
                                   word_similarity($1, normalized_name)) DESC,
                          CASE WHEN $2 <> '' AND regexp_replace(lower(state), '[^a-z0-9]+', '', 'g') = regexp_replace(lower($2), '[^a-z0-9]+', '', 'g') THEN 0 ELSE 1 END,
                          CASE WHEN $3 <> '' AND lower(district) LIKE '%' || lower($3) || '%' THEN 0 ELSE 1 END,
                          name
                 LIMIT 30`,
                [target, effectiveGeoState, geoCity]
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
        trichy: 'tiruchirappalli', tiruchy: 'tiruchirappalli', tiruchi: 'tiruchirappalli', tiruchirapalli: 'tiruchirappalli', tiruchirappally: 'tiruchirappalli',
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
      const [shopLocationResult, geographicResult, tamilNaduTestResult, indiaLgdResult, indiaHabitationResult, postalNameRows] = await Promise.all([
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
               LIMIT 80`,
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
        countryCode === 'IN'
          ? db.query(
              `WITH place_candidates AS (
                 SELECT village_name AS value, village_name_normalized AS normalized,
                        district_name AS district, subdistrict_name AS town,
                        village_name AS village, 'Village'::text AS kind,
                        NULL::text AS postal_code, NULL::text AS post_office_name,
                        ARRAY[]::text[] AS aliases
                 FROM location_test.tamilnadu_official_villages
                 WHERE village_name_normalized LIKE ANY($3::text[])
                    OR village_name_normalized % ANY($1::text[])
                 UNION
                 SELECT DISTINCT subdistrict_name AS value,
                        lower(regexp_replace(subdistrict_name, '[^a-zA-Z0-9]+', ' ', 'g')) AS normalized,
                        district_name AS district, subdistrict_name AS town,
                        NULL::text AS village, 'Taluk / subdistrict'::text AS kind,
                        NULL::text AS postal_code, NULL::text AS post_office_name,
                        ARRAY[]::text[] AS aliases
                 FROM location_test.tamilnadu_official_villages
                 WHERE lower(regexp_replace(subdistrict_name, '[^a-zA-Z0-9]+', ' ', 'g')) LIKE ANY($3::text[])
                    OR lower(regexp_replace(subdistrict_name, '[^a-zA-Z0-9]+', ' ', 'g')) % ANY($1::text[])
                 UNION ALL
                 SELECT locality_name AS value, normalized_name AS normalized,
                        district_name AS district, NULL::text AS town,
                        NULL::text AS village, locality_type AS kind,
                        pincode AS postal_code, post_office_name,
                        aliases
                 FROM location_test.tamilnadu_postal_localities
                 WHERE state_name = 'Tamil Nadu'
               ),
               scored AS (
                 SELECT p.*,
                        CASE
                          WHEN p.normalized = ANY($1::text[])
                            OR EXISTS (SELECT 1 FROM unnest(p.aliases) a WHERE a = ANY($1::text[])) THEN 0
                          WHEN EXISTS (
                            SELECT 1 FROM unnest($1::text[]) t
                            WHERE p.normalized LIKE t || '%'
                               OR EXISTS (SELECT 1 FROM unnest(p.aliases) a WHERE a LIKE t || '%')
                          ) THEN 1
                          ELSE 2
                        END AS match_rank,
                        GREATEST(
                          (SELECT MAX(GREATEST(similarity(p.normalized, term), word_similarity(term, p.normalized)))
                           FROM unnest($1::text[]) AS term),
                          COALESCE((
                            SELECT MAX(GREATEST(similarity(alias, term), word_similarity(term, alias)))
                            FROM unnest(p.aliases) AS alias
                            CROSS JOIN unnest($1::text[]) AS term
                          ), 0)
                        ) AS match_score,
                        CASE
                          WHEN $2 = '' THEN 0
                          WHEN lower(COALESCE(p.district,'')) LIKE '%' || lower($2) || '%'
                            OR lower(COALESCE(p.town,'')) LIKE '%' || lower($2) || '%' THEN 0
                          ELSE 1
                        END AS context_rank
                 FROM place_candidates p
                 WHERE (
                   (
                     EXISTS (
                       SELECT 1 FROM unnest($1::text[]) AS term
                       WHERE p.normalized = term
                          OR p.normalized LIKE term || '%'
                          OR similarity(p.normalized, term) >= 0.48
                          OR word_similarity(term, p.normalized) >= CASE WHEN array_length(regexp_split_to_array($1[1], '\\s+'), 1) > 1 THEN 0.72 ELSE 0.66 END
                          OR EXISTS (
                            SELECT 1 FROM unnest(p.aliases) AS alias
                            WHERE alias = term
                               OR alias LIKE term || '%'
                               OR alias ILIKE '%' || term || '%'
                               OR similarity(alias, term) >= 0.48
                               OR word_similarity(term, alias) >= 0.66
                          )
                     )

                   )
                   OR (
                     $2 = ''
                     AND p.kind IN ('Village', 'Post Office', 'Postal locality')
                     AND EXISTS (
                       SELECT 1 FROM unnest($1::text[]) AS district_term
                       WHERE lower(COALESCE(p.district, '')) LIKE '%' || lower(district_term) || '%'
                     )
                   )
                 )
               )
               SELECT value, kind, NULL::text AS city, town, village, district,
                      'Tamil Nadu'::text AS state, 'India'::text AS country,
                      'IN'::text AS country_code, NULL::text AS region,
                      postal_code, post_office_name, context_rank
               FROM scored
               WHERE match_rank < 2 OR match_score >= CASE WHEN array_length(regexp_split_to_array($1[1], '\\s+'), 1) > 1 THEN 0.72 ELSE 0.66 END
               ORDER BY context_rank, match_rank, match_score DESC, value
               LIMIT 20`,
              [fuzzySearchTerms, postalContext || contextQuery, fuzzySearchTerms.map((term) => `${term}%`)]
            )
          : Promise.resolve({ rows: [] }),
        // Unified India location directory is the primary LGD source for all
        // covered States/UTs, including Tamil Nadu. India Post remains a separate
        // postal source, while the legacy Tamil Nadu result set below is retained
        // temporarily as a compatibility supplement for unresolved reconciliation
        // exceptions and older locality records.
        countryCode === 'IN'
          ? db.query(
              `WITH village_candidate_rows AS (
                 -- Split exact, prefix, similarity and word-similarity matching
                 -- into independent indexable branches. The previous OR/EXISTS
                 -- predicate forced a sequential scan of all 677k India rows.
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND village_name_normalized = ANY($1::text[])
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND village_name_normalized LIKE ANY($3::text[])
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND village_name_normalized % ANY($1::text[])
                   AND EXISTS (SELECT 1 FROM unnest($1::text[]) term
                               WHERE similarity(village_name_normalized, term) >= 0.48)
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND village_name_normalized %> ANY($1::text[])
                   AND EXISTS (SELECT 1 FROM unnest($1::text[]) term
                               WHERE word_similarity(term, village_name_normalized) >= 0.66)
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND search_name_local_normalized IS NOT NULL
                   AND search_name_local_normalized = ANY($1::text[])
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND search_name_local_normalized IS NOT NULL
                   AND search_name_local_normalized LIKE ANY($3::text[])
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND search_name_local_normalized IS NOT NULL
                   AND search_name_local_normalized % ANY($1::text[])
                   AND EXISTS (SELECT 1 FROM unnest($1::text[]) term
                               WHERE similarity(search_name_local_normalized, term) >= 0.48)
                 UNION
                 SELECT ctid FROM location_test.india_location_directory
                 WHERE country_code = 'IN' AND search_name_local_normalized IS NOT NULL
                   AND search_name_local_normalized %> ANY($1::text[])
                   AND EXISTS (SELECT 1 FROM unnest($1::text[]) term
                               WHERE word_similarity(term, search_name_local_normalized) >= 0.66)
               ),
               village_matches AS (
                 SELECT
                   CASE
                     WHEN v.search_name_local_normalized = ANY($1::text[])
                       OR v.village_name_normalized = ANY($1::text[])
                     THEN COALESCE(NULLIF(v.village_name_local,''), v.village_name)
                     ELSE v.village_name
                   END AS value,
                   'Village'::text AS kind,
                   NULL::text AS city,
                   v.subdistrict_name AS town,
                   v.village_name AS village,
                   v.district_name AS district,
                   v.state_name AS state,
                   v.state_name AS region,
                   'India'::text AS country,
                   v.country_code,
                   NULL::text AS postal_code,
                   CASE
                     WHEN v.village_name_normalized = ANY($1::text[])
                       OR v.search_name_local_normalized = ANY($1::text[]) THEN 0
                     WHEN v.village_name_normalized LIKE ANY($3::text[])
                       OR v.search_name_local_normalized LIKE ANY($3::text[]) THEN 1
                     ELSE 2
                   END AS match_rank,
                   CASE WHEN $4 <> '' AND lower(v.state_name) = lower($4) THEN 0 ELSE 1 END AS geo_rank,
                   CASE WHEN $2 = '' THEN 0
                        WHEN lower(concat_ws(' ', v.subdistrict_name, v.district_name, v.state_name)) LIKE '%' || lower($2) || '%' THEN 0
                        ELSE 1 END AS context_rank
                 FROM location_test.india_location_directory v
                 JOIN village_candidate_rows c ON v.ctid = c.ctid
                 WHERE v.country_code = 'IN'
               ),
               subdistrict_matches AS (
                 SELECT DISTINCT
                   v.subdistrict_name AS value,
                   'Taluk / subdistrict'::text AS kind,
                   NULL::text AS city,
                   v.subdistrict_name AS town,
                   NULL::text AS village,
                   v.district_name AS district,
                   v.state_name AS state,
                   v.state_name AS region,
                   'India'::text AS country,
                   v.country_code,
                   NULL::text AS postal_code,
                   CASE WHEN lower(regexp_replace(v.subdistrict_name,'[^a-zA-Z0-9]+',' ','g')) = ANY($1::text[]) THEN 0
                        WHEN lower(regexp_replace(v.subdistrict_name,'[^a-zA-Z0-9]+',' ','g')) LIKE ANY($3::text[]) THEN 1
                        ELSE 2 END AS match_rank,
                   CASE WHEN $4 <> '' AND lower(v.state_name) = lower($4) THEN 0 ELSE 1 END AS geo_rank,
                   CASE WHEN $2 = '' OR lower(concat_ws(' ',v.subdistrict_name,v.district_name,v.state_name)) LIKE '%' || lower($2) || '%' THEN 0 ELSE 1 END AS context_rank
                 FROM location_test.india_location_directory v
                 WHERE v.country_code = 'IN'
                   AND (lower(regexp_replace(v.subdistrict_name,'[^a-zA-Z0-9]+',' ','g')) = ANY($1::text[])
                     OR lower(regexp_replace(v.subdistrict_name,'[^a-zA-Z0-9]+',' ','g')) LIKE ANY($3::text[]))
               ),
               district_matches AS (
                 SELECT DISTINCT
                   v.district_name AS value,
                   'District'::text AS kind,
                   NULL::text AS city,
                   NULL::text AS town,
                   NULL::text AS village,
                   v.district_name AS district,
                   v.state_name AS state,
                   v.state_name AS region,
                   'India'::text AS country,
                   v.country_code,
                   NULL::text AS postal_code,
                   CASE WHEN lower(regexp_replace(v.district_name,'[^a-zA-Z0-9]+',' ','g')) = ANY($1::text[]) THEN 0
                        WHEN lower(regexp_replace(v.district_name,'[^a-zA-Z0-9]+',' ','g')) LIKE ANY($3::text[]) THEN 1
                        ELSE 2 END AS match_rank,
                   CASE WHEN $4 <> '' AND lower(v.state_name) = lower($4) THEN 0 ELSE 1 END AS geo_rank,
                   CASE WHEN $2 = '' OR lower(concat_ws(' ',v.district_name,v.state_name)) LIKE '%' || lower($2) || '%' THEN 0 ELSE 1 END AS context_rank
                 FROM location_test.india_location_directory v
                 WHERE v.country_code = 'IN'
                   AND (lower(regexp_replace(v.district_name,'[^a-zA-Z0-9]+',' ','g')) = ANY($1::text[])
                     OR lower(regexp_replace(v.district_name,'[^a-zA-Z0-9]+',' ','g')) LIKE ANY($3::text[]))
               )
               SELECT value, kind, city, town, village, district, state, region,
                      country, country_code, postal_code, geo_rank, context_rank
               FROM (
                 SELECT * FROM village_matches
                 UNION ALL SELECT * FROM subdistrict_matches
                 UNION ALL SELECT * FROM district_matches
               ) matches
               WHERE match_rank < 2
                  OR EXISTS (
                    SELECT 1 FROM unnest($1::text[]) term
                    WHERE similarity(lower(value), term) >= 0.55
                       OR word_similarity(term, lower(value)) >= 0.70
                  )
               ORDER BY geo_rank, context_rank, match_rank, value, district NULLS LAST
               LIMIT 120`,
              [fuzzySearchTerms, contextQuery, fuzzySearchTerms.map((term) => `${term}%`), effectiveGeoState]
            )
          : Promise.resolve({ rows: [] }),
        countryCode === 'IN'
          ? db.query(
              `SELECT habitation_name AS value,
                      'Habitation'::text AS kind,
                      NULL::text AS city,
                      subdistrict_name AS town,
                      parent_village_name AS village,
                      district_name AS district,
                      state_name AS state,
                      state_name AS region,
                      'India'::text AS country,
                      'IN'::text AS country_code,
                      pincode AS postal_code,
                      0 AS context_rank
               FROM location_test.india_habitations
               WHERE habitation_name_normalized = ANY($1::text[])
                  OR habitation_name_normalized LIKE ANY($2::text[])
                  OR habitation_name_normalized % ANY($1::text[])
                  OR search_aliases && $1::text[]
               ORDER BY CASE
                          WHEN habitation_name_normalized = ANY($1::text[]) THEN 0
                          WHEN habitation_name_normalized LIKE ANY($2::text[]) THEN 1
                          ELSE 2
                        END,
                        CASE WHEN $3 <> '' AND regexp_replace(lower(state_name), '[^a-z0-9]+', '', 'g') = regexp_replace(lower($3), '[^a-z0-9]+', '', 'g') THEN 0 ELSE 1 END,
                        CASE WHEN $4 <> '' AND lower(district_name) = lower($4) THEN 0 ELSE 1 END,
                        habitation_name
               LIMIT 30`,
              [fuzzySearchTerms, fuzzySearchTerms.map((term) => `${term}%`), effectiveGeoState, visitorGeoDistrict]
            )
          : Promise.resolve({ rows: [] }),
        postalNamePromise,
      ]);
      const databaseQueriesDuration = performance.now() - databaseQueriesStartedAt;
      // TN test data and national LGD data are fetched separately in parallel.
      const tamilNaduTestRows = tamilNaduTestResult.rows;
      const indiaLgdRows = indiaLgdResult.rows;
      const indiaHabitationRows = indiaHabitationResult.rows;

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
        ...indiaHabitationRows,
        ...promotedCities,
        ...geographyRows.filter((item) => !promotedGeographyRows.has(item)),
        ...tamilNaduTestRows,
        ...indiaLgdRows,
      ];
      const result = { rows: [...orderedGeography, ...shopLocationResult.rows] };
      const merged = new Map<string, (typeof cityMatches)[number] | (typeof result.rows)[number]>();
      // Preserve distinct places that share a name. A locality's full ancestry
      // is part of its identity; name + type alone incorrectly collapsed every
      // "Sai Nagar" into a single suggestion.
      const locationKey = (item: Record<string, unknown>) => [
        item.value,
        item.kind,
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
        if (!merged.has(key)) merged.set(key, item);
      }
      for (const item of shopLocationResult.rows) {
        const key = locationKey(item as Record<string, unknown>);
        if (!merged.has(key)) merged.set(key, item);
      }
      // Rank the combined India-wide result set by locality-name relevance.
      // This prevents a fuzzy Tamil Nadu hit from appearing above a much
      // closer national LGD match, and prefers a village whose own subdistrict
      // has the same name when several states contain the same village name.
      const rankedSuggestions = Array.from(merged.values()).sort((a, b) => {
        const normalize = (value: unknown) => String(value || '')
          .toLocaleLowerCase('en-IN')
          .normalize('NFD')
          .replace(/[\\u0300-\\u036f]/g, '')
          .replace(/[^\\p{L}\\p{N}]+/gu, ' ')
          .trim();
        const target = normalize(canonicalQuery);
        const compactTarget = target.replace(/[^\\p{L}\\p{N}]+/gu, '');
        const score = (item: Record<string, unknown>) => {
          const value = normalize(item.value);
          const isPostalOffice = String(item.kind || '').toLocaleLowerCase('en-IN').includes('post office');
          const postalStem = isPostalOffice ? value.replace(/\\s+(b o|s o|h o|m d g)$/, '') : value;
          if (isPostalOffice && postalStem === target) return [0, 0];
          if (isPostalOffice && postalStem.startsWith(target)) return [1, 0];
          if (value === target) return [0, 0];
          if (value.startsWith(target)) return [1, 0];

          // Treat a spaced partial query as a continuous prefix too:
          // "mela kal" should match "Melakalkandar Kottai" before
          // unrelated fuzzy names such as "Melaka".
          const compactValue = value.replace(/[^\\p{L}\\p{N}]+/gu, '');
          if (compactTarget.length >= 5 && compactValue.startsWith(compactTarget)) return [1.5, 0];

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
          return [ratio <= 0.35 ? 3 : 4, ratio];
        };
        const geoAliases: Record<string, string> = {
          trichy: 'tiruchirappalli', tiruchy: 'tiruchirappalli',
          tiruchi: 'tiruchirappalli', tiruchirapalli: 'tiruchirappalli',
          tiruchirappally: 'tiruchirappalli',
        };
        const expectedCity = visitorGeoDistrict ? '' : normalize(geoAliases[geoCity.toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, '')] || geoCity);
        const expectedDistrict = normalize(visitorGeoDistrict);
        const normalizeState = (value: unknown) => normalize(value).replace(/\s+/g, '');
        const expectedState = normalizeState(effectiveGeoState);
        const geoRank = (item: Record<string, unknown>) => {
          // Sources expose hierarchy under different field names and some
          // imports spell Tamil Nadu as "Tamilnadu". Compare compact state
          // names so equivalent labels receive the same geographic priority.
          const itemState = normalizeState(item.state || item.state_name || item.region);
          const itemDistrict = normalize(item.district || item.district_name);
          const itemPlaces = [
            item.city, item.city_name, item.town, item.town_name,
            item.village, item.village_name, item.subdistrict, item.subdistrict_name,
            item.block, item.block_name, item.parent_village_name,
          ].map(normalize);
          if (expectedDistrict && itemDistrict === expectedDistrict) return 0;
          if (expectedCity && itemPlaces.includes(expectedCity)) return 0;
          if (expectedState && itemState === expectedState) return 1;
          return 2;
        };
        const leftScore = score(a as Record<string, unknown>);
        const rightScore = score(b as Record<string, unknown>);
        // Match quality is the primary signal: an exact or strong spelling
        // match anywhere must not be hidden by a weak fuzzy hit in the visitor's
        // GPS district. Geographic context then breaks ties between similarly
        // relevant candidates.
        if (leftScore[0] !== rightScore[0]) return leftScore[0] - rightScore[0];
        if (leftScore[1] !== rightScore[1]) return leftScore[1] - rightScore[1];
        const leftGeo = geoRank(a as Record<string, unknown>);
        const rightGeo = geoRank(b as Record<string, unknown>);
        if (leftGeo !== rightGeo) return leftGeo - rightGeo;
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
        const leftDistance = distanceKm(a as Record<string, unknown>);
        const rightDistance = distanceKm(b as Record<string, unknown>);
        if (Number.isFinite(leftDistance) && Number.isFinite(rightDistance)
            && Math.abs(leftDistance - rightDistance) > 2) return leftDistance - rightDistance;
        const leftContext = Number((a as Record<string, unknown>).context_rank ?? 1);
        const rightContext = Number((b as Record<string, unknown>).context_rank ?? 1);
        if (leftContext !== rightContext) return leftContext - rightContext;
        const leftParentMatch = normalize(a.town) === normalize(a.value) ? 0 : 1;
        const rightParentMatch = normalize(b.town) === normalize(b.value) ? 0 : 1;
        if (leftParentMatch !== rightParentMatch) return leftParentMatch - rightParentMatch;
        return String(a.value || '').localeCompare(String(b.value || ''), 'en-IN');
      });
      const response = NextResponse.json({
        suggestions: rankedSuggestions.slice(0, 20),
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