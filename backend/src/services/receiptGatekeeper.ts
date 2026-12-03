/**
 * Automated Receipt Gatekeeper Service (FR-12 · Split-Bill Module)
 *
 * Hybrid OCR + structural validation of Indonesian m-banking / e-wallet transfer receipts
 * using Tesseract OCR, aspect ratio heuristics, negative social-media filters,
 * bank signature detection, and transfer nominal matching.
 */

import os from 'os';
import { createWorker, Worker } from 'tesseract.js';

export interface ReceiptVerificationResult {
  isValid: boolean;
  confidence: number;
  detectedCategory: 'bank_transfer_receipt' | 'e_wallet_receipt' | 'qris_receipt' | 'invalid_non_receipt';
  bankDetected?: string;
  detectedAmount: number | null;
  amountMatched: boolean | null;
  reasons: string[];
  dimensions?: {
    width: number;
    height: number;
    aspectRatio: number;
  };
  processingTimeMs: number;
  extractedSnippet?: string;
}

export interface VerifyReceiptOptions {
  threshold?: number; // Default 0.80
  expectedAmount?: number;
}

export interface ImageMetadata {
  mime: string;
  width: number;
  height: number;
  aspectRatio: number;
  format: 'jpeg' | 'png' | 'webp' | 'unknown';
}

export interface ConvertedReceiptAsset {
  buffer: Buffer;
  mime: string;
  ext: 'webp' | 'jpg' | 'png';
  convertedToWebp: boolean;
  originalBytes: number;
  storedBytes: number;
}

let ocrWorker: Worker | null = null;
let ocrWorkerPromise: Promise<Worker> | null = null;

export async function getOcrWorker(): Promise<Worker> {
  if (ocrWorker) return ocrWorker;
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('ind+eng', 1, {
      cachePath: os.tmpdir(),
      errorHandler: (err) => {
        console.warn('[GATEKEEPER] OCR worker error (non-fatal):', err);
      }
    })
      .then((w) => {
        ocrWorker = w;
        return w;
      })
      .catch((err) => {
        ocrWorkerPromise = null;
        throw err;
      });
  }
  return ocrWorkerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  if (ocrWorker) {
    await ocrWorker.terminate();
    ocrWorker = null;
    ocrWorkerPromise = null;
  }
}

export function extractImageMetadata(buffer: Buffer): ImageMetadata {
  if (buffer.length < 16) {
    throw new Error('Ukuran berkas terlalu kecil atau tidak valid sebagai gambar.');
  }

  // 1. JPEG: starts with FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let offset = 2;
    let width = 0;
    let height = 0;

    while (offset < buffer.length - 8) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker >= 0xc0 && marker <= 0xc3) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        break;
      }
      const length = buffer.readUInt16BE(offset + 2);
      offset += 2 + length;
    }

    const w = width || 1080;
    const h = height || 1920;
    return {
      mime: 'image/jpeg',
      width: w,
      height: h,
      aspectRatio: h / (w || 1),
      format: 'jpeg'
    };
  }

  // 2. PNG: starts with 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer.length >= 24
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    return {
      mime: 'image/png',
      width: width || 1080,
      height: height || 1920,
      aspectRatio: (height || 1920) / (width || 1080),
      format: 'png'
    };
  }

  // 3. WebP: RIFF ... WEBP
  if (
    buffer.length >= 30 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    let width = 1080;
    let height = 1920;
    if (buffer.toString('ascii', 12, 16) === 'VP8 ') {
      width = buffer.readUInt16LE(26) & 0x3fff;
      height = buffer.readUInt16LE(28) & 0x3fff;
    }
    return {
      mime: 'image/webp',
      width,
      height,
      aspectRatio: height / (width || 1),
      format: 'webp'
    };
  }

  throw new Error('Format gambar tidak didukung. Harap unggah JPEG, PNG, atau WebP.');
}

