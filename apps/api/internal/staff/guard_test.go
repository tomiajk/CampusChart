package staff

import (
	"slices"
	"testing"
)

func TestStaffScope(t *testing.T) {
	if slices.Contains(roles("/v1/staff/editions/{id}/publish"), "music") || roles("/v1/admin/unknown") != nil {
		t.Fatal("overbroad access")
	}
	if (grant{Account: "00000000-0000-0000-0000-000000000000", Scope: "*", Role: "owner", Minutes: 1}).valid() {
		t.Fatal("temporary owner")
	}
}
