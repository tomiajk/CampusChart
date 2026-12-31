// Compose the preview as a self-contained SVG so export can reuse the same artwork.
function shareScreen(n) {
  const [label, why, id] = prizes()[n],
    u = user[role];
  const [bg, ink, accent] = [
    ["#191815", "#fff7e7", "#f95b16"],
    ["#ff6730", "#20130e", "#ffb282"],
    ["#eee8ff", "#291845", "#b9a2f9"],
  ][styleIndex];
  const art = medal(id).replace(
    '<svg class="medal"',
    '<svg width="196" height="196" x="102" y="102"',
  );
  return (
    topbar("Share medal") +
    `<div class="cardview"><svg id="shareart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" width="1080" height="1350" font-family="Arial, sans-serif" text-anchor="middle" fill="${ink}">
 <rect width="400" height="500" fill="${bg}"/>
 ${styleIndex === 0 ? Array.from({ length: 12 }, (_, i) => `<circle cx="200" cy="200" r="${105 + i * 8}" fill="none" stroke="${accent}" opacity="${0.6 - i * 0.05}"/>`).join("") : styleIndex === 1 ? Array.from({ length: 28 }, (_, i) => `<path d="M200 200L182 40H218Z" fill="${accent}" transform="rotate(${(i * 360) / 28} 200 200)"/>`).join("") : '<path d="M-50 80Q180 320 450 70M-50 280Q220 60 450 320" stroke="#b9a2f9" stroke-width="70" fill="none"/>'}
 <text x="200" y="43" font-weight="900" font-size="22" letter-spacing="-1">CampusCharts</text>${art}
 <rect y="316" width="400" height="184" fill="${bg}"/>
 <text x="200" y="359" font-size="29" font-weight="bold" letter-spacing="-1">${label}</text>
 <text x="200" y="400" font-size="${u.name.length > 20 ? 18 : 23}" font-weight="bold">${safe(u.name)}</text>
 <text x="200" y="459" font-size="13" letter-spacing="3">${u.campus}   /   2026</text></svg>
 <p>${why}</p><div class="periods">${["Vinyl", "Sunburst", "Lilac"].map((s, i) => `<button aria-pressed="${i === styleIndex}" onclick="styleIndex=${i};accountPage()">${s}</button>`).join("")}</div>
 <div class="flex"><button class="dark" id="sharebtn" disabled>${icon(17)} Share</button><button class="outline" id="savebtn" disabled>Save PNG</button></div><p role="status" id="sharestatus"></p></div>`
  );
}

// Prepare the PNG before the click so native sharing can run directly from the user gesture.
async function prepareCard() {
  const art = $("#shareart"),
    image = new Image();
  const loaded = new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
  });
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(art));
  await loaded;
  if (!art.isConnected) return;
  const canvas =
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(1080, 1350)
      : document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  canvas.getContext("2d").drawImage(image, 0, 0);
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob()
    : await new Promise((resolve) => canvas.toBlob(resolve));
  if (!blob) throw Error("PNG export failed");

  // Decoding is asynchronous. A style change or navigation may have replaced this preview.
  if (!art.isConnected) return;
  const file = new File(
    [blob],
    art.dataset.filename || "CampusCharts-medal.png",
    {
      type: "image/png",
    },
  );
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  $("#savebtn").disabled = $("#sharebtn").disabled = false;
  $("#savebtn").onclick = save;
  $("#sharebtn").onclick = async () => {
    // Cancellation ends the action. Unsupported sharing or another failure falls back to download.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    save();
    $("#sharestatus").textContent =
      "Sharing isn’t available here. Share the downloaded image from your device.";
  };
}
