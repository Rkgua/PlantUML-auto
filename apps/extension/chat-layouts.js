const role = (value) => ['data-message-author-role', 'data-message-role', 'data-role', 'data-turn']
  .map((attribute) => `[${attribute}="${value}"]`).join(', ');

const SEND_LABELS = '[aria-label="Send message"], [aria-label="Send prompt"], [aria-label="发送消息"], [aria-label="发送"]';
const STOP_LABELS = '[data-testid="stop-button"], [data-test-id="stop-button"], [aria-label="Stop generating"], [aria-label="Stop streaming"], [aria-label="停止生成"], [aria-label="停止回复"]';

export const CHAT_LAYOUTS = {
  chatgpt: {
    assistant: `${role('assistant')}, [data-chatgpt-search-unit-key$=":assistant"], [data-chatgpt-search-unit-key$=":a"], [data-assistant-markdown], [data-markdown-text-style="assistant-message"], h4[data-conversation-role="assistant"] + [data-chatgpt-selection-message-id]`,
    ignored: `${role('user')}, [data-chatgpt-search-unit-key$=":user"], [data-chatgpt-search-unit-key$=":u"]`,
    markdown: '.markdown, [data-markdown-text-style="assistant-message"], [data-assistant-markdown]',
    composer: '#prompt-textarea, #mobile-composer-prompt, [data-testid="prompt-textarea"]',
    inputArea: 'form',
    send: `button[data-testid="send-button"], button#composer-submit-button[type="submit"], ${SEND_LABELS}`,
    stop: STOP_LABELS,
  },
  deepseek: {
    assistant: `.ds-assistant-message-main-content, .ds-assistant-message, .ds-markdown, ${role('assistant')}`,
    ignored: `.ds-user-message, .ds-user-message-main, .ds-think-content, ${role('user')}`,
    markdown: '.ds-assistant-message-main-content, .ds-markdown',
    blocks: '.md-code-block',
    header: '.md-code-block-banner, .md-code-block-banner-wrap',
    composer: 'textarea#chat-input, textarea[placeholder*="发送消息"], textarea[placeholder*="Message DeepSeek"]',
    inputArea: '.ds-chat-input, form',
    send: `[data-testid="send-button"], [data-testid="chat-send-button"], ${SEND_LABELS}`,
    stop: STOP_LABELS,
  },
  qwen: {
    assistant: `.chat-answers-card-wrap, [data-chat$="-answer"], .chat-assistant-message, .response-message-content, .tongyi-markdown, [class*="answerItem-"], ${role('assistant')}`,
    ignored: `.chat-user-message, .response-message-content.phase-thinking, [data-chat$="-question"], [class*="questionItem-"], ${role('user')}`,
    markdown: '.tongyi-markdown, .response-message-content, .markdown-body',
    blocks: '.code-block',
    header: '.code-block-header, .code-header',
    // 千问 removes its placeholder as soon as the user starts typing.
    composer: '[contenteditable="true"][role="textbox"], textarea.message-input-textarea, textarea[placeholder*="Qwen"]',
    inputArea: '.bg-capsule:has([contenteditable="true"][role="textbox"]), .chat-input, .message-input, form',
    send: `[data-testid="send-button"], #send-message-button, .message-input-right-button-send button, button.send-button, ${SEND_LABELS}`,
    stop: `${STOP_LABELS}, [aria-label="停止发送"], .message-input-right-button-stop, .stop-button`,
  },
  gemini: {
    assistant: `model-response, ${role('assistant')}`,
    ignored: `user-query, thinking-overlay, model-thoughts, .thoughts-content, ${role('user')}`,
    markdown: 'message-content, .markdown-main-panel, .response-content',
    blocks: 'code-block',
    header: '.code-block-decoration',
    composer: 'rich-textarea .ql-editor[contenteditable="true"], .ql-editor[role="textbox"][contenteditable="true"]',
    inputArea: 'input-area, .input-area-container, form',
    send: `button.send-button, button[data-test-id="send-button"], ${SEND_LABELS}`,
    stop: `${STOP_LABELS}, button.stop-button, [aria-label="Stop response"], [aria-label="停止回答"]`,
  },
};
