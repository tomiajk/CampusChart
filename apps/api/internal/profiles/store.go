package profiles

import (
	"context"
	"errors"
	"net/url"
	"time"

	"campuscharts/api/internal/httpapi"
	"github.com/jackc/pgx/v5"
)

type object = map[string]any
type profile struct {
	account, name, artist, institution, department, picture, cover string
	version                                                        int64
	fields                                                         details
	settings                                                       privacy
	inactive                                                       *time.Time
	suspended, verified, official, staff                           bool
}

// The account row is locked by identity.Protect. Public reads use a single
// statement snapshot so a privacy change cannot mix old flags with new data.
func read(ctx context.Context, tx pgx.Tx, role, account, id, lookup string) (profile, error) {
	var p profile
	err := tx.QueryRow(ctx, `SELECT o.account_id::text,o.username,o.version,o.suspended,
 coalesce(a.id::text,''),a.inactive_since,coalesce(a.verified,false),coalesce(a.official,false),u.staff,
 CASE WHEN $1='fan' THEN o.fan ELSE coalesce(a.details,'{}') END,
 coalesce(v.settings,'{}'),
 CASE WHEN $1='fan' THEN coalesce(o.affiliation::text,'') ELSE coalesce(m.institution_id::text,'') END,
 coalesce(a.department_id::text,''),coalesce(pic.id::text,''),coalesce(cover.id::text,'')
 FROM profiles.owner o JOIN identity.account u ON u.id=o.account_id
 LEFT JOIN profiles.artist a USING(account_id)
 LEFT JOIN membership.period m ON m.artist_id=a.id AND m.ends_at IS NULL
 LEFT JOIN profiles.privacy v ON v.artist_id=a.id
 LEFT JOIN profiles.media pic ON pic.account_id=o.account_id AND pic.kind=$1 AND pic.state='active'
 LEFT JOIN profiles.media cover ON cover.account_id=o.account_id AND cover.kind='cover' AND cover.state='active'
 WHERE ($2<>'' AND o.account_id::text=$2) OR
 ($2='' AND a.id IS NOT NULL AND NOT o.suspended AND a.inactive_since IS NULL
 AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=o.account_id)
 AND (a.id::text=$3 OR o.name_key=$4 OR EXISTS(
 SELECT FROM profiles.previous_name h WHERE h.account_id=o.account_id AND h.name_key=$4 AND h.was_public AND h.release_at>now())))`, role, account, id, lookup).Scan(
		&p.account, &p.name, &p.version, &p.suspended, &p.artist, &p.inactive, &p.verified, &p.official, &p.staff,
		&p.fields, &p.settings, &p.institution, &p.department, &p.picture, &p.cover)
	if errors.Is(err, pgx.ErrNoRows) && account != "" {
		return profile{account: account, settings: defaults()}, nil
	}
	if p.artist == "" {
		p.settings = defaults()
	}
	return p, err
}

func (p profile) owner(role string) object {
	out := object{"role": role, "username": p.name, "version": p.version, "country": "NG", "details": p.fields, "institution_id": p.institution, "picture_id": p.picture, "suspended": p.suspended}
	if role == "fan" {
		// Only the authenticated owner needs to know whether to load an artist.
		out["has_artist"] = p.artist != ""
	}
	if role == "artist" {
		out["artist_id"] = p.artist
		out["privacy"] = p.settings
		out["department_id"] = p.department
		out["cover_id"] = p.cover
		out["inactive_since"] = p.inactive
		out["completion"] = p.fields.completion(p.picture != "", p.cover != "")
	}
	return out
}

func (p profile) path() string { return "/@" + url.PathEscape(p.name) }

// Explicitly allowlist public fields. A new private attribute must never
// become public just because it was added to the owner representation.
func (p profile) public() object {
	d, s := p.fields, p.settings
	out := object{"artist_id": p.artist, "username": p.name, "url": p.path(), "country": "NG", "primary_genre": d.Primary,
		"sharing": s.Sharing, "indexing": s.Indexing, "artist_verified": p.verified, "official_institution": p.official, "staff": p.staff}
	if len(d.Secondary) > 0 {
		out["secondary_genres"] = d.Secondary
	}
	if p.picture != "" {
		out["picture_id"] = p.picture
	}
	if p.cover != "" {
		out["cover_id"] = p.cover
	}
	if s.FullName && d.FullName != "" {
		out["full_name"] = d.FullName
	}
	if s.Department && p.department != "" {
		out["department_id"] = p.department
	}
	if s.Biography && d.Bio != "" {
		out["biography"] = d.Bio
	}
	if s.Institution {
		out["institution_id"] = p.institution
	}
	if s.Social && len(d.Social) > 0 {
		out["social_links"] = d.Social
	}
	if s.Streaming && len(d.Streaming) > 0 {
		out["streaming_links"] = d.Streaming
	}
	return out
}

func event(ctx context.Context, tx pgx.Tx, subject, actor, kind string) error {
	_, e := tx.Exec(ctx, "INSERT INTO profiles.event(subject,actor,event,request_id) VALUES($1,$2,$3,$4)", subject, actor, kind, httpapi.RequestID(ctx))
	return e
}
