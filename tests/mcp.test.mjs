import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { chromium } from 'playwright';
import { http } from '../apps/mcp-server/http.js';
import { closeRenderer } from '../apps/mcp-server/render.js';

const source = '@startuml\nleft to right direction\nactor 学生\n学生 -- (查询成绩)\n@enduml';
const call = (client, text) => client.callTool({ name: 'render_plantuml', arguments: { source: text } });

async function connect(transport) {
  const client = new Client({ name: 'plantuml-test', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

function checkPng(result) {
  assert.ok(!result.isError, result.content[0].text);
  assert.equal(result.content[0].type, 'image');
  assert.equal(result.content[0].mimeType, 'image/png');
  const png = Buffer.from(result.content[0].data, 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(png.readUInt32BE(16) > 20 && png.readUInt32BE(20) > 20);
}

test('stdio client discovers the tool and receives a standalone image', { timeout: 45_000 }, async t => {
  const executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const client = await connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../apps/mcp-server/stdio.js', import.meta.url))],
    env: executable ? { PLAYWRIGHT_CHROMIUM_EXECUTABLE: executable } : {},
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ['render_plantuml']);
  assert.equal(tools[0].annotations.readOnlyHint, true);
  checkPng(await call(client, '@startuml\n用户 -> API : 请求\n@enduml'));
});

test('HTTP MCP server rejects invalid requests and supplies a working MCP Apps widget', { timeout: 65_000 }, async t => {
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const origin = 'http://127.0.0.1:' + http.address().port;
  const url = new URL('/mcp', origin);
  let client, browser;
  t.after(async () => {
    await client?.close();
    await browser?.close();
    await closeRenderer();
    http.close();
  });
  assert.equal((await fetch(url, { headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ huge: 'x'.repeat(170_000) }) })).status, 413);
  client = await connect(new StreamableHTTPClientTransport(url));
  const { tools } = await client.listTools();
  const uri = tools[0]._meta.ui.resourceUri;
  assert.equal((await client.listResources()).resources[0].uri, uri);
  const { contents: [widget] } = await client.readResource({ uri });
  assert.equal(widget.mimeType, RESOURCE_MIME_TYPE);
  assert.deepEqual(widget._meta.ui.permissions.clipboardWrite, {});
  for (const bad of ['', 'x'.repeat(24_001), 'flowchart LR\nA --> B', '@startuml\nA -> B',
    source + '\n' + source, '@startuml\n!include test.puml\n@enduml']) {
    assert.equal((await call(client, bad)).isError, true);
  }
  const invalid = await call(client, '@startuml\nnot valid syntax !?<>\n@enduml');
  assert.equal(invalid.isError, true);
  assert.match(invalid.content[0].text, /语法错误/);
  const result = await call(client, source);
  checkPng(result);
  assert.equal(result._meta.source, source);

  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, chromiumSandbox: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => t.diagnostic(error.message));
  await page.goto(origin);
  await page.getByRole('img', { name: 'PlantUML 图表' }).waitFor();
  await page.selectOption('select', { label: '时序图' });
  await page.getByRole('tab', { name: '代码' }).click();
  assert.match(await page.locator('code').textContent(), /支付服务/);

  // Emulate only the host side. The frame runs the exact resource and displays the MCP result.
  await page.route(origin + '/host', route => route.fulfill({
    contentType: 'text/html', body: '<iframe title="widget" width="820" height="640"></iframe>',
  }));
  await page.goto(origin + '/host');
  await page.evaluate(({ html, result }) => {
    const frame = document.querySelector('iframe');
    window.addEventListener('message', event => {
      if (event.source !== frame.contentWindow) return;
      const { id, method, params } = event.data;
      const send = data => event.source.postMessage({ jsonrpc: '2.0', ...data }, '*');
      if (method === 'ui/initialize') {
        send({ id, result: {
          protocolVersion: params.protocolVersion,
          hostInfo: { name: 'Test host', version: '1' },
          hostCapabilities: { downloadFile: {} },
          hostContext: { theme: 'light', displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] },
        } });
      } else if (method === 'ui/notifications/initialized') {
        send({ method: 'ui/notifications/tool-input', params: { arguments: { source: result._meta.source } } });
        send({ method: 'ui/notifications/tool-result', params: result });
      } else if (method === 'ui/request-display-mode') {
        send({ id, result: { mode: params.mode } });
      } else if (method === 'ui/download-file') {
        window.downloaded = params.contents[0].resource.blob === result.content[0].data;
        send({ id, result: {} });
      }
    });
    frame.srcdoc = html;
  }, { html: widget.text, result });
  const frame = page.frameLocator('iframe');
  try {
    await frame.getByRole('img', { name: 'PlantUML 图表' }).waitFor();
  } catch (error) {
    t.diagnostic(await frame.locator('body').innerText());
    throw error;
  }
  await frame.getByRole('button', { name: '下载 PNG' }).click();
  await page.waitForFunction(() => window.downloaded);
  await frame.getByRole('button', { name: '全屏', exact: true }).click();
  await frame.getByRole('button', { name: '退出全屏' }).click();
  await frame.getByRole('button', { name: '放大图表' }).click();
  await frame.getByText('125%').waitFor();
  await frame.getByRole('tab', { name: '代码' }).click();
  assert.equal(await frame.locator('code').textContent(), source);
  await page.evaluate(() => {
    document.querySelector('iframe').contentWindow.postMessage({
      jsonrpc: '2.0', method: 'ui/notifications/tool-result',
      params: { isError: true, content: [{ type: 'text', text: '图表错误' }] },
    }, '*');
  });
  await frame.getByText('图表错误').waitFor();
  assert.equal(await frame.locator('canvas').count(), 0);
});
