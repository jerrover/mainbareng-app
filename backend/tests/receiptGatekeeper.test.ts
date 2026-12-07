import sharp from 'sharp';
import app from '../src/index';
import { supabase } from '../src/db/supabase';
import {
  extractDetectedAmount,
  receiptGatekeeper
} from '../src/services/receiptGatekeeper';

jest.mock('../src/db/supabase', () => {
  return {
    supabase: {
      from: jest.fn(),
      rpc: jest.fn(),
      storage: {
        from: jest.fn()
      },
      auth: {
        getUser: jest.fn()
      }
    }
  };
});

/**
 * Generates a synthetic valid portrait PNG buffer (720x1280) with embedded text chunk
 * so extractImageMetadata + rawBinary heuristic match cleanly in unit tests without WASM overhead.
 */
function createSyntheticPortraitPng(embeddedText: string): Buffer {
  const header = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG sig
    0x00, 0x00, 0x00, 0x0d, // IHDR length
    0x49, 0x48, 0x44, 0x52, // IHDR
    0x00, 0x00, 0x02, 0xd0, // width = 720
    0x00, 0x00, 0x05, 0x00, // height = 1280
    0x08, 0x06, 0x00, 0x00, 0x00
  ]);

  const textBuf = Buffer.from(embeddedText, 'utf8');
  // Alternating low/high bytes so entropy ratio is realistic (~0.5)
  const payload = Buffer.alloc(600);
  for (let i = 0; i < payload.length; i++) {
    payload[i] = i % 2 === 0 ? 0x00 : 0x55;
  }
  return Buffer.concat([header, textBuf, payload]);
}

function createQueryBuilder(result: any) {
  const builder: any = {
    select: jest.fn().mockReturnThis(),
    upsert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    neq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(result),
    maybeSingle: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject?: any) => Promise.resolve(result).then(resolve, reject)
  };
  return builder;
}

