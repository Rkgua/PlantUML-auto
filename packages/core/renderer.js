import { renderToString } from '@plantuml/core';
import { MAX_PNG_BYTES, MAX_SOURCE_LENGTH, plantUmlSource } from './source.js';

export async function renderDiagram(source) {
  if (!source?.trim()) throw new Error('图表源码为空。');
  if (source.length > MAX_SOURCE_LENGTH) throw new Error('图表源码过长，请拆成多张图。');
  const markup = await new Promise((resolve, reject) => {
    renderToString(plantUmlSource(source.trim()).split(/\r?\n/), resolve, (message) => {
      reject(new Error(`PlantUML 渲染失败。${message || '请检查图表语法。'}`));
    }, { maxSvgSize: 8192 });
  });
  return rasterize(markup);
}

async function rasterize(markup) {
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') throw new Error('渲染器未生成有效的图形。');
  // TeaVM also uses the success callback for PlantUML diagnostic images.
  const first = svg.querySelector('text');
  if (first?.textContent.startsWith('PlantUML version ') && first.getAttribute('fill') === '#33FF02') {
    const reason = Array.from(svg.querySelectorAll('text[fill="#FF0000"]')).at(-1);
    throw new Error('PlantUML 语法错误。' + (reason?.textContent.trim().slice(0, 200) || '请检查源码。'));
  }
  const viewBox = svg.viewBox.baseVal;
  const width = viewBox.width || Number.parseFloat(svg.getAttribute('width'));
  const height = viewBox.height || Number.parseFloat(svg.getAttribute('height'));
  if (!(width > 0 && height > 0 && Number.isFinite(width * height))) throw new Error('无法确定图形尺寸。');
  if (!viewBox.width || !viewBox.height) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  svg.removeAttribute('style');
  const scale = Math.min(2, 4096 / Math.max(width, height), Math.sqrt(8_000_000 / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  svg.setAttribute('width', canvas.width);
  svg.setAttribute('height', canvas.height);
  const svgBlob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('无法导出 PNG。');
    if (png.size > MAX_PNG_BYTES) throw new Error('图表图片超过 8 MB，请拆成多张图。');
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(png);
    });
    return { png: dataUrl.slice('data:image/png;base64,'.length) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
