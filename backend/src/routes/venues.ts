import { Hono } from 'hono';
import { supabase } from '../db/supabase';

export const venueRouter = new Hono();

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface NearbyVenueItem {
  id: string;
  name: string;
  address: string;
  city: string;
  category: 'sports';
  supported_activities: string[];
  rate_hourly_min: number;
  rate_hourly_max: number;
  contact_whatsapp: string;
  maps_url: string;
  latitude: number;
  longitude: number;
  source: 'osm';
  is_verified: boolean;
}

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const NEARBY_CACHE_TTL_MS = 10 * 60 * 1000;
const nearbyCache = new Map<string, { expiresAt: number; data: NearbyVenueItem[] }>();

function mapOsmActivities(tags: Record<string, string>): string[] {
  const rawSport = (tags.sport || '').toLowerCase();
  const mapped = new Set<string>();

  for (const token of rawSport.split(/[;,]/).map((s) => s.trim()).filter(Boolean)) {
    if (token.includes('futsal')) mapped.add('futsal');
    else if (token.includes('soccer') || token.includes('football')) mapped.add('mini_soccer');
    else if (token.includes('badminton')) mapped.add('badminton');
    else if (token.includes('basket')) mapped.add('basket');
    else mapped.add(token);
  }

  if (mapped.size === 0 && tags.leisure) {
    mapped.add('sports');
  }
  return Array.from(mapped);
}

function normalizeOverpassElements(elements: OverpassElement[]): NearbyVenueItem[] {
  const seenNames = new Set<string>();
  const items: NearbyVenueItem[] = [];

  for (const el of elements) {
    const tags = el.tags;
    const name = tags?.name?.trim();
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;

    if (!name || typeof lat !== 'number' || typeof lng !== 'number') continue;
    const normalizedKey = name.toLowerCase();
    if (seenNames.has(normalizedKey)) continue;
    seenNames.add(normalizedKey);

    const street = [tags?.['addr:street'], tags?.['addr:housenumber']].filter(Boolean).join(' ');
    const area = tags?.['addr:suburb'] || tags?.['addr:district'] || '';
    const city = tags?.['addr:city'] || area || 'Sekitar Anda';
    const address =
      [street, area].filter(Boolean).join(', ') ||
      tags?.['addr:full'] ||
      'Lokasi dari OpenStreetMap';

    const mapsQuery = [name, street, area, tags?.['addr:city']].filter(Boolean).join(', ');
    items.push({
      id: `osm-${el.type}-${el.id}`,
      name,
      address,
      city,
      category: 'sports',
      supported_activities: mapOsmActivities(tags ?? {}),
      rate_hourly_min: 0,
      rate_hourly_max: 0,
      contact_whatsapp: '',
      maps_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`,
      latitude: lat,
      longitude: lng,
      source: 'osm',
      is_verified: false
    });
  }

  return items;
}

// GET /api/venues/nearby?lat=...&lng=...&radius=5000 - Real-time OSM sports venues nearby
venueRouter.get('/nearby', async (c) => {
  const lat = Number(c.req.query('lat'));
  const lng = Number(c.req.query('lng'));
  const rawRadius = Number(c.req.query('radius'));

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return c.json({ success: false, error: 'Parameter lat dan lng tidak valid.' }, 400);
  }

  const radius = Number.isFinite(rawRadius)
    ? Math.min(15000, Math.max(500, Math.round(rawRadius)))
    : 5000;

  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${radius}`;
  const cached = nearbyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return c.json({ success: true, data: cached.data, source: 'osm', cached: true });
  }

  const query = `
[out:json][timeout:10];
(
  node["leisure"~"^(sports_centre|pitch|stadium)$"]["name"](around:${radius},${lat},${lng});
  way["leisure"~"^(sports_centre|pitch|stadium)$"]["name"](around:${radius},${lat},${lng});
  node["sport"~"^(futsal|soccer|badminton|basketball)$"]["name"](around:${radius},${lat},${lng});
  way["sport"~"^(futsal|soccer|badminton|basketball)$"]["name"](around:${radius},${lat},${lng});
);
out center 25;
`.trim();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': 'MabarApp/1.0 (IF670-UMN)'
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal
    });

    if (!response.ok) {
      return c.json({ success: true, data: [], source: 'osm', degraded: true });
    }

    const json = (await response.json()) as { elements?: OverpassElement[] };
    const items = normalizeOverpassElements(Array.isArray(json.elements) ? json.elements : []);
    nearbyCache.set(cacheKey, { expiresAt: Date.now() + NEARBY_CACHE_TTL_MS, data: items });

    return c.json({ success: true, data: items, source: 'osm', cached: false });
  } catch {
    return c.json({ success: true, data: [], source: 'osm', degraded: true });
  } finally {
    clearTimeout(timeoutId);
  }
});

// GET /api/venues - List all verified venues
venueRouter.get('/', async (c) => {
  const category = c.req.query('category');

  try {
    if (!process.env.SUPABASE_URL || (!process.env.SUPABASE_ANON_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
      return c.json({
        success: false,
        error: 'Environment variables SUPABASE_URL / SUPABASE_ANON_KEY belum dikonfigurasi di Vercel Settings.'
      }, 500);
    }

    let query = supabase
      .from('venues')
      .select('*')
      .order('rate_hourly_min', { ascending: false })
      .order('name');
    if (category) query = query.eq('category', category);

    const { data, error } = await query;
    if (error) throw error;

    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message, cause: String(err.cause || '') }, 500);
  }
});
