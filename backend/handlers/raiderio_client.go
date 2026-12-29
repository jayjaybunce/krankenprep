package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Raider.IO's public API (no key required). It knows about kills only:
// per-tier progress, ranks per difficulty, and per-boss kill dates.

const raiderIOBaseURL = "https://raider.io/api/v1"

var (
	errRaiderIOGuildNotFound = errors.New("raider.io guild not found")

	raiderIOHTTP = &http.Client{Timeout: 10 * time.Second}
)

// guildRef identifies a guild the way both Raider.IO and Warcraft Logs do.
type guildRef struct {
	Region string // lowercase, e.g. "us"
	Realm  string // realm slug, e.g. "area-52"
	Name   string // display name, e.g. "Some Guild"
}

// parseRaiderIOGuildURL reads a guild from a team's Raider.IO link, e.g.
// https://raider.io/guilds/us/area-52/Some%20Guild (extra path segments,
// such as a trailing tab name, are ignored).
func parseRaiderIOGuildURL(raw string) (guildRef, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || !strings.HasSuffix(strings.ToLower(u.Hostname()), "raider.io") {
		return guildRef{}, errors.New("not a raider.io link")
	}
	parts := strings.Split(strings.Trim(u.EscapedPath(), "/"), "/")
	if len(parts) < 4 || parts[0] != "guilds" {
		return guildRef{}, errors.New("not a raider.io guild link")
	}
	name, err := url.PathUnescape(parts[3])
	if err != nil || name == "" {
		return guildRef{}, errors.New("invalid guild name in raider.io link")
	}
	return guildRef{
		Region: strings.ToLower(parts[1]),
		Realm:  strings.ToLower(parts[2]),
		Name:   name,
	}, nil
}

type raiderIORanks struct {
	World  int `json:"world"`
	Region int `json:"region"`
	Realm  int `json:"realm"`
}

type raiderIOProfile struct {
	Name        string                              `json:"name"`
	Realm       string                              `json:"realm"`
	Region      string                              `json:"region"`
	ProfileURL  string                              `json:"profile_url"`
	RaidRanking map[string]map[string]raiderIORanks `json:"raid_rankings"`
}

type raiderIOEncounter struct {
	Slug       string     `json:"slug"`
	Name       string     `json:"name"`
	DefeatedAt *time.Time `json:"defeatedAt"`
}

func raiderIOGet(ref guildRef, fields string, out any) error {
	q := url.Values{
		"region": {ref.Region},
		"realm":  {ref.Realm},
		"name":   {ref.Name},
		"fields": {fields},
	}
	resp, err := raiderIOHTTP.Get(raiderIOBaseURL + "/guilds/profile?" + q.Encode())
	if err != nil {
		return fmt.Errorf("raider.io request: %w", err)
	}
	defer resp.Body.Close()

	switch {
	case resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusNotFound:
		// Raider.IO answers 400 for a guild it doesn't know.
		return errRaiderIOGuildNotFound
	case resp.StatusCode != http.StatusOK:
		return fmt.Errorf("raider.io request: status %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func raiderIOFetchProfile(ref guildRef) (*raiderIOProfile, error) {
	var p raiderIOProfile
	if err := raiderIOGet(ref, "raid_rankings", &p); err != nil {
		return nil, err
	}
	return &p, nil
}

// raiderIOFetchKills returns the bosses killed in one raid on one difficulty
// ("normal", "heroic" or "mythic"). Raider.IO only honours one
// raid_encounters field per request, hence one call per raid/difficulty.
func raiderIOFetchKills(ref guildRef, raidSlug, difficulty string) ([]raiderIOEncounter, error) {
	var p struct {
		RaidEncounters []raiderIOEncounter `json:"raid_encounters"`
	}
	field := fmt.Sprintf("raid_encounters:%s:%s", raidSlug, difficulty)
	if err := raiderIOGet(ref, field, &p); err != nil {
		return nil, err
	}
	return p.RaidEncounters, nil
}
