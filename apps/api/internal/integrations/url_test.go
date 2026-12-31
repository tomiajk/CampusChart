package integrations

import (
	"bytes"
	"testing"

	"campuscharts/api/internal/config"
)

func TestRecordingURLs(t *testing.T) {
	for raw, want := range map[string]string{
		"https://youtu.be/abc123def45?si=tracking":                    "https://www.youtube.com/watch?v=abc123def45",
		"https://music.youtube.com/watch?v=abc123def45&feature=share": "https://music.youtube.com/watch?v=abc123def45",
		"https://music.apple.com/ng/album/a-song/123?i=456&at=foo":    "https://music.apple.com/ng/song/456",
		"https://open.spotify.com/track/1234567890123456789012?si=xx": "https://open.spotify.com/track/1234567890123456789012",
		"https://audiomack.com/band/song/one":                         "https://audiomack.com/band/song/one",
		"https://soundcloud.com/band/tune?utm_campaign=x":             "https://soundcloud.com/band/tune",
	} {
		d, ok := parse(raw, false)
		if !ok || d.URL != want || d.Recording == "" {
			t.Errorf("%s => %+v", raw, d)
		}
		if again, ok := parse(d.URL, false); !ok || again != d {
			t.Errorf("not canonical: %s", raw)
		}
	}
	for _, raw := range []string{
		"http://youtu.be/abc123def45", "https://youtu.be.evil.test/abc123def45", "https://user@youtu.be/abc123def45",
		"https://youtu.be:443/abc123def45", "https://youtube.com/shorts/abc123def45", "https://youtube.com/watch?v=abc123def45&v=abc123def45",
		"https://music.apple.com/us/album/foo/123", "https://open.spotify.com/artist/1234567890123456789012",
		"https://soundcloud.com/artist/sets", "https://soundcloud.com/artist/tune?secret_token=x",
		"https://soundcloud.com/user/%2Ffoo", "https://audiomack.com/name/album/title", "https://bit.ly/123",
	} {
		if _, ok := parse(raw, false); ok {
			t.Errorf("accepted %s", raw)
		}
	}
	if _, ok := Profile("spotify", "https://open.spotify.com/track/1234567890123456789012"); ok {
		t.Fatal("track accepted as artist")
	}
}
func TestGrantEncryption(t *testing.T) {
	old := bytes.Repeat([]byte{1}, 32)
	c := config.Providers{Key: bytes.Repeat([]byte{2}, 32), Previous: old}
	ciphertext, err := seal(old, "grant-A", []byte("private"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = unseal(c, "grant-B", ciphertext); err == nil {
		t.Fatal("swapped credentials")
	}
	if plain, e := unseal(c, "grant-A", ciphertext); e != nil || string(plain) != "private" {
		t.Fatal("rotation failed")
	}
	ciphertext[0] ^= 1
	if _, err = unseal(c, "grant-A", ciphertext); err == nil {
		t.Fatal("tampering undetected")
	}
}
