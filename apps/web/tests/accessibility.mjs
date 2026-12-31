import axe from "axe-core";

export async function audit(page, path, errors) {
  const viewport = page.viewportSize();
  await page.addScriptTag({ content: axe.source });
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const results = await page.evaluate(async () => {
      await document.fonts.ready;
      const findings = [];
      for (const icon of document.querySelectorAll(
        ".inboxHead a > svg, .profileBar a > svg",
      )) {
        const box = icon.parentElement.getBoundingClientRect();
        const svg = icon.getBoundingClientRect();
        if (
          Math.abs(box.left + box.right - svg.left - svg.right) > 2 ||
          Math.abs(box.top + box.bottom - svg.top - svg.bottom) > 2
        )
          findings.push(
            "off-center icon " + icon.parentElement.getAttribute("aria-label"),
          );
      }
      for (const row of document.querySelectorAll(".settingsPage summary")) {
        const range = document.createRange();
        range.selectNodeContents(row);
        if (range.getClientRects().length !== 1)
          findings.push("wrapped settings label " + row.innerText);
      }
      if (["/sign-in", "/sign-up"].includes(location.pathname)) {
        const active = document.querySelectorAll("header a[aria-current=page]");
        if (
          document.querySelector(".mainNav") ||
          active.length !== 1 ||
          active[0].pathname !== location.pathname
        )
          findings.push("incorrect account navigation");
      }
      const scope = document.querySelector(".chartScope");
      if (scope && getComputedStyle(scope).textTransform !== "uppercase")
        findings.push("chart scope should be uppercase");
      for (const label of document.querySelectorAll(".board .labels span")) {
        if (label.scrollWidth > label.clientWidth)
          findings.push("crowded column " + label.innerText);
      }
      const controls = [
        ...document.querySelectorAll(
          "a[href],button,input,select,textarea,summary",
        ),
      ].filter((e) => e.checkVisibility());
      for (const e of controls) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (Math.min(r.width, r.height) < 24)
          findings.push(
            "small " +
              e.tagName +
              "." +
              e.className +
              " " +
              Math.round(r.width) +
              "x" +
              Math.round(r.height) +
              " " +
              e.innerText.slice(0, 20),
          );
      }
      if (document.documentElement.scrollWidth > innerWidth) {
        const offenders = [...document.querySelectorAll("body *")].filter(
          (e) => e.getBoundingClientRect().right > innerWidth + 1,
        );
        findings.push(
          "overflow " +
            document.documentElement.scrollWidth +
            " " +
            offenders.slice(0, 5).map((e) => e.tagName + "." + e.className),
        );
      }
      const report = await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
        resultTypes: ["violations"],
      });
      for (const rule of report.violations)
        for (const n of rule.nodes)
          findings.push(
            rule.id +
              " " +
              n.target.join(" ") +
              " " +
              (n.any[0]?.message ?? "").slice(0, 125),
          );
      return findings;
    });
    for (const issue of results) errors.add(path + " " + width + " " + issue);
  }
  await page.setViewportSize(viewport);
}
