import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';

export {
  analyzeReceiptText,
  extractDetectedAmountFromText,
  isOnDeviceOcrAvailable,
  verifyReceiptOnDevice
} from './receiptOcr';
export type { AnalyzeReceiptTextOptions, OnDeviceOcrOutcome, OnDeviceOcrSummary } from './receiptOcr';

export type ReceiptPickSource = 'camera' | 'library';

export type ReceiptPickResult =
  | { ok: true; dataUri: string; uri: string; width?: number; height?: number }
  | { ok: false; canceled: true }
  | {
      ok: false;
      canceled?: false;
      reason: string;
      permissionDenied?: boolean;
      canAskAgain?: boolean;
    };

export async function pickReceiptImage(source: ReceiptPickSource): Promise<ReceiptPickResult> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return {
      ok: false,
      reason:
        source === 'camera'
          ? 'Izin kamera diperlukan untuk memotret struk transfer.'
          : 'Izin galeri diperlukan untuk memilih screenshot bukti transfer.',
      permissionDenied: true,
      canAskAgain: permission.canAskAgain
    };
  }

  const pickerOptions: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.75
  };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(pickerOptions)
      : await ImagePicker.launchImageLibraryAsync(pickerOptions);

  if (result.canceled || !result.assets?.[0]?.uri) {
    return { ok: false, canceled: true };
  }

  const asset = result.assets[0];
  const rawExt = asset.uri.split('.').pop()?.toLowerCase() || 'jpeg';
  const ext = rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpeg';
  const mimeType = asset.mimeType || `image/${ext}`;

  let base64: string;
  if (Platform.OS === 'web') {
    const resp = await fetch(asset.uri);
    const blob = await resp.blob();
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        resolve(res.includes(',') ? res.split(',')[1] : res);
      };
      reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
      reader.readAsDataURL(blob);
    });
  } else {
    base64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: 'base64'
    });
  }

  return {
    ok: true,
    dataUri: `data:${mimeType};base64,${base64}`,
    uri: asset.uri,
    width: asset.width,
    height: asset.height
  };
}
