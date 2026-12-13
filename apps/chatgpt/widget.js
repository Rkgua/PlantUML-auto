import { App } from '@modelcontextprotocol/ext-apps';
import { createCard } from '../../packages/viewer/card.js';
import { version } from '../../package.json';

const app = new App({ name: 'PlantUML Auto', version }, { availableDisplayModes: ['inline', 'fullscreen'] });
const progress = document.querySelector('#progress');
let card;
let input;

function reset(message) {
  card?.remove();
  card = undefined;
  progress.textContent = message;
  progress.hidden = false;
}

function syncContext() {
  const context = app.getHostContext();
  document.body.style.colorScheme = context?.theme || 'light dark';
  card?.setExpanded(context?.displayMode === 'fullscreen');
}

async function show(result) {
  const image = result.content?.find(item => item.type === 'image' && item.mimeType === 'image/png');
  const source = result._meta?.source ?? input;
  if (result.isError || !image || !source) {
    reset(result.content?.find(item => item.type === 'text')?.text || '没有收到完整图表。');
    return;
  }
  reset('正在载入图表…');
  progress.hidden = true;
  const actions = {};
  if (app.getHostCapabilities()?.downloadFile) {
    actions.download = async () => {
      const response = await app.downloadFile({ contents: [{ type: 'resource', resource: {
        uri: 'file:///plantuml-diagram.png', mimeType: image.mimeType, blob: image.data,
      } }] });
      if (response.isError) throw new Error('下载未完成');
    };
  }
  if (app.getHostContext()?.availableDisplayModes?.includes('fullscreen')) {
    actions.fullscreen = async expanded => {
      const response = await app.requestDisplayMode({ mode: expanded ? 'fullscreen' : 'inline' });
      return response.mode === 'fullscreen';
    };
  }
  const current = createCard(progress, source, () => show(result), actions);
  card = current;
  syncContext();
  try {
    await current.show(image.data);
  } catch {
    if (card === current) current.fail('无法读取 PNG 图片。');
  }
}

app.addEventListener('hostcontextchanged', syncContext);
app.addEventListener('toolinput', params => {
  input = params.arguments?.source;
  reset('正在渲染 PlantUML…');
});
app.addEventListener('toolcancelled', () => reset('已取消渲染。'));
app.addEventListener('toolresult', show);
app.connect().then(syncContext).catch(() => reset('无法连接宿主，请重新打开图表。'));
