package profiles

import (
	"bytes"
	"image"
	"image/png"
	"reflect"
	"strings"
	"testing"
)

func TestNames(t *testing.T) {
	for _, v := range []string{"A", "Two  spaces", "😄Artist", "/root", strings.Repeat("x", 41)} {
		if validName(v) {
			t.Errorf("accepted %q", v)
		}
	}
	for _, v := range []string{"DJ", "D'Prince", "J. Bláze", strings.Repeat("é", 40)} {
		if !validName(v) {
			t.Errorf("rejected %q", v)
		}
	}
	if key("KÁYO") != key("ka\u0301yo") || key("Tobi Grey") == key("Tobi-Grey") {
		t.Fatal("incorrect folding")
	}
}

func TestPrivacyAndCompletion(t *testing.T) {
	flags := defaults()
	want := privacy{Institution: true, Medals: true, Followers: true, Streaming: true, Social: true, Biography: true, Sharing: true, Indexing: true}
	if reflect.TypeOf(flags).NumField() != 13 || flags != want {
		t.Fatal("unexpected defaults")
	}
	d := details{Primary: "Soul", Bio: strings.Repeat("é", 500)}
	if !d.valid(true) || d.completion(true, true) != 87.5 {
		t.Fatal("MVP weights")
	}
	d.Social = []string{"https://example.test/user"}
	d.Streaming = map[string]string{"spotify": "https://open.spotify.com/artist/test"}
	if !d.valid(true) || d.completion(true, true) != 100 {
		t.Fatal("complete artist")
	}
	d.Streaming["spotify"] = "https://open.spotify.com.invalid"
	if d.valid(true) {
		t.Fatal("spoofed provider")
	}
	d.Streaming = nil
	d.Secondary = []string{"a", "b", "c", "d"}
	if d.valid(true) {
		t.Fatal("excess genres")
	}
	d.Secondary = nil
	d.Bio += "a"
	if d.valid(true) {
		t.Fatal("long bio")
	}
}

func TestCover(t *testing.T) {
	var b bytes.Buffer
	if e := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 60, 45))); e != nil {
		t.Fatal(e)
	}
	raw, e := derivative(append(b.Bytes(), []byte("private-metadata")...), true)
	if e != nil || bytes.Contains(raw, []byte("private-metadata")) {
		t.Fatal("unsafe image")
	}
	cfg, format, e := image.DecodeConfig(bytes.NewReader(raw))
	if e != nil || format != "jpeg" || cfg.Width != 3*cfg.Height {
		t.Fatal("cover format")
	}
	if _, e = derivative([]byte("not an image"), false); e == nil {
		t.Fatal("accepted invalid bytes")
	}
}

func TestArtistPresenceIsOwnerOnly(t *testing.T) {
	for _, artist := range []string{"", "existing"} {
		p := profile{artist: artist}
		if p.owner("fan")["has_artist"] != (artist != "") {
			t.Fatal("fan owner could not determine artist presence")
		}
		for _, view := range []object{p.owner("artist"), p.public()} {
			if _, ok := view["has_artist"]; ok {
				t.Fatal("unexpected artist indicator outside fan owner response")
			}
		}
	}
}
