import type { TransactionSqlClient } from './_db.js';

export function compactRewardNotifications(tx: TransactionSqlClient, playerId?: string) {
  // Keep 99 recent notices and one summary. Rewards were already paid; this only compacts messages.
  return tx.query(`WITH ranked AS (
      SELECT notification_id, player_id, ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY created_at DESC, notification_id DESC) AS rank
      FROM player_notifications WHERE read_at IS NULL
        AND notification_type IN ('level_submission_approved','endless_weekly_champion')
        AND ($1::text IS NULL OR player_id=$1::text)
    ), overflow AS (
      SELECT notification_id,player_id FROM ranked WHERE rank>99
    ), removed AS (
      DELETE FROM player_notifications WHERE notification_id IN (SELECT notification_id FROM overflow)
        OR (notification_type='reward_summary' AND player_id IN (SELECT player_id FROM overflow))
      RETURNING notification_id,player_id,notification_type,payload,created_at
    ) INSERT INTO player_notifications(notification_id,player_id,notification_type,payload,created_at)
    SELECT 'reward_summary:' || md5(string_agg(notification_id,',' ORDER BY notification_id)),player_id,'reward_summary',
      jsonb_build_object('count',SUM(CASE WHEN notification_type='reward_summary' THEN COALESCE((payload->>'count')::bigint,1) ELSE 1 END),
        'coins',SUM(COALESCE((payload->>'coins')::bigint,0)),
        'experience',SUM(COALESCE((payload->>'experience')::bigint,0))),MIN(created_at)
    FROM removed GROUP BY player_id`, [playerId ?? null]);
}