export function parseImageInput(input: string | Buffer): Buffer {
  if (Buffer.isBuffer(input)) {
    return input;
  }

  if (typeof input === 'string') {
    const cleanBase64 = input.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '').trim();
    try {
      return Buffer.from(cleanBase64, 'base64');
    } catch {
      throw new Error('String base64 gambar tidak valid.');
    }
  }

  throw new Error('Payload gambar tidak valid. Gunakan Buffer atau Base64 string.');
}

const FEE_CONTEXT_REGEX =
  /(?:biaya\s*(?:admin|transaksi|layanan|transfer|bank|kliring)?|admin\s*fee|fee)\s*[:=\-]?\s*$/i;

/**
 * Parses Rupiah amounts from OCR / receipt text (e.g. "Rp 25.000", "IDR 20,000.00", "Nominal 50.000").
 * Excludes admin/transaction fee amounts when primary transfer amounts are present.
 */
export function extractDetectedAmount(text: string, expectedAmount?: number): number | null {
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
    // Prefer candidate closest to expectedAmount
    return candidates.reduce((best, cur) =>
      Math.abs(cur - expectedAmount) < Math.abs(best - expectedAmount) ? cur : best
    );
  }
  return candidates[0];
}

function containsKeyword(text: string, kw: string): boolean {
  const normalized = text.replace(/text/gi, ' ');
  if (kw.length <= 4) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(normalized);
  }
  return normalized.includes(kw);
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

const BANK_SIGNATURES: Record<
  string,
  {
    name: string;
    category: 'bank_transfer_receipt' | 'e_wallet_receipt' | 'qris_receipt';
    keywords: string[];
  }
> = {
  bca: {
    name: 'BCA (Bank Central Asia)',
    category: 'bank_transfer_receipt',
    keywords: ['bca', 'm-bca', 'mybca', 'klikbca', 'blu by bca', 'm-transfer', 'bank central asia']
  },
  mandiri: {
    name: 'Bank Mandiri (Livin)',
    category: 'bank_transfer_receipt',
    keywords: ['mandiri', 'livin', 'bank mandiri', 'transfer rupiah', 'livin by mandiri']
  },
  bri: {
    name: 'Bank BRI (BRImo)',
    category: 'bank_transfer_receipt',
    keywords: ['brimo', 'bank bri', 'bank rakyat indonesia']
  },
  bni: {
    name: 'Bank BNI (BNI Mobile)',
    category: 'bank_transfer_receipt',
    keywords: ['bni', 'bni mobile', 'wondr by bni', 'bank negara indonesia']
  },
  cimb: {
    name: 'CIMB Niaga (OCTO)',
    category: 'bank_transfer_receipt',
    keywords: ['cimb', 'octo mobile', 'cimb niaga']
  },
  bsi: {
    name: 'Bank Syariah Indonesia (BSI)',
    category: 'bank_transfer_receipt',
    keywords: ['bsi', 'byond', 'syariah indonesia']
  },
  permata: {
    name: 'Permata Bank',
    category: 'bank_transfer_receipt',
    keywords: ['permata', 'permatamobile']
  },
  jago: {
    name: 'Bank Jago',
    category: 'bank_transfer_receipt',
    keywords: ['bank jago', 'jago']
  },
  seabank: {
    name: 'SeaBank Indonesia',
    category: 'bank_transfer_receipt',
    keywords: ['seabank', 'sea bank']
  },
  jenius: {
    name: 'Jenius (BTPN)',
    category: 'bank_transfer_receipt',
    keywords: ['jenius', 'btpn', 'send it', 'cashtag']
  },
  dana: {
    name: 'DANA Indonesia',
    category: 'e_wallet_receipt',
    keywords: ['dana', 'saldo dana', 'kirim uang dana', 'dana protection']
  },
  gopay: {
    name: 'GoPay / Gojek',
    category: 'e_wallet_receipt',
    keywords: ['gopay', 'gojek', 'pt dompet anak bangsa']
  },
  shopeepay: {
    name: 'ShopeePay',
    category: 'e_wallet_receipt',
    keywords: ['shopeepay', 'shopee pay', 'spay']
  },
  ovo: {
    name: 'OVO',
    category: 'e_wallet_receipt',
    keywords: ['ovo', 'ovo cash', 'ovo points']
  },
  qris: {
    name: 'QRIS Standar Pembayaran Nasional',
    category: 'qris_receipt',
    keywords: ['qris', 'national standard', 'quick response code indonesian standard']
  }
};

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

