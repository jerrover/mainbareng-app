import { Hono } from 'hono';
import { z } from 'zod';
import { supabase } from '../db/supabase';
import { authMiddleware, AuthVariables } from '../middleware/auth';
import { receiptGatekeeper } from '../services/receiptGatekeeper';

export const receiptRouter = new Hono<{ Variables: AuthVariables }>();

const sessionIdParamSchema = z.object({
  id: z.string().uuid({ message: 'Parameter session_id harus berupa UUID yang valid.' })
});

const patchReceiptParamsSchema = z.object({
  id: z.string().uuid({ message: 'Parameter session_id harus berupa UUID yang valid.' }),
  targetUserId: z.string().uuid({ message: 'Parameter targetUserId harus berupa UUID yang valid.' })
});

const verifyReceiptJsonSchema = z.object({
  image: z.string(),
  amount: z.number().positive().optional(),
  threshold: z.number().min(0).max(1).optional()
});

const onDeviceOcrSchema = z
  .object({
    engine: z.string().optional(),
    isValid: z.boolean(),
    confidence: z.number().min(0).max(1),
    detectedCategory: z.string().optional(),
    bankDetected: z.string().optional(),
    detectedAmount: z.number().nullable().optional(),
    reasons: z.array(z.string()).optional()
  })
  .optional();

const uploadSessionReceiptSchema = z.object({
  image: z.string().min(16, { message: 'Gambar struk wajib dikirim.' }),
  threshold: z.number().min(0).max(1).optional(),
  on_device_ocr: onDeviceOcrSchema
});

const hostVerifyReceiptSchema = z.object({
  payment_status: z.enum(['VERIFIED', 'REJECTED'])
});

// GET /api/receipts/health
receiptRouter.get('/health', async (c) => {
  const webpConverterReady = await receiptGatekeeper.isWebpConverterAvailable();
  return c.json({
    status: 'ok',
    service: 'automated-receipt-gatekeeper',
    featureId: 'FR-12',
    threshold: 0.8,
    storageFormat: 'webp',
    webpConverterReady,
    supportedMimes: ['image/jpeg', 'image/png', 'image/webp']
  });
});

// POST /api/receipts/verify - Stateless OCR Gatekeeper verification
receiptRouter.post('/verify', async (c) => {
  const contentType = c.req.header('content-type') || '';

  try {
    let imageBuffer: Buffer;
    let expectedAmount: number | undefined;
    let customThreshold: number | undefined;

    if (contentType.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      const file = body['receipt'] || body['image'];

      if (!file || !(file instanceof File)) {
        return c.json(
          {
            success: false,
            error: 'MISSING_FILE',
            message: 'Berkas receipt atau image wajib disertakan.'
          },
          400
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      imageBuffer = Buffer.from(arrayBuffer);
      if (body['amount']) expectedAmount = Number(body['amount']);
      if (body['threshold']) customThreshold = Number(body['threshold']);
    } else {
      const rawJson = await c.req.json().catch(() => null);
      if (!rawJson) {
        return c.json(
          { success: false, error: 'INVALID_JSON', message: 'Format request body harus JSON valid.' },
          400
        );
      }

      const parseResult = verifyReceiptJsonSchema.safeParse(rawJson);
      if (!parseResult.success) {
        return c.json(
          {
            success: false,
            error: 'VALIDATION_ERROR',
            message: parseResult.error.issues?.[0]?.message || 'Validasi payload gagal.'
          },
          400
        );
      }

      const { image, amount, threshold } = parseResult.data;
      imageBuffer = receiptGatekeeper.parseImageInput(image);
      expectedAmount = amount;
      customThreshold = threshold;
    }

    const result = await receiptGatekeeper.verifyReceipt(imageBuffer, {
      threshold: customThreshold,
      expectedAmount
    });

    if (!result.isValid) {
      return c.json(
        {
          success: false,
          error: 'INVALID_RECEIPT',
          message:
            'Gambar yang diunggah bukan bukti transfer yang valid. Gunakan screenshot bukti transfer asli.',
          data: result
        },
        422
      );
    }

    return c.json(
      {
        success: true,
        message: 'Bukti transfer terverifikasi valid.',
        data: result
      },
      200
    );
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: 'GATEKEEPER_ERROR',
        message: err.message || 'Terjadi kesalahan saat memproses gambar.'
      },
      400
    );
  }
});

