package handlers

import (
	"encoding/json"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Pull syncing: copies a guild's Warcraft Logs boss pulls into our database
// so pull counts / best % don't need live WCL queries per page view.
//
// Syncs start automatically when someone views the progression page, at
// most once per pullSyncInterval per team (failed syncs retry sooner). The
// limit is enforced in the database, so repeated requests, many open tabs
// or several backend instances can't trigger extra syncs.

const (
	pullSyncInterval      = 15 * time.Minute
	pullSyncRetryInterval = 5 * time.Minute
	pullSyncLease         = 10 * time.Minute // lock expiry if an instance dies mid-sync
	// A report this long past its last event is considered finished.
	reportFinalAfter = 3 * time.Hour
	// Re-list reports that started shortly before the newest one we have,
	// to pick up late uploads of the same nights.
	reportRelistWindow = 48 * time.Hour

	wclReportsPageSize = 25
	wclMaxReportPages  = 40 // safety cap: 1000 reports per zone per sync
	wclFightsBatchSize = 8
	// Bumped when the sync starts storing more per pull, so reports stored
	// before are fetched once more. 1: phase markers.
	reportDataVersion = 1
)

// Difficulties stored: normal, heroic, mythic (LFR and others are skipped).
var storedDifficulties = map[int]bool{3: true, 4: true, 5: true}

func (g guildRef) key() string {
	return strings.ToLower(g.Region + "/" + g.Realm + "/" + g.Name)
}

// tryStartPullSync claims the team's sync lock if a sync is due and runs the
// sync in the background. Returns whether a sync was started.
func tryStartPullSync(teamID uint, ref guildRef, zones []uint) bool {
	if len(zones) == 0 {
		return false
	}
	db := database.DB
	if err := db.Clauses(clause.OnConflict{DoNothing: true}).
		Create(&models.TeamPullSync{TeamID: teamID}).Error; err != nil {
		log.Printf("pull sync: team %d: ensure row: %v", teamID, err)
		return false
	}

	now := time.Now()
	res := db.Model(&models.TeamPullSync{}).
		Where("team_id = ?", teamID).
		Where("locked_until IS NULL OR locked_until < ?", now).
		Where(
			"last_attempt_at IS NULL OR last_attempt_at < ? OR (last_failed AND last_attempt_at < ?)",
			now.Add(-pullSyncInterval), now.Add(-pullSyncRetryInterval),
		).
		Updates(map[string]any{
			"locked_until":    now.Add(pullSyncLease),
			"last_attempt_at": now,
		})
	if res.Error != nil {
		log.Printf("pull sync: team %d: claim: %v", teamID, res.Error)
		return false
	}
	if res.RowsAffected != 1 {
		return false // not due, or another request/instance is syncing
	}

	go runPullSync(teamID, ref, zones)
	return true
}

func runPullSync(teamID uint, ref guildRef, zones []uint) {
	failed := true
	defer func() {
		if r := recover(); r != nil {
			log.Printf("pull sync: team %d: panic: %v", teamID, r)
		}
		updates := map[string]any{"locked_until": nil, "last_failed": failed}
		if !failed {
			updates["last_success_at"] = time.Now()
		}
		if err := database.DB.Model(&models.TeamPullSync{}).
			Where("team_id = ?", teamID).Updates(updates).Error; err != nil {
			log.Printf("pull sync: team %d: release: %v", teamID, err)
		}
	}()

	if err := purgeIfGuildChanged(teamID, ref); err != nil {
		log.Printf("pull sync: team %d: %v", teamID, err)
		return
	}
	for _, zone := range zones {
		if err := syncZone(teamID, ref, zone); err != nil {
			log.Printf("pull sync: team %d zone %d: %v", teamID, zone, err)
			return
		}
	}
	failed = false
	// Kill ranks are extra: a failure leaves the pulls synced and is
	// retried on the next sync.
	if err := syncKillRanks(teamID, ref, zones); err != nil {
		log.Printf("pull sync: team %d kill ranks: %v", teamID, err)
	}
}

// purgeIfGuildChanged drops stored data that belongs to a different guild
// than the team's current link, then records the current guild.
func purgeIfGuildChanged(teamID uint, ref guildRef) error {
	var state models.TeamPullSync
	if err := database.DB.First(&state, "team_id = ?", teamID).Error; err != nil {
		return fmt.Errorf("load sync state: %w", err)
	}
	if state.GuildKey == ref.key() {
		return nil
	}
	return database.DB.Transaction(func(tx *gorm.DB) error {
		if err := deleteTeamWCLData(tx, teamID); err != nil {
			return err
		}
		return tx.Model(&models.TeamPullSync{}).Where("team_id = ?", teamID).
			Update("guild_key", ref.key()).Error
	})
}

func deleteTeamWCLData(tx *gorm.DB, teamID uint) error {
	if err := tx.Where("team_id = ?", teamID).Delete(&models.WCLFight{}).Error; err != nil {
		return fmt.Errorf("purge fights: %w", err)
	}
	if err := tx.Where("team_id = ?", teamID).Delete(&models.WCLReport{}).Error; err != nil {
		return fmt.Errorf("purge reports: %w", err)
	}
	if err := tx.Where("team_id = ?", teamID).Delete(&models.WCLReportTables{}).Error; err != nil {
		return fmt.Errorf("purge report tables: %w", err)
	}
	if err := tx.Where("team_id = ?", teamID).Delete(&models.WCLReportCasts{}).Error; err != nil {
		return fmt.Errorf("purge report casts: %w", err)
	}
	if err := tx.Where("team_id = ?", teamID).Delete(&models.WCLDeath{}).Error; err != nil {
		return fmt.Errorf("purge deaths: %w", err)
	}
	if err := tx.Where("team_id = ?", teamID).Delete(&models.BossKillRank{}).Error; err != nil {
		return fmt.Errorf("purge kill ranks: %w", err)
	}
	return nil
}

type wclReportListItem struct {
	Code      string `json:"code"`
	Title     string `json:"title"`
	StartTime int64  `json:"startTime"`
	EndTime   int64  `json:"endTime"`
	GuildTag  *struct {
		ID uint `json:"id"`
	} `json:"guildTag"`
}

const wclReportListQuery = `query($name: String!, $realm: String!, $region: String!, $zone: Int!, $start: Float, $page: Int!, $limit: Int!) {
  reportData {
    reports(guildName: $name, guildServerSlug: $realm, guildServerRegion: $region, zoneID: $zone, startTime: $start, page: $page, limit: $limit) {
      has_more_pages
      data { code title startTime endTime guildTag { id } }
    }
  }
}`

func syncZone(teamID uint, ref guildRef, zone uint) error {
	db := database.DB

	// Only list reports from shortly before the newest one we already have.
	var start *float64
	var newest models.WCLReport
	err := db.Where("team_id = ? AND zone_id = ?", teamID, zone).
		Order("start_time DESC").Limit(1).Find(&newest).Error
	if err != nil {
		return fmt.Errorf("load newest report: %w", err)
	}
	// Reports stored by an older sync need fetching again, so list them all.
	var outdated int64
	if err := db.Model(&models.WCLReport{}).
		Where("team_id = ? AND zone_id = ? AND data_version < ?", teamID, zone, reportDataVersion).
		Count(&outdated).Error; err != nil {
		return fmt.Errorf("count outdated reports: %w", err)
	}
	if newest.ID != 0 && outdated == 0 {
		ms := float64(newest.StartTime.Add(-reportRelistWindow).UnixMilli())
		start = &ms
	}

	var listed []wclReportListItem
	for page := 1; page <= wclMaxReportPages; page++ {
		var data struct {
			ReportData struct {
				Reports struct {
					HasMorePages bool                `json:"has_more_pages"`
					Data         []wclReportListItem `json:"data"`
				} `json:"reports"`
			} `json:"reportData"`
		}
		vars := map[string]any{
			"name":   ref.Name,
			"realm":  ref.Realm,
			"region": strings.ToUpper(ref.Region),
			"zone":   zone,
			"page":   page,
			"limit":  wclReportsPageSize,
		}
		if start != nil {
			vars["start"] = *start
		}
		if err := wclQuery(wclReportListQuery, vars, &data); err != nil {
			return fmt.Errorf("list reports: %w", err)
		}
		listed = append(listed, data.ReportData.Reports.Data...)
		if !data.ReportData.Reports.HasMorePages {
			break
		}
	}

	// Skip reports we already have in their final state, stored by this
	// version of the sync.
	codes := make([]string, 0, len(listed))
	for _, r := range listed {
		codes = append(codes, r.Code)
	}
	final := map[string]bool{}
	if len(codes) > 0 {
		var existing []models.WCLReport
		if err := db.Select("code", "final", "data_version").
			Where("team_id = ? AND code IN ?", teamID, codes).
			Find(&existing).Error; err != nil {
			return fmt.Errorf("load existing reports: %w", err)
		}
		for _, r := range existing {
			final[r.Code] = r.Final && r.DataVersion >= reportDataVersion
		}
	}
	var pending []wclReportListItem
	for _, r := range listed {
		if !final[r.Code] {
			pending = append(pending, r)
		}
	}

	for i := 0; i < len(pending); i += wclFightsBatchSize {
		end := min(i+wclFightsBatchSize, len(pending))
		if err := syncReportBatch(teamID, zone, pending[i:end]); err != nil {
			return err
		}
	}
	return nil
}

type wclFightItem struct {
	ID                      int     `json:"id"`
	EncounterID             uint    `json:"encounterID"`
	Difficulty              int     `json:"difficulty"`
	Kill                    bool    `json:"kill"`
	FightPercentage         float64 `json:"fightPercentage"`
	BossPercentage          float64 `json:"bossPercentage"`
	LastPhase               int     `json:"lastPhase"`
	LastPhaseIsIntermission bool    `json:"lastPhaseIsIntermission"`
	StartTime               int64   `json:"startTime"`
	EndTime                 int64   `json:"endTime"`
	PhaseTransitions        []struct {
		ID        int   `json:"id"`
		StartTime int64 `json:"startTime"`
	} `json:"phaseTransitions"`
	AverageItemLevel float64 `json:"averageItemLevel"`
	Size             int     `json:"size"`
}

type wclReportDetail struct {
	StartTime int64 `json:"startTime"`
	EndTime   int64 `json:"endTime"`
	Phases    []struct {
		EncounterID uint `json:"encounterID"`
		Phases      []struct {
			ID             int    `json:"id"`
			Name           string `json:"name"`
			IsIntermission bool   `json:"isIntermission"`
		} `json:"phases"`
	} `json:"phases"`
	Fights []wclFightItem `json:"fights"`
}

const wclReportFields = `startTime endTime
      phases { encounterID phases { id name isIntermission } }
      fights(killType: Encounters) { id encounterID difficulty kill fightPercentage bossPercentage lastPhase lastPhaseIsIntermission startTime endTime averageItemLevel size phaseTransitions { id startTime } }`

// syncReportBatch fetches several reports' pulls in one query (aliased
// report fields) and stores them.
func syncReportBatch(teamID, zone uint, batch []wclReportListItem) error {
	var params, fields []string
	vars := map[string]any{}
	for i, r := range batch {
		params = append(params, fmt.Sprintf("$c%d: String!", i))
		fields = append(fields, fmt.Sprintf("r%d: report(code: $c%d) { %s }", i, i, wclReportFields))
		vars[fmt.Sprintf("c%d", i)] = r.Code
	}
	query := fmt.Sprintf("query(%s) { reportData { %s } }",
		strings.Join(params, ", "), strings.Join(fields, "\n    "))

	var data struct {
		ReportData map[string]*wclReportDetail `json:"reportData"`
	}
	if err := wclQuery(query, vars, &data); err != nil {
		return fmt.Errorf("fetch report fights: %w", err)
	}

	now := time.Now()
	for i, item := range batch {
		detail := data.ReportData[fmt.Sprintf("r%d", i)]
		if detail == nil {
			continue // report removed or hidden since it was listed
		}
		if err := storeReport(teamID, zone, item, detail, now); err != nil {
			return err
		}
	}
	return nil
}

func storeReport(teamID, zone uint, item wclReportListItem, detail *wclReportDetail, now time.Time) error {
	reportStart := time.UnixMilli(detail.StartTime)
	reportEnd := time.UnixMilli(detail.EndTime)

	type phaseInfo struct {
		name         string
		intermission bool
	}
	phaseInfos := map[uint]map[int]phaseInfo{}
	for _, enc := range detail.Phases {
		infos := map[int]phaseInfo{}
		for _, p := range enc.Phases {
			infos[p.ID] = phaseInfo{p.Name, p.IsIntermission}
		}
		phaseInfos[enc.EncounterID] = infos
	}

	var tagID uint
	if item.GuildTag != nil {
		tagID = item.GuildTag.ID
	}
	report := models.WCLReport{
		TeamID:      teamID,
		Code:        item.Code,
		Title:       item.Title,
		ZoneID:      zone,
		GuildTagID:  tagID,
		StartTime:   reportStart,
		EndTime:     reportEnd,
		Final:       now.Sub(reportEnd) > reportFinalAfter,
		DataVersion: reportDataVersion,
		Source:      models.WCLSourcePublic,
		FetchedAt:   now,
	}

	fights := make([]models.WCLFight, 0, len(detail.Fights))
	for _, f := range detail.Fights {
		if f.EncounterID == 0 || !storedDifficulties[f.Difficulty] {
			continue
		}
		markers := make([]models.WCLPhaseMarker, 0, len(f.PhaseTransitions))
		for _, t := range f.PhaseTransitions {
			info := phaseInfos[f.EncounterID][t.ID]
			markers = append(markers, models.WCLPhaseMarker{
				ID:           t.ID,
				Name:         info.name,
				Intermission: info.intermission,
				StartMs:      max(t.StartTime-f.StartTime, 0),
			})
		}
		phases, err := json.Marshal(markers)
		if err != nil {
			return fmt.Errorf("encode phases: %w", err)
		}
		fights = append(fights, models.WCLFight{
			TeamID:                  teamID,
			ReportCode:              item.Code,
			FightID:                 f.ID,
			EncounterID:             f.EncounterID,
			Difficulty:              f.Difficulty,
			Kill:                    f.Kill,
			FightPercentage:         f.FightPercentage,
			BossPercentage:          f.BossPercentage,
			LastPhase:               f.LastPhase,
			LastPhaseName:           phaseInfos[f.EncounterID][f.LastPhase].name,
			LastPhaseIsIntermission: f.LastPhaseIsIntermission,
			StartAt:                 reportStart.Add(time.Duration(f.StartTime) * time.Millisecond),
			EndAt:                   reportStart.Add(time.Duration(f.EndTime) * time.Millisecond),
			AverageItemLevel:        f.AverageItemLevel,
			Size:                    f.Size,
			Phases:                  phases,
			Source:                  models.WCLSourcePublic,
		})
	}

	return database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "team_id"}, {Name: "code"}},
			DoUpdates: clause.AssignmentColumns([]string{
				"title", "zone_id", "guild_tag_id", "start_time", "end_time", "final", "data_version", "source", "fetched_at",
			}),
		}).Create(&report).Error; err != nil {
			return fmt.Errorf("store report: %w", err)
		}
		if err := tx.Where("team_id = ? AND report_code = ?", teamID, item.Code).
			Delete(&models.WCLFight{}).Error; err != nil {
			return fmt.Errorf("replace fights: %w", err)
		}
		// Replaced fights are fetched again for reviews, so drop their deaths.
		if err := tx.Where("team_id = ? AND report_code = ?", teamID, item.Code).
			Delete(&models.WCLDeath{}).Error; err != nil {
			return fmt.Errorf("replace deaths: %w", err)
		}
		if err := tx.Where("team_id = ? AND report_code = ?", teamID, item.Code).
			Delete(&models.WCLReportTables{}).Error; err != nil {
			return fmt.Errorf("replace report tables: %w", err)
		}
		if err := tx.Where("team_id = ? AND report_code = ?", teamID, item.Code).
			Delete(&models.WCLReportCasts{}).Error; err != nil {
			return fmt.Errorf("replace report casts: %w", err)
		}
		if len(fights) > 0 {
			if err := tx.CreateInBatches(fights, 200).Error; err != nil {
				return fmt.Errorf("store fights: %w", err)
			}
		}
		return nil
	})
}
