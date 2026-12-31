package badges

import "testing"

func TestDistinctSongs(t *testing.T) {
	if !distinctSongs([][]string{{"a", "b"}, {"a"}, {"c"}, {"d"}}) {
		t.Fatal("first week must yield a to week two")
	}
	if distinctSongs([][]string{{"a"}, {"a"}, {"b", "c"}, {"d"}}) {
		t.Fatal("two weeks share their only song")
	}
}
