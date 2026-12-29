package seed

import (
	"fmt"
	"krankenprep/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type SeedFunc func(db *gorm.DB) error

var serverGroups = [][]models.Server{
	NaServers,
	EuServers,
}

func SeedServers(db *gorm.DB) error {
	for _, group := range serverGroups {
		for _, s := range group {
			if err := db.Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "name"}, {Name: "region"}},
				DoNothing: true,
			}).Create(&s).Error; err != nil {
				return err
			}
		}
	}

	return nil
}

func SeedExpansions(db *gorm.DB) error {
	// Seed The War Within expansion data
	expansion := MidnightData

	// Check if expansion exists, create if not
	var dbExpansion models.Expansion
	result := db.Where("slug = ?", expansion.Slug).First(&dbExpansion)
	if result.Error != nil {
		if result.Error == gorm.ErrRecordNotFound {
			if err := db.Create(&expansion).Error; err != nil {
				return fmt.Errorf("failed to create expansion: %w", err)
			}
			dbExpansion = expansion
		} else {
			return fmt.Errorf("failed to query expansion: %w", result.Error)
		}
	}

	// Seed each season
	for _, season := range expansion.Seasons {
		season.ExpansionId = dbExpansion.Id

		// Check if season exists
		var dbSeason models.Season
		result := db.Where("expansion_id = ? AND \"order\" = ?", dbExpansion.Id, season.Order).First(&dbSeason)
		if result.Error != nil {
			if result.Error == gorm.ErrRecordNotFound {
				if err := db.Create(&season).Error; err != nil {
					return fmt.Errorf("failed to create season %s: %w", season.Name, err)
				}
				dbSeason = season
			} else {
				return fmt.Errorf("failed to query season: %w", result.Error)
			}
		} else {
			// Keep bonus-ID fields in sync on every boot, same self-healing
			// pattern used for Classes/Specializations — these are curated
			// values that may get corrected after the season row already exists.
			if err := db.Model(&dbSeason).Updates(map[string]any{
				"heroic_bonus_ids": season.HeroicBonusIds,
				"mythic_bonus_ids": season.MythicBonusIds,
			}).Error; err != nil {
				return fmt.Errorf("failed to update season %s bonus ids: %w", season.Name, err)
			}
		}

		// Seed each raid
		for _, raid := range season.Raids {
			raid.SeasonId = dbSeason.Id

			// Check if raid exists
			var dbRaid models.Raid
			result := db.Where("slug = ?", raid.Slug).First(&dbRaid)
			if result.Error != nil {
				if result.Error == gorm.ErrRecordNotFound {
					if err := db.Create(&raid).Error; err != nil {
						return fmt.Errorf("failed to create raid %s: %w", raid.Name, err)
					}
					dbRaid = raid
				} else {
					return fmt.Errorf("failed to query raid: %w", result.Error)
				}
			} else if raid.RaiderIOSlug != "" || raid.WCLZoneID != 0 {
				// Self-healing like the season bonus IDs above: curated
				// external IDs reach rows that existed before they did.
				if err := db.Model(&dbRaid).Updates(map[string]any{
					"raider_io_slug": raid.RaiderIOSlug,
					"wcl_zone_id":    raid.WCLZoneID,
				}).Error; err != nil {
					return fmt.Errorf("failed to update raid %s external ids: %w", raid.Name, err)
				}
			}

			// Prep page art is added after rows exist, so it is kept in sync the
			// same way. Only set values are written, so clearing one in the
			// seed data leaves the stored URL alone.
			if raid.SceneImgUrl != "" && raid.SceneImgUrl != dbRaid.SceneImgUrl {
				if err := db.Model(&dbRaid).Update("scene_img_url", raid.SceneImgUrl).Error; err != nil {
					return fmt.Errorf("failed to update raid %s scene: %w", raid.Name, err)
				}
			}

			// Seed each boss
			for _, boss := range raid.Bosses {
				boss.RaidId = dbRaid.Id

				// Check if boss exists (using name since it has uniqueIndex)
				var dbBoss models.Boss
				result := db.Where("name = ?", boss.Name).First(&dbBoss)
				if result.Error != nil {
					if result.Error == gorm.ErrRecordNotFound {
						if err := db.Create(&boss).Error; err != nil {
							return fmt.Errorf("failed to create boss %s: %w", boss.Name, err)
						}
					} else {
						return fmt.Errorf("failed to query boss: %w", result.Error)
					}
				} else if boss.EncounterID != 0 || boss.RaiderIOSlug != "" {
					if err := db.Model(&dbBoss).Updates(map[string]any{
						"encounter_id":   boss.EncounterID,
						"raider_io_slug": boss.RaiderIOSlug,
					}).Error; err != nil {
						return fmt.Errorf("failed to update boss %s external ids: %w", boss.Name, err)
					}
				}
				if dbBoss.ID != 0 && boss.ModelImgUrl != "" && boss.ModelImgUrl != dbBoss.ModelImgUrl {
					if err := db.Model(&dbBoss).Update("model_img_url", boss.ModelImgUrl).Error; err != nil {
						return fmt.Errorf("failed to update boss %s model: %w", boss.Name, err)
					}
				}
			}
		}
	}

	return nil
}

func SeedNews(db *gorm.DB) error {
	for _, n := range NewsEntries {
		if err := db.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "title"}},
			DoNothing: true,
		}).Create(&n).Error; err != nil {
			return err
		}
	}

	return nil
}

