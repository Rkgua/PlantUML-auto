export * from '../../packages/core/source.js';

export const DEFAULT_SETTINGS = {
  autoPrompt: true,
  plantUmlServer: '',
  enabledSites: [],
};

export const PLANTUML_INSTRUCTION = '【图表格式】如果回答适合用流程图、时序图、用例图或其他示意图，且我没有指定其他格式，请使用 PlantUML。每张图独立放在一个 plantuml Markdown 围栏中，写出完整且互相匹配的开始和结束标记（例如 @startuml 和 @enduml）。';

export function normalizePlantUmlServer(input) {
  if (!input.trim()) return '';
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('请输入完整的 PlantUML Server 地址。');
  }
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('服务器必须使用 HTTPS。本机 localhost 和 127.0.0.1 可以使用 HTTP。');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('请使用服务器的基础地址，省略用户名、密码、查询参数和锚点。');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function plantUmlPermission(server) {
  const url = new URL(server);
  return `${url.protocol}//${url.hostname}/*`;
}

export async function encodePlantUml(source) {
  const bytes = new TextEncoder().encode(source);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  let encoded = '';
  for (let offset = 0; offset < compressed.length; offset += 3) {
    const value = (compressed[offset] << 16) | ((compressed[offset + 1] ?? 0) << 8) | (compressed[offset + 2] ?? 0);
    encoded += alphabet[(value >> 18) & 63] + alphabet[(value >> 12) & 63] + alphabet[(value >> 6) & 63] + alphabet[value & 63];
  }
  return encoded;
}
