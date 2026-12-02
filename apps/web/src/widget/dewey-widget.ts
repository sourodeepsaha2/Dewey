/**
 * Dewey Embeddable Chat Widget
 * Self-contained embeddable chat bubble authenticated via public, scope-limited API key.
 */

interface WidgetCitation {
  sourceNumber: number;
  documentTitle: string;
  page?: number | null;
}

(function () {
  // Prevent duplicate initialization
  if ((window as unknown as { __DEWEY_WIDGET_LOADED__?: boolean }).__DEWEY_WIDGET_LOADED__) {
    return;
  }
  (window as unknown as { __DEWEY_WIDGET_LOADED__?: boolean }).__DEWEY_WIDGET_LOADED__ = true;

  // Extract config from script tag attributes
  const scriptTag =
    document.currentScript ||
    document.querySelector('script[data-api-key]') ||
    document.querySelector('script[src*="widget.js"]');

  const apiKey = scriptTag?.getAttribute('data-api-key') || '';
  const apiUrl =
    scriptTag?.getAttribute('data-api-url') ||
    (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
  const orgId = scriptTag?.getAttribute('data-org-id') || '';
  const title = scriptTag?.getAttribute('data-title') || 'Dewey Assistant';
  const allowedOriginsStr = scriptTag?.getAttribute('data-allowed-origins') || '*';

  // Origin check for security
  if (allowedOriginsStr !== '*') {
    const allowed = allowedOriginsStr.split(',').map(s => s.trim());
    if (!allowed.includes(window.location.origin)) {
      // eslint-disable-next-line no-console
      console.warn(`[Dewey Widget] Origin ${window.location.origin} is not allowed to initialize widget.`);
      return;
    }
  }

  // Create UI Elements
  const container = document.createElement('div');
  container.id = 'dewey-widget-container';
  container.style.position = 'fixed';
  container.style.bottom = '20px';
  container.style.right = '20px';
  container.style.zIndex = '999999';
  container.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // Bubble Button
  const bubble = document.createElement('button');
  bubble.id = 'dewey-widget-bubble';
  bubble.setAttribute('aria-label', 'Open AI Chat');
  bubble.style.width = '56px';
  bubble.style.height = '56px';
  bubble.style.borderRadius = '50%';
  bubble.style.backgroundColor = '#2563eb';
  bubble.style.color = '#ffffff';
  bubble.style.border = 'none';
  bubble.style.boxShadow = '0 4px 14px rgba(37, 99, 235, 0.4)';
  bubble.style.cursor = 'pointer';
  bubble.style.display = 'flex';
  bubble.style.alignItems = 'center';
  bubble.style.justifyContent = 'center';
  bubble.style.transition = 'transform 0.2s ease, background-color 0.2s ease';
  bubble.innerHTML = `
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
    </svg>
  `;

  // Chat Window Panel
  const panel = document.createElement('div');
  panel.id = 'dewey-widget-panel';
  panel.style.width = '360px';
  panel.style.height = '500px';
  panel.style.maxWidth = 'calc(100vw - 40px)';
  panel.style.maxHeight = 'calc(100vh - 100px)';
  panel.style.backgroundColor = '#ffffff';
  panel.style.borderRadius = '12px';
  panel.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)';
  panel.style.display = 'none';
  panel.style.flexDirection = 'column';
  panel.style.overflow = 'hidden';
  panel.style.marginBottom = '12px';
  panel.style.border = '1px solid #e5e7eb';

  // Panel Header
  const header = document.createElement('div');
  header.style.backgroundColor = '#2563eb';
  header.style.color = '#ffffff';
  header.style.padding = '12px 16px';
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px;">
      <div style="width: 8px; height: 8px; border-radius: 50%; background-color: #34d399;"></div>
      <span style="font-weight: 600; font-size: 14px;">${title}</span>
    </div>
    <button id="dewey-widget-close" style="background: none; border: none; color: #ffffff; cursor: pointer; padding: 4px; display: flex;">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    </button>
  `;

  // Messages Container
  const messagesBox = document.createElement('div');
  messagesBox.id = 'dewey-widget-messages';
  messagesBox.style.flex = '1';
  messagesBox.style.overflowY = 'auto';
  messagesBox.style.padding = '16px';
  messagesBox.style.display = 'flex';
  messagesBox.style.flexDirection = 'column';
  messagesBox.style.gap = '12px';
  messagesBox.style.backgroundColor = '#f9fafb';
  messagesBox.innerHTML = `
    <div style="align-self: flex-start; max-width: 85%; background-color: #ffffff; color: #1f2937; padding: 10px 14px; border-radius: 8px; border: 1px solid #e5e7eb; font-size: 13px; line-height: 1.4;">
      Hello! Ask me any questions about our documented products and services.
    </div>
  `;

  // Footer Input Form
  const form = document.createElement('form');
  form.style.padding = '10px 12px';
  form.style.backgroundColor = '#ffffff';
  form.style.borderTop = '1px solid #e5e7eb';
  form.style.display = 'flex';
  form.style.gap = '8px';

  const input = document.createElement('input');
  input.id = 'dewey-widget-input';
  input.type = 'text';
  input.placeholder = 'Type your question...';
  input.style.flex = '1';
  input.style.padding = '8px 12px';
  input.style.borderRadius = '6px';
  input.style.border = '1px solid #d1d5db';
  input.style.fontSize = '13px';
  input.style.outline = 'none';

  const sendBtn = document.createElement('button');
  sendBtn.id = 'dewey-widget-send';
  sendBtn.type = 'submit';
  sendBtn.style.backgroundColor = '#2563eb';
  sendBtn.style.color = '#ffffff';
  sendBtn.style.border = 'none';
  sendBtn.style.borderRadius = '6px';
  sendBtn.style.padding = '8px 12px';
  sendBtn.style.cursor = 'pointer';
  sendBtn.style.display = 'flex';
  sendBtn.style.alignItems = 'center';
  sendBtn.style.justifyContent = 'center';
  sendBtn.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="22" y1="2" x2="11" y2="13"></line>
      <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
    </svg>
  `;

  form.appendChild(input);
  form.appendChild(sendBtn);

  panel.appendChild(header);
  panel.appendChild(messagesBox);
  panel.appendChild(form);

  container.appendChild(panel);
  container.appendChild(bubble);
  document.body.appendChild(container);

  // Toggle Visibility
  let isOpen = false;
  const togglePanel = () => {
    isOpen = !isOpen;
    panel.style.display = isOpen ? 'flex' : 'none';
    bubble.style.display = isOpen ? 'none' : 'flex';
    if (isOpen) {
      input.focus();
    }
  };

  bubble.addEventListener('click', togglePanel);
  header.querySelector('#dewey-widget-close')?.addEventListener('click', togglePanel);

  // Streaming Request Handler
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message) return;

    input.value = '';
    input.disabled = true;
    sendBtn.disabled = true;

    // Append user message
    const userMsg = document.createElement('div');
    userMsg.style.alignSelf = 'flex-end';
    userMsg.style.maxWidth = '85%';
    userMsg.style.backgroundColor = '#2563eb';
    userMsg.style.color = '#ffffff';
    userMsg.style.padding = '10px 14px';
    userMsg.style.borderRadius = '8px';
    userMsg.style.fontSize = '13px';
    userMsg.style.lineHeight = '1.4';
    userMsg.textContent = message;
    messagesBox.appendChild(userMsg);

    // Assistant response placeholder
    const astMsg = document.createElement('div');
    astMsg.style.alignSelf = 'flex-start';
    astMsg.style.maxWidth = '85%';
    astMsg.style.backgroundColor = '#ffffff';
    astMsg.style.color = '#1f2937';
    astMsg.style.padding = '10px 14px';
    astMsg.style.borderRadius = '8px';
    astMsg.style.border = '1px solid #e5e7eb';
    astMsg.style.fontSize = '13px';
    astMsg.style.lineHeight = '1.4';
    astMsg.textContent = '';
    messagesBox.appendChild(astMsg);
    messagesBox.scrollTop = messagesBox.scrollHeight;

    const chatEndpoint = orgId ? `${apiUrl}/v1/orgs/${orgId}/chat` : `${apiUrl}/v1/chat`;

    try {
      const response = await fetch(chatEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ message }),
      });

      if (!response.ok) {
        throw new Error(`Failed to get response (${response.status})`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No readable stream');

      const decoder = new TextDecoder();
      let buffer = '';
      const citations: WidgetCitation[] = [];

      let isReading = true;
      while (isReading) {
        const { done, value } = await reader.read();
        if (done) {
          isReading = false;
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const trimmed = block.trim();
          if (!trimmed) continue;

          const eventMatch = trimmed.match(/event:\s*(\w+)/);
          const dataMatch = trimmed.match(/data:\s*(.*)/s);

          const event = eventMatch ? eventMatch[1] : 'token';
          const rawData = dataMatch ? dataMatch[1] : '';

          if (event === 'token') {
            try {
              const parsed = JSON.parse(rawData ?? '{}');
              if (parsed.token) {
                astMsg.textContent += parsed.token;
              }
            } catch {
              astMsg.textContent += rawData;
            }
          } else if (event === 'citation') {
            try {
              const parsed = JSON.parse(rawData ?? '{}');
              if (Array.isArray(parsed.citations)) {
                citations.push(...parsed.citations);
              }
            } catch {
              // ignore
            }
          }
          messagesBox.scrollTop = messagesBox.scrollHeight;
        }
      }

      // Render citations badge if sources present
      if (citations.length > 0) {
        const citBox = document.createElement('div');
        citBox.style.marginTop = '8px';
        citBox.style.paddingTop = '6px';
        citBox.style.borderTop = '1px solid #f3f4f6';
        citBox.style.fontSize = '11px';
        citBox.style.color = '#6b7280';
        citBox.innerHTML = `<strong>Sources:</strong> ${citations.map(c => `[${c.sourceNumber}] ${c.documentTitle}`).join(', ')}`;
        astMsg.appendChild(citBox);
      }
    } catch (err) {
      astMsg.textContent = `Error: ${(err as Error).message}`;
      astMsg.style.color = '#b91c1c';
    } finally {
      input.disabled = false;
      sendBtn.disabled = false;
      input.focus();
    }
  });
})();
