import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const fixture = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body>
  <article data-turn="user" data-message-author-role="user"><pre><code class="language-plantuml">@startuml\nA -&gt; B\n@enduml</code></pre></article>
  <article data-turn="assistant"><div data-message-author-role="assistant"><div class="markdown">
    <pre id="plantuml-source"><code class="language-plantuml">@startuml\nAlice -&gt; Bob: 下单</code></pre>
    <pre id="native-mermaid"><code class="language-mermaid">flowchart LR\nA --&gt; B</code></pre>
  </div></div></article>
  <form><div id="prompt-textarea" role="textbox" contenteditable="true"></div><button type="button" data-testid="send-button">发送</button><button type="button" data-testid="stop-button">停止</button></form>
  </body></html>`;

const useCaseDiagram = `@startuml
left to right direction
actor "学生" as Student
actor "管理员" as Admin
rectangle "学生管理系统" {
  usecase "登录系统" as UC1
  usecase "查询成绩" as UC2
}
Student -- UC1
Student -- UC2
Admin -- UC1
${Array.from({ length: 180 }, (_, index) => `' Line ${index + 1} outside the editor viewport`).join('\n')}
@enduml`;

function inspectCanvas(canvas) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return { width, height, visible: pixels.some((sample, index) => index % 4 !== 3 && sample < 225) };
}

test('Chromium streams PlantUML and supports tabs, zoom, fullscreen and PNG actions', { timeout: 65_000 }, async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'plantuml-auto-'));
  let context;
  let server;
  t.after(async () => {
    await context?.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  const extension = join(temp, 'extension');
  await cp(new URL('../dist/', import.meta.url), extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  // Preauthorize the loopback host so the automated settings click needs no native permission dialog.
  manifest.host_permissions = ['http://127.0.0.1/*'];
  await writeFile(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(join(temp, 'profile'), {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('codemirror.fixture.js', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
  });
  await context.route('https://chatgpt.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; require-trusted-types-for 'script'; trusted-types 'none'" },
    body: fixture,
  }));

  const page = context.pages()[0];
  await page.goto('https://chatgpt.com/');
  await page.evaluate(outputFiles[0].text);
  await page.waitForTimeout(350);
  assert.equal(await page.locator('[data-plantuml-auto-card]').count(), 0);
  await page.evaluate(() => {
    document.querySelector('#plantuml-source code').textContent += '\n@enduml';
  });

  const card = page.locator('[data-plantuml-auto-card]');
  const diagram = card.getByRole('img', { name: 'PlantUML 图表' });
  try {
    await diagram.waitFor({ timeout: 15_000 });
  } catch (error) {
    t.diagnostic((await page.locator('[data-plantuml-auto-card]').getByRole('status').allTextContents()).join('\n'));
    throw error;
  }
  assert.equal(await page.getByText('停止', { exact: true }).isVisible(), true);
  assert.equal(await page.locator('#plantuml-source').isVisible(), false);
  assert.equal(await page.locator('#native-mermaid').isVisible(), true);
  assert.equal(await card.count(), 1);
  const chartTab = card.getByRole('tab', { name: '图表' });
  const codeTab = card.getByRole('tab', { name: '代码' });
  const width = await diagram.evaluate((canvas) => canvas.getBoundingClientRect().width);
  await card.getByRole('button', { name: '放大图表' }).click();
  assert.ok(await diagram.evaluate((canvas) => canvas.getBoundingClientRect().width) > width);
  await card.getByRole('button', { name: '适应窗口' }).click();
  assert.equal(await diagram.evaluate((canvas) => canvas.getBoundingClientRect().width), width);
  await card.getByRole('button', { name: '全屏', exact: true }).click();
  await card.getByRole('button', { name: '退出全屏' }).waitFor({ timeout: 8_000 });
  assert.ok(await card.evaluate((host) => Boolean(host.shadowRoot.fullscreenElement || host.shadowRoot.querySelector('dialog').open)));
  await card.getByRole('button', { name: '退出全屏' }).click();
  await card.getByRole('button', { name: '全屏', exact: true }).waitFor();
  await chartTab.press('ArrowRight');
  assert.equal(await codeTab.getAttribute('aria-selected'), 'true');
  const source = '@startuml\nAlice -> Bob: 下单\n@enduml';
  assert.equal(await card.getByRole('tabpanel', { name: '代码' }).locator('code').textContent(), source);
  await card.getByRole('button', { name: '复制代码' }).click();
  await card.getByText('源代码已复制到剪贴板。').waitFor();
  const copiedSource = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copiedSource.replaceAll('\r\n', '\n'), source);
  await chartTab.click();
  const downloadPromise = page.waitForEvent('download');
  await card.getByRole('button', { name: '下载 PNG' }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'plantuml-diagram.png');
  const downloadBytes = await readFile(await download.path());
  assert.deepEqual([...downloadBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  await card.getByRole('button', { name: '复制图片到剪贴板' }).click();
  await card.getByText('PNG 已复制到剪贴板。').waitFor();
  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const blob = await item.getType('image/png');
    return Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 8));
  });
  assert.deepEqual(clipboard, [137, 80, 78, 71, 13, 10, 26, 10]);
  const png = await diagram.evaluate((canvas) => canvas.toDataURL('image/png').split(',')[1]);
  const samplePixels = await diagram.evaluate(inspectCanvas);
  assert.ok(samplePixels.visible, JSON.stringify(samplePixels));
  await page.locator('#plantuml-source').evaluate((node) => node.remove());
  await card.waitFor({ state: 'detached' });
  const requests = [];
  server = createServer((request, response) => {
    requests.push(request.url);
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(Buffer.from(png, 'base64'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  await page.evaluate((source) => {
    const turn = document.createElement('div');
    turn.dataset.turn = 'assistant';
    const markdown = document.createElement('div');
    markdown.className = 'markdown';
    const block = document.createElement('div');
    const header = document.createElement('div');
    header.dataset.markdownCopy = 'exclude';
    header.textContent = 'plantuml';
    block.append(header);
    markdown.append(block);
    turn.append(markdown);
    document.querySelector('form').before(turn);
    window.mountCodeEditor(block, source);
    block.querySelector('.cm-editor').id = 'virtual-plantuml-source';
    block.querySelector('.cm-content').dataset.language = 'none';
  }, useCaseDiagram);
  const sourceEditor = page.locator('.cm-content');
  await sourceEditor.locator('.cm-gap, .cm-gapElement').waitFor({ state: 'attached', timeout: 8_000 });
  assert.equal((await sourceEditor.textContent()).includes('@enduml'), false);
  assert.equal(requests.length, 0);
  const plantUmlCard = page.locator('[data-plantuml-auto-card="plantuml"]');
  const plantUmlDiagram = plantUmlCard.getByRole('img', { name: 'PlantUML 图表' });
  try {
    await plantUmlDiagram.waitFor({ timeout: 15_000 });
  } catch (error) {
    t.diagnostic((await plantUmlCard.getByRole('status').allTextContents()).join('\n'));
    throw error;
  }
  const plantUmlPixels = await plantUmlDiagram.evaluate(inspectCanvas);
  assert.ok(plantUmlPixels.visible && plantUmlPixels.width > 100 && plantUmlPixels.height > 100,
    JSON.stringify(plantUmlPixels));
  assert.equal(await page.getByText('停止', { exact: true }).isVisible(), true);
  await page.getByText('停止', { exact: true }).evaluate((button) => button.remove());
  await plantUmlCard.getByRole('button', { name: '复制图片到剪贴板' }).click();
  await plantUmlCard.getByText('PNG 已复制到剪贴板。').waitFor();
  assert.equal(requests.length, 0);

  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const preferences = await context.newPage();
  await preferences.goto(new URL('/settings.html', worker.url()).href);
  const deniedSite = await preferences.evaluate(() => chrome.runtime.sendMessage({
    target: 'configure-chat-site', siteId: 'gemini', enabled: true,
  }));
  assert.equal(deniedSite.error, '请先授予此站点的访问权限。');
  const checkPage = preferences.getByRole('button', { name: '检查当前聊天页' });
  await checkPage.click();
  await preferences.getByText('当前标签页未连接。', { exact: false }).waitFor();
  await page.bringToFront();
  await checkPage.evaluate((button) => button.click());
  await preferences.getByText('PlantUML 1，已出图 1，渲染失败 0', { exact: false }).waitFor();
  await preferences.bringToFront();
  await preferences.getByLabel('PlantUML Server（可选）').fill(`http://127.0.0.1:${server.address().port}/plantuml`);
  const remoteRequest = once(server, 'request');
  await preferences.getByRole('button', { name: '保存设置' }).click();
  await preferences.getByText('设置已保存。').waitFor();
  await remoteRequest;
  await page.bringToFront();
  await plantUmlDiagram.waitFor();
  assert.equal(requests.length, 1);
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const [request] = requests;
  assert.match(request, /^\/plantuml\/png\//);
  const encoded = request.split('/').at(-1);
  assert.equal(inflateRawSync(Buffer.from([...encoded].map((char) => base64[alphabet.indexOf(char)]).join(''), 'base64')).toString(),
    useCaseDiagram);

  await page.evaluate(() => {
    const form = document.querySelector('form');
    window.sent = [];
    form.querySelector('[data-testid="send-button"]').addEventListener('click', () => {
      const composer = form.querySelector('#prompt-textarea');
      window.sent.push(composer.innerText);
      composer.textContent = '';
    });
  });
  const composer = page.locator('#prompt-textarea');
  await composer.fill('请画下单流程图');
  await composer.press('Enter');
  await page.waitForFunction(() => window.sent.length === 1);
  const [first] = await page.evaluate(() => window.sent);
  assert.match(first, /^请画下单流程图/);
  assert.match(first, /【图表格式】.*PlantUML/);
  await preferences.getByLabel('发送时附加 PlantUML 格式提示').uncheck();
  await preferences.getByRole('button', { name: '保存设置' }).click();
  await preferences.getByText('设置已保存。').waitFor();
  await page.bringToFront();
  await composer.fill('原文发送');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  assert.equal(await page.evaluate(() => window.sent[1]), '原文发送');

  const disconnected = await context.newPage();
  await disconnected.goto('about:blank?extension-reload-test');
  await disconnected.bringToFront();
  await checkPage.evaluate((button) => button.click());
  const reloadTab = preferences.getByRole('button', { name: '重新加载此标签页' });
  await reloadTab.waitFor({ timeout: 8_000 });
  const reloaded = disconnected.waitForEvent('load', { timeout: 8_000 });
  await reloadTab.evaluate((button) => button.click());
  await reloaded;
  await disconnected.close();

  // The old content script restores the source when its extension is reloaded.
  await Promise.all([
    once(worker, 'close'),
    preferences.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 100); }),
  ]);
  await page.evaluate(() => document.body.append(document.createElement('p')));
  await page.locator('[data-plantuml-auto-card]').first().waitFor({ state: 'detached', timeout: 8_000 });
  assert.equal(await page.locator('#virtual-plantuml-source').isVisible(), true);

});
