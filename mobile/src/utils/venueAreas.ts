import type { ApiVenue } from '../services/api';

export const ALL_VENUE_AREAS = 'ALL' as const;

export interface VenueAreaOption {
  value: string;
  label: string;
  count: number;
}

const AREA_RULES: Array<{ label: string; patterns: string[] }> = [
  {
    label: 'Pamulang',
    patterns: ['pamulang', 'pondok cabe']
  },
  {
    label: 'Gading Serpong',
    patterns: ['gading serpong', 'kelapa dua']
  },
  {
    label: 'BSD & Serpong',
    patterns: ['bsd', 'serpong', 'alam sutera', 'jelupang', 'cisauk', 'buaran', 'ciater', 'pondok jagung']
  },
  {
    label: 'Gading Serpong',
    patterns: ['pagedangan']
  },
  {
    label: 'Bintaro & Pd. Aren',
    patterns: ['bintaro', 'pondok aren', 'jurang mangu', 'parigi']
  },
  {
    label: 'Ciputat',
    patterns: ['ciputat', 'serua', 'jombang']
  },
  {
    label: 'Ciledug & Larangan',
    patterns: ['ciledug', 'larangan', 'karang tengah', 'kreo', 'puri beta', 'tanah seratus']
  },
  {
    label: 'Cipondoh & Pinang',
    patterns: ['cipondoh', 'pinang', 'poris']
  },
  {
    label: 'Tangerang Kota',
    patterns: ['karawaci', 'jatiuwung', 'cikokol', 'sukasari', 'periuk']
  }
];

/** Extracts a concise neighborhood/area label from venue address, name, and city. */
export function extractVenueArea(
  venue: Pick<ApiVenue, 'name' | 'address' | 'city'>
): string {
  const haystack = `${venue.address || ''} ${venue.name || ''}`.toLowerCase();
  for (const rule of AREA_RULES) {
    if (rule.patterns.some((kw) => haystack.includes(kw))) {
      return rule.label;
    }
  }

  const city = (venue.city || '').trim();
  if (city && city.toLowerCase() !== 'sekitar anda') {
    return city;
  }

  return 'Area Lainnya';
}

/** Builds area filter options dynamically limited to areas present in `venues`. */
export function buildVenueAreaOptions(
  venues: Array<Pick<ApiVenue, 'name' | 'address' | 'city'>>
): VenueAreaOption[] {
  const counts = new Map<string, number>();
  for (const venue of venues) {
    const area = extractVenueArea(venue);
    counts.set(area, (counts.get(area) || 0) + 1);
  }

  const areaOptions: VenueAreaOption[] = Array.from(counts.entries())
    .map(([area, count]) => ({ value: area, label: area, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return [
    {
      value: ALL_VENUE_AREAS,
      label: 'Semua Area',
      count: venues.length
    },
    ...areaOptions
  ];
}
