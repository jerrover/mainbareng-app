import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { ReceiptOcrSummary } from './api';

interface RNMLKitTextRecognitionNative {
  recognizeText: (imagePath: string) => Promise<{
    text: string;
    blocks?: Array<{ text: string }>;
  }>;
}

export interface OnDeviceOcrSummary extends ReceiptOcrSummary {
  engine: 'mlkit-on-device';
  processingTimeMs: number;
  extractedSnippet?: string;
}

export type OnDeviceOcrOutcome =
  | { available: true; summary: OnDeviceOcrSummary }
  | { available: false; reason: 'web-platform' | 'native-module-unavailable' | 'ocr-failed'; error?: string };

export interface AnalyzeReceiptTextOptions {
  width?: number;
  height?: number;
  expectedAmount?: number;
  threshold?: number;
}

const SOCIAL_MEDIA_NEGATIVE_CUES = [
  'youtube',
  'subscribe',
  'subscriber',
  'subscribers',
  'views',
  'ditonton',
  'x ditonton',
  'tayangan',
  'komentar',
  'playlist',
  'shorts',
  'tiktok',
  'fyp',
  'reels',
  'instagram',
  'followers',
  'following',
  'whatsapp',
  'mengetik...',
  'discord',
  'reddit',
  'upvote'
];

const BANK_SIGNATURES: Array<{
  name: string;
  category: 'bank_transfer_receipt' | 'e_wallet_receipt' | 'qris_receipt';
  keywords: string[];
}> = [
  {
    name: 'BCA (Bank Central Asia)',
    category: 'bank_transfer_receipt',
    keywords: ['bca', 'm-bca', 'mybca', 'klikbca', 'blu by bca', 'm-transfer', 'bank central asia']
  },
  {
    name: 'Bank Mandiri (Livin)',
    category: 'bank_transfer_receipt',
    keywords: ['mandiri', 'livin', 'bank mandiri', 'transfer rupiah', 'livin by mandiri']
  },
  {
    name: 'Bank BRI (BRImo)',
    category: 'bank_transfer_receipt',
    keywords: ['brimo', 'bank bri', 'bank rakyat indonesia']
  },
  {
    name: 'Bank BNI (BNI Mobile)',
    category: 'bank_transfer_receipt',
    keywords: ['bni', 'bni mobile', 'wondr by bni', 'bank negara indonesia']
  },
  {
    name: 'CIMB Niaga (OCTO)',
    category: 'bank_transfer_receipt',
    keywords: ['cimb', 'octo mobile', 'cimb niaga']
  },
  {
    name: 'Bank Syariah Indonesia (BSI)',
    category: 'bank_transfer_receipt',
    keywords: ['bsi', 'byond', 'syariah indonesia']
  },
  {
    name: 'Permata Bank',
    category: 'bank_transfer_receipt',
    keywords: ['permata', 'permatamobile']
  },
  {
    name: 'Bank Jago',
    category: 'bank_transfer_receipt',
    keywords: ['bank jago', 'jago']
  },
  {
    name: 'SeaBank Indonesia',
    category: 'bank_transfer_receipt',
    keywords: ['seabank', 'sea bank']
  },
  {
    name: 'Jenius (BTPN)',
    category: 'bank_transfer_receipt',
    keywords: ['jenius', 'btpn', 'send it', 'cashtag']
  },
  {
    name: 'DANA Indonesia',
    category: 'e_wallet_receipt',
    keywords: ['dana', 'saldo dana', 'kirim uang dana', 'dana protection']
  },
  {
    name: 'GoPay / Gojek',
    category: 'e_wallet_receipt',
    keywords: ['gopay', 'gojek', 'pt dompet anak bangsa']
  },
  {
    name: 'ShopeePay',
    category: 'e_wallet_receipt',
    keywords: ['shopeepay', 'shopee pay', 'spay']
  },
  {
    name: 'OVO',
    category: 'e_wallet_receipt',
    keywords: ['ovo', 'ovo cash', 'ovo points']
  },
  {
    name: 'QRIS Standar Pembayaran Nasional',
    category: 'qris_receipt',
    keywords: ['qris', 'national standard', 'quick response code indonesian standard']
  }
];

const TRANSACTION_STATUS_INDICATORS = [
  'transfer berhasil',
  'transaksi berhasil',
  'pembayaran berhasil',
  'transfer sukses',
  'transaksi sukses',
  'pembayaran sukses',
  'berhasil',
  'sukses',
  'transaksi diproses',
  'selesai',
  'berhasil transfer',
  'status: berhasil'
];

