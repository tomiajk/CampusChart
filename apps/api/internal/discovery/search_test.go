package discovery

import (
	"encoding/base64"
	"net/url"
	"strings"
	"testing"
)

func TestDiscoveryOptions(t *testing.T) {
	for _, q := range []url.Values{{"q": {strings.Repeat("é", 101)}}, {"limit": {"51"}}, {"genre": {"x"}}, {"institution": {"invalid"}}, {"clean": {"yes"}}} {
		if _, ok := parse(q, false, true); ok {
			t.Fatal(q)
		}
	}
	o, ok := parse(url.Values{"q": {"x"}}, false, false)
	if !ok || o.limit != 20 {
		t.Fatal(o)
	}
	if _, ok = parse(url.Values{"q": {"x"}}, true, true); ok {
		t.Fatal("one-character suggestion")
	}
	cursor := base64.RawURLEncoding.EncodeToString([]byte(o.key + "artist:00000000-0000-0000-0000-000000000001"))
	if _, ok = parse(url.Values{"q": {"y"}, "cursor": {cursor}}, false, true); ok {
		t.Fatal("reused cursor after changing query")
	}
}