// GET /api/receipts/sessions/:id - List payment receipt statuses for a session
receiptRouter.get('/sessions/:id', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionIdParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message }, 400);
  }
  const sessionId = paramParse.data.id;

  try {
    const { data: session, error: sessErr } = await supabase
      .from('sessions')
      .select('id, host_id, estimated_cost_total, max_slots')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessErr) return c.json({ success: false, error: sessErr.message }, 500);
    if (!session) return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);

    const isHost = session.host_id === authUser.id;
    const { data: myPart } = await supabase
      .from('session_participants')
      .select('id')
      .eq('session_id', sessionId)
      .eq('user_id', authUser.id)
      .neq('attendance_status', 'CANCELLED')
      .maybeSingle();

    if (!isHost && !myPart) {
      return c.json({ success: false, error: 'Akses ditolak: kamu bukan peserta sesi ini.' }, 403);
    }

    const { data: receipts, error: recErr } = await supabase
      .from('session_payment_receipts')
      .select('*')
      .eq('session_id', sessionId);

    if (recErr) {
      // Graceful response if migration 007 hasn't been applied to live Supabase yet
      if (recErr.code === '42P01' || recErr.message?.toLowerCase().includes('session_payment_receipts')) {
        return c.json({ success: true, data: [], storage_ready: false }, 200);
      }
      return c.json({ success: false, error: recErr.message }, 500);
    }

    const enriched = await Promise.all(
      (receipts || []).map(async (row: any) => {
        let signedUrl: string | null = null;
        if (row.receipt_path && (isHost || row.user_id === authUser.id)) {
          try {
            const { data: urlData } = await supabase.storage
              .from('receipts')
              .createSignedUrl(row.receipt_path, 3600);
            signedUrl = urlData?.signedUrl ?? null;
          } catch {
            signedUrl = null;
          }
        }
        return {
          ...row,
          signed_url: signedUrl
        };
      })
    );

    return c.json({ success: true, data: enriched, storage_ready: true }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// POST /api/receipts/sessions/:id/upload - Upload & run OCR gatekeeper for participant payment
receiptRouter.post('/sessions/:id/upload', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionIdParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message }, 400);
  }
  const sessionId = paramParse.data.id;

  const rawJson = await c.req.json().catch(() => null);
  const bodyParse = uploadSessionReceiptSchema.safeParse(rawJson);
  if (!bodyParse.success) {
    return c.json(
      { success: false, error: bodyParse.error.issues[0]?.message || 'Payload gambar tidak valid.' },
      400
    );
  }

  try {
    const { data: session, error: sessErr } = await supabase
      .from('sessions')
      .select('id, host_id, status, estimated_cost_total, max_slots')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessErr) return c.json({ success: false, error: sessErr.message }, 500);
    if (!session) return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    if (session.status === 'CANCELLED') {
      return c.json({ success: false, error: 'Sesi sudah dibatalkan.' }, 400);
    }

    const { data: myPart } = await supabase
      .from('session_participants')
      .select('id')
      .eq('session_id', sessionId)
      .eq('user_id', authUser.id)
      .neq('attendance_status', 'CANCELLED')
      .maybeSingle();

    if (!myPart) {
      return c.json({ success: false, error: 'Kamu belum terdaftar di sesi ini.' }, 403);
    }

    const expectedAmount =
      session.estimated_cost_total > 0
        ? Math.round(session.estimated_cost_total / Math.max(session.max_slots || 1, 1))
        : 0;

    const imageBuffer = receiptGatekeeper.parseImageInput(bodyParse.data.image);
    const meta = receiptGatekeeper.extractImageMetadata(imageBuffer);
    const threshold = bodyParse.data.threshold ?? 0.8;
    const clientOcr = bodyParse.data.on_device_ocr;
    const canUseOnDeviceResult =
      Boolean(clientOcr?.isValid) &&
      (clientOcr?.confidence ?? 0) >= threshold &&
      meta.format !== 'unknown' &&
      meta.width >= 200 &&
      meta.height >= 200 &&
      meta.aspectRatio >= 0.85;

    let ocrResult;
    if (canUseOnDeviceResult && clientOcr) {
      const detectedAmount =
        typeof clientOcr.detectedAmount === 'number' && clientOcr.detectedAmount > 0
          ? clientOcr.detectedAmount
          : null;
      const amountMatched =
        expectedAmount > 0
          ? detectedAmount !== null
            ? detectedAmount >= expectedAmount * 0.9 && detectedAmount <= expectedAmount * 3.0
            : false
          : null;
      ocrResult = {
        isValid: true,
        confidence: clientOcr.confidence,
        detectedCategory:
          clientOcr.detectedCategory === 'e_wallet_receipt' ||
          clientOcr.detectedCategory === 'qris_receipt'
            ? clientOcr.detectedCategory
            : ('bank_transfer_receipt' as const),
        bankDetected: clientOcr.bankDetected,
        detectedAmount,
        amountMatched,
        reasons: clientOcr.reasons?.length
          ? clientOcr.reasons
          : ['Terverifikasi oleh ML Kit OCR on-device.'],
        dimensions: {
          width: meta.width,
          height: meta.height,
          aspectRatio: Number(meta.aspectRatio.toFixed(2))
        },
        processingTimeMs: 1
      };
    } else {
      ocrResult = await receiptGatekeeper.verifyReceipt(imageBuffer, {
        threshold,
        expectedAmount: expectedAmount > 0 ? expectedAmount : undefined
      });
    }

    if (!ocrResult.isValid) {
      return c.json(
        {
          success: false,
          error: 'INVALID_RECEIPT',
          message:
            'Bukti bayar invalid. Coba kirim ulang fotomu ya—bisa jadi gambarnya kurang jelas, kepotong, atau nominal transfernya nggak terbaca.',
          data: ocrResult
        },
        422
      );
    }

    // Human-in-the-loop rule: auto-verify only if amount matches (or session has no fixed split cost)
    const paymentStatus: 'VERIFIED' | 'PENDING_HOST' =
      expectedAmount <= 0 || ocrResult.amountMatched === true ? 'VERIFIED' : 'PENDING_HOST';

    const storedAsset = await receiptGatekeeper.convertReceiptToWebp(imageBuffer, meta);
    const receiptPath = `${sessionId}/${authUser.id}/receipt_${Date.now()}.${storedAsset.ext}`;

    // Store private compressed WebP image in Supabase Storage 'receipts' bucket
    const { error: uploadErr } = await supabase.storage
      .from('receipts')
      .upload(receiptPath, storedAsset.buffer, {
        contentType: storedAsset.mime,
        upsert: true
      });

    const storedPath = uploadErr ? null : receiptPath;
    const nowIso = new Date().toISOString();

    const { data: savedRow, error: upsertErr } = await supabase
      .from('session_payment_receipts')
      .upsert(
        {
          session_id: sessionId,
          user_id: authUser.id,
          receipt_path: storedPath,
          payment_status: paymentStatus,
          ocr_valid: ocrResult.isValid,
          ocr_confidence: ocrResult.confidence,
          bank_detected: ocrResult.bankDetected || null,
          detected_amount: ocrResult.detectedAmount,
          expected_amount: expectedAmount > 0 ? expectedAmount : null,
          reasons: ocrResult.reasons,
          verified_by: null,
          verified_at: paymentStatus === 'VERIFIED' ? nowIso : null,
          updated_at: nowIso
        },
        { onConflict: 'session_id,user_id' }
      )
      .select()
      .maybeSingle();

    if (upsertErr) {
      return c.json(
        {
          success: true,
          message: 'Bukti bayar terbaca, namun gagal disimpan ke server. Coba lagi sebentar ya.',
          storage_warning: upsertErr.message,
          data: {
            payment_status: paymentStatus,
            ocr: ocrResult
          }
        },
        200
      );
    }

    return c.json(
      {
        success: true,
        message:
          paymentStatus === 'VERIFIED'
            ? 'Bukti transfer kamu sudah diverifikasi dan pembayaranmu tercatat lunas.'
            : 'Bukti transfer kamu sudah masuk dan sedang menunggu konfirmasi Host.',
        data: {
          receipt: savedRow,
          ocr: ocrResult
        }
      },
      200
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal memproses bukti transfer.' }, 400);
  }
});