const FINANCIAL_DETAIL_INDICATORS = [
  'dari rekening',
  'ke rekening',
  'rekening',
  'rekening tujuan',
  'nomor rekening',
  'no. rekening',
  'jumlah',
  'nominal',
  'total transfer',
  'total bayar',
  'biaya admin',
  'nomor referensi',
  'no. referensi',
  'id transaksi',
  'penerima',
  'nama penerima',
  'pengirim',
  'nama pengirim',
  'sumber dana',
  'rp',
  'idr',
  'berita',
  'catatan',
  'tanggal',
  'waktu',
  'jam'
];

function containsKeyword(text: string, kw: string): boolean {
  if (kw.length <= 4) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(text);
  }
  return text.includes(kw);
}

const FEE_CONTEXT_REGEX =
  /(?:biaya\s*(?:admin|transaksi|layanan|transfer|bank|kliring)?|admin\s*fee|fee)\s*[:=\-]?\s*$/i;

/**
 * Extracts Indonesian Rupiah transfer amounts from recognized OCR text.
 * Excludes admin/transaction fee amounts when primary transfer amounts are present.
 */
export function extractDetectedAmountFromText(
  text: string,
  expectedAmount?: number
): number | null {
  if (!text) return null;
  const currencyRegex =
    /(?:rp\.?|idr|nominal|jumlah|total(?:\s+transfer|\s+bayar)?)\s*[:=]?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})(?:[.,][0-9]{2})?/gi;

  const primaryCandidates: number[] = [];
  const fallbackCandidates: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = currencyRegex.exec(text)) !== null) {
    const rawNum = match[1].replace(/[.,]/g, '');
    const parsed = parseInt(rawNum, 10);
    if (!Number.isNaN(parsed) && parsed >= 1000 && parsed <= 100_000_000) {
      const prefix = text.slice(Math.max(0, match.index - 32), match.index);
      if (FEE_CONTEXT_REGEX.test(prefix)) {
        fallbackCandidates.push(parsed);
      } else {
        primaryCandidates.push(parsed);
      }
    }
  }

  const candidates = primaryCandidates.length > 0 ? primaryCandidates : fallbackCandidates;
  if (candidates.length === 0) return null;
  if (expectedAmount && expectedAmount > 0) {
    return candidates.reduce((best, cur) =>
      Math.abs(cur - expectedAmount) < Math.abs(best - expectedAmount) ? cur : best
    );
  }
  return candidates[0];
}

/**
 * Validates extracted OCR text locally using the Indonesian bank/e-wallet receipt gatekeeper rules.
 */
