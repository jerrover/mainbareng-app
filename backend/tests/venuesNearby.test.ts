import { venueRouter } from '../src/routes/venues';

describe('GET /api/venues/nearby (Overpass OSM Proxy)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('returns 400 when lat/lng are missing or invalid', async () => {
    const res = await venueRouter.request('/nearby?lat=abc&lng=106.7');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test('normalizes Overpass elements into Mabar venue shape', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        elements: [
          {
            type: 'way',
            id: 12345,
            center: { lat: -6.3105, lon: 106.7205 },
            tags: {
              name: 'GOR Serua Indah',
              leisure: 'sports_centre',
              sport: 'badminton;futsal',
              'addr:street': 'Jl. Merpati Raya',
              'addr:city': 'Tangerang Selatan'
            }
          },
          {
            type: 'node',
            id: 999,
            lat: -6.312,
            lon: 106.721,
            tags: {
              leisure: 'pitch' // unnamed -> should be filtered out
            }
          }
        ]
      })
    } as any);

    const res = await venueRouter.request('/nearby?lat=-6.311&lng=106.721&radius=5000');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.source).toBe('osm');
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      id: 'osm-way-12345',
      name: 'GOR Serua Indah',
      city: 'Tangerang Selatan',
      supported_activities: ['badminton', 'futsal'],
      latitude: -6.3105,
      longitude: 106.7205,
      source: 'osm',
      is_verified: false
    });
  });

  test('degrades gracefully with empty array when Overpass fails', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Network timeout'));

    const res = await venueRouter.request('/nearby?lat=-6.250&lng=106.650&radius=5000');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.degraded).toBe(true);
    expect(body.data).toEqual([]);
  });
});