describe('FR-12 Receipt Gatekeeper OCR & Session Upload Flow', () => {
  const mockFrom = supabase.from as jest.Mock;
  const mockStorageFrom = (supabase as any).storage.from as jest.Mock;
  const mockGetUser = supabase.auth.getUser as jest.Mock;

  const SESSION_ID = '11111111-1111-4111-8111-111111111111';
  const HOST_ID = '22222222-2222-4222-8222-222222222222';
  const PLAYER_ID = '33333333-3333-4333-8333-333333333333';

  afterAll(async () => {
    await receiptGatekeeper.terminateOcrWorker();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: PLAYER_ID, email: 'player@test.com' } },
      error: null
    });
    mockStorageFrom.mockReturnValue({
      upload: jest.fn().mockResolvedValue({ data: { path: 'receipts/mock.png' }, error: null }),
      createSignedUrl: jest.fn().mockResolvedValue({ data: { signedUrl: 'https://signed.mock/url' }, error: null })
    });
  });

  it('extractDetectedAmount parses Rupiah strings accurately', () => {
    expect(extractDetectedAmount('m-Transfer BCA berhasil Rp 25.000 kepada Budi')).toBe(25000);
    expect(extractDetectedAmount('Nominal: IDR 120,000.00 status sukses')).toBe(120000);
    expect(extractDetectedAmount('tanpa nominal apapun')).toBeNull();
  });

  it('accepts valid BCA portrait receipt with matching expected amount', async () => {
    const buf = createSyntheticPortraitPng(
      'BCA m-Transfer berhasil ke rekening 1234567890 nominal Rp 25.000 tanggal 02/12'
    );
    const res = await receiptGatekeeper.verifyReceipt(buf, { expectedAmount: 25000 });
    expect(res.isValid).toBe(true);
    expect(res.bankDetected).toContain('BCA');
    expect(res.detectedAmount).toBe(25000);
    expect(res.amountMatched).toBe(true);
  });

  it('rejects YouTube / social media screenshot via POST /api/receipts/verify with 422', async () => {
    const buf = createSyntheticPortraitPng('YouTube Subscribe 12K subscribers Views komentar');
    const b64 = `data:image/png;base64,${buf.toString('base64')}`;

    const res = await app.request('/api/receipts/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: b64 })
    });

    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toBe('INVALID_RECEIPT');
  });

  it('auto-verifies session upload when receipt is valid & amount matches expected patungan', async () => {
    const buf = createSyntheticPortraitPng(
      'Bank Mandiri Livin transfer berhasil ke rekening tujuan nominal Rp 20.000 id transaksi 9981'
    );
    const b64 = `data:image/png;base64,${buf.toString('base64')}`;

    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: {
            id: SESSION_ID,
            host_id: HOST_ID,
            status: 'OPEN',
            estimated_cost_total: 200000,
            max_slots: 10
          },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: { id: 'part-1' }, error: null });
      }
      if (table === 'session_payment_receipts') {
        return createQueryBuilder({
          data: {
            id: 'rec-1',
            session_id: SESSION_ID,
            user_id: PLAYER_ID,
            payment_status: 'VERIFIED',
            detected_amount: 20000
          },
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/receipts/sessions/${SESSION_ID}/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-jwt'
      },
      body: JSON.stringify({ image: b64 })
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.ocr.amountMatched).toBe(true);
    expect(body.data.receipt.payment_status).toBe('VERIFIED');
  });

  it('rejects non-host manual verification override with 403', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: { id: SESSION_ID, host_id: HOST_ID },
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/receipts/sessions/${SESSION_ID}/participants/${PLAYER_ID}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer player-token'
      },
      body: JSON.stringify({ payment_status: 'VERIFIED' })
    });

    expect(res.status).toBe(403);
  });

  it('allows host to reject a previously auto-verified receipt with REJECTED status', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: HOST_ID, email: 'host@test.com' } },
      error: null
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: { id: SESSION_ID, host_id: HOST_ID },
          error: null
        });
      }
      if (table === 'session_payment_receipts') {
        return createQueryBuilder({
          data: {
            id: 'rec-1',
            session_id: SESSION_ID,
            user_id: PLAYER_ID,
            payment_status: 'REJECTED',
            verified_by: HOST_ID
          },
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/receipts/sessions/${SESSION_ID}/participants/${PLAYER_ID}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer host-token'
      },
      body: JSON.stringify({ payment_status: 'REJECTED' })
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.payment_status).toBe('REJECTED');
    expect(body.data.verified_by).toBe(HOST_ID);
  });

  it('auto-converts real PNG receipt buffers to compressed WebP before storage upload', async () => {
    const pngBuffer = await sharp({
      create: {
        width: 720,
        height: 1280,
        channels: 3,
        background: { r: 245, g: 247, b: 250 }
      }
    })
      .png()
      .toBuffer();

    const meta = receiptGatekeeper.extractImageMetadata(pngBuffer);
    const converted = await receiptGatekeeper.convertReceiptToWebp(pngBuffer, meta);

    expect(converted.convertedToWebp).toBe(true);
    expect(converted.mime).toBe('image/webp');
    expect(converted.ext).toBe('webp');
    expect(converted.buffer.toString('ascii', 0, 4)).toBe('RIFF');
    expect(converted.buffer.toString('ascii', 8, 12)).toBe('WEBP');
    expect(converted.storedBytes).toBeLessThanOrEqual(converted.originalBytes);
  });

  it('falls back safely when sharp cannot decode synthetic bytes', async () => {
    const syntheticPng = createSyntheticPortraitPng('BCA Transfer Berhasil Rp 25.000');
    const meta = receiptGatekeeper.extractImageMetadata(syntheticPng);
    const converted = await receiptGatekeeper.convertReceiptToWebp(syntheticPng, meta);

    expect(converted.convertedToWebp).toBe(false);
    expect(converted.mime).toBe('image/png');
    expect(converted.ext).toBe('png');
    expect(converted.buffer).toBe(syntheticPng);
  });

  it('ignores Biaya Admin Rp 2.500 and selects primary transfer amount Rp 450.000', () => {
    const receiptText = 'Transfer Berhasil\nNominal Rp 450.000\nBiaya Admin Rp 2.500';
    const detected = receiptGatekeeper.extractDetectedAmount(receiptText, 50000);
    expect(detected).toBe(450000);
  });
});
