export const DOCUMENT_REQUEST = 'plantuml-auto:read-editor-document';
export const DOCUMENT_RESPONSE = 'plantuml-auto:editor-document';

export function readEditorDocument(editor) {
  let source;
  const receive = (event) => {
    if (event.target === editor && typeof event.detail === 'string') source = event.detail;
  };
  editor.addEventListener(DOCUMENT_RESPONSE, receive);
  try {
    editor.dispatchEvent(new Event(DOCUMENT_REQUEST, { bubbles: true }));
  } finally {
    editor.removeEventListener(DOCUMENT_RESPONSE, receive);
  }
  return source;
}
