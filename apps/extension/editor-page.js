import { MAX_SOURCE_LENGTH } from './diagrams.js';
import { DOCUMENT_REQUEST, DOCUMENT_RESPONSE } from './editor-document.js';

// The editor view is attached to the DOM node in the page's JavaScript world.
document.addEventListener(DOCUMENT_REQUEST, (event) => {
  const editor = event.target;
  if (!(editor instanceof HTMLElement) || !editor.matches('.cm-content')) return;
  const view = editor.cmTile?.root?.view ?? editor.cmView?.view;
  if (view?.contentDOM !== editor) return;
  const doc = view.state?.doc;
  if (typeof doc?.sliceString !== 'function') return;

  const source = doc.sliceString(0, MAX_SOURCE_LENGTH + 1);
  editor.dispatchEvent(new CustomEvent(DOCUMENT_RESPONSE, { detail: source }));
}, true);
