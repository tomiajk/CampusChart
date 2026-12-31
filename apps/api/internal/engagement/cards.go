package engagement

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"net/http"
	"strconv"
	"strings"

	"campuscharts/api/internal/httpapi"
	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

// Artwork reads existing M02 and M05 derivatives. The card renderer never
// downloads a URL supplied by a user or exposes the original object.
type Artwork interface {
	Object(context.Context, string, string, []byte) ([]byte, error)
	MusicObject(context.Context, string, string, []byte) ([]byte, error)
}

type card struct {
	label, title, detail, footer string
	art                          image.Image
}

func dimensions(format string) (int, int) {
	switch format {
	case "square":
		return 1080, 1080
	case "story":
		return 1080, 1920
	case "wide":
		return 1200, 630
	case "", "portrait":
		return 1080, 1350
	default:
		return 0, 0
	}
}

// Keep this allowlist separate from the private recap document. A future
// field in the API cannot silently become part of an exported image.
func recapCard(raw []byte) (card, error) {
	var data struct {
		Year, Saves, Follows, Likes, Favourites int
		Genre                                   string `json:"top_genre"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return card{}, err
	}
	title := "My campus year"
	if data.Genre != "" {
		title = data.Genre
	}
	return card{label: strconv.Itoa(data.Year) + "   /   MY RECAP", title: title,
		detail: fmt.Sprintf("%d saves     %d likes     %d follows", data.Saves, data.Likes, data.Follows),
		footer: fmt.Sprintf("%d favourite artists", data.Favourites)}, nil
}

// Font faces are request-local because their glyph caches are mutable.
func (c card) render(w http.ResponseWriter, r *http.Request) {
	width, h := dimensions(r.URL.Query().Get("format"))
	style := r.URL.Query().Get("style")
	if width == 0 || style != "" && style != "night" && style != "paper" {
		httpapi.Error(w, r, 400)
		return
	}
	face, err := opentype.Parse(gobold.TTF)
	if err != nil {
		httpapi.Error(w, r, 500)
		return
	}
	bg, ink, accent := color.RGBA{16, 21, 44, 255}, color.RGBA{252, 247, 229, 255}, color.RGBA{163, 238, 118, 255}
	if style == "paper" {
		bg, ink, accent = ink, bg, color.RGBA{63, 60, 202, 255}
	}
	img := image.NewRGBA(image.Rect(0, 0, width, h))
	fill := func(rect image.Rectangle, col color.Color) {
		draw.Draw(img, rect, image.NewUniform(col), image.Point{}, draw.Src)
	}
	fill(img.Bounds(), bg)
	margin := width / 14
	line := func(s string, size, y int, col color.Color) {
		f, e := opentype.NewFace(face, &opentype.FaceOptions{Size: float64(size), DPI: 72})
		if e != nil {
			return
		}
		defer f.Close()
		d := font.Drawer{Dst: img, Src: image.NewUniform(col), Face: f, Dot: fixed.P(margin, y)}
		runes := []rune(strings.Join(strings.Fields(s), " "))
		if d.MeasureString(string(runes)).Ceil() > width-2*margin {
			for len(runes) > 0 && d.MeasureString(string(runes)+"…").Ceil() > width-2*margin {
				runes = runes[:len(runes)-1]
			}
			runes = append(runes, '…')
		}
		d.DrawString(string(runes))
	}
	line("CampusCharts", 42, h/9, ink)
	// Decorative bars are deliberately independent of the user's activity.
	for i, v := range []int{2, 4, 3, 6, 4, 7, 5, 3, 2, 4, 6, 5, 3, 5, 7, 4, 2, 3, 6, 5, 3, 2} {
		x := margin + i*(width-2*margin)/22
		fill(image.Rect(x, h*32/100-v*h/62, x+width/40, h*32/100+v*h/62), accent)
	}
	if c.art != nil {
		n := min(h/3, 420)
		rect := image.Rect(width-margin-n, h/7, width-margin, h/7+n)
		fill(rect.Inset(-12), bg)
		xdraw.CatmullRom.Scale(img, rect, c.art, c.art.Bounds(), draw.Src, nil)
	}
	line(c.label, 32, h*54/100, accent)
	line(c.title, min(96, h/9), h*69/100, ink)
	line(c.detail, 39, h*79/100, ink)
	fill(image.Rect(margin, h*86/100, width-margin, h*86/100+3), accent)
	line(c.footer, 29, h*93/100, accent)
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Disposition", "attachment; filename=campuscharts.png")
	_ = png.Encode(w, img)
}

func (s service) art(ctx context.Context, kind, id string) image.Image {
	if s.store == nil || id == "" {
		return nil
	}
	var data []byte
	var err error
	if kind == "song" {
		data, err = s.store.MusicObject(ctx, "GET", id+"/512.jpg", nil)
	} else {
		data, err = s.store.Object(ctx, "GET", id, nil)
	}
	if err != nil {
		return nil
	}
	src, _ := jpeg.Decode(bytes.NewReader(data))
	return src
}
