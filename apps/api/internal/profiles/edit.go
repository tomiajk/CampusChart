package profiles

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/integrations"
	"campuscharts/api/internal/membership"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/unicode/norm"
)

// Pointer fields distinguish an omitted edit from an explicit clear. Nested
// objects merge into the current row instead of resetting unrelated settings.
type patch struct {
	Version     *int64          `json:"version"`
	Username    *string         `json:"username"`
	Country     *string         `json:"country"`
	Institution *string         `json:"institution_id"`
	Department  *string         `json:"department_id"`
	Details     json.RawMessage `json:"details"`
	Privacy     json.RawMessage `json:"privacy"`
	Picture     *string         `json:"picture_id"`
	Cover       *string         `json:"cover_id"`
}

func merge(raw json.RawMessage, v any) bool {
	if raw == nil {
		return true
	}
	if len(raw) == 0 || raw[0] != '{' {
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	return dec.Decode(v) == nil
}

func (s *service) edit(role string, create bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in patch
		if !httpapi.ReadJSON(w, r, &in, 16384) {
			return
		}
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			// Only a collecting deployment may record dated fan affiliations.
			if s.enabled[modules.Collect] && s.enabled[modules.Audience] {
				if _, err := tx.Exec(ctx, "SET LOCAL analytics.capture = 'on'"); err != nil {
					return 0, nil, err
				}
			}
			// A moderator can update the profile without locking this login.
			// Serialize that edit before reading the version and privacy flags.
			if _, err := tx.Exec(ctx, "SELECT FROM profiles.owner WHERE account_id=$1 FOR UPDATE", o.ID); err != nil {
				return 0, nil, err
			}
			p, e := read(ctx, tx, role, o.ID, "", "")
			if e != nil {
				return 0, nil, e
			}
			artist := role == "artist"
			if p.suspended || (!artist && p.artist != "" && p.inactive == nil) {
				return 403, nil, nil
			}
			if in.Version == nil || in.Country != nil && *in.Country != "NG" {
				return 422, nil, nil
			}
			if p.version != *in.Version {
				return 409, nil, nil
			}
			if artist && create && p.artist != "" {
				return 409, nil, nil
			}
			if artist && !create && (p.artist == "" || p.inactive != nil) {
				return 404, nil, nil
			}
			if !artist && (in.Privacy != nil || in.Department != nil || in.Cover != nil) {
				return 422, nil, nil
			}
			if in.Institution != nil {
				if !s.enabled[modules.Membership] {
					return 404, nil, nil
				}
				if artist && !create {
					return 422, nil, nil
				} // only transfers can change an artist's institution
				p.institution = *in.Institution
				if p.institution != "" {
					if ok, e := membership.Active(ctx, tx, p.institution); !ok || e != nil {
						return 422, nil, e
					}
				}
			}
			if artist && p.institution == "" {
				return 422, nil, nil
			}
			if in.Department != nil {
				p.department = *in.Department
				if p.department != "" {
					var ok bool
					e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM membership.department WHERE id::text=$1 AND institution_id=$2)", p.department, p.institution).Scan(&ok)
					if e != nil || !ok {
						return 422, nil, e
					}
				}
			}
			replaceLinks := false
			if in.Details != nil {
				// json.Unmarshal merges maps. An explicit streaming_links object instead
				// replaces the complete provider map, including an empty object to clear it.
				var keys map[string]json.RawMessage
				if json.Unmarshal(in.Details, &keys) != nil {
					return 422, nil, nil
				}
				for k := range keys {
					if strings.EqualFold(k, "streaming_links") {
						replaceLinks = true
						p.fields.Streaming = nil
					}
				}
			}
			if !merge(in.Details, &p.fields) || !merge(in.Privacy, &p.settings) || !p.fields.valid(artist) {
				return 422, nil, nil
			}
			if replaceLinks {
				for provider, raw := range p.fields.Streaming {
					if !s.enabled[modules.ProfileLinks] || !s.enabled["integrations."+provider] {
						return 403, nil, nil
					}
					clean, ok := integrations.Profile(provider, raw)
					if !ok {
						return 422, nil, nil
					}
					p.fields.Streaming[provider] = clean
				}
			}
			var edits int
			if e = tx.QueryRow(ctx, "SELECT count(*) FROM profiles.event WHERE actor=$1 AND event='ProfileChanged' AND occurred_at>now()-interval '1 hour'", o.ID).Scan(&edits); e != nil {
				return 0, nil, e
			}
			if edits >= 30 {
				return 429, nil, nil
			}
			if in.Username != nil && *in.Username != p.name {
				if p.inactive != nil || p.artist != "" && !s.enabled[modules.Artist] {
					return 403, nil, nil
				}
				if code, e := p.rename(ctx, tx, *in.Username); code != 0 || e != nil {
					return code, nil, e
				}
			}
			if p.name == "" {
				return 422, nil, nil
			}
			if p.version == 0 {
				_, e = tx.Exec(ctx, "INSERT INTO profiles.owner(account_id,username,name_key) VALUES($1,$2,$3)", o.ID, p.name, key(p.name))
			} else {
				_, e = tx.Exec(ctx, "UPDATE profiles.owner SET version=version+1 WHERE account_id=$1", o.ID)
			}
			if e != nil {
				return 0, nil, e
			}
			subject := o.ID
			if !artist {
				_, e = tx.Exec(ctx, "UPDATE profiles.owner SET fan=$2,affiliation=nullif($3,'')::uuid WHERE account_id=$1", o.ID, p.fields, p.institution)
			} else {
				if create {
					e = tx.QueryRow(ctx, "INSERT INTO profiles.artist(account_id,details,department_id) VALUES($1,$2,nullif($3,'')::uuid) RETURNING id::text", o.ID, p.fields, p.department).Scan(&p.artist)
					if e == nil {
						e = membership.Join(ctx, tx, p.artist, p.institution, o.ID)
					}
				} else {
					_, e = tx.Exec(ctx, "UPDATE profiles.artist SET details=$2,department_id=nullif($3,'')::uuid WHERE id=$1", p.artist, p.fields, p.department)
				}
				if e == nil {
					_, e = tx.Exec(ctx, "INSERT INTO profiles.privacy(artist_id,settings) VALUES($1,$2) ON CONFLICT(artist_id) DO UPDATE SET settings=excluded.settings", p.artist, p.settings)
				}
				subject = p.artist
			}
			if e != nil {
				return 0, nil, e
			}
			for kind, ref := range map[string]*string{role: in.Picture, "cover": in.Cover} {
				if ref == nil {
					continue
				}
				if !s.enabled[modules.Media] {
					return 404, nil, nil
				}
				if code, e := attach(ctx, tx, o.ID, kind, *ref); code != 0 || e != nil {
					return code, nil, e
				}
			}
			if e = event(ctx, tx, subject, o.ID, "ProfileChanged"); e != nil {
				return 0, nil, e
			}
			updated, e := read(ctx, tx, role, o.ID, "", "")
			status := 200
			if create {
				status = 201
			}
			return status, updated.owner(role), e
		})
	}
}

