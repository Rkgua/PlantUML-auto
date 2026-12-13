import { MAX_SOURCE_LENGTH } from './diagrams.js';
import { readEditorDocument } from './editor-document.js';
import { CHAT_LAYOUTS } from './chat-layouts.js';
import { siteForOrigin } from './sites.js';

export const site = siteForOrigin(location.origin);
const layout = CHAT_LAYOUTS[site.id];
export const ASSISTANT = layout.assistant;
export const CODE_BLOCK = ['pre', '[data-markdown-copy="code-block"]', '.cm-editor', '.cm-content',
  'code:is(.language-plantuml, .language-puml, .language-uml)', '[data-language="plantuml"]',
  '[data-language="puml"]', '[data-language="uml"]', layout.blocks].filter(Boolean).join(', ');
const EDITOR = '.cm-content, [data-language][role="textbox"], [role="textbox"][aria-label="Edit code"]';
const CODE_HEADER = ['[data-markdown-copy="exclude"]', 'header', '[role="toolbar"]', layout.header].filter(Boolean).join(', ');
const DIAGRAM_LABEL = /^(plantuml|puml|uml)$/i;

function visible(element) {
  return element && element.getClientRects().length > 0 && !element.closest('[hidden], [aria-hidden="true"]');
}

export function isGenerating() {
  return [...document.querySelectorAll(layout.stop)].some(visible);
}

export function isAssistantCode(block) {
  return !block.closest(layout.ignored) && Boolean(block.closest(ASSISTANT));
}

function readLineNodes(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof Element) || node.matches(`${CODE_HEADER}, button, svg, [aria-hidden="true"], .line-numbers-rows`)) return '';
  if (node.tagName === 'BR') return '\n';
  const text = [...node.childNodes].map(readLineNodes).join('');
  return node.matches('div, p') && !text.endsWith('\n') ? `${text}\n` : text;
}

export function readCode(block) {
  const editor = block.matches(EDITOR) ? block : block.querySelector(EDITOR);
  const pre = block.matches('pre') ? block : block.querySelector('pre');
  const code = block.matches('code') ? block : (pre ?? block).querySelector('code');
  const lines = editor && [...editor.querySelectorAll('.cm-line')];
  const source = lines?.length ? lines.map((line) => line.textContent).join('\n') :
    code ? code.textContent : readLineNodes(editor ?? pre ?? block);
  const declared = [editor, code, pre, block].filter(Boolean).map((node) =>
    node.dataset.language || node.getAttribute('class')?.match(/\blang(?:uage)?-([\w+-]+)/i)?.[1]).find(Boolean);
  const header = block.querySelector(CODE_HEADER);
  const labelNodes = header ? [header, ...header.querySelectorAll('span, div')] :
    (code || editor) && !declared ? [...block.querySelectorAll('span, div')].filter((node) =>
      !node.childElementCount && !node.closest(`code, button, ${EDITOR}`)) : [];
  const visibleLabel = labelNodes.find((node) => DIAGRAM_LABEL.test(node.textContent.trim()));
  const label = visibleLabel?.textContent || declared || '';
  const hasGap = Boolean(editor?.querySelector('.cm-gap, .cm-gapElement'));
  const fullSource = editor && (hasGap || DIAGRAM_LABEL.test(label.trim()) || /^@start[a-z]+\b/i.test(source.trimStart())) ?
    readEditorDocument(editor) : undefined;
  const text = fullSource?.length > MAX_SOURCE_LENGTH ? fullSource : (fullSource ?? source).trim();
  return { label, source: text, incomplete: hasGap && fullSource === undefined };
}

export function hasFollowingContent(block, reply) {
  const boundary = block.closest(layout.markdown) || reply;
  for (let node = block; node && node !== boundary; node = node.parentElement) {
    for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      if (!sibling.matches(`${CODE_HEADER}, [data-message-content-controls], [data-plantuml-auto-card], button, [aria-hidden="true"]`) &&
          sibling.textContent.trim()) return true;
    }
  }
  return false;
}

function composerText(composer) {
  return (composer.value ?? composer.textContent).trimEnd();
}

function insertInstruction(composer, instruction) {
  if (composer instanceof HTMLTextAreaElement) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setValue.call(composer, `${composerText(composer)}\n\n${instruction}`);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (composer.isContentEditable) {
    composer.focus();
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(composer);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand('insertText', false, `\n\n${instruction}`);
  }
  return composerText(composer).endsWith(instruction);
}

function inputArea(node) {
  return node.closest(layout.inputArea) || (site.id === 'chatgpt' ? null : document);
}

function soleVisible(root, selector) {
  const matches = root && [...root.querySelectorAll(selector)].filter(visible);
  return matches?.length === 1 ? matches[0] : undefined;
}

function sendButton(area) {
  const button = soleVisible(area, layout.send);
  return button && !button.disabled && button.getAttribute('aria-disabled') !== 'true' &&
    !button.matches(layout.stop) ? button : undefined;
}

export function watchComposer(getInstruction, signal) {
  function prepareSend(event, composer, button) {
    if (!event.isTrusted || !composer || !button || event.defaultPrevented) return;
    const instruction = getInstruction();
    if (!instruction) return;
    const text = composerText(composer);
    if (!text.trim() || text.includes('【图表格式】')) return;
    if (!insertInstruction(composer, instruction)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    const draft = composerText(composer);
    // Let the editor apply the input event before its Send handler reads the draft.
    setTimeout(() => {
      if (!signal.aborted && composer.isConnected && composerText(composer) === draft) sendButton(inputArea(composer))?.click();
    }, 0);
  }

  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest(layout.send) : null;
    const area = button && inputArea(button);
    const composer = soleVisible(area, layout.composer);
    if (composer && sendButton(inputArea(composer)) === button) prepareSend(event, composer, button);
  }, { capture: true, signal });

  if (site.id !== 'chatgpt') return;
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.shiftKey ||
        event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    const composer = event.target instanceof Element ? event.target.closest(layout.composer) : null;
    const form = composer && inputArea(composer);
    if (!form || composer.getAttribute('aria-expanded') === 'true' ||
        [...form.querySelectorAll('[role="listbox"], [role="menu"]')].some(visible)) return;
    prepareSend(event, composer, sendButton(form));
  }, { capture: true, signal });
}
