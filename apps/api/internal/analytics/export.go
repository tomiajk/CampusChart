package analytics

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"maps"
	"slices"
	"strconv"
	"strings"
)

func available(report object) bool {
	for _, bucket := range report["series"].([]object) {
		m, _ := bucket["metrics"].(object)
		for _, v := range m {
			if v != nil {
				return true
			}
		}
	}
	return false
}

// CSV escaping protects field boundaries. It does not prevent spreadsheet
// evaluation, so quote formula-like text separately and leave numbers numeric.
func cell(s string) string {
	trimmed := strings.TrimSpace(s)
	if len(trimmed) > 0 && strings.ContainsAny(trimmed[:1], "=+-@") {
		return "'" + s
	}
	return s
}

// Flatten only the public response shape. UseNumber preserves exact chart
// units across the JSON conversion. Stable paths keep repeated exports
// comparable, with dates in dedicated columns for sorting in a spreadsheet.
func csvReport(report object) ([]byte, error) {
	data, err := json.Marshal(report)
	if err != nil {
		return nil, err
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.UseNumber()
	var tree map[string]any
	if err = dec.Decode(&tree); err != nil {
		return nil, err
	}
	tree["definitions"] = map[string]any{
		"views":                 "one signed-in viewer per target per Lagos day",
		"openers":               "distinct people across destinations",
		"opens":                 "one per account, song, provider and day, never streams",
		"supporters":            "distinct eligible positive actors",
		"active":                "closing balances including acquisitions before the period",
		"removed":               "distinct reversed actor-item pairs",
		"engagement_pct":        "song viewers liking or saving divided by viewers times 100",
		"institutions":          "non-additive distinct supporters at event time",
		"referrals":             "non-additive distinct viewers by immediate source",
		"follower_institutions": "one institution per follower at period end",
		"null":                  "unavailable, see status or unavailable reason",
	}
	var buf bytes.Buffer
	writer := csv.NewWriter(&buf)
	if err = writer.Write([]string{"field", "start", "end_exclusive", "value"}); err != nil {
		return nil, err
	}
	var walk func(string, string, string, any) error
	walk = func(path, start, end string, v any) error {
		value := "null"
		switch x := v.(type) {
		case map[string]any:
			if d, ok := x["start"].(string); ok {
				start = d
			}
			if d, ok := x["end_exclusive"].(string); ok {
				end = d
			}
			for _, k := range slices.Sorted(maps.Keys(x)) {
				if err := walk(strings.TrimPrefix(path+"."+k, "."), start, end, x[k]); err != nil {
					return err
				}
			}
			if len(x) > 0 {
				return nil
			}
			value = "{}"
		case []any:
			for i, item := range x {
				if err := walk(path+"["+strconv.Itoa(i)+"]", start, end, item); err != nil {
					return err
				}
			}
			if len(x) > 0 {
				return nil
			}
			value = "[]"
		case json.Number:
			value = x.String()
		case bool:
			value = strconv.FormatBool(x)
		case string:
			value = cell(x)
		}
		return writer.Write([]string{cell(path), cell(start), cell(end), value})
	}
	if err = walk("", "", "", tree); err != nil {
		return nil, err
	}
	writer.Flush()
	return buf.Bytes(), writer.Error()
}