// Serialize both releasing and claiming a key. Otherwise a concurrent signup
// can observe no reservation, wait for a rename and take the old name early.
func (p *profile) rename(ctx context.Context, tx pgx.Tx, name string) (int, error) {
	name = norm.NFC.String(name)
	if !validName(name) {
		return 422, nil
	}
	k := key(name)
	_, e := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(n,51))
 FROM (SELECT DISTINCT unnest($1::text[]) n ORDER BY n) names`, []string{k, key(p.name)})
	if e != nil {
		return 0, e
	}
	var taken bool
	e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM profiles.reserved WHERE name_key=$1)
 OR EXISTS(SELECT FROM profiles.previous_name WHERE name_key=$1 AND release_at>now() AND account_id<>$2)
 OR EXISTS(SELECT FROM profiles.owner WHERE name_key=$1 AND account_id<>$2)`, k, p.account).Scan(&taken)
	if e != nil || taken {
		return 409, e
	}
	if p.version > 0 {
		tag, e := tx.Exec(ctx, `UPDATE profiles.owner SET username=$2,name_key=$3,renamed_at=now()
 WHERE account_id=$1 AND (renamed_at IS NULL OR renamed_at<=now()-interval '720 hours')`, p.account, name, k)
		if e != nil || tag.RowsAffected() != 1 {
			return 409, e
		}
		if _, e = tx.Exec(ctx, "INSERT INTO profiles.previous_name(account_id,username,name_key,was_public) VALUES($1,$2,$3,$4)", p.account, p.name, key(p.name), p.artist != ""); e != nil {
			return 0, e
		}
		if p.artist != "" {
			if e = event(ctx, tx, p.artist, p.account, "ArtistRenamed"); e != nil {
				return 0, e
			}
		}
	}
	p.name = name
	return 0, nil
}
