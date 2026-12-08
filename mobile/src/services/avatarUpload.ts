import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';
import { api } from './api';
import { useProfileStore } from '../store/profileStore';

export type AvatarPickSource = 'camera' | 'library';

export type AvatarUploadResult =
  | { ok: true; avatarUrl: string }
  | { ok: false; canceled: true }
  | {
      ok: false;
      canceled?: false;
      reason: string;
      permissionDenied?: boolean;
      canAskAgain?: boolean;
    };

export async function pickAndUploadAvatar(
  source: AvatarPickSource,
  userId: string
): Promise<AvatarUploadResult> {
  if (!userId) {
    return { ok: false, reason: 'Sesi pengguna tidak ditemukan. Silakan masuk kembali.' };
  }

  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return {
      ok: false,
      reason:
        source === 'camera'
          ? 'Izin kamera diperlukan untuk mengambil foto profil.'
          : 'Izin galeri diperlukan untuk memilih foto profil.',
      permissionDenied: true,
      canAskAgain: permission.canAskAgain
    };
  }

  const pickerOptions: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7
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
  const contentType = asset.mimeType || `image/${ext}`;

  let arrayBuffer: ArrayBuffer;
  if (Platform.OS === 'web') {
    const response = await fetch(asset.uri);
    arrayBuffer = await response.arrayBuffer();
  } else {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: 'base64'
    });
    arrayBuffer = decode(base64);
  }

  const filePath = `${userId}/avatar.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from('avatars')
    .upload(filePath, arrayBuffer, {
      contentType,
      upsert: true
    });

  if (uploadErr) {
    throw new Error(
      uploadErr.message.toLowerCase().includes('bucket')
        ? 'Bucket penyimpanan foto profil (avatars) belum tersedia di Supabase.'
        : uploadErr.message
    );
  }

  const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
  const bustedUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  const updatedProfile = await api.updateMyProfile({ avatar_url: bustedUrl });
  useProfileStore.getState().syncFromApiProfile(updatedProfile);

  return { ok: true, avatarUrl: updatedProfile.avatar_url || bustedUrl };
}

export async function removeAvatar(): Promise<void> {
  const updatedProfile = await api.updateMyProfile({ avatar_url: null });
  useProfileStore.getState().syncFromApiProfile(updatedProfile);
}
