package handlers

import (
	"errors"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// A gap this long between pulls starts a new raid night. Splitting on gaps
// rather than calendar dates keeps nights that run past midnight together
// without knowing the guild's timezone.
const raidNightGap = 3 * time.Hour

var difficultyByName = map[string]int{"heroic": 4, "mythic": 5}

type bossPull struct {
	// 1-based pull number on this boss and difficulty.
	Number          int       `json:"number"`
	StartAt         time.Time `json:"start_at"`
	DurationSeconds int64     `json:"duration_seconds"`
	Kill            bool      `json:"kill"`
	// Encounter % remaining when the pull ended (0 on a kill).
	Percent        float64 `json:"percent"`
	Phase          int     `json:"phase"`
	PhaseLabel     string  `json:"phase_label"` // "" for a single-phase boss
	PhaseName      string  `json:"phase_name"`
	IsIntermission bool    `json:"is_intermission"`
	ItemLevel      float64 `json:"item_level"`
	Size           int     `json:"size"`
	WCLUrl         string  `json:"wcl_url"`
}

type bossNight struct {
	StartAt     time.Time  `json:"start_at"`
	Pulls       []bossPull `json:"pulls"`
	Kills       int        `json:"kills"`
	BestPercent *float64   `json:"best_percent"` // best wipe this night
}

type bossPullsResponse struct {
	Boss struct {
		ID         uint   `json:"id"`
		Name       string `json:"name"`
		IconImgUrl string `json:"icon_img_url"`
		RaidName   string `json:"raid_name"`
	} `json:"boss"`
	Difficulty string          `json:"difficulty"`
	Summary    pullStats       `json:"summary"`
	Nights     []bossNight     `json:"nights"`
	PullSync   *pullSyncStatus `json:"pull_sync"`
}

// GetTeamBossPulls handles GET /teams/:teamId/bosses/:bossId/pulls?difficulty=heroic|mythic:
// every synced pull on one boss, grouped into raid nights.
func GetTeamBossPulls(c *gin.Context) {
	team, ok := loadTeamForMember(c)
	if !ok {
		return
	}
	bossID, err := strconv.ParseUint(c.Param("bossId"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid boss ID"})
		return
	}
	diffName := c.DefaultQuery("difficulty", "mythic")
	diff, ok := difficultyByName[diffName]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Difficulty must be heroic or mythic"})
		return
	}

	var boss models.Boss
	err = database.DB.Preload("Raid").First(&boss, bossID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "Boss not found"})
		return
	} else if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load boss"})
		return
	}

	var resp bossPullsResponse
	resp.Boss.ID = boss.ID
	resp.Boss.Name = boss.Name
	resp.Boss.IconImgUrl = boss.IconImgUrl
	resp.Boss.RaidName = boss.Raid.Name
	resp.Difficulty = diffName
	resp.Nights = []bossNight{}
	resp.PullSync = loadPullSyncStatus(team.ID, false)

	if boss.EncounterID != 0 {
		fights, err := loadTeamFights(team, []uint{boss.EncounterID}, []int{diff})
		if err != nil {
			log.Printf("boss pulls: team %d boss %d: %v", team.ID, boss.ID, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load pulls"})
			return
		}
		pulls := dedupePulls(fights)
		resp.Summary = computePullStats(pulls)
		resp.Nights = groupNights(pulls)
	}

	c.JSON(http.StatusOK, resp)
}

func groupNights(pulls []models.WCLFight) []bossNight {
	nights := []bossNight{}
	var lastEnd time.Time
	for i, f := range pulls {
		if len(nights) == 0 || f.StartAt.Sub(lastEnd) > raidNightGap {
			nights = append(nights, bossNight{StartAt: f.StartAt, Pulls: []bossPull{}})
		}
		if f.EndAt.After(lastEnd) {
			lastEnd = f.EndAt
		}
		n := &nights[len(nights)-1]
		percent := f.FightPercentage
		if f.Kill {
			percent = 0
			n.Kills++
		} else if n.BestPercent == nil || percent < *n.BestPercent {
			p := percent
			n.BestPercent = &p
		}
		last := lastPullPhase(f)
		n.Pulls = append(n.Pulls, bossPull{
			Number:          i + 1,
			StartAt:         f.StartAt,
			DurationSeconds: int64(f.EndAt.Sub(f.StartAt).Seconds()),
			Kill:            f.Kill,
			Percent:         percent,
			Phase:           last.ID,
			PhaseLabel:      last.Label,
			PhaseName:       last.Name,
			IsIntermission:  last.Intermission,
			ItemLevel:       f.AverageItemLevel,
			Size:            f.Size,
			WCLUrl:          fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", f.ReportCode, f.FightID),
		})
	}
	return nights
}
