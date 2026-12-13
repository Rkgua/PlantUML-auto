import { DEFAULT_SETTINGS, normalizePlantUmlServer, plantUmlPermission } from './diagrams.js';
import { OPTIONAL_SITES } from './sites.js';

const SCRIPT_PREFIX = 'chat-site-';
let updates = Promise.resolve();

function serialize(task) {
  const result = updates.then(task);
  updates = result.catch(() => {});
  return result;
}

async function reconcile(enabledSites) {
  const allowed = await Promise.all(OPTIONAL_SITES.map(async (site) =>
    enabledSites.includes(site.id) && await chrome.permissions.contains({ origins: site.matches })));
  const active = OPTIONAL_SITES.filter((_, index) => allowed[index]);
  const desired = active.flatMap(({ id, matches }) => [
    { id: `${SCRIPT_PREFIX}${id}-editor`, matches, js: ['editor-page.js'], runAt: 'document_start', world: 'MAIN' },
    { id: `${SCRIPT_PREFIX}${id}-content`, matches, js: ['content.js'], css: ['content.css'], runAt: 'document_idle' },
  ]);
  const current = await chrome.scripting.getRegisteredContentScripts();
  const obsolete = current.filter(({ id }) => id.startsWith(SCRIPT_PREFIX) && !desired.some((script) => script.id === id));
  if (obsolete.length) await chrome.scripting.unregisterContentScripts({ ids: obsolete.map(({ id }) => id) });
  const missing = desired.filter(({ id }) => !current.some((script) => script.id === id));
  if (missing.length) await chrome.scripting.registerContentScripts(missing);
  return active.map(({ id }) => id);
}

function reconcileSaved() {
  return serialize(async () => {
    const { enabledSites } = await chrome.storage.local.get(DEFAULT_SETTINGS);
    const active = await reconcile(enabledSites);
    if (active.length !== enabledSites.length) await chrome.storage.local.set({ enabledSites: active });
  });
}

export function watchSiteAccess() {
  const sync = () => { void reconcileSaved().catch((error) => console.error(error)); };
  chrome.runtime.onInstalled.addListener(sync);
  chrome.runtime.onStartup.addListener(sync);
  chrome.permissions.onRemoved.addListener(sync);
}

export function configureSite(siteId, enable) {
  return serialize(async () => {
    const site = OPTIONAL_SITES.find(({ id }) => id === siteId);
    if (!site || typeof enable !== 'boolean') throw new Error('无法识别此站点。');
    if (enable && !await chrome.permissions.contains({ origins: site.matches })) {
      throw new Error('请先授予此站点的访问权限。');
    }
    const { enabledSites, plantUmlServer } = await chrome.storage.local.get(DEFAULT_SETTINGS);
    const requested = enabledSites.filter((id) => id !== siteId);
    if (enable) requested.push(siteId);
    const active = await reconcile(requested);
    await chrome.storage.local.set({ enabledSites: active });
    if (!enable) {
      const server = normalizePlantUmlServer(plantUmlServer);
      const retained = server && plantUmlPermission(server);
      const origins = site.matches.filter((match) => match !== retained);
      if (origins.length) await chrome.permissions.remove({ origins });
    }
    return { enabledSites: active };
  });
}
