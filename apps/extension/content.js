import { ASSISTANT, CODE_BLOCK, hasFollowingContent, isAssistantCode, isGenerating, readCode, site, watchComposer } from './chat-page.js';
import { createCard } from '../../packages/viewer/card.js';
import { DEFAULT_SETTINGS, identifyPlantUml, MAX_SOURCE_LENGTH, PLANTUML_INSTRUCTION } from './diagrams.js';

let settings = { ...DEFAULT_SETTINGS, autoPrompt: false };
const cards = new Map();
const listeners = new AbortController();
const observer = new MutationObserver(scheduleScan);
let scanTimer;

function forget(block) {
  cards.get(block)?.card.remove();
  cards.delete(block);
}

function disconnect() {
  observer.disconnect();
  listeners.abort();
  clearTimeout(scanTimer);
  for (const block of cards.keys()) forget(block);
}

function isConnected() {
  if (listeners.signal.aborted) return false;
  if (chrome.runtime?.id) return true;
  disconnect();
  return false;
}

function enabledOnPage() {
  return site.id === 'chatgpt' || settings.enabledSites.includes(site.id);
}

function scheduleScan() {
  if (!isConnected() || !enabledOnPage() || scanTimer !== undefined) return;
  scanTimer = setTimeout(() => {
    scanTimer = undefined;
    if (isConnected() && enabledOnPage()) scan();
  }, 120);
}

async function render(block, diagram) {
  const card = createCard(block, diagram.source, () => {
    forget(block);
    scheduleScan();
  });
  const entry = { card, ...diagram, state: 'rendering' };
  cards.set(block, entry);

  try {
    if (diagram.incomplete) throw new Error('暂时读不到完整的代码块，请刷新页面后重试。');
    if (diagram.source.length > MAX_SOURCE_LENGTH) throw new Error('图表源码过长，请拆成多张图。');
    if (!diagram.ready) throw new Error('PlantUML 源码缺少匹配的结束标记。');
    const result = await chrome.runtime.sendMessage({ target: 'render-plantuml', source: diagram.source });
    if (!isConnected()) return;
    if (!result?.png) throw new Error(result?.error || '渲染器没有返回图片，请重试。');
    await card.show(result.png);
    entry.state = 'rendered';
  } catch (error) {
    if (!isConnected()) return;
    if (error.message.includes('Extension context invalidated')) {
      disconnect();
      return;
    }
    card.fail(error.message);
    entry.state = 'failed';
  }
}

function detect(block) {
  const code = readCode(block);
  if (!code.source && !code.incomplete) return null;
  const diagram = identifyPlantUml(code.label, code.source);
  return diagram && { ...diagram, incomplete: code.incomplete };
}

function scan() {
  const newestReply = [...document.querySelectorAll(ASSISTANT)].findLast((node) =>
    !node.parentElement?.closest(ASSISTANT) && !node.closest('[hidden], [aria-hidden="true"]'));
  const generating = isGenerating();
  const seen = new Set();

  for (const block of document.querySelectorAll(`:is(${ASSISTANT}) :is(${CODE_BLOCK})`)) {
    if (block.parentElement?.closest(CODE_BLOCK) || !isAssistantCode(block)) continue;
    const diagram = detect(block);
    if (!diagram) continue;
    seen.add(block);

    const previous = cards.get(block);
    if (previous?.card.host.isConnected && previous.source === diagram.source &&
        previous.incomplete === diagram.incomplete) continue;
    if (previous) forget(block);

    // A matching PlantUML closing line marks completion even while ChatGPT is still writing.
    const streamingReply = generating && newestReply?.contains(block);
    if (streamingReply && (!diagram.ready || (!diagram.closed && !hasFollowingContent(block, newestReply)))) continue;
    void render(block, diagram);
  }

  for (const block of cards.keys()) {
    if (!seen.has(block)) forget(block);
  }
}

function diagnosePage() {
  const report = {
    site: site.label,
    enabled: enabledOnPage(),
    version: chrome.runtime.getManifest().version,
    codeBlocks: 0,
    assistantBlocks: 0,
    plantUml: 0,
    outsideAssistant: 0,
    incomplete: 0,
    rendered: 0,
    failed: 0,
    generating: isGenerating(),
  };
  if (!report.enabled) return report;
  for (const block of document.querySelectorAll(CODE_BLOCK)) {
    if (block.parentElement?.closest(CODE_BLOCK)) continue;
    report.codeBlocks++;
    const inReply = isAssistantCode(block);
    if (inReply) report.assistantBlocks++;
    const diagram = detect(block);
    if (!diagram) continue;
    if (!inReply) {
      report.outsideAssistant++;
      continue;
    }
    report.plantUml++;
    if (diagram.incomplete || !diagram.ready) report.incomplete++;
    const state = cards.get(block)?.state;
    if (state === 'rendered' || state === 'failed') report[state]++;
  }
  return report;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target === 'diagnose-chat-site' && sender.id === chrome.runtime.id &&
      sender.url === chrome.runtime.getURL('settings.html')) respond(diagnosePage());
});

watchComposer(() => isConnected() && enabledOnPage() && settings.autoPrompt ? PLANTUML_INSTRUCTION : '', listeners.signal);

chrome.storage.local.get(DEFAULT_SETTINGS).then((saved) => {
  if (isConnected()) {
    settings = saved;
    scheduleScan();
  }
}).catch(() => isConnected());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !isConnected()) return;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (changes[key]) settings[key] = changes[key].newValue ?? DEFAULT_SETTINGS[key];
  }
  if (changes.enabledSites) {
    if (!enabledOnPage()) {
      disconnect();
      return;
    }
    scheduleScan();
  }
  if (changes.plantUmlServer) {
    for (const block of cards.keys()) forget(block);
    scheduleScan();
  }
});

observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['data-message-author-role', 'data-message-role', 'data-role', 'data-turn', 'data-chatgpt-search-unit-key', 'data-conversation-role',
    'data-markdown-text-style', 'data-markdown-copy', 'data-language', 'data-chat', 'data-test-id', 'data-testid', 'aria-label', 'aria-hidden', 'hidden',
    ...(site.id === 'chatgpt' ? [] : ['class'])],
});
scheduleScan();
