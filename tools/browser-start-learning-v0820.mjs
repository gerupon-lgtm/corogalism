/** T-314: Chrome UI regression. Angles are simulated DeviceOrientationEvents.
 * Virtual clock and existing debug teleports accelerate checks. These results
 * do not establish physical-device sensitivity, fatigue, or human comprehension.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'file:///C:/Users/user/Documents/AI連携ゲーム/.codex-browser/node_modules/playwright/index.mjs');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(process.env.START_OUTPUT || resolve(root, 'docs/verification/v0.8.20/browser-local'));
const selectedCases = new Set((process.env.START_CASES || 'primary,360x740,390x700,calibration,pointer,waiting').split(',').map(value => value.trim()).filter(Boolean));
const focused = Boolean(process.env.START_CASES);
let base = process.env.BASE_URL, server, browser, activePage;
const keys = ['corogalism-run-bests-puzzle-v1-easy', 'corogalism-run-bests-puzzle-v1'];
const report = { version: '0.8.20', boundary: 'Chrome with simulated beta/gamma orientation events, virtual clock, isolated localStorage and service workers blocked. Existing debug teleports accelerate tutorial/progression checks. Not physical-device sensitivity, fatigue, sensor accuracy or human comprehension acceptance.', errors: [], layouts: [], sensor: {}, calibration: {}, tutorials: [], records: {}, pointer: {} };
report.selectedCases = [...selectedCases];
report.completedCases = [];
if (!base) {
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json' };
  server = createServer(async (req, res) => {
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = resolve(root, `.${p}${p.endsWith('/') ? 'index.html' : ''}`), rel = relative(root, file);
      if (rel.startsWith('..') || rel.includes(':')) throw Error('outside root');
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
}
base = new URL(base.endsWith('/') ? base : `${base}/`).href; report.base = base;
const state = page => page.evaluate(() => window.__corogalism.state);
const click = async (page, selector) => { await page.locator(selector).click({ force: true }); await page.clock.runFor(32); };
const emit = (page, beta, gamma) => page.evaluate(v => window.emitOrientation(...v), [beta, gamma]);
async function angles(page, duration, value = () => [30, 0], interval = 100) {
  for (let ms = 0, i = 0; ms < duration; ms += interval, i++) { await emit(page, ...value(i)); await page.clock.runFor(Math.min(interval, duration - ms)); }
}
async function until(page, predicate, label, { angle = null, maximum = 120, step = 100 } = {}) {
  for (let i = 0; i < maximum; i++) {
    if (await page.evaluate(predicate)) return;
    if (angle) await emit(page, ...angle);
    await page.clock.runFor(step);
  }
  throw Error(`${label}: ${JSON.stringify(await state(page))}`);
}
const ready = (page, angle = null) => until(page, () => { const s = window.__corogalism.state; return s.screen === 'game' && s.prepareMs === 0 && s.countdownMs === 0; }, 'countdown did not finish', { angle });
const frozen = s => ({ actor: s.actor, timeMs: s.timeMs, remainingSec: s.remainingSec, walls: s.walls, rackets: s.rackets, hp: s.hp, wallHits: s.wallHits });
const recordBytes = page => page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), keys);
async function captionPixels(page, label) {
  const box = await page.locator('#countdown-caption').boundingBox();
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width) + 1, height: Math.ceil(box.height) + 1 };
  const before = await page.screenshot({ clip, path: resolve(output, `${label}-caption.png`) });
  const previous = await page.locator('#countdown-caption').evaluate(element => { const value = element.style.visibility; element.style.visibility = 'hidden'; return value; });
  let hidden;
  try { hidden = await page.screenshot({ clip, path: resolve(output, `${label}-caption-hidden.png`) }); }
  finally { await page.locator('#countdown-caption').evaluate((element, value) => { if (value) element.style.visibility = value; else element.style.removeProperty('visibility'); }, previous); }
  const pixels = await page.evaluate(async values => {
    const decode = async value => {
      const blob = new Blob([Uint8Array.from(atob(value), char => char.charCodeAt(0))], { type: 'image/png' });
      const bitmap = await createImageBitmap(blob), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0); bitmap.close();
      return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
    };
    const a = await decode(values[0]), b = await decode(values[1]); let changed = 0, lowerHalfChanged = 0;
    for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
      const offset = (y * a.width + x) * 4;
      if (Math.max(...[0, 1, 2].map(channel => Math.abs(a.data[offset + channel] - b.data[offset + channel]))) > 16) { changed++; if (y >= Math.floor(a.height / 2)) lowerHalfChanged++; }
    }
    return { width: a.width, height: a.height, changed, lowerHalfChanged, boundary: 'Browser screenshot of the caption compared with only its text visibility hidden. Lower-half changed pixels establish that sibling backgrounds do not mask the lower glyphs; no exact screenshot baseline.' };
  }, [before.toString('base64'), hidden.toString('base64')]);
  assert.ok(pixels.lowerHalfChanged >= 5, `${label}: caption lower-half pixels remain visible ${JSON.stringify(pixels)}`);
  return pixels;
}
async function completeCase(name) {
  report.completedCases.push(name);
  await writeFile(resolve(output, `case-${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`PASS browser case: ${name}`);
}
async function setup(id, width = 393, height = 740, sensor = true, oldRecords = false) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', deviceScaleFactor: 1 });
  await context.addInitScript(({ sensor, oldRecords }) => {
    Object.defineProperty(window, 'DeviceOrientationEvent', { value: sensor ? class {} : undefined, configurable: true });
    window.emitOrientation = (beta, gamma) => { const event = new Event('deviceorientation'); Object.assign(event, { beta, gamma }); window.dispatchEvent(event); };
    Element.prototype.requestFullscreen = () => Promise.reject(Error('fixture: fullscreen disabled'));
    localStorage.setItem('corogalism-settings', JSON.stringify({ mode: sensor ? 'tilt' : 'pointer', challengeLevel: 'easy', soundEnabled: false, maxTiltAngleDeg: 25 }));
    if (oldRecords) {
      const zero = { rulesVersion: 'puzzle-v1', stages: 0, totalTimeMs: 0, at: '2026-12-29T00:00:00.000Z' };
      const positive = stages => ({ rulesVersion: 'puzzle-v1', stages, totalTimeMs: 12345, at: '2026-12-29T00:00:00.000Z' });
      localStorage.setItem('corogalism-run-bests-puzzle-v1-easy', JSON.stringify({ noContinue: zero, withContinue: positive(5) }));
      localStorage.setItem('corogalism-run-bests-puzzle-v1', JSON.stringify({ noContinue: positive(7), withContinue: zero }));
    }
  }, { sensor, oldRecords });
  const page = await context.newPage(); activePage = page; page.setDefaultTimeout(15000);
  page.on('pageerror', e => report.errors.push({ id, type: 'pageerror', message: e.message }));
  page.on('console', m => { if (m.type() === 'error') report.errors.push({ id, type: 'console', message: m.text() }); });
  await page.clock.install({ time: new Date('2026-12-30T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T00:00:01Z'));
  await page.goto(new URL('?debug=1&seed=77', base).href);
  await page.waitForFunction(() => Boolean(window.__corogalism)); await page.evaluate(() => document.fonts.ready); await page.clock.runFor(32);
  assert.equal((await page.locator('.badge').textContent()).trim(), 'v0.8.20');
  return { context, page, id };
}
async function layout(page, label, { lesson = false, strip = false } = {}) {
  const row = await page.evaluate(() => {
    const rect = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
    const layer = document.querySelector('#countdown-layer'), medallion = layer.querySelector('.countdown-medallion'), panel = document.querySelector('#tutorial-lesson');
    const visible = e => !e.hidden && getComputedStyle(e).display !== 'none' && e.getClientRects().length;
    const stripRect = rect(medallion), clippedBy = [];
    for (let ancestor = medallion.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor), bounds = rect(ancestor);
      if ((/(hidden|clip|scroll|auto)/.test(style.overflowY) && (stripRect.y < bounds.y - 1 || stripRect.bottom > bounds.bottom + 1))
        || (/(hidden|clip|scroll|auto)/.test(style.overflowX) && (stripRect.x < bounds.x - 1 || stripRect.right > bounds.right + 1))) {
        clippedBy.push({ element: ancestor.id || ancestor.className || ancestor.tagName, overflowX: style.overflowX, overflowY: style.overflowY, bounds });
      }
    }
    const caption = document.querySelector('#countdown-caption'), captionRect = rect(caption), priorPointerEvents = medallion.style.pointerEvents;
    medallion.style.pointerEvents = 'auto';
    const occludedAt = visible(layer) ? [.1, .5, .9].map(fraction => {
      const x = captionRect.x + captionRect.width / 2, y = captionRect.y + captionRect.height * fraction;
      const top = document.elementFromPoint(x, y);
      return medallion.contains(top) ? null : { x, y, covering: top?.id || top?.className || top?.tagName };
    }).filter(Boolean) : [];
    if (priorPointerEvents) medallion.style.pointerEvents = priorPointerEvents; else medallion.style.removeProperty('pointer-events');
    return { width: innerWidth, height: innerHeight, vertical: document.documentElement.scrollHeight - innerHeight, horizontal: document.documentElement.scrollWidth - innerWidth,
      scrollY, scrollX, scrolling: { height: document.scrollingElement.scrollHeight, clientHeight: document.scrollingElement.clientHeight, top: document.scrollingElement.scrollTop },
      visualViewport: window.visualViewport ? { height: visualViewport.height, offsetTop: visualViewport.offsetTop, pageTop: visualViewport.pageTop, scale: visualViewport.scale } : null,
      header: rect(document.querySelector('.head')), focused: document.activeElement?.id || document.activeElement?.tagName,
      board: rect(document.querySelector('#board')), nextContentTop: rect(visible(panel) ? panel : document.querySelector('#screen-game .hud')).y,
      strip: visible(layer) ? { ...stripRect, layer: rect(layer), clippedBy, occludedAt, awaiting: layer.classList.contains('is-awaiting'), background: getComputedStyle(layer).backgroundColor, caption: caption.textContent } : null,
      intro: visible(document.querySelector('#floor-intro')) ? rect(document.querySelector('#floor-intro')) : null,
      lesson: visible(panel) ? { ...rect(panel), texts: [...panel.querySelectorAll('h2,.tutorial-copy,.tutorial-hint,.tutorial-context')].filter(visible).map(e => ({ text: e.textContent, ...rect(e) })), hint: panel.querySelector('.tutorial-hint').textContent, arrow: panel.querySelector('.tutorial-direction')?.textContent } : null,
      canvasLabel: document.querySelector('#canvas').getAttribute('aria-label'), playHint: document.querySelector('#play-hint').textContent };
  });
  assert.equal(row.vertical, 0, `${label}: vertical scroll`); assert.equal(row.horizontal, 0, `${label}: horizontal scroll`);
  report.layouts.push({ label, ...row });
  assert.ok(row.header.y >= 0 && row.scrollY === 0, `${label}: header clipped or document shifted ${JSON.stringify({ header: row.header, scrollY: row.scrollY, scrolling: row.scrolling, visualViewport: row.visualViewport, focused: row.focused })}`);
  if (lesson) {
    assert.equal(row.lesson.height, 132, `${label}: lesson height`);
    for (const t of row.lesson.texts) assert.ok(t.x >= row.lesson.x - 1 && t.right <= row.lesson.right + 1 && t.y >= row.lesson.y - 1 && t.bottom <= row.lesson.bottom + 1, `${label}: text outside 132px card: ${JSON.stringify(t)}`);
  }
  if (strip) {
    assert.ok(row.strip, `${label}: start strip visible`);
    assert.deepEqual(row.strip.clippedBy, [], `${label}: ancestors do not clip start instructions`);
    assert.deepEqual(row.strip.occludedAt, [], `${label}: sibling panels do not cover start instructions`);
    if (row.strip.awaiting) {
      assert.ok(row.strip.y >= row.board.bottom - .5 && row.strip.height <= 16, `${label}: awaiting caption below board ${JSON.stringify(row.strip)}`);
      assert.ok(row.strip.bottom <= row.nextContentTop + 1, `${label}: awaiting caption does not overlap next content`);
    } else assert.ok(row.strip.height <= 80 && row.strip.layer.y <= row.board.y + 14, `${label}: small cards grouped at top of board`);
    assert.equal(row.strip.background, 'rgba(0, 0, 0, 0)', `${label}: transparent surrounding layer`);
    assert.ok(row.strip.layer.height < row.board.height * .65, `${label}: board remains visible`);
    if (row.intro) assert.ok(row.intro.height <= 80 && row.intro.width <= 272, `${label}: small introduction card`);
  }
  assert.doesNotMatch(row.canvasLabel, /右下/); assert.doesNotMatch(row.playHint, /右下/);
  await page.screenshot({ path: resolve(output, `${label}.png`) });
  if (strip && row.strip.awaiting) row.strip.pixels = await captionPixels(page, label);
  return row;
}
async function stableCalibration(page, beta = 30, gamma = 0) {
  await until(page, () => { const s = window.__corogalism.state; return s.screen === 'game' && s.mode === 'tilt'; }, 'tilt listener not ready');
  await angles(page, 400, () => [beta, gamma]);
  assert.equal((await state(page)).needsCalibration, true, 'no auto calibration before 500 ms sample span');
  for (let observationMs = 400; observationMs <= 700; observationMs += 100) {
    await emit(page, beta, gamma); await page.clock.runFor(100);
    const s = await state(page);
    if (!s.needsCalibration) {
      assert.ok(Math.abs(s.calibration.beta - beta) < 1e-9 && Math.abs(s.calibration.gamma - gamma) < 1e-9);
      return { ...s.calibration, observedByMs: observationMs + 100, observationIntervalMs: 100, requiredStableSpanMs: 500 };
    }
  }
  throw Error(`stable angle did not calibrate: ${JSON.stringify(await state(page))}`);
}
async function intentionalStart(page, beta = 36, gamma = 0) {
  const samples = [];
  for (let duration = 20; duration <= 200; duration += 20) {
    await emit(page, beta, gamma); await page.clock.runFor(20);
    const s = await state(page); samples.push({ ms: duration, awaitingStart: s.awaitingStart, actor: s.actor, timeMs: s.timeMs });
    if (!s.awaitingStart) { assert.ok(duration >= 100 && duration <= 160, '120 ms intent plus one frame boundary'); return samples; }
  }
  throw Error('fresh deliberate tilt did not release start gate');
}
async function finish(page) {
  await page.evaluate(() => { const c = window.__corogalism, g = c.state.goal; c.teleport(g.x, g.y); });
  await until(page, () => window.__corogalism.state.screen === 'clear', 'goal teleport did not clear');
  assert.doesNotMatch(await page.locator('#play-hint').textContent(), /右下/);
  await until(page, () => !document.querySelector('#btn-next').disabled, 'next button not available');
}
async function endRun(page, button = '#btn-game-exit') {
  await click(page, button); assert.equal(await page.locator('#run-end-confirm').evaluate(e => e.open), true);
  await click(page, '#btn-end-confirm'); assert.equal((await state(page)).screen, 'run-result');
}
async function tutorials(session) {
  const { page, id } = session;
  await click(page, '#btn-tutorial'); await layout(page, `${id}-tutorial-intro`);
  await click(page, '#btn-tutorial-start'); await stableCalibration(page); await ready(page, [30, 0]);
  for (let lesson = 1; lesson <= 3; lesson++) {
    const waiting = await state(page); assert.equal(waiting.awaitingStart, true);
    await layout(page, `${id}-tutorial${lesson}-waiting`, { lesson: true, strip: true });
    const before = frozen(waiting);
    await click(page, '#btn-tutorial-demo');
    const demoBefore = await page.locator('#tutorial-lesson canvas').evaluate(canvas => canvas.toDataURL());
    await page.clock.runFor(300);
    const demoAfter = await page.locator('#tutorial-lesson canvas').evaluate(canvas => canvas.toDataURL());
    assert.notEqual(demoAfter, demoBefore, `${id} lesson ${lesson}: demonstration plays while start waits`);
    assert.deepEqual(frozen(await state(page)), before, `${id} lesson ${lesson}: demonstration does not start ball or walls`);
    await angles(page, 1000, i => [30 + (i % 2 ? 1 : -1), i % 2 ? -1 : 1]);
    assert.deepEqual(frozen(await state(page)), before, `${id} lesson ${lesson}: waiting freezes ball and moving walls`);
    await intentionalStart(page); await angles(page, 160, () => [36, 0]); await angles(page, 500);
    assert.equal((await state(page)).awaitingStart, false);
    let live = await state(page);
    if (lesson === 3) {
      const target = live.puzzle.anchors.waitingPoints[0];
      assert.ok(target, 'sequence introduction exposes the waiting point before its first gate');
      await page.evaluate(p => window.__corogalism.teleport(p.x, p.y), target); await angles(page, 1100);
      live = await state(page);
      assert.match(live.tutorialHint.text, /戸.*空/);
      assert.match(live.tutorialHint.text, /動くと|空いた/);
    }
    assert.match(await page.locator('#mode-card-title').textContent(), new RegExp(`${lesson} / 3`));
    const row = await layout(page, `${id}-tutorial${lesson}-active`, { lesson: true });
    assert.doesNotMatch(row.lesson.hint, /右下のカップ/, 'cup location is not fixed; a current instruction may legitimately point down-right');
    if (lesson > 1) {
      const d = live.tutorialHint.direction, largest = Math.max(Math.abs(d.x), Math.abs(d.y));
      const x = largest >= .08 && Math.abs(d.x) / largest >= .35 ? Math.sign(d.x) : 0;
      const y = largest >= .08 && Math.abs(d.y) / largest >= .35 ? Math.sign(d.y) : 0;
      const expectedArrow = { '-1,-1': '↖', '0,-1': '↑', '1,-1': '↗', '-1,0': '←', '0,0': '—', '1,0': '→', '-1,1': '↙', '0,1': '↓', '1,1': '↘' }[`${x},${y}`];
      assert.equal(row.lesson.arrow, expectedArrow, `${id}: visible arrow matches actual generated instruction`);
      assert.ok(row.lesson.hint.endsWith(live.tutorialHint.text), `${id}: visible text matches actual instruction`);
    }
    report.tutorials.push({ profile: id, lesson, hint: live.tutorialHint, displayed: row.lesson.hint, arrow: row.lesson.arrow, waitingFrozen: true, replayWhileWaiting: true });
    if (id === '390x700' && lesson === 1) {
      await page.evaluate(() => { const c = window.__corogalism, leaf = c.state.leaf; c.teleport(leaf.x, leaf.y); });
      await until(page, () => document.querySelector('#tutorial-lesson').dataset.lesson === 'leaf', 'leaf explanation did not appear', { angle: [30, 0] });
      await layout(page, `${id}-tutorial-leaf`, { lesson: true });
      report.materialContact = { profile: id, material: 'leaf', actualPickupAndExplanation: true, fits132px: true };
    }
    await finish(page); await layout(page, `${id}-tutorial${lesson}-clear`);
    await click(page, '#btn-next');
    if (lesson < 3) await ready(page, [30, 0]); else assert.equal((await state(page)).screen, 'mode');
  }
}

try {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  let s;
  if (selectedCases.has('primary')) {
  const primary = await setup('393x740', 393, 740, true, true), page = primary.page;
  const initialRecords = await recordBytes(page);
  assert.match(await page.locator('#mode-best-no').textContent(), /これから/);
  await click(page, '#btn-challenge');
  await layout(page, '393x740-challenge-ready', { strip: true });
  report.sensor.automaticCalibration = await stableCalibration(page);
  await ready(page, [30, 0]);
  s = await state(page); assert.equal(s.awaitingStart, true); const initialFrozen = frozen(s);
  await angles(page, 5000, i => [30 + (i % 2 ? 1 : -1), i % 2 ? -1 : 1]);
  assert.equal((await state(page)).awaitingStart, true); assert.deepEqual(frozen(await state(page)), initialFrozen);
  report.sensor.jitter = { durationMs: 5000, betaAmplitudeDeg: 1, gammaAmplitudeDeg: 1, unchanged: true };
  await layout(page, '393x740-awaiting-intent', { strip: true });
  report.sensor.intentSamples = await intentionalStart(page);
  await angles(page, 240, () => [36, 0]);
  s = await state(page); assert.ok(s.timeMs > 0 && Math.hypot(s.actor.vx, s.actor.vy) > .05, `fresh tilt starts motion and clock after the existing movement threshold: ${JSON.stringify({ actor: s.actor, timeMs: s.timeMs, started: s.started })}`);
  await click(page, '#btn-pause'); const paused = frozen(await state(page));
  assert.ok(Math.hypot(paused.actor.vx, paused.actor.vy) > .05, 'pause preserves nonzero momentum');
  await angles(page, 500, () => [36, 0]); await click(page, '#btn-resume');
  await ready(page, [36, 0]);
  assert.equal((await state(page)).awaitingStart, true);
  await page.clock.runFor(1500); assert.deepEqual(frozen(await state(page)), paused, 'resume ignores input from pause/countdown and preserves momentum');
  report.sensor.resumeWaiting = { durationMs: 1500, momentum: paused.actor, frozen: true };
  await intentionalStart(page); await angles(page, 100, () => [36, 0]);
  assert.ok((await state(page)).timeMs > paused.timeMs, 'fresh resume intent restarts clock');
  await click(page, '#btn-pause'); await click(page, '#btn-pause-calibrate');
  await angles(page, 4000, i => [40 + (i % 2 ? 1.5 : -1.5), 5]);
  assert.equal((await state(page)).needsCalibration, true);
  assert.equal(await page.locator('#btn-pause-calibration-accept').isVisible(), true);
  assert.equal(await page.locator('#btn-pause-calibration-accept').isDisabled(), false);
  await click(page, '#btn-pause-calibration-accept');
  s = await state(page); assert.equal(s.mode, 'tilt'); assert.equal(s.needsCalibration, false); assert.equal(s.paused, true);
  assert.ok(Math.abs(s.calibration.beta - 40) < .5 && Math.abs(s.calibration.gamma - 5) < 1e-9);
  report.calibration.pausedManual = { adopted: s.calibration, stayedPaused: s.paused, mode: s.mode };
  await click(page, '#btn-resume'); await ready(page, [s.calibration.beta, s.calibration.gamma]);
  await click(page, '#btn-game-settings');
  assert.equal((await state(page)).screen, 'settings');
  assert.equal(await page.locator('#btn-settings-calibrate').textContent(), '基準をとり直す');
  const settingsButtonCount = await page.locator('#screen-settings button').count();
  await click(page, '#btn-settings-calibrate');
  await angles(page, 4000, i => [35 + (i % 2 ? 1.5 : -1.5), -2]);
  assert.equal((await state(page)).needsCalibration, true);
  assert.equal(await page.locator('#btn-settings-calibrate').textContent(), '今の持ち方を基準にする');
  assert.equal(await page.locator('#btn-settings-calibrate').isDisabled(), false);
  assert.equal(await page.locator('#screen-settings button').count(), settingsButtonCount, 'settings reuses existing calibration button');
  await layout(page, '393x740-settings-calibration-help');
  await click(page, '#btn-settings-calibrate');
  s = await state(page); assert.equal(s.mode, 'tilt'); assert.equal(s.needsCalibration, false); assert.ok(Math.abs(s.calibration.beta - 35) < .5 && Math.abs(s.calibration.gamma + 2) < 1e-9);
  report.calibration.settingsManual = { adopted: s.calibration, existingButtonReused: true, mode: s.mode };
  await click(page, '#btn-settings-close'); assert.equal((await state(page)).paused, true);
  const settingsFrozen = frozen(await state(page));
  await click(page, '#btn-resume'); await ready(page, [s.calibration.beta, s.calibration.gamma]);
  await page.clock.runFor(500); assert.equal((await state(page)).awaitingStart, true); assert.deepEqual(frozen(await state(page)), settingsFrozen, 'settings return preserves paused body until new intent');
  await endRun(page);
  assert.equal(await page.locator('#run-badge').isVisible(), false); assert.match(await page.locator('#run-save-note').textContent(), /1面/); assert.doesNotMatch(await page.locator('#run-save-note').textContent(), /保存できません/);
  assert.deepEqual(await recordBytes(page), initialRecords, 'zero-stage end does not change old zero or positive bytes');
  await layout(page, '393x740-zero-result');
  report.records.zero = { oldZeroHidden: true, badgeHidden: true, bytesPreserved: true, saveFailureShown: false };
  await click(page, '#btn-run-modes'); await click(page, '#btn-challenge'); await ready(page, [40, 5]);
  await finish(page); await endRun(page, '#btn-clear-exit');
  assert.equal(await page.locator('#run-badge').isVisible(), true); assert.match(await page.locator('#run-stages').textContent(), /1 面/);
  const after = await recordBytes(page), easy = JSON.parse(after[keys[0]]), oldEasy = JSON.parse(initialRecords[keys[0]]);
  assert.equal(easy.noContinue.stages, 1); assert.deepEqual(easy.withContinue, oldEasy.withContinue); assert.equal(after[keys[1]], initialRecords[keys[1]]);
  report.records.oneStage = { newBest: true, savedStages: 1, separatePositiveAndNormalRecordsPreserved: true };
  await layout(page, '393x740-one-stage-best'); await click(page, '#btn-run-modes');
  await tutorials(primary); await primary.context.close();
  await completeCase('primary');
  }

  for (const profile of [{ id: '360x740', width: 360, height: 740 }, { id: '390x700', width: 390, height: 700 }]) {
    if (!selectedCases.has(profile.id)) continue;
    const session = await setup(profile.id, profile.width, profile.height); await tutorials(session); await session.context.close();
    await completeCase(profile.id);
  }

  if (selectedCases.has('waiting')) {
    for (const profile of [{ id: '393x740', width: 393, height: 740 }, { id: '360x740', width: 360, height: 740 }, { id: '390x700', width: 390, height: 700 }]) {
      const session = await setup(`${profile.id}-final-waiting`, profile.width, profile.height), wp = session.page;
      await click(wp, '#btn-tutorial'); await click(wp, '#btn-tutorial-start'); await stableCalibration(wp); await ready(wp, [30, 0]);
      assert.equal((await state(wp)).awaitingStart, true);
      const before = frozen(await state(wp)); await angles(wp, 500);
      assert.deepEqual(frozen(await state(wp)), before);
      const stylesBefore = await wp.evaluate(() => ({ boardOverflow: getComputedStyle(document.querySelector('#board')).overflow, canvasRadius: getComputedStyle(document.querySelector('#canvas')).borderRadius }));
      assert.equal(stylesBefore.boardOverflow, 'visible'); assert.equal(stylesBefore.canvasRadius, '9px');
      await layout(wp, `${profile.id}-final-waiting`, { lesson: true, strip: true });
      await intentionalStart(wp); await wp.clock.runFor(32);
      assert.equal(await wp.locator('#board').evaluate(board => getComputedStyle(board).overflow), 'hidden', 'original board clipping returns after intent');
      await session.context.close();
    }
    await completeCase('waiting');
  }

  if (selectedCases.has('calibration')) {
  const noise = await setup('noisy-calibration'), np = noise.page;
  await click(np, '#btn-challenge'); const noiseBefore = frozen(await state(np));
  await angles(np, 4000, i => [30 + (i % 2 ? 1.5 : -1.5), i % 2 ? 1.5 : -1.5]);
  s = await state(np); assert.equal(s.needsCalibration, true); assert.equal(s.prepareMs, 600); assert.equal(s.countdownMs, 3000); assert.deepEqual(frozen(s), noiseBefore);
  assert.equal(await np.locator('#btn-calibration-accept').isVisible(), true); assert.equal(await np.locator('#btn-calibration-accept').isDisabled(), false);
  await np.screenshot({ path: resolve(output, '393x740-noisy-calibration-help.png') });
  await angles(np, 1200, i => [30 + (i % 2 ? 10 : -10), i % 2 ? 10 : -10]);
  assert.equal((await state(np)).canAcceptCalibration, false); assert.equal(await np.locator('#btn-calibration-accept').isDisabled(), true);
  await angles(np, 1200, i => [30 + (i % 2 ? 1.5 : -1.5), i % 2 ? 1.5 : -1.5]);
  await click(np, '#btn-calibration-accept'); s = await state(np);
  assert.equal(s.mode, 'tilt'); assert.equal(s.needsCalibration, false); assert.ok(Math.abs(s.calibration.beta - 30) < .5 && Math.abs(s.calibration.gamma) < .5);
  report.calibration.noisyManual = { lowAmplitudeDeg: 1.5, waitMs: 4000, autoRemainedPending: true, countdownFrozen: true, highAmplitudeDeg: 10, highRejected: true, adopted: s.calibration, mode: s.mode };
  await noise.context.close();
  await completeCase('calibration');
  }

  if (selectedCases.has('pointer')) {
  const pointer = await setup('pointer', 393, 740, false), pp = pointer.page;
  await click(pp, '#btn-challenge'); await ready(pp);
  await endRun(pp); assert.equal(await pp.locator('#run-badge').isVisible(), false); assert.deepEqual(await recordBytes(pp), Object.fromEntries(keys.map(key => [key, null])));
  await click(pp, '#btn-run-modes'); await click(pp, '#btn-challenge'); await ready(pp);
  const pointerBefore = await state(pp), board = await pp.locator('#board').boundingBox();
  await pp.mouse.move(board.x + board.width * .5, board.y + board.height * .88); await pp.mouse.down(); await pp.clock.runFor(300); await pp.mouse.up();
  s = await state(pp); assert.equal(s.mode, 'pointer'); assert.equal(s.awaitingStart, false); assert.ok(s.timeMs > 0 && Math.hypot(s.actor.x - pointerBefore.actor.x, s.actor.y - pointerBefore.actor.y) > .01);
  report.pointer = { nativePointerMovement: true, newZeroResultDoesNotCreateRecords: true };
  for (let n = 1; n <= 2; n++) { await finish(pp); await click(pp, '#btn-next'); if (n === 1) await ready(pp); }
  assert.equal((await state(pp)).stageIndex, 3); assert.equal(await pp.locator('#floor-intro').isVisible(), true);
  for (const p of [{ id: '393x740', width: 393, height: 740 }, { id: '360x740', width: 360, height: 740 }, { id: '390x700', width: 390, height: 700 }]) {
    await pp.setViewportSize({ width: p.width, height: p.height }); await pp.clock.runFor(64); await layout(pp, `${p.id}-floor-intro`, { strip: true });
  }
  await pointer.context.close();
  await completeCase('pointer');
  }
  activePage = null;
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.completedCases.sort(), [...selectedCases].sort());
  await writeFile(resolve(output, focused ? `results-${[...selectedCases].join('-')}.json` : 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (!focused) { await rm(resolve(output, 'failure.json'), { force: true }); await rm(resolve(output, 'failure.png'), { force: true }); }
  console.log(`PASS v0.8.20 browser cases: ${report.completedCases.join(', ')}; script errors=0.`);
} catch (error) {
  await mkdir(output, { recursive: true });
  const live = activePage && !activePage.isClosed() ? await state(activePage).catch(() => null) : null;
  await writeFile(resolve(output, 'failure.json'), `${JSON.stringify({ message: error.message, stack: error.stack, live, report }, null, 2)}\n`);
  if (activePage && !activePage.isClosed()) await activePage.screenshot({ path: resolve(output, 'failure.png') }).catch(() => {});
  throw error;
} finally { if (browser) await browser.close(); if (server) await new Promise(r => server.close(r)); }
