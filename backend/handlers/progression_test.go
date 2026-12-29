package handlers

import "testing"

func TestParseRaiderIOGuildURL(t *testing.T) {
	cases := []struct {
		in      string
		want    guildRef
		wantErr bool
	}{
		{in: "https://raider.io/guilds/us/illidan/Liquid", want: guildRef{"us", "illidan", "Liquid"}},
		{in: "https://raider.io/guilds/EU/Area-52/Some%20Guild/roster", want: guildRef{"eu", "area-52", "Some Guild"}},
		{in: " https://raider.io/guilds/us/malganis/Echo%27s%20Legacy ", want: guildRef{"us", "malganis", "Echo's Legacy"}},
		{in: "https://raider.io/characters/us/illidan/Someone", wantErr: true},
		{in: "https://example.com/guilds/us/illidan/Liquid", wantErr: true},
		{in: "https://raider.io/guilds/us/illidan", wantErr: true},
		{in: "", wantErr: true},
	}
	for _, tc := range cases {
		got, err := parseRaiderIOGuildURL(tc.in)
		if tc.wantErr {
			if err == nil {
				t.Errorf("%q: expected error, got %+v", tc.in, got)
			}
			continue
		}
		if err != nil || got != tc.want {
			t.Errorf("%q: got %+v, %v; want %+v", tc.in, got, err, tc.want)
		}
	}
}

func TestRankOrNil(t *testing.T) {
	if rankOrNil(0) != nil || rankOrNil(-1) != nil {
		t.Error("unranked values should be nil")
	}
	if r := rankOrNil(5); r == nil || *r != 5 {
		t.Error("expected rank 5")
	}
}

func TestWCLRankPositionsTriple(t *testing.T) {
	var nilPos *wclRankPositions
	if nilPos.triple() != nil {
		t.Error("nil positions should give nil")
	}
	if (&wclRankPositions{WorldRank: &wclRank{0}}).triple() != nil {
		t.Error("all-unranked positions should give nil")
	}
	tr := (&wclRankPositions{WorldRank: &wclRank{120}, ServerRank: &wclRank{3}}).triple()
	if tr == nil || *tr.World != 120 || tr.Region != nil || *tr.Realm != 3 {
		t.Errorf("unexpected triple %+v", tr)
	}
}
