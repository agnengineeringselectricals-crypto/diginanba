import { NextResponse } from 'next/server';
import { headers } from 'next/headers';

export const runtime = 'nodejs';

function decodeGeoHeader(value: string | null) {
  if (!value) return null;
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim().slice(0, 100) || null;
  } catch {
    return value.trim().slice(0, 100) || null;
  }
}

export async function GET() {
  const requestHeaders = await headers();
  const countryCode = (
    requestHeaders.get('x-vercel-ip-country') ||
    requestHeaders.get('cf-ipcountry') ||
    requestHeaders.get('x-country-code') ||
    ''
  ).trim().toUpperCase();
  const regionCode = (
    requestHeaders.get('x-vercel-ip-country-region') ||
    requestHeaders.get('x-vercel-ip-region') ||
    ''
  ).trim().toUpperCase().slice(0, 12);
  const city = decodeGeoHeader(requestHeaders.get('x-vercel-ip-city'));
  const latitude = requestHeaders.get('x-vercel-ip-latitude');
  const longitude = requestHeaders.get('x-vercel-ip-longitude');

  return NextResponse.json(
    {
      countryCode: /^[A-Z]{2}$/.test(countryCode) ? countryCode : null,
      regionCode: /^[A-Z0-9-]{1,12}$/.test(regionCode) ? regionCode : null,
      city,
      latitude: latitude && Number.isFinite(Number(latitude)) ? Number(latitude) : null,
      longitude: longitude && Number.isFinite(Number(longitude)) ? Number(longitude) : null,
    },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
  );
}
