// Run on the existing CampusCharts app flows page. Generated frames may be rebuilt in place.
(async () => {
  const P = figma.currentPage,
    I = "191815",
    W = "FAF9F6",
    O = "FF591B",
    M = "696660",
    L = "EDEBE6",
    A = "FFE6D8",
    G = "177653",
    R = "AD341B";

  // Load all text weights before creating any text layers.
  for (let style of ["Regular", "Semi Bold", "Bold", "Extra Bold"])
    await figma.loadFontAsync({ family: "Inter", style });

  // Drawing helpers use parent-relative pixel coordinates and hex colors without a leading #.
  const paint = (c) => [{ type: "SOLID", color: figma.util.rgb("#" + c) }];
  function box(p, n, x, y, w, h, c, r = 0) {
    let a = figma.createFrame();
    p.appendChild(a);
    a.name = n;
    a.resize(w, h);
    a.x = x;
    a.y = y;
    a.fills = c ? paint(c) : [];
    a.cornerRadius = r;
    return a;
  }
  function t(p, s, x, y, z = 14, b = 1, c = I, w = 0, align = "LEFT") {
    let a = figma.createText();
    p.appendChild(a);
    a.fontName = {
      family: "Inter",
      style: ["Regular", "Semi Bold", "Bold", "Extra Bold"][b],
    };
    a.fontSize = z;
    a.characters = s;
    a.name = s;
    a.fills = paint(c);
    a.letterSpacing = { unit: "PERCENT", value: z >= 26 ? -5 : -1 };
    if (w) {
      a.resize(w, 20);
      a.textAutoResize = "HEIGHT";
      a.textAlignHorizontal = align;
    }
    a.x = x;
    a.y = y;
    return a;
  }

  // Portrait crops use an image hash from the design file, independent of the web app assets.
  function pic(p, i, x, y, w, h, r) {
    let a = box(p, "Artist portrait", x, y, w, h, null, r);
    a.fills = [
      {
        type: "IMAGE",
        imageHash: "01b25034d789675c2f8135d83deda5db3069bb5f",
        scaleMode: "CROP",
        imageTransform: [
          [0.326, 0, (i % 3) / 3 + 0.003],
          [0, (0.326 * h) / w, Math.floor(i / 3) / 3 + 0.004],
        ],
      },
    ];
    return a;
  }

  // Store logical destinations now. Resolve them to node IDs once all screens exist.
  function link(a, k) {
    if (k) a.setSharedPluginData("CampusCharts", "to", k);
    return a;
  }
  function btn(p, s, k, x, y, w, c = I, ink = W, h = 50) {
    let a = link(box(p, s, x, y, w, h, c, 30), k);
    t(a, s, 0, (h - 18) / 2, 14, 2, ink, w, "CENTER");
    return a;
  }
  function brand(p) {
    for (let i = 0; i < 3; i++)
      box(p, "Chart bar", 20 + i * 8, 43 - i * 6, 6, 9 + i * 6, O, 1);
    t(p, "CampusCharts", 49, 30, 20, 3);
  }
  function nav(p, j) {
    let a = box(p, "Navigation", 0, 770, 390, 74, "FFFFFF");
    ["Charts", "Search", "Following", "Profile"].forEach((s, i) => {
      let b = link(
        box(a, s, 7 + i * 94, 0, 94, 68),
        ["home", "search", "following", "me"][i],
      );
      let c = i === j ? I : M;
      t(b, s, 0, 39, 12, 2, c, 94, "CENTER");
      if (i === j) box(b, "Active", 27, 0, 40, 3, O);
      let v = figma.createNodeFromSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path d="' +
          [
            "M5 21V12M12 21V4M19 21V9",
            "M21 21L16 16M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10",
            "M12 21L3 12C-2 4 8 1 12 7C16 1 26 4 21 12Z",
            "M4 21Q4 14 12 14T20 21M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7",
          ][i] +
          '" stroke="#' +
          c +
          '" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
      );
      b.appendChild(v);
      v.x = 35;
      v.y = 11;
    });
  }
  function frame(k, n, j) {
    let a = box(P, k + " / " + n, j * 456, Y, 390, 844, W, 24);
    a.setSharedPluginData("CampusCharts", "key", k);
    return a;
  }
  function section(n) {
    t(P, n, 0, Y - 84, 38, 3);
  }

  // Index existing top-level frames by persistent key so incoming links can keep their targets.
  const D = {},
    get = (a, n = "to") => a.getSharedPluginData("CampusCharts", n);
  for (let a of P.children) if (get(a, "key")) D[get(a, "key")] = a;
  const schools = ["All campuses", "FUTA", "UNILAG", "OAU"],
    genres = ["Weekly", "Monthly", "Yearly"],
    names = ["Kayo", "Amara V", "Dremo J", "Tobi Grey", "Mira Sol", "Naya"],
    titles = [
      "After Hours",
      "Soft Life",
      "Outside",
      "Palmwine",
      "Closer",
      "Replay",
    ],
    pics = [0, 1, 2, 3, 4, 6],
    school = [1, 2, 3, 1, 2, 1],
    genre = [2, 1, 1, 1, 1, 1],
    artist = ["artist", "amara", "artist2", "artist3", "artist4", "artist6"],
    song = ["after", "song", "song2", "song3", "song4", "song6"];

  // b = chart type, s = campus (0 nationwide), g = period, f = filter view. Preserve legacy keys.
  function key(b, s, g, f = false) {
    if (!b && !s && !g && f) return "filters";
    if (!f && !g) {
      if (!s) return b ? "songs" : "home";
      if (!b && s === 1) return "local";
    }
    return (f ? "choose" : "chart") + [b, s, g].join("");
  }
  let Y = 0;

  // Arrange variants in rows. Reuse matching frames and clear generated content before drawing.
  function prepare(b, s, g, f) {
    let k = key(b, s, g, f),
      name =
        (f ? "Filters" : "Chart") +
        " • " +
        (b ? "Songs" : "Artists") +
        " / " +
        schools[s] +
        " / " +
        genres[g];
    Y = (14 + 4 * b + 2 * Number(f) + Math.floor(s / 2)) * 1040;

    let p = D[k];
    if (!p) {
      p = frame(k, name, (s % 2) * 3 + g);
      D[k] = p;
    } else {
      for (let a of p.children)
        if ((f || a.name !== "Navigation") && !(a.y < 55 && a.x < 230 && !f))
          a.remove();
      p.name = k + " / " + name;
    }
    return p;
  }
  function results(b, s, g) {
    return (b ? [1, 0, 4, 5, 2, 3] : [0, 1, 2, 3, 4, 5]).filter(
      (i) => !s || school[i] === s,
    );
  }

  let screens = [];

  // The legacy genres array holds period labels. The full array expands campus abbreviations.
  const dates = ["14 – 20 December 2026", "December 2026", "2026"],
    full = [
      "All universities",
      "Federal University of Technology, Akure",
      "University of Lagos",
      "Obafemi Awolowo University",
    ],
    paths = {
      world:
        "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M2 12H22M12 2C6 7 6 17 12 22C18 17 18 7 12 2",
      campus: "M2 8L12 3L22 8H2ZM5 11V18M10 11V18M14 11V18M19 11V18M2 21H22",
      search: "M21 21L16 16M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10",
      calendar: "M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M7 14H9M12 14H14M7 17H9",
      back: "M20 12H4M10 5L3 12L10 19",
      check: "M5 12L10 17L20 6",
    };
  function icon(p, k, x, y, c = I, w = 22) {
    let a = figma.createNodeFromSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path d="' +
        paths[k] +
        '" stroke="#' +
        c +
        '" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );
    p.appendChild(a);
    a.name = k;
    a.resize(w, w);
    a.x = x;
    a.y = y;
  }
  function top(p, k, title) {
    let a = link(box(p, "Back", 12, 23, 44, 44), k);
    icon(a, "back", 9, 10);
    t(p, title, 20, 88, 34, 3);
  }
  function radio(a, on) {
    let r = box(
      a,
      "Selection",
      309,
      (a.height - 22) / 2,
      22,
      22,
      on ? O : "CFCBC3",
      11,
    );
    if (on) icon(r, "check", 2, 2, "FFFFFF", 18);
    else box(r, "Empty", 1.5, 1.5, 19, 19, "FFFFFF", 10);
  }

  // Each filter choice navigates to another static variant. Apply opens its corresponding chart.
  function filter(b, s, g) {
    let p = prepare(b, s, g, true);
    screens.push(p);
    top(p, key(b, s, g), "Chart filters");
    let reset = link(box(p, "Reset", 286, 23, 84, 44), key(b, 0, 0, true));
    t(reset, "Reset all", 13, 13, 14, 2, R);
    icon(p, "campus", 20, 159, R, 19);
    t(p, "Campus", 48, 158, 17, 2);
    let a = link(
      box(p, "Search campuses", 20, 194, 350, 50, L, 14),
      "picker" + b + g,
    );
    icon(a, "search", 14, 15, M, 19);
    t(a, "Search campuses by name or initials", 43, 16, 14, 0, M);
    for (let i = 0; i < 4; i++) {
      let on = i === s,
        r = link(
          box(p, schools[i], 20, 258 + i * 68, 350, 64, on ? A : "FFFFFF", 14),
          key(b, i, g, true),
        );
      t(r, schools[i], 15, 10, 15, 2, on ? R : I);
      t(r, i ? full[i] : "Nationwide", 15, 34, 12, 0, M);
      radio(r, on);
    }
    icon(p, "calendar", 20, 561, R, 19);
    t(p, "Period", 48, 560, 17, 2);
    let bar = box(p, "Choose period", 20, 596, 350, 56, L, 15);
    for (let i = 0; i < 3; i++) {
      let on = g === i,
        r = link(
          box(bar, genres[i], 4 + i * 114, 4, 114, 48, on ? I : L, 11),
          key(b, s, i, true),
        );
      t(r, genres[i], 0, 15, 14, 2, on ? W : I, 114, "CENTER");
    }
    t(p, dates[g], 20, 670, 14, 1, M, 350, "CENTER");
    btn(p, "Apply filters", key(b, s, g), 20, 735, 350, I, W, 56);
  }

  // Simulate search with two states: campus picker and example result.
  function picker(b, g, q) {
    Y = (25 + q) * 1040;
    if (!b && !g)
      section(
        q ? "University search    /    Example result" : "Choose a university",
      );
    let k = (q ? "query" : "picker") + b + g,
      p = D[k] || frame(k, "University search", 3 * b + g);
    D[k] = p;
    screens.push(p);
    for (let a of p.children) a.remove();
    top(p, q ? "picker" + b + g : key(b, 0, g, true), "Campus");
    let a = link(
      box(p, "Search", 20, 155, 350, 56, "FFFFFF", 16),
      (q ? "picker" : "query") + b + g,
    );
    icon(a, "search", 15, 17, M);
    t(
      a,
      q ? "FUT" : "Search by name or abbreviation",
      49,
      18,
      15,
      1,
      q ? I : M,
    );
    if (q) t(a, "×", 315, 13, 22, 1);
    t(p, q ? "Search results" : "Chart scope", 20, 246, 18, 2);
    for (let i of q ? [1] : [0, 1, 3, 2]) {
      let y = q ? 285 : i === 0 ? 285 : 423 + [1, 3, 2].indexOf(i) * 86;
      let r = link(
        box(p, schools[i], 20, y, 350, 78, "FFFFFF", 15),
        key(b, i, g, true),
      );
      icon(r, i ? "campus" : "world", 14, 27, R, 23);
      t(r, schools[i], 50, 15, 16, 2);
      t(r, full[i], 50, 41, 12, 0, M, 255);
      t(r, "›", 320, 21, 25, 1, M);
    }
    if (!q) t(p, "Universities", 20, 384, 18, 2);
    else btn(p, "Clear search", "picker" + b + g, 20, 390, 350, L, I);
  }

  // Require the original flow anchors before generating screens.
  if (!D.home || !D.filters || !D.after)
    throw Error("Open CampusCharts • App flows");

  // Draw the leader separately, then place the remaining results below the ranking header.
  function chart(b, s, g) {
    let p = prepare(b, s, g, false),
      ids = results(b, s, g),
      chosen = !!(s || g);
    if (!p.children.some((a) => a.name === "CampusCharts")) brand(p);
    if (!p.children.some((a) => a.name === "Navigation")) nav(p, 0);
    let avatar = btn(p, "TA", "me", 326, 18, 44, A, R, 44);
    avatar.name = "Tomi Ajaka / Profile";
    t(p, ["Weekly chart", "Monthly chart", "Yearly chart"][g], 20, 74, 36, 3);
    icon(p, "calendar", 21, 120, M, 16);
    t(p, dates[g], 44, 120, 13, 1, M);
    btn(p, "Artists", key(0, s, g), 20, 150, 83, b ? L : I, b ? I : W, 42);
    btn(p, "Songs", key(1, s, g), 108, 150, 77, b ? I : L, b ? W : I, 42);
    let f = btn(p, "     Filters", key(b, s, g, true), 262, 150, 108, L, I, 42);
    for (let j = 0; j < 2; j++) {
      box(f, "Slider", 16, 16 + j * 9, 16, 1.6, I, 0.8);
      box(f, "Handle", 19 + j * 6, 14 + j * 9, 4, 6, I, 2);
    }
    let y = 206,
      h = 206;
    let i = ids[0],
      to = b ? song : artist,
      label = b ? titles : names;
    let a = link(pic(p, pics[i], 20, y, 350, h, 18), to[i]);
    a.name = "Chart leader / " + label[i];
    let sh = box(a, "Scrim", 0, 0, 350, h);
    sh.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [0, 1, 0],
          [-1, 0, 1],
        ],
        gradientStops: [
          { position: 0, color: { r: 0, g: 0, b: 0, a: 0.65 } },
          { position: 0.36, color: { r: 0, g: 0, b: 0, a: 0 } },
          { position: 1, color: { r: 0, g: 0, b: 0, a: 0.8 } },
        ],
      },
    ];
    t(a, s ? "#1 IN " + schools[s] : "#1 NATIONWIDE", 18, 17, 13, 3, W);
    t(a, label[i], 18, h - 83, 36, 3, W);
    t(
      a,
      (b ? names[i] : schools[school[i]]) +
        "    ·    " +
        (b
          ? [87.4, 91.2, 72.6, 68.9, 80, 76.3]
          : [87.4, 83.7, 80, 76.3, 72.6, 68.9])[i].toFixed(1) +
        " pts",
      19,
      h - 34,
      14,
      1,
      W,
    );
    btn(a, "↗", "", 287, h - 60, 44, W, I, 44);
    if (ids.length === 1) {
      t(p, "Only one entry for this period.", 20, 462, 15, 1, M);
      btn(p, "View nationwide chart", key(b, 0, g), 20, 505, 350, L, I);
      return p;
    }
    let top = y + h + 19;
    t(p, "RANK          " + (b ? "SONG" : "ARTIST"), 22, top, 11, 2, M);
    t(p, "SCORE", 321, top, 11, 2, M);
    ids.slice(1).forEach((i, q) => {
      let r = link(
        box(p, "Rank " + (q + 2), 20, top + 23 + q * 62, 350, 62),
        to[i],
      );
      t(r, String(q + 2), 2, 18, 18, 2);
      t(
        r,
        chosen ? "—" : ["↓ 1", "↑ 2", "—", "↓ 3", "↑ 1"][q],
        26,
        21,
        12,
        2,
        chosen ? M : [R, G, M, R, G][q],
      );
      pic(r, pics[i], 60, 8, 44, 44, 10);
      t(r, label[i], 116, 10, 16, 2);
      t(r, b ? names[i] : schools[school[i]], 116, 32, 12, 0, M);
      t(
        r,
        (b
          ? [87.4, 91.2, 72.6, 68.9, 80, 76.3]
          : [87.4, 83.7, 80, 76.3, 72.6, 68.9])[i].toFixed(1),
        299,
        20,
        15,
        2,
      );
      box(r, "Divider", 0, 61, 350, 1, L);
    });
    return p;
  }

  // Generate both chart types across three periods and four campus scopes.
  for (let b = 0; b < 2; b++)
    for (let g = 0; g < 3; g++) {
      picker(b, g, 0);
      picker(b, g, 1);
      for (let s = 0; s < 4; s++) {
        filter(b, s, g);
        screens.push(chart(b, s, g));
      }
    }

  // Second pass: wire clickable frames, skipping absent destinations and self-links.
  for (let p of screens)
    for (let a of p.findAll((n) => n.type === "FRAME" && !!get(n))) {
      let dest = D[get(a)];
      if (!dest || dest.id === p.id) continue;
      await a.setReactionsAsync([
        {
          trigger: { type: "ON_CLICK" },
          actions: [
            {
              type: "NODE",
              destinationId: dest.id,
              navigation: "NAVIGATE",
              transition: null,
            },
          ],
        },
      ]);
    }
  figma.viewport.scrollAndZoomIntoView([D.home, D.filters]);
  figma.closePlugin("Charts and filters updated");
})().catch((e) => figma.closePlugin(String(e)));
