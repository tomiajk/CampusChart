package charts

import "time"

type row struct {
	ID           string   `json:"id"`
	Position     int      `json:"position"`
	Units        int64    `json:"units"`
	Institutions []string `json:"institutions"`
	Erased       bool     `json:"erased"`
}

type edition struct {
	ID        string    `json:"id"`
	Series    string    `json:"series"`
	Revision  string    `json:"revision"`
	Number    int       `json:"number"`
	Start     time.Time `json:"starts_at"`
	End       time.Time `json:"ends_at"`
	Published time.Time `json:"published_at"`
	Reason    string    `json:"reason"`
	Version   string    `json:"version"`
	Rows      []row     `json:"-"`
}

type stats struct {
	first, last                                                string
	count, sum, peak, streak, top10, wins, returns, rise, fall int
	best                                                       int64
	prior                                                      row
	seen                                                       int
}

// Walk only the selected series in chronological order. An absent placement
// differs from an absent edition. Never compare across a missing period.
func history(editions []edition) ([]object, []object) {
	records := map[string]*stats{}
	entries, out := []object{}, []object{}
	complete := true
	for i, e := range editions {
		adjacent := i > 0 && editions[i-1].End.Equal(e.Start)
		if i > 0 && !adjacent {
			complete = false
		}
		current := map[string]bool{}
		for _, r := range e.Rows {
			current[r.ID] = true
			s := records[r.ID]
			movement := "unknown"
			var delta, change, previous any
			if s == nil {
				s = &stats{first: e.ID, peak: r.Position, seen: -1}
				records[r.ID] = s
				if adjacent && complete {
					movement = "new"
				}
			} else if adjacent && s.seen == i-1 {
				n := s.prior.Position - r.Position
				delta, change, previous = n, r.Units-s.prior.Units, s.prior.Position
				movement = "unchanged"
				if n > 0 {
					movement = "rise"
				} else if n < 0 {
					movement = "fall"
				}
				s.rise = max(s.rise, n)
				s.fall = max(s.fall, -n)
			} else if adjacent {
				movement = "return"
				s.returns++
			}
			if !adjacent || s.seen != i-1 {
				s.streak = 0
			}
			s.streak++
			s.seen = i
			s.prior = r
			s.peak = min(s.peak, r.Position)
			s.count++
			s.sum += r.Position
			s.best = max(s.best, r.Units)
			if r.Position <= 10 {
				s.top10++
			}
			if r.Position == 1 {
				s.wins++
			}
			if i == len(editions)-1 {
				entries = append(entries, object{"id": r.publicID(), "institutions": r.Institutions, "position": r.Position, "units": r.Units, "movement": movement, "previous_position": previous, "position_change": delta, "units_change": change,
					"peak": s.peak, "debut": s.first, "last_appearance": nullable(s.last), "appearances": s.count, "streak": s.streak, "top_ten": s.top10, "wins": s.wins, "biggest_rise": s.rise, "biggest_fall": s.fall, "returns": s.returns, "best_units": s.best, "average_position": float64(s.sum) / float64(s.count)})
			}
			s.last = e.ID
		}
		if adjacent && i == len(editions)-1 {
			for _, r := range editions[i-1].Rows {
				if !current[r.ID] {
					out = append(out, object{"id": r.publicID(), "previous_position": r.Position, "movement": "out"})
				}
			}
		}
	}
	return entries, out
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}
func (r row) publicID() any {
	if r.Erased {
		return nil
	}
	return r.ID
}
