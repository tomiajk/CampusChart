package logging

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"testing"
)

func TestComponentAndLevel(t *testing.T) {
	var out bytes.Buffer
	log := New(&out, "worker", slog.LevelWarn)
	log.Info("filtered")
	log.Warn("visible")
	var record map[string]any
	if err := json.Unmarshal(out.Bytes(), &record); err != nil {
		t.Fatal(err)
	}
	if record["component"] != "worker" || record["level"] != "WARN" || record["msg"] != "visible" {
		t.Fatal(record)
	}
}