func SeedArmorTypes(db *gorm.DB) error {
	for name, id := range armorTypeIDs {
		at := models.ArmorType{ID: id, Name: name}
		if err := db.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "id"}},
			DoNothing: true,
		}).Create(&at).Error; err != nil {
			return fmt.Errorf("seeding armor type %s: %w", name, err)
		}
	}

	return nil
}

func SeedWeaponTypes(db *gorm.DB) error {
	for name, id := range weaponTypeIDs {
		wt := models.WeaponType{ID: id, Name: name}
		if err := db.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "id"}},
			DoNothing: true,
		}).Create(&wt).Error; err != nil {
			return fmt.Errorf("seeding weapon type %s: %w", name, err)
		}
	}

	return nil
}

func SeedClasses(db *gorm.DB) error {
	for _, s := range classSeeds {
		var class models.Class
		result := db.Where("name = ?", s.Name).First(&class)
		if result.Error != nil {
			if result.Error != gorm.ErrRecordNotFound {
				return fmt.Errorf("querying class %s: %w", s.Name, result.Error)
			}
			class = models.Class{Name: s.Name, Color: s.Color, IconUrl: s.IconUrl}
			if err := db.Create(&class).Error; err != nil {
				return fmt.Errorf("seeding class %s: %w", s.Name, err)
			}
			continue
		}

		// Keep scalar fields in sync on every boot, same as SeedSpecializations.
		if err := db.Model(&class).Updates(map[string]any{
			"color":    s.Color,
			"icon_url": s.IconUrl,
		}).Error; err != nil {
			return fmt.Errorf("updating class %s: %w", s.Name, err)
		}
	}

	return nil
}

func SeedSpecializations(db *gorm.DB) error {
	for _, s := range specSeeds {
		var class models.Class
		if err := db.Where("name = ?", s.ClassName).First(&class).Error; err != nil {
			return fmt.Errorf("finding class %s for spec %s: %w", s.ClassName, s.Name, err)
		}

		var armorType models.ArmorType
		if err := db.Where("name = ?", s.ArmorType).First(&armorType).Error; err != nil {
			return fmt.Errorf("finding armor type %s for spec %s: %w", s.ArmorType, s.Name, err)
		}

		var spec models.Specialization
		result := db.Where("class_id = ? AND name = ?", class.ID, s.Name).First(&spec)
		if result.Error != nil {
			if result.Error != gorm.ErrRecordNotFound {
				return fmt.Errorf("querying spec %s: %w", s.Name, result.Error)
			}
			spec = models.Specialization{
				ClassID:     class.ID,
				Name:        s.Name,
				ArmorTypeID: armorType.ID,
				PrimaryStat: s.PrimaryStat,
				Role:        s.Role,
				IconUrl:     s.IconUrl,
				SheetLabel:  s.SheetLabel,
			}
			if err := db.Create(&spec).Error; err != nil {
				return fmt.Errorf("creating spec %s: %w", s.Name, err)
			}
		} else {
			// Keep scalar fields in sync on every boot — this data is still
			// being actively corrected, and re-seeding shouldn't require
			// wiping the table by hand.
			spec.ArmorTypeID = armorType.ID
			spec.PrimaryStat = s.PrimaryStat
			spec.Role = s.Role
			spec.IconUrl = s.IconUrl
			spec.SheetLabel = s.SheetLabel
			if err := db.Model(&spec).Updates(map[string]any{
				"armor_type_id": spec.ArmorTypeID,
				"primary_stat":  spec.PrimaryStat,
				"role":          spec.Role,
				"icon_url":      spec.IconUrl,
				"sheet_label":   spec.SheetLabel,
			}).Error; err != nil {
				return fmt.Errorf("updating spec %s: %w", s.Name, err)
			}
		}

		var weaponTypes []models.WeaponType
		if err := db.Where("name IN ?", s.WeaponTypes).Find(&weaponTypes).Error; err != nil {
			return fmt.Errorf("finding weapon types for spec %s: %w", s.Name, err)
		}
		// Deliberately not Association("WeaponTypes").Replace(weaponTypes) —
		// confirmed by direct inspection that it silently drops the join row
		// for any WeaponType whose ID is 0 (Axe (One-Hand) is seeded at ID 0
		// to match Blizzard's own subclass numbering, same reason ArmorType/
		// WeaponType use autoIncrement:false). GORM's association-replace
		// path treats a zero-value ID as "no primary key set" and appears to
		// skip inserting that join row, even though the referenced row
		// itself already exists. Raw delete-then-insert sidesteps GORM's
		// judgment about the association entirely, so a real ID of 0 is
		// just another integer, not a special case.
		if err := db.Exec("DELETE FROM specialization_weapon_types WHERE specialization_id = ?", spec.ID).Error; err != nil {
			return fmt.Errorf("clearing weapon types for spec %s: %w", s.Name, err)
		}
		for _, wt := range weaponTypes {
			if err := db.Exec(
				"INSERT INTO specialization_weapon_types (specialization_id, weapon_type_id) VALUES (?, ?)",
				spec.ID, wt.ID,
			).Error; err != nil {
				return fmt.Errorf("associating weapon type %s for spec %s: %w", wt.Name, s.Name, err)
			}
		}
	}

	return nil
}

var seeders = []SeedFunc{
	SeedServers,
	SeedExpansions,
	SeedNews,
	SeedClasses,
	SeedArmorTypes,
	SeedWeaponTypes,
	SeedSpecializations,
}

// RunSeeders runs all registered seed functions in order.
func RunSeeders(db *gorm.DB) error {
	for i, s := range seeders {
		if err := s(db); err != nil {
			return fmt.Errorf("seeder %d failed: %w", i, err)
		}
	}
	return nil
}