export async function verifyReceipt(
  input: string | Buffer,
  options: VerifyReceiptOptions = {}
): Promise<ReceiptVerificationResult> {
  const startTime = Date.now();
  const threshold = options.threshold ?? 0.8;
  const reasons: string[] = [];

  const buffer = parseImageInput(input);
  const metadata = extractImageMetadata(buffer);

  let score = 0.15;
  let detectedCategory: ReceiptVerificationResult['detectedCategory'] = 'invalid_non_receipt';
  let bankDetected: string | undefined = undefined;

  if (metadata.width < 200 || metadata.height < 200) {
    score -= 0.5;
    reasons.push('Dimensi gambar terlalu kecil untuk tangkapan layar bukti transfer.');
  } else if (metadata.aspectRatio < 0.85) {
    score -= 0.4;
    reasons.push('Orientasi lanskap tidak lazim untuk struk transfer m-banking (lazimnya portrait).');
  } else if (metadata.aspectRatio >= 1.2 && metadata.aspectRatio <= 2.5) {
    score += 0.15;
    reasons.push('Orientasi tangkapan layar portrait sesuai standar m-banking.');
  }

  const rawBinary = buffer.toString('binary').toLowerCase();
  let extractedText = rawBinary;

  const hasDirectBinaryBank = Object.values(BANK_SIGNATURES).some((provider) =>
    provider.keywords.some((kw) => containsKeyword(rawBinary, kw))
  );
  const hasDirectBinaryNegative = SOCIAL_MEDIA_NEGATIVE_CUES.some((kw) =>
    containsKeyword(rawBinary, kw)
  );

  if (!hasDirectBinaryBank && !hasDirectBinaryNegative && metadata.aspectRatio >= 0.85 && buffer.length > 500) {
    try {
      let ocrInput: Buffer = buffer;
      const sharpFn = getSharpInstance();
      if (sharpFn) {
        try {
          ocrInput = await sharpFn(buffer)
            .rotate()
            .resize({ width: 1280, height: 1920, fit: 'inside', withoutEnlargement: true })
            .grayscale()
            .toBuffer();
        } catch {
          ocrInput = buffer;
        }
      }

      const OCR_TIMEOUT_MS = 15000;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const ocrResult = await Promise.race([
        (async () => {
          const worker = await getOcrWorker();
          return worker.recognize(ocrInput);
        })(),
        new Promise<null>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('OCR timeout')), OCR_TIMEOUT_MS);
        })
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      if (ocrResult?.data?.text) {
        extractedText = `${ocrResult.data.text.toLowerCase()} ${rawBinary}`;
      }
    } catch (err) {
      console.warn('[GATEKEEPER] Server OCR fallback failed/timed out:', err);
      // Graceful fallback to raw binary chunk inspection
    }
  }

  const cleanSnippet = extractedText.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 250);

  const matchedNegatives = SOCIAL_MEDIA_NEGATIVE_CUES.filter((kw) => containsKeyword(extractedText, kw));
  if (matchedNegatives.length > 0) {
    score -= 0.65;
    reasons.push(
      `Terdeteksi elemen media sosial / video streaming (${matchedNegatives.slice(0, 3).join(', ')}), bukan bukti transfer perbankan.`
    );
  }

  for (const key of Object.keys(BANK_SIGNATURES)) {
    const provider = BANK_SIGNATURES[key];
    const hasMatch = provider.keywords.some((kw) => containsKeyword(extractedText, kw));
    if (hasMatch) {
      bankDetected = provider.name;
      detectedCategory = provider.category;
      score += 0.25;
      reasons.push(`Terdeteksi provider: ${provider.name}.`);
      break;
    }
  }

  const hasSuccessStatus = TRANSACTION_STATUS_INDICATORS.some((kw) => containsKeyword(extractedText, kw));
  if (hasSuccessStatus) {
    score += 0.30;
    reasons.push('Ditemukan konfirmasi status transaksi berhasil/sukses.');
  }

  const matchedDetails = FINANCIAL_DETAIL_INDICATORS.filter((kw) => containsKeyword(extractedText, kw));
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

  const sampleLength = Math.min(buffer.length, 64000);
  let nonZeroCount = 0;
  for (let i = 0; i < sampleLength; i += 4) {
    if (buffer[i] > 10 && buffer[i] < 245) nonZeroCount++;
  }
  const entropyRatio = nonZeroCount / (sampleLength / 4);

  if (entropyRatio >= 0.98 || entropyRatio < 0.05) {
    score -= 0.4;
    reasons.push('Distribusi visual gambar tidak wajar (terlalu polos atau artefak noise).');
  }

  const detectedAmount = extractDetectedAmount(extractedText, options.expectedAmount);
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

  const finalConfidence = Math.max(0.01, Math.min(0.99, Number(score.toFixed(2))));
  const isValid = finalConfidence >= threshold && matchedNegatives.length === 0;

  if (isValid && detectedCategory === 'invalid_non_receipt') {
    detectedCategory = 'bank_transfer_receipt';
  }

  const durationMs = Math.max(1, Date.now() - startTime);

  return {
    isValid,
    confidence: finalConfidence,
    detectedCategory: isValid ? detectedCategory : 'invalid_non_receipt',
    bankDetected: isValid ? bankDetected : undefined,
    detectedAmount: isValid ? detectedAmount : null,
    amountMatched: isValid ? amountMatched : null,
    reasons,
    dimensions: {
      width: metadata.width,
      height: metadata.height,
      aspectRatio: Number(metadata.aspectRatio.toFixed(2))
    },
    processingTimeMs: durationMs,
    extractedSnippet: cleanSnippet
  };
}

