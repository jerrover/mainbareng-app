import { Hono } from 'hono';
import { z } from 'zod';
import { supabase } from '../db/supabase';
import { authMiddleware, AuthVariables } from '../middleware/auth';

export const chatRouter = new Hono<{ Variables: AuthVariables }>();

const sessionIdParamSchema = z.object({
  id: z.string().uuid({ message: 'Parameter session_id harus berupa UUID yang valid.' })
});

const sendMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, { message: 'Pesan tidak boleh kosong.' })
    .max(500, { message: 'Pesan maksimal 500 karakter.' })
});

async function verifySessionMembership(sessionId: string, userId: string) {
  const { data: session, error: sessionErr } = await supabase
    .from('sessions')
    .select('id, host_id, status')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessionErr) throw sessionErr;
  if (!session) {
    return { ok: false as const, status: 404 as const, message: 'Sesi tidak ditemukan.' };
  }

  if (session.host_id === userId) {
    return { ok: true as const, session };
  }

  const { data: participant, error: partErr } = await supabase
    .from('session_participants')
    .select('id')
    .eq('session_id', sessionId)
    .eq('user_id', userId)
    .neq('attendance_status', 'CANCELLED')
    .maybeSingle();

  if (partErr) throw partErr;
  if (!participant) {
    return {
      ok: false as const,
      status: 403 as const,
      message: 'Akses ditolak: hanya peserta sesi yang bisa membuka obrolan.'
    };
  }

  return { ok: true as const, session };
}

function formatMessageRow(row: any, hostId: string) {
  const profile = Array.isArray(row?.profiles) ? row.profiles[0] : row?.profiles;
  return {
    id: row.id,
    session_id: row.session_id,
    user_id: row.user_id,
    sender_name: profile?.full_name || 'Pemain Mabar',
    sender_avatar_url: profile?.avatar_url || null,
    is_host: row.user_id === hostId,
    message: row.message,
    created_at: row.created_at
  };
}

// GET /api/sessions/messages/summary - Lightweight unread summary across user's active sessions
chatRouter.get('/messages/summary', authMiddleware, async (c) => {
  const user = c.get('user');

  try {
    const [hostedRes, joinedRes] = await Promise.all([
      supabase
        .from('sessions')
        .select('id')
        .eq('host_id', user.id)
        .in('status', ['OPEN', 'LOCKED', 'IN_PROGRESS']),
      supabase
        .from('session_participants')
        .select('session_id, sessions!inner(status)')
        .eq('user_id', user.id)
        .neq('attendance_status', 'CANCELLED')
        .in('sessions.status', ['OPEN', 'LOCKED', 'IN_PROGRESS'])
    ]);

    if (hostedRes.error) throw hostedRes.error;
    if (joinedRes.error) throw joinedRes.error;

    const sessionIdSet = new Set<string>();
    (hostedRes.data || []).forEach((s: any) => {
      if (s?.id) sessionIdSet.add(s.id);
    });
    (joinedRes.data || []).forEach((p: any) => {
      if (p?.session_id) sessionIdSet.add(p.session_id);
    });

    const activeIds = Array.from(sessionIdSet);
    if (activeIds.length === 0) {
      return c.json({ success: true, recent_messages: [] });
    }

    const { data: msgRows, error: msgErr } = await supabase
      .from('session_messages')
      .select('session_id, created_at')
      .in('session_id', activeIds)
      .neq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200);

    if (msgErr) throw msgErr;

    return c.json({
      success: true,
      recent_messages: msgRows || []
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        message: 'Gagal memuat ringkasan obrolan sesi.',
        error: err.message
      },
      500
    );
  }
});

// GET /api/sessions/:id/messages - Fetch latest 50 messages for joined participants
chatRouter.get('/:id/messages', authMiddleware, async (c) => {
  const paramParse = sessionIdParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json(
      { success: false, message: paramParse.error.issues[0]?.message || 'Invalid session id' },
      400
    );
  }

  const user = c.get('user');
  const sessionId = paramParse.data.id;
  const rawLimit = Number(c.req.query('limit') || 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 50;

  try {
    const access = await verifySessionMembership(sessionId, user.id);
    if (!access.ok) {
      return c.json({ success: false, message: access.message }, access.status);
    }

    const { data, error } = await supabase
      .from('session_messages')
      .select('id, session_id, user_id, message, created_at, profiles:user_id(full_name, avatar_url)')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;

    const chronological = [...(data || [])]
      .reverse()
      .map((row) => formatMessageRow(row, access.session.host_id));

    const canSend =
      access.session.status !== 'COMPLETED' && access.session.status !== 'CANCELLED';

    return c.json({
      success: true,
      can_send: canSend,
      messages: chronological
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        message: 'Gagal memuat obrolan sesi.',
        error: err.message
      },
      500
    );
  }
});

// POST /api/sessions/:id/messages - Send a message to the session chat room
chatRouter.post('/:id/messages', authMiddleware, async (c) => {
  const paramParse = sessionIdParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json(
      { success: false, message: paramParse.error.issues[0]?.message || 'Invalid session id' },
      400
    );
  }

  let rawBody: any;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Format JSON tidak valid.' }, 400);
  }

  const bodyParse = sendMessageSchema.safeParse(rawBody);
  if (!bodyParse.success) {
    return c.json(
      {
        success: false,
        message: bodyParse.error.issues[0]?.message || 'Pesan tidak valid.'
      },
      400
    );
  }

  const user = c.get('user');
  const sessionId = paramParse.data.id;

  try {
    const access = await verifySessionMembership(sessionId, user.id);
    if (!access.ok) {
      return c.json({ success: false, message: access.message }, access.status);
    }

    if (access.session.status === 'COMPLETED' || access.session.status === 'CANCELLED') {
      return c.json(
        {
          success: false,
          message: 'Obrolan sudah ditutup karena sesi telah selesai atau dibatalkan.'
        },
        400
      );
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('session_messages')
      .insert({
        session_id: sessionId,
        user_id: user.id,
        message: bodyParse.data.message
      })
      .select('id, session_id, user_id, message, created_at, profiles:user_id(full_name, avatar_url)')
      .single();

    if (insertErr) throw insertErr;

    return c.json(
      {
        success: true,
        message: formatMessageRow(inserted, access.session.host_id)
      },
      201
    );
  } catch (err: any) {
    return c.json(
      {
        success: false,
        message: 'Gagal mengirim pesan.',
        error: err.message
      },
      500
    );
  }
});
