// p5.js motion figures, rendered in Chromium through Playwright: the demo athlete's landmarks
// over one second, drawn as a fading trail. A raster differs by a few pixels between platforms
// (font hinting, GPU blending), so these PNGs are regenerated with --with-raster and are not part
// of the byte-for-byte --check; --check only requires that they exist. The Chart.js figure is
// rendered the same way (Chart.js draws on a canvas only) and is checked the same way.
import { join } from 'node:path';

/** The p5 sketch run in the page; `data` is {frames: [[x, y][]], bones, w, h, colour}. */
export const SKETCH = `
window.render = (data) => new Promise((done) => {
  new p5((p) => {
    p.setup = () => {
      p.pixelDensity(2);
      const c = p.createCanvas(data.w, data.h);
      c.id('fig');
      p.noLoop();
    };
    p.draw = () => {
      p.background(11, 13, 10);
      p.stroke(255, 255, 255, 10);
      for (let x = 0; x < data.w; x += 24) p.line(x, 0, x, data.h);
      for (let y = 0; y < data.h; y += 24) p.line(0, y, data.w, y);
      const n = data.frames.length;
      data.frames.forEach((pts, k) => {
        const last = k === n - 1;
        const a = last ? 255 : 18 + (110 * k) / n;
        p.stroke(217, 246, 63, a);
        p.strokeWeight(last ? 5 : 2);
        p.strokeCap(p.ROUND);
        for (const [i, j] of data.bones) p.line(pts[i][0], pts[i][1], pts[j][0], pts[j][1]);
        if (last) {
          p.drawingContext.shadowBlur = 18;
          p.drawingContext.shadowColor = 'rgba(217, 246, 63, 0.8)';
          for (const [i, j] of data.bones) p.line(pts[i][0], pts[i][1], pts[j][0], pts[j][1]);
          p.drawingContext.shadowBlur = 0;
          p.fill(11, 13, 10);
          p.strokeWeight(2.5);
          for (const i of new Set(data.bones.flat())) p.circle(pts[i][0], pts[i][1], 9);
        }
      });
      p.noStroke();
      p.fill(154, 163, 140);
      p.textFont('monospace');
      p.textSize(13);
      p.text(data.label, 18, data.h - 18);
      done();
    };
  });
});`;

/** Renders each {name, frames (pixel points), label} to `${outDir}/motion-${name}.png`. */
export async function renderMotions(figures, { root, outDir, bones, w = 480, h = 360 }) {
  const { chromium } = await import('@playwright/test');
  // p5's package exports hide lib/, so the UMD build is read by path.
  const p5Path = join(root, 'node_modules', 'p5', 'lib', 'p5.min.js');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent('<html><body style="margin:0;background:#0b0d0a"></body></html>');
    await page.addScriptTag({ path: p5Path });
    await page.addScriptTag({ content: SKETCH });
    const written = [];
    for (const f of figures) {
      await page.evaluate((data) => {
        document.querySelector('#fig')?.remove();
        return window.render(data);
      }, { frames: f.frames, bones, w, h, label: f.label });
      const file = join(outDir, `motion-${f.name}.png`);
      await page.locator('#fig').screenshot({ path: file });
      written.push(file);
    }
    return written;
  } finally {
    await browser.close();
  }
}

/** The Chart.js page: punch kinds as a doughnut, the coach's sessions as bars. */
export const CHART_PAGE = `
<div id="fig" style="display:flex;gap:24px;padding:28px;width:1144px;background:#0b0d0a;
  font-family:Inter,system-ui,sans-serif;border-radius:18px">
  <div style="width:420px"><canvas id="kinds" width="420" height="340"></canvas></div>
  <div style="width:700px"><canvas id="sessions" width="700" height="340"></canvas></div>
</div>`;

