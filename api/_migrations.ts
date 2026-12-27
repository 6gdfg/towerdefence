import { INITIAL_PLAYER_COINS, INITIAL_PLAYER_DIAMONDS } from '../shared/unlocks.js';

export type DatabaseMigration = {
  id: string;
  description: string;
  statements: string[];
};

export const DATABASE_MIGRATIONS: DatabaseMigration[] = [
  {
    id: '001_initial_td_schema',
    description: 'Create tower defence player, economy, chest, unlock, and ranking tables',
    statements: [
      `CREATE TABLE IF NOT EXISTS players (
        player_id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS user_accounts (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        player_id TEXT NOT NULL REFERENCES players(player_id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS player_progress (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        level_id TEXT NOT NULL,
        max_star INTEGER CHECK (max_star BETWEEN 0 AND 3),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (player_id, level_id)
      )`,
      `CREATE TABLE IF NOT EXISTS player_wallet (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        coins BIGINT DEFAULT ${INITIAL_PLAYER_COINS},
        magic_keys INTEGER DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS inventory_shards (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        tower_type TEXT NOT NULL,
        shards BIGINT DEFAULT 0,
        PRIMARY KEY (player_id, tower_type)
      )`,
      `CREATE TABLE IF NOT EXISTS tower_levels (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        tower_type TEXT NOT NULL,
        level INTEGER DEFAULT 1,
        PRIMARY KEY (player_id, tower_type)
      )`,
      `CREATE TABLE IF NOT EXISTS chests (
        chest_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES players(player_id),
        status TEXT CHECK (status IN ('locked','unlocking','ready','opened')) DEFAULT 'locked',
        awarded_at TIMESTAMPTZ DEFAULT NOW(),
        unlock_start_at TIMESTAMPTZ,
        unlock_ready_at TIMESTAMPTZ,
        duration_seconds INTEGER DEFAULT 3600,
        chest_type TEXT DEFAULT 'common' CHECK (chest_type IN ('common','rare','epic','legendary')),
        coin_reward INTEGER DEFAULT 0,
        open_result JSONB
      )`,
      `CREATE TABLE IF NOT EXISTS unlocked_items (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        item_id TEXT NOT NULL,
        unlocked BOOLEAN DEFAULT TRUE,
        unlocked_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (player_id, item_id)
      )`,
      `ALTER TABLE player_wallet ADD COLUMN IF NOT EXISTS magic_keys INTEGER DEFAULT 0`,
      `ALTER TABLE chests ADD COLUMN IF NOT EXISTS duration_seconds INTEGER DEFAULT 3600`,
      `ALTER TABLE chests ADD COLUMN IF NOT EXISTS chest_type TEXT DEFAULT 'common'`,
      `ALTER TABLE chests ADD COLUMN IF NOT EXISTS coin_reward INTEGER DEFAULT 0`,
      `ALTER TABLE chests ADD COLUMN IF NOT EXISTS open_result JSONB`,
      `ALTER TABLE chests ALTER COLUMN duration_seconds SET DEFAULT 3600`,
      `CREATE INDEX IF NOT EXISTS idx_user_accounts_player ON user_accounts(player_id)`,
      `CREATE INDEX IF NOT EXISTS idx_prog_player ON player_progress(player_id)`,
      `CREATE INDEX IF NOT EXISTS idx_shards_player ON inventory_shards(player_id)`,
      `CREATE INDEX IF NOT EXISTS idx_levels_player ON tower_levels(player_id)`,
      `CREATE INDEX IF NOT EXISTS idx_chests_player ON chests(player_id)`,
      `CREATE INDEX IF NOT EXISTS idx_chests_player_status ON chests(player_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_unlocked_items_player ON unlocked_items(player_id)`,
    ],
  },
  {
    id: '002_initial_player_wallet_coins',
    description: 'Set new player wallet initial coins to 1000',
    statements: [
      `ALTER TABLE player_wallet ALTER COLUMN coins SET DEFAULT ${INITIAL_PLAYER_COINS}`,
      `UPDATE player_wallet w
        SET coins = ${INITIAL_PLAYER_COINS}, updated_at = NOW()
        WHERE w.coins = 0
          AND NOT EXISTS (
            SELECT 1 FROM player_progress p WHERE p.player_id = w.player_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM chests c WHERE c.player_id = w.player_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM inventory_shards s WHERE s.player_id = w.player_id AND s.shards <> 0
          )
          AND NOT EXISTS (
            SELECT 1 FROM tower_levels t WHERE t.player_id = w.player_id AND t.level <> 1
          )`,
    ],
  },
  {
    id: '003_legendary_chests',
    description: 'Allow legendary chest type',
    statements: [
      `ALTER TABLE chests DROP CONSTRAINT IF EXISTS chests_chest_type_check`,
      `ALTER TABLE chests ADD CONSTRAINT chests_chest_type_check CHECK (chest_type IN ('common','rare','epic','legendary'))`,
    ],
  },
  {
    id: '004_remove_puff_shroom_default_unlock',
    description: 'Remove puff shroom from mistaken default unlocks',
    statements: [
      `DELETE FROM unlocked_items WHERE item_id = 'puffShroom'`,
    ],
  },
  {
    id: '005_in_full_health_clear',
    description: 'Track IN full-health clears for hidden AT unlocks',
    statements: [
      `ALTER TABLE player_progress ADD COLUMN IF NOT EXISTS in_full_health_clear BOOLEAN DEFAULT FALSE`,
      `UPDATE player_progress SET in_full_health_clear = FALSE WHERE in_full_health_clear IS NULL`,
    ],
  },
  {
    id: '006_challenges_diamonds_at_rewards',
    description: 'Add diamonds and AT clear tracking',
    statements: [
      `ALTER TABLE player_wallet ADD COLUMN IF NOT EXISTS diamonds INTEGER DEFAULT ${INITIAL_PLAYER_DIAMONDS}`,
      `UPDATE player_wallet SET diamonds = ${INITIAL_PLAYER_DIAMONDS} WHERE diamonds IS NULL`,
      `ALTER TABLE player_wallet ALTER COLUMN diamonds SET DEFAULT ${INITIAL_PLAYER_DIAMONDS}`,
      `ALTER TABLE player_progress ADD COLUMN IF NOT EXISTS at_cleared BOOLEAN DEFAULT FALSE`,
      `UPDATE player_progress SET at_cleared = FALSE WHERE at_cleared IS NULL`,
    ],
  },
  {
    id: '007_player_study_progress',
    description: 'Store compact per-player study progress and mistake records',
    statements: [
      `CREATE TABLE IF NOT EXISTS player_study_progress (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        progress JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
    ],
  },
  {
    id: '008_player_tasks_and_experience',
    description: 'Add task progress and experience currency',
    statements: [
      `ALTER TABLE player_wallet ADD COLUMN IF NOT EXISTS experience BIGINT DEFAULT 0`,
      `UPDATE player_wallet SET experience = 0 WHERE experience IS NULL`,
      `CREATE TABLE IF NOT EXISTS player_task_progress (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        progress JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
    ],
  },
  {
    id: '009_player_garden',
    description: 'Add persistent garden plots and seed inventory',
    statements: [
      `CREATE TABLE IF NOT EXISTS player_garden (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        plant_seeds INTEGER NOT NULL DEFAULT 0 CHECK (plant_seeds >= 0),
        chest_seeds INTEGER NOT NULL DEFAULT 0 CHECK (chest_seeds >= 0),
        unlocked_plots INTEGER NOT NULL DEFAULT 8 CHECK (unlocked_plots >= 8),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS garden_plots (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        plot_index INTEGER NOT NULL CHECK (plot_index >= 0),
        seed_type TEXT NOT NULL CHECK (seed_type IN ('plant','chest')),
        target_item TEXT,
        planted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ready_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (player_id, plot_index)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_garden_plots_player_ready ON garden_plots(player_id, ready_at)`,
    ],
  },
  {
    id: '010_garden_upgrades',
    description: 'Add efficiency and luck levels to player gardens',
    statements: [
      `ALTER TABLE player_garden ADD COLUMN IF NOT EXISTS efficiency_level INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE player_garden ADD COLUMN IF NOT EXISTS luck_level INTEGER NOT NULL DEFAULT 1`,
      `UPDATE player_garden SET efficiency_level=1 WHERE efficiency_level IS NULL OR efficiency_level < 1`,
      `UPDATE player_garden SET luck_level=1 WHERE luck_level IS NULL OR luck_level < 1`,
    ],
  },
  {
    id: '011_player_release_reads',
    description: 'Record which deployment announcements each player has read',
    statements: [
      `CREATE TABLE IF NOT EXISTS player_release_reads (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        release_version TEXT NOT NULL,
        read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (player_id, release_version)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_player_release_reads_player ON player_release_reads(player_id)`,
    ],
  },
  {
    id: '012_level_submissions',
    description: 'Store player-authored balance lab level submissions for review',
    statements: [
      `CREATE TABLE IF NOT EXISTS level_submissions (
        submission_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES players(player_id),
        submitter_username TEXT NOT NULL,
        level_name TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        submission_code TEXT NOT NULL,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS player_daily_level_submission_limits (
        player_id TEXT NOT NULL REFERENCES players(player_id),
        submission_day DATE NOT NULL,
        submitted_count SMALLINT NOT NULL DEFAULT 0 CHECK (submitted_count BETWEEN 0 AND 10),
        PRIMARY KEY (player_id, submission_day)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_level_submissions_player_time ON level_submissions(player_id, submitted_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_level_submissions_time ON level_submissions(submitted_at DESC)`,
    ],
  },
  {
    id: '013_compact_player_release_reads',
    description: 'Keep only each player latest acknowledged release announcement',
    statements: [
      `WITH ranked AS (
        SELECT ctid, ROW_NUMBER() OVER (
          PARTITION BY player_id
          ORDER BY read_at DESC, release_version DESC
        ) AS row_number
        FROM player_release_reads
      )
      DELETE FROM player_release_reads reads
      USING ranked
      WHERE reads.ctid = ranked.ctid AND ranked.row_number > 1`,
    ],
  },
  {
    id: '014_player_notifications',
    description: 'Store unread player notifications such as approved level rewards',
    statements: [
      `CREATE TABLE IF NOT EXISTS player_notifications (
        notification_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES players(player_id),
        notification_type TEXT NOT NULL,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        read_at TIMESTAMPTZ
      )`,
      `CREATE INDEX IF NOT EXISTS idx_player_notifications_unread
        ON player_notifications(player_id, created_at ASC) WHERE read_at IS NULL`,
    ],
  },
  {
    id: '015_fractional_diamonds_and_notification_cleanup',
    description: 'Support half-diamond rewards and remove acknowledged player notifications',
    statements: [
      `ALTER TABLE player_wallet
        ALTER COLUMN diamonds TYPE NUMERIC(12,1) USING diamonds::NUMERIC(12,1)`,
      `ALTER TABLE player_wallet ALTER COLUMN diamonds SET DEFAULT ${INITIAL_PLAYER_DIAMONDS}`,
      `DELETE FROM player_notifications WHERE read_at IS NOT NULL`,
    ],
  },
  {
    id: '016_shop_purchases',
    description: 'Store coin-funded shop redemptions and their credential records',
    statements: [
      `CREATE TABLE IF NOT EXISTS shop_purchases (
        purchase_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES players(player_id),
        product_id TEXT NOT NULL,
        price_coins BIGINT NOT NULL DEFAULT 0,
        purchase_channel TEXT NOT NULL DEFAULT 'direct',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_shop_purchases_player ON shop_purchases(player_id, created_at DESC)`,
    ],
  },
  {
    id: '017_endless_mode_claims',
    description: 'Store one active or settled endless run per player',
    statements: [
      `CREATE TABLE IF NOT EXISTS endless_mode_claims (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        run_id TEXT NOT NULL,
        waves_cleared INTEGER NOT NULL DEFAULT 0,
        reward_coins BIGINT NOT NULL DEFAULT 0,
        chest_types JSONB NOT NULL DEFAULT '[]'::jsonb,
        chest_inventory_full BOOLEAN NOT NULL DEFAULT FALSE,
        claim_status TEXT NOT NULL DEFAULT 'active' CHECK (claim_status IN ('active','complete')),
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    ],
  },
  {
    id: '018_endless_weekly_ranking',
    description: 'Store current weekly endless records and an idempotent settlement cursor',
    statements: [
      `CREATE TABLE IF NOT EXISTS endless_ranking_state (
        singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton=TRUE),
        week_start DATE NOT NULL
      )`,
      `INSERT INTO endless_ranking_state (singleton, week_start)
        VALUES (TRUE, date_trunc('week', (NOW() AT TIME ZONE 'Asia/Shanghai') + INTERVAL '1 day')::date - 1)
        ON CONFLICT (singleton) DO NOTHING`,
      `CREATE TABLE IF NOT EXISTS endless_weekly_records (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id),
        best_waves INTEGER NOT NULL CHECK (best_waves > 0),
        achieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_endless_weekly_ranking
        ON endless_weekly_records(best_waves DESC, achieved_at ASC, player_id ASC)`,
    ],
  },
  {
    id: '019_campaign_clear_claims',
    description: 'Remember recent campaign clear responses for safe settlement retries',
    statements: [
      `CREATE TABLE IF NOT EXISTS campaign_clear_claims (
        player_id TEXT NOT NULL REFERENCES players(player_id) ON DELETE CASCADE,
        clear_id TEXT NOT NULL,
        response JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (player_id, clear_id)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_campaign_clear_claims_recent ON campaign_clear_claims(player_id, created_at DESC)`,
    ],
  },
  {
    id: '020_reward_sessions',
    description: 'Bound reward claims to one server-issued campaign and practice session per player',
    statements: [
      `CREATE TABLE IF NOT EXISTS campaign_runs (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id) ON DELETE CASCADE,
        run_id TEXT NOT NULL,
        config JSONB NOT NULL,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed BOOLEAN NOT NULL DEFAULT FALSE
      )`,
      `CREATE TABLE IF NOT EXISTS practice_runs (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id) ON DELETE CASCADE,
        run_id TEXT NOT NULL,
        questions JSONB NOT NULL,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        response JSONB
      )`,
    ],
  },
  {
    id: '021_daily_shop',
    description: 'Store only each player current daily shop and four purchase flags',
    statements: [
      `CREATE TABLE IF NOT EXISTS player_daily_shop (
        player_id TEXT PRIMARY KEY REFERENCES players(player_id) ON DELETE CASCADE,
        shop_date DATE NOT NULL,
        products JSONB NOT NULL CHECK (jsonb_typeof(products)='array' AND jsonb_array_length(products)=4),
        purchased_mask SMALLINT NOT NULL DEFAULT 0 CHECK (purchased_mask BETWEEN 0 AND 15)
      )`,
    ],
  },
  {
    id: '022_remove_study',
    description: 'Remove retired vocabulary progress, practice sessions and task data',
    statements: [
      `DROP TABLE IF EXISTS player_study_progress, practice_runs`,
      `UPDATE player_task_progress
        SET progress = progress - ARRAY['browseSeen', 'weeklyBrowseSeen', 'browse', 'practice', 'weeklyBrowse', 'weeklyPractice', 'weeklyKey']::text[]
        WHERE jsonb_typeof(progress) = 'object'
          AND progress ?| ARRAY['browseSeen', 'weeklyBrowseSeen', 'browse', 'practice', 'weeklyBrowse', 'weeklyPractice', 'weeklyKey']::text[]`,
    ],
  },
  {
    id: '023_remove_magic_keys',
    description: 'Remove the retired magic key balance',
    statements: [`ALTER TABLE player_wallet DROP COLUMN IF EXISTS magic_keys`],
  },
  {
    id: '024_endless_cloud_save',
    description: 'Keep one replaceable battle snapshot on the existing endless run',
    statements: [
      `ALTER TABLE endless_mode_claims ADD COLUMN IF NOT EXISTS save_data JSONB,
        ADD COLUMN IF NOT EXISTS saved_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS save_revision INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ`,
    ],
  },
  {
    id: '025_battle_task_damage',
    description: 'Keep one bounded damage report per active battle for idempotent weekly tasks',
    statements: [
      `ALTER TABLE campaign_runs ADD COLUMN IF NOT EXISTS task_report JSONB,
        ADD COLUMN IF NOT EXISTS task_recorded BOOLEAN NOT NULL DEFAULT FALSE`,
      `ALTER TABLE endless_mode_claims ADD COLUMN IF NOT EXISTS task_report JSONB,
        ADD COLUMN IF NOT EXISTS task_recorded BOOLEAN NOT NULL DEFAULT FALSE`,
    ],
  },
  {
    id: '026_compact_submission_allowances',
    description: 'Keep only the latest daily submission allowance per player',
    statements: [
      `DELETE FROM player_daily_level_submission_limits older USING player_daily_level_submission_limits newer
        WHERE older.player_id=newer.player_id AND older.submission_day < newer.submission_day`,
      `ALTER TABLE player_daily_level_submission_limits DROP CONSTRAINT player_daily_level_submission_limits_pkey,
        ADD PRIMARY KEY(player_id)`,
    ],
  },
  {
    id: '027_endless_experience',
    description: 'Remember endless experience rewards for idempotent settlement',
    statements: [`ALTER TABLE endless_mode_claims ADD COLUMN IF NOT EXISTS reward_experience BIGINT NOT NULL DEFAULT 0`],
  },
];
