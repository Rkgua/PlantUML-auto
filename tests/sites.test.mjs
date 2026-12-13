import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { OPTIONAL_SITES } from '../apps/extension/sites.js';

const diagrams = ({ mermaid, plantuml }) => [mermaid('flowchart LR\nA --> B'),
  plantuml('@startuml\n用户 -> 服务: 请求\n@enduml')].join('');
const userSource = '@startuml\nX -> Y\n@enduml';
const plainCode = (value) => `<pre><code>${value.replaceAll('>', '&gt;')}</code></pre>`;
const deepSeekCode = (language) => (value) => `<div class="md-code-block"><div class="md-code-block-banner"><span>${language}</span></div><pre class="language-${language}">${value.replaceAll('>', '&gt;')}</pre></div>`;
const geminiCode = (language) => (value) => `<code-block><div class="code-block-decoration"><span>${language}</span></div>${plainCode(value)}</code-block>`;

const qwenResponses = diagrams({ mermaid: plainCode, plantuml: plainCode });
const qwenUser = `<div class="chat-user-message">${plainCode(userSource)}</div>`;
const cases = [
  {
    id: 'deepseek',
    url: 'https://chat.deepseek.com/',
    reply: `<div class="ds-user-message"><div class="ds-markdown">${plainCode(userSource)}</div></div>
      <div class="ds-assistant-message-main-content ds-markdown">${diagrams({ mermaid: deepSeekCode('mermaid'), plantuml: deepSeekCode('plantuml') })}</div>`,
    composer: '<div class="ds-chat-input"><textarea id="chat-input"></textarea><button aria-label="发送消息">发送</button></div>',
  },
  {
    id: 'qwen',
    url: 'https://www.qianwen.com/chat',
    reply: `<div class="chat-round">${qwenUser}<div class="chat-answers-card-wrap"><div data-chat="message-answer"><div class="tongyi-markdown">${qwenResponses}</div></div></div></div>`,
    composer: '<div contenteditable="true" role="textbox">其他编辑区</div><div class="bg-capsule"><div contenteditable="true" role="textbox" data-placeholder="向千问提问"></div><button aria-label="发送消息">发送</button></div>',
    draft: 'footer .bg-capsule [contenteditable="true"]',
  },
  {
    id: 'qwen',
    url: 'https://chat.qwen.ai/',
    reply: `${qwenUser}<div class="response-message-content phase-answer">${qwenResponses}</div>`,
    composer: '<div class="message-input"><textarea class="message-input-textarea"></textarea><div class="message-input-right-button-send"><button>发送</button></div></div>',
  },
  {
    id: 'gemini',
    url: 'https://gemini.google.com/app',
    reply: `<user-query>${geminiCode('PlantUML')(userSource)}</user-query><model-response><message-content><div class="markdown markdown-main-panel">${diagrams({ mermaid: geminiCode('Mermaid'), plantuml: geminiCode('PlantUML') })}</div></message-content></model-response>`,
    composer: '<input-area><rich-textarea><div class="ql-editor" contenteditable="true" role="textbox"></div></rich-textarea><button class="send-button">发送</button></input-area>',
  },
];

test('enables each optional chat site and renders PlantUML only in replies', { timeout: 75_000 }, async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'plantuml-auto-sites-'));
  let context;
  t.after(async () => {
    await context?.close();
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  const extension = join(temp, 'extension');
  await cp(new URL('../dist/', import.meta.url), extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  // Chrome's native permission prompt sits outside the test page. Seed the host grants
  // and exercise the same registration path the popup uses after consent.
  manifest.host_permissions = OPTIONAL_SITES.flatMap(({ matches }) => matches);
  await writeFile(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(join(temp, 'profile'), {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  for (const { id, url, reply, composer } of cases) {
    await context.route(url, (route) => route.fulfill({
      contentType: 'text/html',
      headers: id === 'deepseek' ? { 'permissions-policy': 'fullscreen=()' } : undefined,
      body: `<!doctype html><meta charset="utf-8"><main>${reply}</main><footer>${composer}</footer>`,
    }));
  }

  const [first] = cases;
  const firstPage = context.pages()[0];
  await firstPage.goto(first.url);
  assert.equal(await firstPage.locator('[data-plantuml-auto-card]').count(), 0);
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  assert.deepEqual(await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts()), []);
  const preferences = await context.newPage();
  await preferences.goto(new URL('/settings.html', worker.url()).href);

  for (const { id, label } of OPTIONAL_SITES) {
    await preferences.getByRole('checkbox', { name: label, exact: true }).check();
    await preferences.getByText(`已启用 ${label}。刷新对应的聊天页后生效。`, { exact: true }).waitFor();
    const registered = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
    assert.ok(registered.some((script) => script.id === `chat-site-${id}-content`));
  }

  for (const [index, fixture] of cases.entries()) {
    const page = index === 0 ? firstPage : await context.newPage();
    await page.goto(fixture.url);
    try {
      await page.getByRole('img', { name: 'PlantUML 图表' }).waitFor({ timeout: 10_000 });
      assert.equal(await page.locator('[data-plantuml-auto-card]').count(), 1);
      assert.ok(await page.getByRole('tab', { name: '图表' }).isVisible());
      assert.ok(await page.getByText('flowchart LR', { exact: false }).isVisible());
      if (index === 0) {
        const fullscreen = page.getByRole('button', { name: '全屏', exact: true });
        await fullscreen.click();
        await page.getByRole('dialog', { name: 'PlantUML 大图预览' }).waitFor({ timeout: 8_000 });
        await page.keyboard.press('Escape');
        await fullscreen.waitFor({ timeout: 8_000 });
      }

      const draft = fixture.draft ?? 'footer textarea, footer [contenteditable="true"]';
      await page.evaluate(({ draft, removePlaceholder }) => {
        const composer = document.querySelector(draft);
        if (removePlaceholder) composer.addEventListener('input', () => composer.removeAttribute('data-placeholder'), { once: true });
        document.querySelector('footer button').addEventListener('click', () => { window.sentText = composer.value ?? composer.innerText; });
      }, { draft, removePlaceholder: Boolean(fixture.draft) });
      await page.locator(draft).fill('画一个流程图');
      await page.getByRole('button', { name: /发送/ }).click();
      await page.waitForFunction(() => window.sentText, undefined, { timeout: 5_000 });
      assert.match(await page.evaluate(() => window.sentText), /^画一个流程图[\s\S]*【图表格式】.*PlantUML/);
    } catch (error) {
      t.diagnostic(`${fixture.url} ${(await page.getByRole('status').allTextContents()).join('\n')}`);
      throw error;
    } finally {
      if (index !== 0) await page.close();
    }
  }

  await preferences.getByRole('checkbox', { name: 'DeepSeek' }).uncheck();
  await firstPage.locator('[data-plantuml-auto-card]').first().waitFor({ state: 'detached', timeout: 8_000 });
  const registrations = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  assert.ok(registrations.every((script) => !script.id.startsWith('chat-site-deepseek-')));
  await firstPage.reload();
  assert.equal(await firstPage.locator('[data-plantuml-auto-card]').count(), 0);
});
