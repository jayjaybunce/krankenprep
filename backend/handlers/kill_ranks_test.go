package handlers

import "testing"

// fakeRanking builds n guilds (ids 1..n) killing one minute apart, served
// in pages of 50 up to the API's page limit.
func fakeRanking(n int, calls *int) func(int) (rankPage, error) {
	return func(p int) (rankPage, error) {
		*calls++
		var pg rankPage
		for i := (p - 1) * 50; i < p*50 && i < n; i++ {
			e := rankEntry{KillTime: int64(i) * 60_000}
			e.Guild.ID = i + 1
			pg.Rankings = append(pg.Rankings, e)
		}
		pg.HasMorePages = p*50 < n
		return pg, nil
	}
}

func TestFindKillRank(t *testing.T) {
	cases := []struct {
		name     string
		total    int
		guild    int
		killTime int64
		want     int // 0 = no rank
	}{
		{"first page", 3000, 7, 6 * 60_000, 7},
		{"deep page", 3000, 777, 776 * 60_000, 777},
		{"last served page", 3000, 1000, 999 * 60_000, 1000},
		{"beyond the 1000 served", 3000, 1500, 1499 * 60_000, 0},
		{"small list", 12, 12, 11 * 60_000, 12},
		{"our time a few minutes off", 3000, 500, 497 * 60_000, 500},
		{"not ranked", 3000, 99999, 400 * 60_000, 0},
	}
	for _, c := range cases {
		calls := 0
		got, err := findKillRank(fakeRanking(c.total, &calls), c.guild, c.killTime)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if (got == nil) != (c.want == 0) || (got != nil && *got != c.want) {
			t.Errorf("%s: got %v, want %d", c.name, got, c.want)
		}
		if calls > 9 {
			t.Errorf("%s: %d page fetches, want at most 9", c.name, calls)
		}
	}
}
