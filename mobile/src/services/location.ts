import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';

export interface UserCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

export type LocationResult =
  | { status: 'granted'; coords: UserCoordinates }
  | { status: 'denied'; canAskAgain: boolean; message: string }
  | { status: 'error'; servicesDisabled?: boolean; message: string };

/**
 * Open the device location settings screen (Android GPS settings) or app settings fallback.
 */
export async function openDeviceLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    } catch {
      // Fallback to general app settings
    }
  }
  await Linking.openSettings();
}

/**
 * Request foreground location permission contextually and fetch the user's position.
 * Uses cached last known position first (< 5 min old) before falling back to a balanced
 * network/GPS poll to keep latency and battery usage low.
 */
export async function requestUserLocation(): Promise<LocationResult> {
  try {
    const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return {
        status: 'denied',
        canAskAgain,
        message: 'Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan perangkat untuk mengurutkan venue terdekat.'
      };
    }

    let servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled && Platform.OS === 'android') {
      try {
        // Memicu dialog sistem Android ("Aktifkan lokasi perangkat?") agar GPS langsung aktif saat user tap OK
        await Location.enableNetworkProviderAsync();
      } catch {
        // User menolak dialog sistem atau Play Services tidak tersedia
      }
      servicesEnabled = await Location.hasServicesEnabledAsync();
    }

    if (!servicesEnabled) {
      return {
        status: 'error',
        servicesDisabled: true,
        message: 'Layanan lokasi (GPS) perangkat masih mati. Aktifkan GPS di pengaturan lokasi lalu coba lagi.'
      };
    }

    const recentKnown = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000
    }).catch(() => null);

    if (recentKnown) {
      return {
        status: 'granted',
        coords: {
          latitude: recentKnown.coords.latitude,
          longitude: recentKnown.coords.longitude,
          accuracy: recentKnown.coords.accuracy ?? null
        }
      };
    }

    let position: Location.LocationObject | null = null;
    try {
      position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: true
      });
    } catch {
      // Fallback to Low accuracy (Wi-Fi/network) or any cached OS fix if Balanced times out
      position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Low
      }).catch(() => Location.getLastKnownPositionAsync().catch(() => null));
    }

    if (!position) {
      return {
        status: 'error',
        message: 'Lokasi belum berhasil dideteksi. Pastikan Wi-Fi atau GPS aktif lalu coba lagi.'
      };
    }

    return {
      status: 'granted',
      coords: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy ?? null
      }
    };
  } catch (err: any) {
    console.warn('[location] requestUserLocation error:', err?.message || err);
    return {
      status: 'error',
      message: 'Gagal mengambil lokasi saat ini. Pastikan GPS aktif dan coba lagi.'
    };
  }
}

/**
 * Reverse-geocode coordinates to a readable short location label.
 * Wrapped safely because native Android Geocoder can fail on certain devices/ROMs.
 */
export async function reverseGeocodeLabel(coords: UserCoordinates): Promise<string | null> {
  try {
    const results = await Location.reverseGeocodeAsync({
      latitude: coords.latitude,
      longitude: coords.longitude
    });
    const first = results[0];
    if (!first) return null;

    const parts = [
      first.street || first.name,
      first.district || first.subregion,
      first.city || first.region
    ].filter((part): part is string => Boolean(part && part.trim().length > 0));

    // Deduplicate consecutive identical segments
    const uniqueParts = parts.filter((part, idx) => idx === 0 || part !== parts[idx - 1]);
    return uniqueParts.length > 0 ? uniqueParts.join(', ') : null;
  } catch {
    return null;
  }
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Compute straight-line distance between two WGS84 coordinates in kilometers (Haversine).
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Format distance in kilometers for human-friendly display.
 */
export function formatDistance(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '';
  if (distanceKm < 1) {
    return `${Math.max(50, Math.round((distanceKm * 1000) / 50) * 50)} m`;
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`;
  }
  return `${Math.round(distanceKm)} km`;
}