export function analyzeReceiptText(
  rawText: string,
  options: AnalyzeReceiptTextOptions = {},
  processingTimeMs = 1
): OnDeviceOcrSummary {
  const threshold = options.threshold ?? 0.8;
  const reasons: string[] = [];
  const normalized = (rawText || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  const lower = normalized.toLowerCase();

  let score = 0.15;
  let detectedCategory = 'invalid_non_receipt';
  let bankDetected: string | undefined;

  if (options.width && options.height && options.width > 0 && options.height > 0) {
    const aspectRatio = options.height / options.width;
    if (options.width < 200 || options.height < 200) {
      score -= 0.5;
      reasons.push('Dimensi gambar terlalu kecil untuk tangkapan layar bukti transfer.');
    } else if (aspectRatio < 0.85) {
      score -= 0.4;
      reasons.push('Orientasi lanskap tidak lazim untuk struk transfer m-banking (lazimnya portrait).');
    } else if (aspectRatio >= 1.2 && aspectRatio <= 2.5) {
      score += 0.15;
      reasons.push('Orientasi tangkapan layar portrait sesuai standar m-banking.');
    }
  }

  if (!lower) {
    reasons.push('Tidak ada teks transaksi yang terbaca oleh ML Kit di perangkat.');
  }

  const matchedNegatives = SOCIAL_MEDIA_NEGATIVE_CUES.filter((kw) => containsKeyword(lower, kw));
  if (matchedNegatives.length > 0) {
    score -= 0.65;
    reasons.push(
      `Terdeteksi elemen media sosial / video streaming (${matchedNegatives.slice(0, 3).join(', ')}), bukan bukti transfer perbankan.`
    );
  }

  for (const provider of BANK_SIGNATURES) {
    if (provider.keywords.some((kw) => containsKeyword(lower, kw))) {
      bankDetected = provider.name;
      detectedCategory = provider.category;
      score += 0.25;
      reasons.push(`Terdeteksi provider: ${provider.name}.`);
      break;
    }
  }

  const hasSuccessStatus = TRANSACTION_STATUS_INDICATORS.some((kw) => containsKeyword(lower, kw));
  if (hasSuccessStatus) {
    score += 0.30;
    reasons.push('Ditemukan konfirmasi status transaksi berhasil/sukses.');
  }

  const matchedDetails = FINANCIAL_DETAIL_INDICATORS.filter((kw) => containsKeyword(lower, kw));
  if (matchedDetails.length >= 3) {
    score += 0.25;
    reasons.push(`Ditemukan rincian transaksi finansial (${matchedDetails.slice(0, 3).join(', ')}).`);
  } else if (matchedDetails.length >= 1) {
    score += 0.15;
    reasons.push(`Ditemukan indikator transaksi (${matchedDetails.slice(0, 2).join(', ')}).`);
  }

  if (!bankDetected && hasSuccessStatus && matchedDetails.length >= 2 && matchedNegatives.length === 0) {
    score += 0.20;
    detectedCategory = 'bank_transfer_receipt';
    reasons.push('Teridentifikasi pola struk transfer perbankan nasional.');
  }

  const detectedAmount = extractDetectedAmountFromText(normalized, options.expectedAmount);
  let amountMatched: boolean | null = null;
  if (options.expectedAmount && options.expectedAmount > 0) {
    if (detectedAmount !== null) {
      amountMatched =
        detectedAmount >= options.expectedAmount * 0.9 &&
        detectedAmount <= options.expectedAmount * 3.0;
      reasons.push(
        amountMatched
          ? `Nominal terdeteksi Rp ${detectedAmount.toLocaleString('id-ID')} sesuai estimasi patungan.`
          : `Nominal terdeteksi Rp ${detectedAmount.toLocaleString('id-ID')} berbeda dari estimasi patungan Rp ${options.expectedAmount.toLocaleString('id-ID')} (perlu cek Host).`
      );
    } else {
      amountMatched = false;
      reasons.push('Nominal transfer tidak terbaca otomatis, perlu verifikasi manual Host.');
    }
  }

  const confidence = Math.max(0.01, Math.min(0.99, Number(score.toFixed(2))));
  const isValid = confidence >= threshold && matchedNegatives.length === 0;

  if (isValid && detectedCategory === 'invalid_non_receipt') {
    detectedCategory = 'bank_transfer_receipt';
  }

  return {
    engine: 'mlkit-on-device',
    isValid,
    confidence,
    detectedCategory: isValid ? detectedCategory : 'invalid_non_receipt',
    bankDetected: isValid ? bankDetected : undefined,
    detectedAmount: isValid ? detectedAmount : null,
    amountMatched: isValid ? amountMatched : null,
    reasons,
    processingTimeMs,
    extractedSnippet: normalized.slice(0, 250)
  };
}

function getNativeMlKitModule(): RNMLKitTextRecognitionNative | null {
  if (Platform.OS === 'web') return null;
  try {
    return requireOptionalNativeModule<RNMLKitTextRecognitionNative>('RNMLKitTextRecognition');
  } catch {
    return null;
  }
}

/**
 * Returns true when native ML Kit text recognition is linked in the running binary (APK / dev build).
 * Returns false safely in Expo Go and Web.
 */
export function isOnDeviceOcrAvailable(): boolean {
  return getNativeMlKitModule() !== null;
}

/**
 * Runs on-device ML Kit text recognition on Android/iOS builds, falling back safely
 * when running inside Expo Go or Web where the native module is absent.
 */
export async function verifyReceiptOnDevice(
  imageUri: string,
  options: AnalyzeReceiptTextOptions = {}
): Promise<OnDeviceOcrOutcome> {
  if (Platform.OS === 'web') {
    return { available: false, reason: 'web-platform' };
  }

  const mlkitModule = getNativeMlKitModule();
  if (!mlkitModule || typeof mlkitModule.recognizeText !== 'function') {
    return { available: false, reason: 'native-module-unavailable' };
  }

  const startedAt = Date.now();
  try {
    const result = await mlkitModule.recognizeText(imageUri);
    const processingTimeMs = Math.max(1, Date.now() - startedAt);
    const summary = analyzeReceiptText(result?.text || '', options, processingTimeMs);
    return { available: true, summary };
  } catch (err: any) {
    return {
      available: false,
      reason: 'ocr-failed',
      error: err?.message || 'ML Kit on-device OCR gagal memproses gambar.'
    };
  }
}
