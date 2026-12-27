import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { createId, ensurePlayer, ensureTables, getSql } from './_db.js';
import { getAuthPlayerId } from './_auth.js';
import { getErrorMessage } from './_errors.js';
import { formatLevelDraftSource, parseRatingText, RATING_FORMAT_ERROR, readLevelDraftSource } from '../shared/balanceLabDraft.js';
import { compactRewardNotifications } from './_notificationRetention.js';

const DAILY_SUBMISSION_LIMIT = 10;
const MAX_PENDING_SUBMISSIONS = 20;
const MAX_LEVEL_NAME_LENGTH = 120;
const MAX_DIFFICULTY_LENGTH = 12;
const MAX_CODE_LENGTH = 60_000;
const APPROVED_SUBMISSION_COINS = 5000;
const APPROVED_SUBMISSION_EXPERIENCE = 50;

function getRequiredPlayerId(req: VercelRequest, res: VercelResponse) {
  const playerId = getAuthPlayerId(req);
  if (!playerId) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return playerId;
}

function readText(value: unknown, maxLength: number) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function extractSubmissionDraft(source: string) {
  try { return readLevelDraftSource(source); } catch { return null; }
}

function buildSubmissionCode(draft: Record<string, unknown>, contributor: string) {
  return formatLevelDraftSource({ ...draft, rating: draft.rating, contributor });
}

function attributeSubmissionCode(source: unknown, contributor: string) {
  if (typeof source !== 'string') return '';
  const parsed = extractSubmissionDraft(source);
  return parsed ? buildSubmissionCode(parsed.draft, contributor) : source;
}

function hasAdminAccess(value: unknown) {
  if (typeof value !== 'string') return false;
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 8) return false;
  const expected = Buffer.from(password);
  const provided = Buffer.from(value);
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

