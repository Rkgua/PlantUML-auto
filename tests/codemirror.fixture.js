import { EditorView } from '@codemirror/view';

window.mountCodeEditor = (parent, doc) => {
  const view = new EditorView({
    parent,
    doc,
    extensions: EditorView.theme({
      '&': { maxHeight: '160px' },
      '.cm-scroller': { overflow: 'auto' },
    }),
  });
  view.contentDOM.dataset.language = 'plaintext';
  view.contentDOM.setAttribute('aria-label', 'Edit code');
};
