import { renderDiagram } from '../../packages/core/renderer.js';
import { MAX_SOURCE_LENGTH } from '../../packages/core/source.js';

let queue = Promise.resolve();
window.addEventListener('message', (event) => {
  const { source } = event.data ?? {};
  const port = event.ports[0];
  if (event.source !== parent || event.origin !== location.origin || !port ||
      typeof source !== 'string' || source.length > MAX_SOURCE_LENGTH) return;

  queue = queue.then(async () => {
    try {
      port.postMessage(await renderDiagram(source));
    } catch (error) {
      port.postMessage({ error: error.message });
    } finally {
      port.close();
    }
  });
});
