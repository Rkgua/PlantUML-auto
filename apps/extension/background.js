import { DEFAULT_SETTINGS, encodePlantUml, MAX_PNG_BYTES, MAX_SOURCE_LENGTH,
  normalizePlantUmlServer, plantUmlPermission, plantUmlSource } from './diagrams.js';
import { configureSite, watchSiteAccess } from './site-access.js';
import { siteForOrigin } from './sites.js';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const OFFSCREEN_URL = 'offscreen.html';
let creatingOffscreen;

async function ensureOffscreen() {
  if (!creatingOffscreen) {
    creatingOffscreen = (async () => {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
      });
      if (contexts.length) return;
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['IFRAME_SCRIPTING'],
        justification: 'Render PlantUML in an isolated iframe and return PNG images to the conversation.',
      });
    })().finally(() => { creatingOffscreen = undefined; });
  }
  await creatingOffscreen;
}

async function renderPlantUmlOnServer(source, server) {
  if (!await chrome.permissions.contains({ origins: [plantUmlPermission(server)] })) {
    throw new Error('请在扩展设置中重新授权 PlantUML 服务器。');
  }

  const encoded = await encodePlantUml(plantUmlSource(source));
  const url = `${server}/png/${encoded}`;
  if (url.length > 8000) throw new Error('PlantUML 图表过长，请拆成多张图。');

  let response;
  try {
    response = await fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('无法连接 PlantUML 服务器，请检查服务器地址和运行状态。');
  }
  if (!response.ok || !response.body) throw new Error(`PlantUML 服务器返回 HTTP ${response.status}，请检查语法和服务器地址。`);

  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_PNG_BYTES) {
        await reader.cancel();
        throw new Error('PlantUML 图片超过 8 MB，请拆成多张图。');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const png = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    png.set(chunk, offset);
    offset += chunk.length;
  }
  if (!PNG_SIGNATURE.every((byte, index) => png[index] === byte)) {
    throw new Error('PlantUML 服务器未返回有效的 PNG 图片。');
  }
  return { png: png.toBase64 ? png.toBase64() : bytesToBase64(png) };
}

function bytesToBase64(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
  }
  return btoa(chunks.join(''));
}

async function render({ source }, site) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('图表源码为空。');
  if (source.length > MAX_SOURCE_LENGTH) throw new Error('图表源码过长，请拆成多张图。');
  const { enabledSites, plantUmlServer } = await chrome.storage.local.get(DEFAULT_SETTINGS);
  if (site.id !== 'chatgpt' && (!enabledSites.includes(site.id) ||
      !await chrome.permissions.contains({ origins: site.matches }))) {
    throw new Error('请先在扩展中启用这个站点。');
  }
  const server = normalizePlantUmlServer(plantUmlServer);
  if (server) return renderPlantUmlOnServer(source, server);
  await ensureOffscreen();
  return await chrome.runtime.sendMessage({ target: 'offscreen', source });
}

watchSiteAccess();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.target === 'configure-chat-site' && sender.url === chrome.runtime.getURL('settings.html')) {
    configureSite(message.siteId, message.enabled).then(respond, (error) => respond({ error: error.message }));
    return true;
  }
  if (message?.target !== 'render-plantuml' || sender.frameId !== 0) return;
  const site = siteForOrigin(sender.origin);
  if (!site) return;

  render(message, site).then(respond, (error) => respond({ error: error.message }));
  return true;
});
