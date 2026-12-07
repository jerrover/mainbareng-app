import dotenv from 'dotenv';
import { supabase } from './supabase';

dotenv.config();

interface VenueSeedDraft {
  name: string;
  address: string;
  city: string;
  category: 'sports';
  supported_activities: string[];
  rate_hourly_min: number;
  rate_hourly_max: number;
  contact_whatsapp: string;
  maps_url?: string;
  latitude: number;
  longitude: number;
}

interface VenueSeedItem extends VenueSeedDraft {
  maps_url: string;
}

function buildPlaceMapsUrl(name: string, address: string, city: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}, ${city}`)}`;
}

const RAW_VENUES_SEED: VenueSeedDraft[] = [
  // 5 Venue Partner Terverifikasi Awal (dengan estimasi tarif & WhatsApp)
  {
    name: 'GOR Candra Wijaya International Badminton Centre',
    address: 'Jl. Jelupang Utama No.15, Serpong Utara',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 75000,
    rate_hourly_max: 120000,
    contact_whatsapp: '6281298765431',
    maps_url: 'https://maps.google.com/?q=GOR+Candra+Wijaya',
    latitude: -6.2636,
    longitude: 106.6634
  },
  {
    name: 'Lapangan Cakra Futsal Gading Serpong',
    address: 'Jl. Boulevard Raya Gading Serpong Kav. M5',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 150000,
    rate_hourly_max: 220000,
    contact_whatsapp: '6281234567890',
    maps_url: 'https://maps.google.com/?q=Cakra+Futsal',
    latitude: -6.2414,
    longitude: 106.6285
  },
  {
    name: 'King Kong Arena Mini Soccer',
    address: 'Kawasan Danau Biru, Cisauk, Tangerang',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal', 'mini_soccer'],
    rate_hourly_min: 350000,
    rate_hourly_max: 500000,
    contact_whatsapp: '6281311223344',
    maps_url: 'https://maps.google.com/?q=King+Kong+Arena',
    latitude: -6.3189,
    longitude: 106.6347
  },
  {
    name: 'The Hawk Basketball Stadium',
    address: 'Jl. Alam Sutera Boulevard Kav. 21',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 200000,
    rate_hourly_max: 300000,
    contact_whatsapp: '628118899001',
    maps_url: 'https://maps.google.com/?q=The+Hawk+Stadium',
    latitude: -6.2248,
    longitude: 106.6524
  },
  {
    name: 'Kick Off Futsal & Badminton Center',
    address: 'Jl. Raya Serpong KM 8',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal', 'badminton'],
    rate_hourly_min: 80000,
    rate_hourly_max: 180000,
    contact_whatsapp: '6281900112233',
    maps_url: 'https://maps.google.com/?q=Kick+Off+Futsal',
    latitude: -6.2485,
    longitude: 106.652
  },

  // Direktori GOR Tangerang, Tangsel, Gading Serpong, BSD & Bintaro (Overture Maps)
  {
    name: 'Icon Futsal',
    address: 'Jl. Catalina, Pagedangan, Gading Serpong',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal', 'mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.268769,
    longitude: 106.629059
  },
  {
    name: 'Dewa United Arena',
    address: 'Jl. Raya Pagedangan No.50, Pagedangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6282311586667',
    latitude: -6.298736,
    longitude: 106.617493
  },
  {
    name: 'Stadiums Futsal',
    address: 'Jl. Pondok Jagung Timur No.35, Serpong Utara',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281316441741',
    latitude: -6.253033,
    longitude: 106.667953
  },
  {
    name: 'Vegas Futsal',
    address: 'Jl. Raya Buaran-Viktor BSD, Kel. Buaran, Serpong',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.341235,
    longitude: 106.686996
  },
  {
    name: 'SKY Futsal',
    address: 'Jl. Masjid Ciater No.134, Ciater Raya BSD',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628975376556',
    latitude: -6.317163,
    longitude: 106.701317
  },
  {
    name: 'Kick Off Futsal Bintaro',
    address: 'Jl. Jenderal Sudirman Sektor 9, Bintaro',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628561111365',
    latitude: -6.28041,
    longitude: 106.714027
  },
  {
    name: 'Sigma Futsal - Karawaci',
    address: 'Jl. Islamic Raya No.8, Kelapa Dua',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal', 'mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.229182,
    longitude: 106.617035
  },
  {
    name: 'Futsal Station',
    address: 'Jl. Sumatera Raya, Jombang, Ciputat',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.296306,
    longitude: 106.707321
  },
  {
    name: 'UFIT Futsal Puri Beta',
    address: 'Puri Beta II, Larangan, Ciledug',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.23194,
    longitude: 106.723854
  },
  {
    name: 'Green Apple Futsal',
    address: 'Jl. Raya Regensi II, Periuk',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.16246,
    longitude: 106.570724
  },
  {
    name: 'Vini Vidi Vici Futsal',
    address: 'Jl. Raden Saleh, Karang Tengah',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.215977,
    longitude: 106.708939
  },
  {
    name: 'Reva Futsal',
    address: 'Jl. HOS Cokroaminoto No.10, Larangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285773693164',
    latitude: -6.231665,
    longitude: 106.731583
  },
  {
    name: 'Nakata Futsal',
    address: 'Jl. HOS Cokroaminoto, Kreo Selatan, Larangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6282299190069',
    latitude: -6.236797,
    longitude: 106.742935
  },
  {
    name: 'Futsal Jieji',
    address: 'Poris Indah, Cipondoh',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.175855,
    longitude: 106.684486
  },
  {
    name: 'B-Zone Badminton Hall',
    address: 'Jl. Jelupang Raya No.89, Serpong Utara',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '62811874719',
    latitude: -6.26665,
    longitude: 106.671722
  },
  {
    name: 'Benteng Badminton Hall BSD',
    address: 'Jl. Ciakar No.168, Pagedangan, BSD',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628119339963',
    latitude: -6.316839,
    longitude: 106.611473
  },
  {
    name: 'Ans Hall Badminton 2',
    address: 'Villa Bintaro Indah Pintu Utara, Jl. Kalimantan No.85',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6282293966083',
    latitude: -6.290112,
    longitude: 106.703392
  },
  {
    name: 'GOR Putra Mainaky',
    address: 'Jl. Nuri 2, Ciputat',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.32613,
    longitude: 106.717026
  },
  {
    name: 'Hall Badminton Jonex',
    address: 'Jl. Pemakaman / Tj. No.37, Serpong',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6287885373338',
    latitude: -6.26211,
    longitude: 106.65226
  },
  {
    name: 'Lapangan PB Sangkuriang',
    address: 'Kp. Parung Benying, Serua, Ciputat',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628157109078',
    latitude: -6.3106,
    longitude: 106.708832
  },
  {
    name: 'Zahra Badminton Hall',
    address: 'Jl. Pesantren, Jurang Mangu Timur, Pondok Aren',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.253519,
    longitude: 106.730476
  },
  {
    name: 'GOR Cisauk',
    address: 'Jl. Raya Cisauk, Cisauk',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.322649,
    longitude: 106.640541
  },
  {
    name: 'GOR Merdeka',
    address: 'Jl. Nuradji No.6, Karawaci',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281398803931',
    latitude: -6.177778,
    longitude: 106.623093
  },
  {
    name: 'GOR Jatiuwung',
    address: 'Jl. Raya Pajajaran No.10, Jatiuwung',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281381474459',
    latitude: -6.196751,
    longitude: 106.586853
  },
  {
    name: 'GOR Islamic Center',
    address: 'Jl. Maulana Hasanudin, Karawaci',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.205404,
    longitude: 106.612038
  },
  {
    name: 'Osdara Badminton Hall',
    address: 'Jl. Kalibawah No.44, Cipondoh',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281297247485',
    latitude: -6.179296,
    longitude: 106.692604
  },
  {
    name: 'Atik Jauhari Badminton Hall',
    address: 'Puri Megah, Cipondoh',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.191169,
    longitude: 106.673744
  },
  {
    name: 'Sudarsono Badminton Hall',
    address: 'Jl. Gotong Royong, Larangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6282226867788',
    latitude: -6.229784,
    longitude: 106.734406
  },
  {
    name: 'GOR Bulutangkis Arcadia',
    address: 'Jl. Arcadia No.67, Larangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285966394480',
    latitude: -6.225018,
    longitude: 106.731316
  },
  {
    name: 'GOR PB. Agape',
    address: 'Tanah Seratus, Ciledug',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.227044,
    longitude: 106.711716
  },
  {
    name: 'GOR Rawa Kambing',
    address: 'Jl. KH. Hasyim Ashari No.6, Karang Tengah',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.223203,
    longitude: 106.70343
  },
  {
    name: 'GOR Sudimara Pinang',
    address: 'Jl. Palapa VI, Sudimara Pinang, Pinang',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.22639,
    longitude: 106.684311
  },
  {
    name: 'Fairplay Mini Soccer',
    address: 'Jl. Taman Makam Bahagia, Parigi, Pondok Aren',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281287872742',
    latitude: -6.283129,
    longitude: 106.70118
  },
  {
    name: 'One Soccer Mini Soccer Arena',
    address: 'Jl. Anggrek No.31, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.342623,
    longitude: 106.718391
  },
  {
    name: 'Mini Soccer Gapura Menteng',
    address: 'Jl. Gapura Menteng, Pondok Aren',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6289660791010',
    latitude: -6.273254,
    longitude: 106.727943
  },
  {
    name: 'Jonas Minisoccer Ciputat',
    address: 'Jl. Dewi Sartika No.9A, Ciputat',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628119912839',
    latitude: -6.31605,
    longitude: 106.745735
  },
  {
    name: 'Metropolis Mini Soccer',
    address: 'Metropolis Town Square, Cikokol',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285283239615',
    latitude: -6.19761,
    longitude: 106.637657
  },
  {
    name: 'BIFO Arena',
    address: 'Jl. Kongsi Baru, Pagedangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281231116064',
    latitude: -6.263511,
    longitude: 106.62648
  },
  {
    name: 'Sabnani Football',
    address: 'Jl. Rawa Kutuk, Pondok Jagung, Serpong Utara',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628567685884',
    latitude: -6.252258,
    longitude: 106.665199
  },
  {
    name: 'Stadion Mini Larangan',
    address: 'Jl. Mawar VIII, Larangan',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['mini_soccer'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.23007,
    longitude: 106.732948
  },
  {
    name: 'GOR Dimyati Tangerang',
    address: 'Jl. A. Damyati, Sukasari',
    city: 'Tangerang',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '628787844119',
    latitude: -6.178369,
    longitude: 106.633064
  },
  {
    name: 'Lapangan Basket PJMI',
    address: 'Jl. Hiu II No.5 Blok A14, Pondok Aren',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.265487,
    longitude: 106.736099
  },

  // Area Pamulang 1 & Pamulang 2
  {
    name: 'Taruna Mandiri Futsal',
    address: 'Jl. Salak, Pondok Benda, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.34521,
    longitude: 106.720001
  },
  {
    name: 'Prima Futsal',
    address: 'Jl. Parakan No.21, Benda Baru, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285939117699',
    latitude: -6.339293,
    longitude: 106.709915
  },
  {
    name: 'Noel Futsal',
    address: 'Jl. Raya Puspitek No.58, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285770483252',
    latitude: -6.346911,
    longitude: 106.708542
  },
  {
    name: 'Garasi Futsal',
    address: 'Pamulang Timur, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['futsal'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.340158,
    longitude: 106.749115
  },
  {
    name: 'GOR Saratoga',
    address: 'Jl. Mede I, Pamulang Barat, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6281312221217',
    latitude: -6.345168,
    longitude: 106.738129
  },
  {
    name: 'GOR Bulutangkis Kunir',
    address: 'Jl. Kunir No.4, Pondok Cabe Udik, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['badminton'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '6285963974278',
    latitude: -6.350882,
    longitude: 106.75412
  },
  {
    name: 'Lapangan Merah Jargas',
    address: 'Jl. Pamulang Permai 1 No.A20, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.332988,
    longitude: 106.732582
  },
  {
    name: 'Lapangan Basket BPI',
    address: 'Jl. BPI Blok B1, Pamulang',
    city: 'Tangerang Selatan',
    category: 'sports',
    supported_activities: ['basket'],
    rate_hourly_min: 0,
    rate_hourly_max: 0,
    contact_whatsapp: '',
    latitude: -6.345209,
    longitude: 106.740784
  }
];

const VENUES_SEED: VenueSeedItem[] = RAW_VENUES_SEED.map((v) => ({
  ...v,
  maps_url: v.maps_url ?? buildPlaceMapsUrl(v.name, v.address, v.city)
}));

async function seed() {
  console.log('[Seed] Starting database seed...');

  try {
    console.log('[Seed] Loading existing venues...');
    const { data: existing, error: fetchErr } = await supabase
      .from('venues')
      .select('id, name, latitude, longitude, maps_url');

    if (fetchErr) throw fetchErr;

    const existingByName = new Map<
      string,
      { id: string; latitude: number | null; longitude: number | null; maps_url: string | null }
    >();
    for (const row of existing || []) {
      if (row.name) {
        existingByName.set(row.name.trim().toLowerCase(), {
          id: row.id,
          latitude: row.latitude ?? null,
          longitude: row.longitude ?? null,
          maps_url: row.maps_url ?? null
        });
      }
    }

    const toInsert = VENUES_SEED.filter((v) => !existingByName.has(v.name.trim().toLowerCase()));
    let insertedCount = 0;
    if (toInsert.length > 0) {
      const { data: inserted, error: insertErr } = await supabase
        .from('venues')
        .insert(toInsert)
        .select('id');
      if (insertErr) throw insertErr;
      insertedCount = inserted?.length ?? 0;
    }

    let updatedCount = 0;
    for (const v of VENUES_SEED) {
      const match = existingByName.get(v.name.trim().toLowerCase());
      if (!match) continue;

      const needsCoords = match.latitude === null || match.longitude === null;
      const needsPlaceMapsUrl =
        !match.maps_url || match.maps_url.includes('query=-');

      if (needsCoords || needsPlaceMapsUrl) {
        const { error: updateErr } = await supabase
          .from('venues')
          .update({
            ...(needsCoords ? { latitude: v.latitude, longitude: v.longitude } : {}),
            ...(needsPlaceMapsUrl ? { maps_url: v.maps_url } : {})
          })
          .eq('id', match.id);
        if (!updateErr) updatedCount++;
      }
    }

    console.log(
      `[Seed] Venues synced: ${insertedCount} inserted, ${updatedCount} updated (coords/maps_url), ${existingByName.size} already existed. Total catalog: ${existingByName.size + insertedCount}.`
    );
    console.log('[Seed] Database seeding completed successfully!');
  } catch (err: any) {
    console.error('[Seed Error]:', err.message);
    process.exit(1);
  }
}

seed();
