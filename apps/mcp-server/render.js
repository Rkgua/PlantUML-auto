import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const scripts = ['viz-global.js', 'themes.js', 'renderer.js'].map(file =>
  fileURLToPath(new URL('../../build/playground/' + file, import.meta.url)));
let launching;
let active = 0;

async function browser() {
  if (!launching) {
    launching = chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      chromiumSandbox: true,
      timeout: 15_000,
    }).then(instance => {
      instance.once('disconnected', () => { launching = undefined; });
      return instance;
    }).catch(() => {
      launching = undefined;
      throw new Error('无法启动 Chromium，请检查浏览器安装和沙箱配置。');
    });
  }
  return launching;
}

export async function closeRenderer() {
  const instance = await launching?.catch(() => undefined);
  await instance?.close();
}

async function run(context, source) {
  const page = await context.newPage();
  await page.setContent(`<!doctype html><meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:">`);
  for (const path of scripts) await page.addScriptTag({ path });
  // Source travels as data, never as part of the script or page markup.
  return page.evaluate(async text => {
    try {
      return await window.PlantUmlAuto.renderDiagram(text);
    } catch (error) {
      return { error: error.message };
    }
  }, source);
}

export async function render(source) {
  if (active >= 2) throw new Error('渲染任务繁忙，请稍后重试。');
  active++;
  let context;
  let timer;
  try {
    const instance = await browser();
    context = await instance.newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: false });
    const result = await Promise.race([
      run(context, source).catch(() => ({ error: '图表渲染失败，请检查构建文件或简化图表。' })),
      new Promise(resolve => {
        timer = setTimeout(() => resolve({ error: '渲染超时，请简化图表。' }), 20_000);
      }),
    ]);
    if (result.error) throw new Error(result.error);
    return result.png;
  } finally {
    clearTimeout(timer);
    await context?.close().catch(() => {});
    active--;
  }
}
