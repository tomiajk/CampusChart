package charts

import (
	"testing"
	"time"
)

func TestChartHistory(t *testing.T) {
	var all []edition
	for i, ids := range [][]string{{"a", "b"}, {"c", "a"}, {"a", "b"}, {"b", "a"}} {
		e := edition{ID: ids[0], Start: time.Unix(int64(i), 0), End: time.Unix(int64(i+1), 0)}
		for j, id := range ids {
			e.Rows = append(e.Rows, row{ID: id, Position: j + 1, Units: int64(100 - j)})
		}
		all = append(all, e)
	}
	first, _ := history(all[:1])
	second, out := history(all[:2])
	third, _ := history(all[:3])
	last, _ := history(all)
	if first[1]["peak"] != 2 || first[0]["movement"] != "unknown" || second[0]["movement"] != "new" || second[1]["movement"] != "fall" || len(out) != 1 || third[1]["movement"] != "return" || third[1]["previous_position"] != nil || last[0]["movement"] != "rise" || last[0]["streak"] != 2 || last[0]["peak"] != 1 {
		t.Fatal(first, second, third, last)
	}
	gap, out := history([]edition{all[0], all[2]})
	if len(out) != 0 || gap[0]["movement"] != "unknown" || gap[0]["streak"] != 1 {
		t.Fatal(gap)
	}
}
