import { MAX_SOURCE_LENGTH } from './diagrams.js';

let renderer;

function getRenderer() {
  if (renderer) return renderer;
  const frame = document.createElement('iframe');
  frame.title = 'PlantUML sandbox';
  const loaded = new Promise((resolve, reject) => {
    frame.addEventListener('load', resolve, { once: true });
    frame.addEventListener('error', () => {
      renderer = undefined;
      frame.remove();
      reject(new Error('无法加载图表渲染器。'));
    }, { once: true });
  });
  frame.src = chrome.runtime.getURL('plantuml.html');
  renderer = { frame, loaded };
  document.body.append(frame);
  return renderer;
}

async function render(source) {
  const { frame, loaded } = getRenderer();
  await loaded;
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => finish({ error: '图表渲染超时，请缩小图表或重试。' }), 20_000);
    function finish(result) {
      clearTimeout(timeout);
      port1.close();
      resolve(result);
    }
    port1.onmessage = (event) => finish(event.data);
    frame.contentWindow.postMessage({ source }, '*', [port2]);
  });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'offscreen' || sender.id !== chrome.runtime.id || sender.tab ||
      typeof message.source !== 'string' || message.source.length > MAX_SOURCE_LENGTH) return;

  render(message.source).then(respond, (error) => respond({ error: error.message }));
  return true;
});
