import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../apps/extension/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const entries = ['background', 'content', 'editor-page', 'offscreen', 'plantuml', 'settings'];
const assets = ['manifest.json', 'content.css', 'offscreen.html', 'plantuml.html', 'settings.html', 'settings.css'];
const plantUmlPackage = new URL('../node_modules/@plantuml/core/', import.meta.url);
const plantUmlOutput = new URL('plantuml-assets/', output);

await mkdir(output, { recursive: true });
await mkdir(plantUmlOutput, { recursive: true });
await build({
  entryPoints: entries.map((name) => fileURLToPath(new URL(`${name}.js`, source))),
  outdir: fileURLToPath(output),
  bundle: true,
  minify: true,
  legalComments: 'linked',
  loader: { '.css': 'text' },
  target: 'chrome124',
  platform: 'browser',
  format: 'iife',
});
await Promise.all(assets.map((name) => copyFile(new URL(name, source), new URL(name, output))));
await Promise.all(['viz-global.js', 'themes.js', 'LICENSE'].map((name) =>
  copyFile(new URL(name, plantUmlPackage), new URL(name, plantUmlOutput))));

// Keep server and standalone assets out of the unpacked extension.
const apps = new URL('../build/', import.meta.url);
const demo = new URL('playground/', apps);
await mkdir(demo, { recursive: true });
const stdio = fileURLToPath(new URL('../apps/mcp-server/stdio.js', import.meta.url));
const config = { mcpServers: { 'plantuml-auto': { command: process.execPath, args: [stdio] } } };
await writeFile(new URL('mcp.json', apps), JSON.stringify(config, null, 2) + '\n');
for (const file of ['viz-global.js', 'themes.js', 'LICENSE']) {
  await copyFile(new URL(file, plantUmlPackage), new URL(file, demo));
}
await copyFile(new URL('../apps/playground/index.html', import.meta.url), new URL('index.html', demo));
const common = {
  bundle: true, minify: true, target: 'es2022', platform: 'browser', format: 'iife',
  loader: { '.css': 'text' }, legalComments: 'inline',
};
await build({
  ...common, entryPoints: ['packages/core/renderer.js'], globalName: 'PlantUmlAuto',
  outfile: fileURLToPath(new URL('renderer.js', demo)),
});
await build({
  ...common, entryPoints: ['apps/playground/index.js'],
  outfile: fileURLToPath(new URL('playground.js', demo)),
});
const widget = await build({ ...common, entryPoints: ['apps/chatgpt/widget.js'], write: false });
const html = await readFile(new URL('../apps/chatgpt/widget.html', import.meta.url), 'utf8');
await writeFile(new URL('widget.html', apps), html.replace('/* widget */', () =>
  widget.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')));
