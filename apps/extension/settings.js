import { DEFAULT_SETTINGS, normalizePlantUmlServer, plantUmlPermission } from './diagrams.js';
import { OPTIONAL_SITES } from './sites.js';

const form = document.querySelector('form');
const autoPrompt = document.querySelector('#auto-prompt');
const plantUmlServer = document.querySelector('#plantuml-server');
const status = document.querySelector('#status');
const save = form.querySelector('button');
let savedServer = '';
let enabledSites = [];
const siteOptions = document.querySelector('#site-options');
const siteStatus = document.querySelector('#site-status');
const siteSection = siteOptions.closest('fieldset');
const siteCheckboxes = new Map();

function showEnabledSites(sites) {
  enabledSites = sites;
  for (const [id, checkbox] of siteCheckboxes) checkbox.checked = sites.includes(id);
}

for (const site of OPTIONAL_SITES) {
  const label = document.createElement('label');
  label.className = 'toggle';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  label.append(checkbox, site.label);
  siteOptions.append(label);
  siteCheckboxes.set(site.id, checkbox);
  checkbox.addEventListener('change', async () => {
    const enable = checkbox.checked;
    siteSection.disabled = true;
    try {
      if (enable && !await chrome.permissions.request({ origins: site.matches })) {
        throw new Error(`未授予 ${site.label} 的访问权限。`);
      }
      const result = await chrome.runtime.sendMessage({ target: 'configure-chat-site', siteId: site.id, enabled: enable });
      if (result.error) throw new Error(result.error);
      showEnabledSites(result.enabledSites);
      siteStatus.textContent = enable && result.enabledSites.includes(site.id) ?
        `已启用 ${site.label}。刷新对应的聊天页后生效。` : `已停用 ${site.label}。`;
    } catch (error) {
      showEnabledSites(enabledSites);
      siteStatus.textContent = error.message;
    } finally {
      siteSection.disabled = false;
    }
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabledSites) showEnabledSites(changes.enabledSites.newValue ?? []);
});

const checkTab = document.querySelector('#check-tab');
const tabStatus = document.querySelector('#tab-status');
const reloadTab = document.querySelector('#reload-tab');
let disconnectedTabId;
checkTab.addEventListener('click', async () => {
  checkTab.disabled = true;
  reloadTab.hidden = true;
  disconnectedTabId = undefined;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    disconnectedTabId = tab?.id;
    const report = await chrome.tabs.sendMessage(disconnectedTabId, { target: 'diagnose-chat-site' });
    if (!report.enabled) throw new Error('site disabled');
    tabStatus.textContent = [
      `已连接 ${report.site} · ${report.version} · ${report.generating ? '回复生成中' : '回复已停止生成'}`,
      `代码块 ${report.codeBlocks}，回复中 ${report.assistantBlocks}`,
      `PlantUML ${report.plantUml}，已出图 ${report.rendered}，渲染失败 ${report.failed}`,
      `源码不完整 ${report.incomplete}，回复范围外的 PlantUML ${report.outsideAssistant}`,
    ].join('\n');
  } catch {
    tabStatus.textContent = '当前标签页未连接。在「站点访问」启用对应网站，并刷新聊天页。';
    reloadTab.hidden = disconnectedTabId === undefined;
  } finally {
    checkTab.disabled = false;
  }
});

reloadTab.addEventListener('click', async () => {
  if (disconnectedTabId === undefined) return;
  reloadTab.disabled = true;
  try {
    await chrome.tabs.reload(disconnectedTabId, { bypassCache: true });
    reloadTab.hidden = true;
    tabStatus.textContent = '标签页正在重新加载。';
  } catch {
    tabStatus.textContent = '无法重新加载标签页，请回到聊天页按 Ctrl+Shift+R。';
  } finally {
    reloadTab.disabled = false;
  }
});

save.disabled = true;
chrome.storage.local.get(DEFAULT_SETTINGS).then((settings) => {
  autoPrompt.checked = settings.autoPrompt;
  plantUmlServer.value = savedServer = settings.plantUmlServer;
  showEnabledSites(settings.enabledSites);
  siteSection.disabled = false;
  save.disabled = false;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  save.disabled = true;
  status.textContent = '';

  try {
    const server = normalizePlantUmlServer(plantUmlServer.value);
    const origin = server && plantUmlPermission(server);
    if (origin && !await chrome.permissions.request({ origins: [origin] })) {
      throw new Error('未获得服务器访问权限，当前设置未保存。');
    }
    await chrome.storage.local.set({
      autoPrompt: autoPrompt.checked,
      plantUmlServer: server,
    });
    const previousOrigin = savedServer && plantUmlPermission(savedServer);
    plantUmlServer.value = savedServer = server;
    const usedBySite = OPTIONAL_SITES.some((site) => enabledSites.includes(site.id) && site.matches.includes(previousOrigin));
    if (previousOrigin && previousOrigin !== origin && !usedBySite) await chrome.permissions.remove({ origins: [previousOrigin] });
    status.textContent = '设置已保存。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    save.disabled = false;
  }
});