/** Renders the Chart.js figure of `summary` (see data.mjs coachSummary) to `file`. */
export async function renderChartJs(summary, { root, file }) {
  const { chromium } = await import('@playwright/test');
  const chartPath = join(root, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 420 },
      deviceScaleFactor: 2 });
    await page.setContent(
      `<html><body style="margin:0;background:#0b0d0a">${CHART_PAGE}</body></html>`,
    );
    await page.addScriptTag({ path: chartPath });
    await page.evaluate((s) => {
      const C = window.Chart;
      C.defaults.color = '#9aa38c';
      C.defaults.font.family = 'Inter, system-ui, sans-serif';
      C.defaults.animation = false;
      const kinds = Object.keys(s.kinds);
      new C(document.getElementById('kinds'), {
        type: 'doughnut',
        data: {
          labels: kinds,
          datasets: [{ data: kinds.map((k) => s.kinds[k]), borderColor: '#0b0d0a', borderWidth: 3,
            backgroundColor: ['#d9f63f', '#3987e5', '#d95926'] }],
        },
        options: {
          responsive: false,
          cutout: '62%',
          plugins: {
            title: { display: true, text: `Punches by kind · ${s.seconds} s of shadowboxing`,
              color: '#f4f6ef', font: { size: 16, weight: '700' } },
            legend: { position: 'bottom', labels: { color: '#f4f6ef' } },
          },
        },
      });
      new C(document.getElementById('sessions'), {
        type: 'bar',
        data: {
          labels: s.sessions.map((x) => x.name),
          datasets: [
            { label: 'counted (reps, circles, punches)', data: s.sessions.map((x) => x.count),
              backgroundColor: '#d9f63f', borderRadius: 6 },
            { label: 'session length, s', data: s.sessions.map((x) => x.seconds),
              backgroundColor: '#3987e5', borderRadius: 6 },
          ],
        },
        options: {
          responsive: false,
          indexAxis: 'y',
          scales: {
            x: { grid: { color: '#2a2f22' }, ticks: { color: '#9aa38c' } },
            y: { grid: { display: false }, ticks: { color: '#f4f6ef', font: { size: 14 } } },
          },
          plugins: {
            title: { display: true, text: 'Sessions the coach opened over the demo programme',
              color: '#f4f6ef', font: { size: 16, weight: '700' } },
            legend: { position: 'bottom', labels: { color: '#f4f6ef' } },
          },
        },
      });
    }, summary);
    await page.locator('#fig').screenshot({ path: file });
    return file;
  } finally {
    await browser.close();
  }
}

/**
 * Rasterises SVG files in Chromium: [{svg, png, width, height}] (paths absolute). The social
 * card (public/og/og.png) and the app icons are PNGs because the crawlers and iOS that read them
 * take no SVG; each is drawn from its committed SVG, never by hand.
 */
export async function renderSvgs(jobs) {
  const { chromium } = await import('@playwright/test');
  const { readFileSync } = await import('node:fs');
  const browser = await chromium.launch();
  try {
    const written = [];
    for (const j of jobs) {
      const page = await browser.newPage({ viewport: { width: j.width, height: j.height } });
      const svg = readFileSync(j.svg, 'utf8')
        .replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1')
        .replace('<svg', `<svg width="${j.width}" height="${j.height}"`);
      await page.setContent('<html><body style="margin:0;background:transparent">'
        + `${svg}</body></html>`);
      await page.locator('svg').first().screenshot({ path: j.png, omitBackground: true });
      await page.close();
      written.push(j.png);
    }
    return written;
  } finally {
    await browser.close();
  }
}

/**
 * Screenshots of SVG documents in one Chromium page, for many images of one size (the share
 * cards): `each(svg, i)` gives the i-th SVG text, `done(png, i)` takes its screenshot, so a few
 * hundred cards never sit in memory at once. Same path as renderSvgs: Chromium draws what a
 * browser would.
 */
export async function shootSvgs(count, { width, height }, each, done) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    for (let i = 0; i < count; i += 1) {
      await page.setContent('<html><body style="margin:0;background:#0b0d0a">'
        + `${each(i)}</body></html>`);
      await done(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } }), i);
    }
  } finally {
    await browser.close();
  }
}
