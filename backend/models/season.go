package models

import (
	"time"

	"gorm.io/datatypes"
)

type Expansion struct {
	Id        uint     `json:"id" gorm:"primary_key"`
	Name      string   `json:"name"`
	IsCurrent bool     `json:"is_current"`
	Slug      string   `json:"slug"`
	Seasons   []Season `json:"seasons"`
}

type Raid struct {
	Id           uint   `json:"id" gorm:"primary_key"`
	Name         string `json:"name"`
	Slug         string `json:"slug"`
	Order        uint   `json:"order"`
	Expansion    string `json:"expansion"`
	SplashImgUrl string `json:"splash_img_url"`
	// Raid scenery for the Prep page: behind the boss banner, and behind
	// each boss's model (Boss.ModelImgUrl) at the foot of the sections
	// sidebar. Wide art, cropped to fit, so keep the focus near the middle.
	SceneImgUrl string `json:"scene_img_url"`
	// External IDs used by the progression dashboard. Raider.IO sometimes
	// groups several of our raids into one tier (e.g. Midnight S1's three
	// raids are all "tier-mn-1"), and WCL ranks a whole tier as one zone,
	// so several raids can share either value.
	RaiderIOSlug string `json:"raiderio_slug"`
	WCLZoneID    uint   `json:"wcl_zone_id"`
	SeasonId     uint   `json:"season_id"`
	Season       Season `json:"season"`
	Bosses       []Boss `json:"bosses"`
}

type Season struct {
	Id          uint      `json:"id" gorm:"primary_key"`
	StartDate   time.Time `json:"start_date"`
	EndDate     time.Time `json:"end_date"`
	Name        string    `json:"name"`
	Raids       []Raid    `json:"raids"`
	Order       uint      `json:"order"`
	IsCurrent   bool      `json:"is_current"`
	ExpansionId uint      `json:"expansion_id"`
	Expansion   Expansion `json:"expansion"`
	// HeroicBonusIds/MythicBonusIds are Wowhead "bonus=" query param values
	// (tier-specific datamined values, same category as item IDs — not
	// computed) used to link an item's tooltip at a sensible default
	// upgrade rank for that difficulty. Empty for seasons that don't have
	// these curated yet.
	HeroicBonusIds string `json:"heroic_bonus_ids"`
	MythicBonusIds string `json:"mythic_bonus_ids"`
}

type Boss struct {
	ID           uint      `json:"id" gorm:"primaryKey"`
	Name         string    `json:"name" gorm:"uniqueIndex"`
	Order        int64     `json:"order"`
	ShortName    string    `json:"short_name"`
	Slug         string    `json:"slug"`
	Sections     []Section `json:"sections" gorm:"constraint:OnUpdate:CASCADE,OnDelete:RESTRICT;"`
	SplashImgUrl string    `json:"splash_img_url"`
	IconImgUrl   string    `json:"icon_img_url"`
	// The boss's model on a transparent background, shown whole at the foot
	// of the Prep sections sidebar over the raid's SceneImgUrl.
	ModelImgUrl string `json:"model_img_url"`
	RaidId      uint   `json:"raid_id"`
	// Blizzard's encounter ID. Warcraft Logs fights and Warcraft Recorder
	// videos both carry it, so it's the key for matching pulls and videos.
	EncounterID uint `json:"encounter_id"`
	// Raider.IO's boss slug, which differs from ours for several bosses.
	RaiderIOSlug  string         `json:"raiderio_slug"`
	AssignmentMap datatypes.JSON `json:"assignment_map"`
	Raid          Raid           `json:"raid"`
}
