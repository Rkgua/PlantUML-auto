import styles from './viewer.css';

const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);

const HIDDEN = 'data-plantuml-auto-hidden';
const ZOOM = [50, 75, 100, 125, 150, 200, 300];
const FIT = ZOOM.indexOf(100);

function element(tag, className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function button(text, label = text) {
  const control = element('button');
  control.type = 'button';
  control.textContent = text;
  if (label !== text) {
    control.setAttribute('aria-label', label);
    control.title = label;
  }
  return control;
}

export function createCard(block, source, retry, actions = {}) {
  const host = element('div');
  host.setAttribute('data-plantuml-auto-card', 'plantuml');
  const root = host.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [sheet];

  const viewer = element('section', 'viewer');
  viewer.hidden = true;
  viewer.setAttribute('aria-label', 'PlantUML 查看器');
  const toolbar = element('header', 'toolbar');
  const tabs = element('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'PlantUML 视图');
  const chartTab = button('图表');
  const codeTab = button('代码');
  const tools = element('div', 'tools');
  const zoom = element('div', 'zoom');
  zoom.setAttribute('role', 'group');
  zoom.setAttribute('aria-label', '图表缩放');
  const smaller = button('−', '缩小图表');
  const fit = button('100%', '适应窗口');
  fit.className = 'fit';
  const larger = button('+', '放大图表');
  const download = button('下载 PNG');
  const copyImage = button('复制图片', '复制图片到剪贴板');
  const copyCode = button('复制代码');
  const full = button('全屏');

  const canvas = element('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'PlantUML 图表');
  const viewport = element('div', 'viewport');
  viewport.setAttribute('part', 'viewport');
  viewport.tabIndex = 0;
  const stage = element('div', 'stage');
  stage.append(canvas);
  viewport.append(stage);

  const codePanel = element('div', 'code-panel');
  codePanel.tabIndex = 0;
  const pre = element('pre');
  const code = element('code');
  code.textContent = source;
  pre.append(code);
  codePanel.append(pre);

  const status = element('p', 'status');
  status.setAttribute('role', 'status');
  status.textContent = '正在渲染 PlantUML…';
  const retryButton = button('重试');
  retryButton.className = 'retry';
  retryButton.hidden = true;
  retryButton.addEventListener('click', retry);

  const modal = element('dialog', 'large-view');
  modal.setAttribute('aria-label', 'PlantUML 大图预览');
  let png;
  let zoomIndex = FIT;

  function setTab(showChart) {
    chartTab.setAttribute('aria-selected', String(showChart));
    codeTab.setAttribute('aria-selected', String(!showChart));
    chartTab.tabIndex = showChart ? 0 : -1;
    codeTab.tabIndex = showChart ? -1 : 0;
    viewport.hidden = !showChart;
    codePanel.hidden = showChart;
    zoom.hidden = !showChart;
    copyCode.hidden = showChart;
    copyImage.hidden = !showChart;
    download.hidden = !showChart;
    if (showChart) sizeImage();
  }

  for (const [tab, panel, key] of [[chartTab, viewport, 'chart'], [codeTab, codePanel, 'code']]) {
    tab.id = key + '-tab';
    panel.id = key + '-panel';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.addEventListener('click', () => setTab(tab === chartTab));
  }
  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const showChart = event.key === 'Home' || (event.key !== 'End' && event.target === codeTab);
    setTab(showChart);
    (showChart ? chartTab : codeTab).focus();
  });

  function sizeImage() {
    if (!png || viewport.hidden) return;
    const width = viewport.clientWidth - 32;
    const height = viewport.clientHeight - 32;
    if (width <= 0 || height <= 0) return;
    const scale = Math.min(1, width / canvas.width, height / canvas.height) * ZOOM[zoomIndex] / 100;
    canvas.style.width = Math.max(1, Math.round(canvas.width * scale)) + 'px';
    canvas.style.height = Math.max(1, Math.round(canvas.height * scale)) + 'px';
  }

  function setZoom(index) {
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth);
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight);
    zoomIndex = index;
    fit.textContent = ZOOM[index] + '%';
    smaller.disabled = index === 0;
    larger.disabled = index === ZOOM.length - 1;
    sizeImage();
    viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2;
    viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2;
  }

  const resize = new ResizeObserver(sizeImage);
  smaller.addEventListener('click', () => setZoom(zoomIndex - 1));
  fit.addEventListener('click', () => setZoom(FIT));
  larger.addEventListener('click', () => setZoom(zoomIndex + 1));

  function announce(message) {
    status.textContent = message;
    status.hidden = false;
  }

  copyImage.addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      announce('PNG 已复制到剪贴板。');
    } catch {
      announce('当前页面无法写入剪贴板，请下载 PNG。');
    }
  });
  copyCode.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(source);
      announce('源代码已复制到剪贴板。');
    } catch {
      announce('当前页面无法写入剪贴板，请选中代码后手动复制。');
    }
  });
  download.addEventListener('click', async () => {
    if (actions.download) {
      try {
        await actions.download();
      } catch {
        announce('下载未完成，请检查客户端的下载权限。');
      }
      return;
    }
    const url = URL.createObjectURL(png);
    const link = element('a');
    link.href = url;
    link.download = 'plantuml-diagram.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });

  function updateFull() {
    const expanded = root.fullscreenElement === viewer || modal.open || viewer.classList.contains('expanded');
    full.textContent = expanded ? '退出全屏' : '全屏';
    full.setAttribute('aria-pressed', String(expanded));
  }

  function setExpanded(expanded) {
    viewer.classList.toggle('expanded', expanded);
    updateFull();
  }

  root.addEventListener('fullscreenchange', updateFull);
  modal.addEventListener('close', () => {
    modal.before(viewer);
    updateFull();
    full.focus({ preventScroll: true });
  });
  full.addEventListener('click', async () => {
    if (actions.fullscreen) {
      try {
        setExpanded(await actions.fullscreen(!viewer.classList.contains('expanded')));
      } catch {
        announce('当前客户端无法切换全屏。');
      }
    } else if (modal.open) {
      modal.close();
    } else if (root.fullscreenElement === viewer) {
      await document.exitFullscreen();
    } else {
      try {
        await viewer.requestFullscreen();
      } catch {
        if (!host.isConnected) return;
        modal.append(viewer);
        modal.showModal();
        updateFull();
        full.focus({ preventScroll: true });
      }
    }
  });

  tabs.append(chartTab, codeTab);
  zoom.append(smaller, fit, larger);
  tools.append(zoom, copyCode, download, copyImage, full);
  toolbar.append(tabs, tools);
  viewer.append(toolbar, viewport, codePanel);
  root.append(status, retryButton, viewer, modal);
  setTab(true);
  updateFull();
  block.before(host);

  return {
    host,
    setExpanded,
    async show(base64) {
      const bytes = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(base64) :
        Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      const image = new Blob([bytes], { type: 'image/png' });
      const bitmap = await createImageBitmap(image);
      try {
        if (!host.isConnected) return;
        const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height), Math.sqrt(8_000_000 / (bitmap.width * bitmap.height)));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        png = image;
        block.setAttribute(HIDDEN, '');
        status.hidden = true;
        viewer.append(status);
        viewer.hidden = false;
        resize.observe(viewport);
        setZoom(FIT);
      } finally {
        bitmap.close();
      }
    },
    fail(message) {
      announce(message);
      retryButton.hidden = false;
    },
    remove() {
      resize.disconnect();
      block.removeAttribute(HIDDEN);
      host.remove();
    },
  };
}