// PATCH /api/receipts/sessions/:id/participants/:targetUserId - Host manual verification override
receiptRouter.patch('/sessions/:id/participants/:targetUserId', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = patchReceiptParamsSchema.safeParse({
    id: c.req.param('id'),
    targetUserId: c.req.param('targetUserId')
  });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message }, 400);
  }
  const { id: sessionId, targetUserId } = paramParse.data;

  const rawJson = await c.req.json().catch(() => null);
  const bodyParse = hostVerifyReceiptSchema.safeParse(rawJson);
  if (!bodyParse.success) {
    return c.json({ success: false, error: 'Status harus VERIFIED atau REJECTED.' }, 400);
  }

  try {
    const { data: session, error: sessErr } = await supabase
      .from('sessions')
      .select('id, host_id')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessErr) return c.json({ success: false, error: sessErr.message }, 500);
    if (!session) return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    if (session.host_id !== authUser.id) {
      return c.json({ success: false, error: 'Hanya Host yang bisa memverifikasi pembayaran.' }, 403);
    }

    const nowIso = new Date().toISOString();
    const { data: updated, error: upsertErr } = await supabase
      .from('session_payment_receipts')
      .upsert(
        {
          session_id: sessionId,
          user_id: targetUserId,
          payment_status: bodyParse.data.payment_status,
          verified_by: authUser.id,
          verified_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: 'session_id,user_id' }
      )
      .select()
      .maybeSingle();

    if (upsertErr) return c.json({ success: false, error: upsertErr.message }, 500);

    return c.json({ success: true, data: updated }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