function requireAdmin(req: VercelRequest, res: VercelResponse) {
  if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 8) {
    res.status(503).json({ error: '请在Vercel设置新的ADMIN_PASSWORD（至少8个字符），审核功能暂不可用。' });
    return false;
  }
  if (hasAdminAccess(req.body?.password)) return true;
  res.status(401).json({ error: 'admin password incorrect' });
  return false;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    await ensureTables();
    const sql = getSql();
    const action = req.body?.action;

    if (action === 'submit') {
      const playerId = getRequiredPlayerId(req, res);
      if (!playerId) return;
      await ensurePlayer(playerId);

      const rawSubmissionCode = typeof req.body?.submissionCode === 'string' ? req.body.submissionCode.trim() : '';
      if (rawSubmissionCode.length > MAX_CODE_LENGTH) {
        return res.status(400).json({ error: 'level submission is too large' });
      }
      const parsed = extractSubmissionDraft(rawSubmissionCode);
      const submittedDraft = parsed?.draft;
      const levelName = readText(submittedDraft?.levelName, MAX_LEVEL_NAME_LENGTH);
      const difficulty = readText(submittedDraft?.difficulty, MAX_DIFFICULTY_LENGTH);
      if (!levelName || !['EZ', 'HD', 'IN', 'AT'].includes(difficulty) || !submittedDraft) {
        return res.status(400).json({ error: 'invalid level submission' });
      }
      const rating = parseRatingText(parsed?.ratingText);
      if (rating == null || rating !== submittedDraft.rating) return res.status(400).json({ error: RATING_FORMAT_ERROR });

      const accountRows = await sql`SELECT username FROM user_accounts WHERE player_id=${playerId} LIMIT 1`;
      const submitterUsername = readText(accountRows[0]?.username, 64) || 'unknown';
      const submissionCode = buildSubmissionCode(submittedDraft, submitterUsername);
      if (submissionCode.length > MAX_CODE_LENGTH) return res.status(400).json({ error: 'level submission is too large' });
      const submissionId = createId('level_submission');
      const dayRows = await sql`SELECT TO_CHAR(NOW() AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS submission_day`;
      const submissionDay = String(dayRows[0]?.submission_day ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(submissionDay)) {
        return res.status(500).json({ error: 'failed to resolve submission day' });
      }
      const result = await sql.transaction(tx => [
        tx`SELECT player_id FROM player_wallet WHERE player_id=${playerId} FOR UPDATE`,
        tx`WITH allowance AS (
          INSERT INTO player_daily_level_submission_limits (player_id, submission_day, submitted_count)
          SELECT ${playerId}, ${submissionDay}::date, 1
          WHERE (SELECT COUNT(*) FROM level_submissions WHERE player_id=${playerId}) < ${MAX_PENDING_SUBMISSIONS}
          ON CONFLICT (player_id) DO UPDATE
            SET submission_day=EXCLUDED.submission_day, submitted_count=CASE
              WHEN player_daily_level_submission_limits.submission_day=EXCLUDED.submission_day
                THEN player_daily_level_submission_limits.submitted_count+1 ELSE 1 END
            WHERE player_daily_level_submission_limits.submission_day<>EXCLUDED.submission_day
              OR player_daily_level_submission_limits.submitted_count < ${DAILY_SUBMISSION_LIMIT}
          RETURNING submitted_count
        )
        INSERT INTO level_submissions (
          submission_id, player_id, submitter_username, level_name, difficulty, submission_code, submitted_at
        )
        SELECT
          ${submissionId}, ${playerId}, ${submitterUsername}, ${levelName}, ${difficulty}, ${submissionCode}, NOW()
        FROM allowance
        RETURNING submitted_at, (SELECT submitted_count FROM allowance) AS submitted_count
        `,
      ]) as unknown[][];
      const inserted = result[1] as Array<{ submitted_count: number; submitted_at: unknown }>;
      if (inserted.length === 0) {
        return res.status(429).json({ error: `每日最多投稿 ${DAILY_SUBMISSION_LIMIT} 关，待审核投稿最多 ${MAX_PENDING_SUBMISSIONS} 关；请等待审核或次日再试。` });
      }
      return res.status(201).json({
        ok: true,
        remainingToday: Math.max(0, DAILY_SUBMISSION_LIMIT - Number(inserted[0]?.submitted_count ?? DAILY_SUBMISSION_LIMIT)),
        submittedAt: inserted[0]?.submitted_at ?? null,
      });
    }

    if (action === 'list') {
      if (!requireAdmin(req, res)) return;
      const rows = await sql`
        SELECT submission_id, submitter_username, level_name, difficulty, submission_code, submitted_at
        FROM level_submissions
        ORDER BY submitted_at DESC
        LIMIT 200
      `;
      const submissions = rows.map(row => {
        const submitter = String(row.submitter_username);
        return {
          id: String(row.submission_id),
          submitter,
          levelName: String(row.level_name),
          difficulty: String(row.difficulty),
          code: attributeSubmissionCode(row.submission_code, submitter),
          submittedAt: row.submitted_at instanceof Date ? row.submitted_at.toISOString() : String(row.submitted_at),
        };
      });
      return res.json({ submissions });
    }

    if (action === 'review') {
      if (!requireAdmin(req, res)) return;
      const submissionId = readText(req.body?.submissionId, 120);
      if (!submissionId) return res.status(400).json({ error: 'invalid submission id' });
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        return res.status(400).json({ error: 'invalid review decision' });
      }

      if (decision === 'rejected') {
        const deleted = await sql`DELETE FROM level_submissions WHERE submission_id=${submissionId} RETURNING submission_id`;
        return res.json({ ok: true, removed: deleted.length > 0, decision });
      }

      const notificationId = createId('level_approved');
      const reviewed = await sql`
        WITH submitted AS (
          DELETE FROM level_submissions
          WHERE submission_id=${submissionId}
          RETURNING player_id, level_name, difficulty
        ),
        rewarded AS (
          UPDATE player_wallet wallet
          SET coins=wallet.coins + ${APPROVED_SUBMISSION_COINS},
              experience=COALESCE(wallet.experience, 0) + ${APPROVED_SUBMISSION_EXPERIENCE},
              updated_at=NOW()
          FROM submitted
          WHERE wallet.player_id=submitted.player_id
          RETURNING wallet.player_id
        ),
        notified AS (
          INSERT INTO player_notifications (notification_id, player_id, notification_type, payload)
          SELECT
            ${notificationId},
            player_id,
            'level_submission_approved',
            jsonb_build_object(
              'levelName', level_name,
              'difficulty', difficulty,
              'coins', ${APPROVED_SUBMISSION_COINS}::integer,
              'experience', ${APPROVED_SUBMISSION_EXPERIENCE}::integer
            )
          FROM submitted
          RETURNING notification_id
        )
        SELECT
          (SELECT COUNT(*)::int FROM submitted) AS removed,
          (SELECT COUNT(*)::int FROM rewarded) AS rewarded,
          (SELECT notification_id FROM notified LIMIT 1) AS notification_id,
          (SELECT player_id FROM submitted LIMIT 1) AS player_id
      `;
      const row = reviewed[0];
      if (Number(row?.removed ?? 0) > 0) await sql.transaction(tx => [
        tx`SELECT player_id FROM player_wallet WHERE player_id=${row.player_id} FOR UPDATE`,
        compactRewardNotifications(tx, String(row.player_id)),
      ]);
      return res.json({
        ok: true,
        removed: Number(row?.removed ?? 0) > 0,
        rewarded: Number(row?.rewarded ?? 0) > 0,
        decision,
      });
    }

    return res.status(400).json({ error: 'bad action' });
  } catch (error: unknown) {
    console.error('Level submission error:', error);
    return res.status(500).json({ error: getErrorMessage(error) });
  }
}
