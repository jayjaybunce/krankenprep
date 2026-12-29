package handlers

import (
	"errors"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Settings for where a team's progression data comes from: its guild's
// Raider.IO link and, for guilds logging several teams to one WCL guild,
// which Warcraft Logs team tag to count.

type wclGuildTag struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
}

// GetTeamWCLTags handles GET /teams/:teamId/wcl/tags: the team tags defined
// on the team's guild in Warcraft Logs.
func GetTeamWCLTags(c *gin.Context) {
	team, ok := loadTeamForMember(c)
	if !ok {
		return
	}
	ref, err := parseRaiderIOGuildURL(team.RioUrl)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"tags": []wclGuildTag{}, "guild_found": false})
		return
	}
	tags, found, err := wclFetchGuildTags(ref)
	if err != nil {
		log.Printf("wcl tags: team %d: %v", team.ID, err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "Couldn't reach Warcraft Logs. Try again shortly."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"tags": tags, "guild_found": found})
}

type updateGuildLinkPayload struct {
	RioUrl        string `json:"rio_url"`
	WCLGuildTagID uint   `json:"wcl_guild_tag_id"`
}

// UpdateTeamGuildLink handles PUT /teams/:teamId/guild-link (admins only).
func UpdateTeamGuildLink(c *gin.Context) {
	user, ok := getRequestingUser(c)
	if !ok {
		return
	}
	teamID, err := strconv.ParseUint(c.Param("teamId"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid team ID"})
		return
	}
	if !isTeamAdmin(uint(teamID), user.ID) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var payload updateGuildLinkPayload
	if err := c.BindJSON(&payload); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request payload"})
		return
	}
	ref, err := parseRaiderIOGuildURL(payload.RioUrl)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "That isn't a Raider.IO guild link. It should look like https://raider.io/guilds/us/illidan/YourGuild",
		})
		return
	}

	var team models.Team
	if err := database.DB.First(&team, teamID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Team not found"})
		return
	}

	oldRef, oldErr := parseRaiderIOGuildURL(team.RioUrl)
	guildChanged := oldErr != nil || oldRef.key() != ref.key()

	if guildChanged {
		if _, err := raiderIOFetchProfile(ref); errors.Is(err, errRaiderIOGuildNotFound) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Raider.IO couldn't find that guild. Check the link."})
			return
		} else if err != nil {
			log.Printf("guild link: team %d: verify guild: %v", team.ID, err)
			c.JSON(http.StatusBadGateway, gin.H{"error": "Couldn't reach Raider.IO to check that guild. Try again shortly."})
			return
		}
	}

	err = database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&team).Updates(map[string]any{
			"rio_url":          strings.TrimSpace(payload.RioUrl),
			"wcl_guild_tag_id": payload.WCLGuildTagID,
		}).Error; err != nil {
			return err
		}
		if !guildChanged {
			return nil
		}
		// The old guild's pulls must not linger under the new guild. Reset
		// the sync state too, so the next page view syncs straight away.
		if err := deleteTeamWCLData(tx, team.ID); err != nil {
			return err
		}
		return tx.Where("team_id = ?", team.ID).Delete(&models.TeamPullSync{}).Error
	})
	if err != nil {
		log.Printf("guild link: team %d: save: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save guild settings"})
		return
	}

	forgetProgressionCache(team.ID)
	c.JSON(http.StatusOK, gin.H{
		"rio_url":          strings.TrimSpace(payload.RioUrl),
		"wcl_guild_tag_id": payload.WCLGuildTagID,
	})
}

func loadTeamForMember(c *gin.Context) (models.Team, bool) {
	var team models.Team
	user, ok := getRequestingUser(c)
	if !ok {
		return team, false
	}
	teamID, err := strconv.ParseUint(c.Param("teamId"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid team ID"})
		return team, false
	}
	if !isTeamMember(uint(teamID), user.ID) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return team, false
	}
	if err := database.DB.First(&team, teamID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Team not found"})
		return team, false
	}
	return team, true
}

// forgetProgressionCache drops a team's cached progression so changed
// settings show on the next view.
func forgetProgressionCache(teamID uint) {
	prefix := fmt.Sprintf("%d:", teamID)
	progressionCacheMu.Lock()
	defer progressionCacheMu.Unlock()
	for k := range progressionCache {
		if strings.HasPrefix(k, prefix) {
			delete(progressionCache, k)
		}
	}
}

const wclGuildTagsQuery = `query($name: String!, $realm: String!, $region: String!) {
  guildData { guild(name: $name, serverSlug: $realm, serverRegion: $region) { tags { id name } } }
}`

func wclFetchGuildTags(ref guildRef) ([]wclGuildTag, bool, error) {
	var data struct {
		GuildData struct {
			Guild *struct {
				Tags []wclGuildTag `json:"tags"`
			} `json:"guild"`
		} `json:"guildData"`
	}
	err := wclQuery(wclGuildTagsQuery, map[string]any{
		"name":   ref.Name,
		"realm":  ref.Realm,
		"region": strings.ToUpper(ref.Region),
	}, &data)
	if err != nil {
		return nil, false, err
	}
	if data.GuildData.Guild == nil {
		return []wclGuildTag{}, false, nil
	}
	tags := data.GuildData.Guild.Tags
	if tags == nil {
		tags = []wclGuildTag{}
	}
	return tags, true, nil
}
