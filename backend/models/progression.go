package models

import "time"

// Warcraft Logs data synced for the progression dashboard. Everything is
// scoped to a KrankenPrep team (never shared per guild) and tagged with the
// source it came from, so data from a private-logs connection can't reach
// another team and can be purged if that connection is removed.

const (
	WCLSourcePublic  = "public"
	WCLSourcePrivate = "private"
)

// WCLReport is one Warcraft Logs report attached to the team's guild.
type WCLReport struct {
	ID         uint      `json:"id" gorm:"primaryKey"`
	TeamID     uint      `json:"team_id" gorm:"uniqueIndex:idx_wcl_report_team_code;not null"`
	Code       string    `json:"code" gorm:"uniqueIndex:idx_wcl_report_team_code;not null"`
	Title      string    `json:"title"`
	ZoneID     uint      `json:"zone_id" gorm:"index"`
	GuildTagID uint      `json:"guild_tag_id"` // WCL team tag, 0 = untagged
	StartTime  time.Time `json:"start_time"`
	EndTime    time.Time `json:"end_time"`
	// Final reports are no longer being logged to and are never refetched.
	Final     bool      `json:"final"`
	Source    string    `json:"source"`
	FetchedAt time.Time `json:"fetched_at"`
}

// WCLFight is one boss pull within a report. The same pull can appear in
// several reports when more than one raider uploads a log; duplicates are
// merged when stats are computed, not here.
type WCLFight struct {
	ID          uint   `json:"id" gorm:"primaryKey"`
	TeamID      uint   `json:"team_id" gorm:"index:idx_wcl_fight_team_encounter;not null"`
	ReportCode  string `json:"report_code" gorm:"index;not null"`
	FightID     int    `json:"fight_id"`
	EncounterID uint   `json:"encounter_id" gorm:"index:idx_wcl_fight_team_encounter"`
	Difficulty  int    `json:"difficulty"` // WCL: 3 normal, 4 heroic, 5 mythic
	Kill        bool   `json:"kill"`
	// Encounter progress remaining, 0-100 (accounts for phases).
	FightPercentage         float64   `json:"fight_percentage"`
	BossPercentage          float64   `json:"boss_percentage"`
	LastPhase               int       `json:"last_phase"` // phase id within the encounter, 0 = none
	LastPhaseName           string    `json:"last_phase_name"`
	LastPhaseIsIntermission bool      `json:"last_phase_is_intermission"`
	StartAt                 time.Time `json:"start_at"`
	EndAt                   time.Time `json:"end_at"`
	AverageItemLevel        float64   `json:"average_item_level"`
	Size                    int       `json:"size"`
	Source                  string    `json:"source"`
}

// TeamPullSync tracks pull syncing per team. LockedUntil doubles as a
// cross-instance lock (production runs several backend instances), and
// LastAttemptAt enforces the minimum time between syncs.
type TeamPullSync struct {
	TeamID uint `json:"team_id" gorm:"primaryKey;autoIncrement:false"`
	// The guild the stored data belongs to; when the team's guild link
	// changes, the old guild's data is purged.
	GuildKey      string     `json:"-"`
	LockedUntil   *time.Time `json:"-"`
	LastAttemptAt *time.Time `json:"last_attempt_at"`
	LastSuccessAt *time.Time `json:"last_success_at"`
	LastFailed    bool       `json:"last_failed"`
}

// BossKillRank is where the team's guild placed in Warcraft Logs'
// first-kill order for one boss and difficulty. Warcraft Logs only lists
// the first 1000 guilds per list, so a nil rank with ComputedAt set means
// "outside the first 1000" (or the kill isn't in its rankings).
type BossKillRank struct {
	TeamID      uint      `json:"-" gorm:"primaryKey;autoIncrement:false"`
	EncounterID uint      `json:"-" gorm:"primaryKey;autoIncrement:false"`
	Difficulty  int       `json:"-" gorm:"primaryKey;autoIncrement:false"`
	World       *int      `json:"world"`
	Region      *int      `json:"region"`
	Realm       *int      `json:"realm"`
	KillAt      time.Time `json:"-"` // pull start of the first kill used for the lookup
	ComputedAt  time.Time `json:"-"`
	Source      string    `json:"-"`
}