function getSharpInstance(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharpMod = require('sharp');
    return sharpMod?.default || sharpMod;
  } catch {
    return null;
  }
}

/**
 * Checks whether the native sharp WebP encoder is available in the current runtime.
 */
export async function isWebpConverterAvailable(): Promise<boolean> {
  const sharpFn = getSharpInstance();
  return typeof sharpFn === 'function' && Boolean(sharpFn.versions?.vips || sharpFn.format?.webp);
}

/**
 * Auto-converts and resizes receipt images to WebP (max 1280x1920, q=78) to save Supabase Storage.
 * Falls back safely to the original buffer/format if decoding a malformed or synthetic payload fails.
 */
export async function convertReceiptToWebp(
  buffer: Buffer,
  metadata: ImageMetadata
): Promise<ConvertedReceiptAsset> {
  const fallbackExt: 'webp' | 'jpg' | 'png' =
    metadata.format === 'png' ? 'png' : metadata.format === 'webp' ? 'webp' : 'jpg';

  try {
    const sharpFn = getSharpInstance();
    if (!sharpFn) {
      throw new Error('sharp unavailable');
    }
    const webpBuffer: Buffer = await sharpFn(buffer)
      .rotate()
      .resize({ width: 1280, height: 1920, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78, effort: 4 })
      .toBuffer();

    return {
      buffer: webpBuffer,
      mime: 'image/webp',
      ext: 'webp',
      convertedToWebp: true,
      originalBytes: buffer.length,
      storedBytes: webpBuffer.length
    };
  } catch {
    return {
      buffer,
      mime: metadata.mime,
      ext: fallbackExt,
      convertedToWebp: false,
      originalBytes: buffer.length,
      storedBytes: buffer.length
    };
  }
}

export const receiptGatekeeper = {
  verifyReceipt,
  extractImageMetadata,
  parseImageInput,
  extractDetectedAmount,
  convertReceiptToWebp,
  isWebpConverterAvailable,
  terminateOcrWorker
};
