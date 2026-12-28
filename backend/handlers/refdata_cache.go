package handlers

import (
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"sort"
	"sync"
	"time"

	"gorm.io/gorm"
)

// Backs GetClasses/GetServers/GetRegions/GetExpansions — reference data that
// is queried on nearly every page load but changes rarely.
//
// Each entry is cached in-process with a TTL rather than "forever": some of
// this data (notably Boss.AssignmentMap, loaded via expansions) is edited
// directly in the database without a redeploy. Production also runs several
// container instances, each with its own memory, so an explicit "bust the
// cache" endpoint couldn't reliably reach all of them — a TTL bounds
// staleness on every instance without any coordination.
//
// If a refresh fails (e.g. a transient blip talking to the DB) and a previous
// value exists, the stale value keeps being served and the refresh is retried
// on the next request. If nothing has ever loaded, the error is returned.

const (
	// Short: assignment maps live here and are edited at runtime.
	expansionsTTL = 1 * time.Minute
	// Only change via seed data, but no reason to require a restart either.
	classesTTL = 10 * time.Minute
	serversTTL = 10 * time.Minute
)

type ttlCache[T any] struct {
	name  string
	ttl   time.Duration
	fetch func() (T, error)

	mu        sync.RWMutex
	value     T
	loaded    bool
	fetchedAt time.Time
}

func newTTLCache[T any](name string, ttl time.Duration, fetch func() (T, error)) *ttlCache[T] {
	return &ttlCache[T]{name: name, ttl: ttl, fetch: fetch}
}

func (c *ttlCache[T]) get() (T, error) {
	c.mu.RLock()
	if c.loaded && time.Since(c.fetchedAt) < c.ttl {
		v := c.value
		c.mu.RUnlock()
		return v, nil
	}
	c.mu.RUnlock()

	c.mu.Lock()
	defer c.mu.Unlock()
	// Re-check: another request may have refreshed while we waited.
	if c.loaded && time.Since(c.fetchedAt) < c.ttl {
		return c.value, nil
	}

	fresh, err := c.fetch()
	if err != nil {
		if c.loaded {
			log.Printf("refdata cache %q: refresh failed, serving stale value: %v", c.name, err)
			return c.value, nil
		}
		var zero T
		return zero, err
	}
	c.value = fresh
	c.loaded = true
	c.fetchedAt = time.Now()
	return fresh, nil
}

var (
	classesCache = newTTLCache("classes", classesTTL, func() ([]models.Class, error) {
		var fresh []models.Class
		err := database.DB.Preload("Specializations").Order("name ASC").Find(&fresh).Error
		return fresh, err
	})

	serversCache = newTTLCache("servers", serversTTL, func() ([]models.Server, error) {
		var fresh []models.Server
		err := database.DB.Model(&models.Server{}).Order("name ASC").Find(&fresh).Error
		return fresh, err
	})

	expansionsCache = newTTLCache("expansions", expansionsTTL, func() ([]models.Expansion, error) {
		var fresh []models.Expansion
		err := database.DB.Preload("Seasons", func(db *gorm.DB) *gorm.DB {
			return db.Order("seasons.order DESC")
		}).Preload("Seasons.Raids").Preload("Seasons.Raids.Bosses").
			Where("expansions.is_current = ?", true).Find(&fresh).Error
		return fresh, err
	})
)

func getCachedClasses() ([]models.Class, error)        { return classesCache.get() }
func getCachedServers() ([]models.Server, error)       { return serversCache.get() }
func getCachedExpansions() ([]models.Expansion, error) { return expansionsCache.get() }

// distinctRegions derives the region list from the same cached servers data
// GetServers already uses, rather than a separate cache+query — keeps the
// two endpoints from ever disagreeing with each other.
func distinctRegions(servers []models.Server) []string {
	seen := map[string]bool{}
	var regions []string
	for _, s := range servers {
		if !seen[s.Region] {
			seen[s.Region] = true
			regions = append(regions, s.Region)
		}
	}
	sort.Strings(regions)
	return regions
}
