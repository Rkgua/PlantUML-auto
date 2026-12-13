import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import pkg from '../../package.json' with { type: 'json' };
import { identifyPlantUml, MAX_SOURCE_LENGTH } from '../../packages/core/source.js';
import { render } from './render.js';

const { version } = pkg;
const uri = `ui://plantuml-auto/viewer-${version}.html`;
const widget = readFileSync(new URL('../../build/widget.html', import.meta.url), 'utf8');
const ui = {
  prefersBorder: false,
  permissions: { clipboardWrite: {} },
  csp: { connectDomains: [], resourceDomains: [] },
};

export function createPlantUmlServer() {
  const server = new McpServer({ name: 'plantuml-auto', version });
  registerAppResource(server, 'PlantUML viewer', uri, { _meta: { ui } }, async () => ({
    contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: widget, _meta: { ui } }],
  }));
  registerAppTool(server, 'render_plantuml', {
    title: '绘制 PlantUML 图表',
    description: 'Render a PlantUML diagram as a PNG with an interactive viewer. Use when asked to draw or revise UML use case, sequence, activity, class or state diagrams. Generate one complete diagram in the user’s language. Fix syntax errors and retry if needed.',
    inputSchema: z.object({
      source: z.string().trim().min(1).max(MAX_SOURCE_LENGTH)
        .describe('Complete PlantUML source with matching @startuml and @enduml (or other matching PlantUML markers). No Markdown fences or external includes.'),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    _meta: { ui: { resourceUri: uri }, 'openai/outputTemplate': uri },
  }, async ({ source }) => {
    try {
      if (!identifyPlantUml('', source)?.closed ||
          source.match(/^\s*@(start|end)[a-z]+\b/gim)?.length !== 2) {
        throw new Error('请提交一张完整的 PlantUML 图，使用匹配的 @start 和 @end 标记，去掉 Markdown 围栏。');
      }
      if (/^\s*!(?:include|import)/im.test(source)) throw new Error('仅支持自包含图表，请展开引用后重试。');
      const data = await render(source);
      return {
        content: [{ type: 'image', mimeType: 'image/png', data }],
        _meta: { source },
      };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error.message }] };
    }
  });
  return server;
}
