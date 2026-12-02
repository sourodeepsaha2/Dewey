/**
 * @jest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import '@testing-library/jest-dom';

describe('Embeddable Chat Widget', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    delete (window as unknown as { __DEWEY_WIDGET_LOADED__?: boolean }).__DEWEY_WIDGET_LOADED__;
  });

  it('ACCEPTANCE CRITERIA: Injects floating chat bubble button into document body', () => {
    // 1. Create script tag with attributes as specified in requirement
    const script = document.createElement('script');
    script.setAttribute('data-api-key', 'rag_live_widget1_testpublickey1234567890');
    script.setAttribute('data-api-url', 'http://localhost:3000');
    script.setAttribute('data-title', 'Customer Support Assistant');
    script.setAttribute('data-allowed-origins', '*');
    document.body.appendChild(script);

    // 2. Load widget source
    const widgetSource = fs.readFileSync(
      path.resolve(__dirname, '../../public/widget.js'),
      'utf8',
    );
    // Execute script in simulated page DOM
    // eslint-disable-next-line no-eval
    window.eval(widgetSource);

    // 3. Verify widget elements were injected into DOM
    const container = document.getElementById('dewey-widget-container');
    expect(container).toBeInTheDocument();

    const bubble = document.getElementById('dewey-widget-bubble');
    expect(bubble).toBeInTheDocument();
    expect(bubble?.getAttribute('aria-label')).toBe('Open AI Chat');

    const panel = document.getElementById('dewey-widget-panel');
    expect(panel).toBeInTheDocument();
    expect(panel?.style.display).toBe('none'); // Initially closed
  });

  it('toggles chat panel visibility when bubble button is clicked', () => {
    const script = document.createElement('script');
    script.setAttribute('data-api-key', 'rag_live_widget1_testpublickey1234567890');
    script.setAttribute('data-api-url', 'http://localhost:3000');
    document.body.appendChild(script);

    const widgetSource = fs.readFileSync(
      path.resolve(__dirname, '../../public/widget.js'),
      'utf8',
    );
    // eslint-disable-next-line no-eval
    window.eval(widgetSource);

    const bubble = document.getElementById('dewey-widget-bubble') as HTMLButtonElement;
    const panel = document.getElementById('dewey-widget-panel') as HTMLDivElement;

    // Initially hidden
    expect(panel.style.display).toBe('none');

    // Click bubble to open
    bubble.click();
    expect(panel.style.display).toBe('flex');
    expect(bubble.style.display).toBe('none');

    // Click close button to minimize back to bubble
    const closeBtn = document.getElementById('dewey-widget-close') as HTMLButtonElement;
    closeBtn.click();
    expect(panel.style.display).toBe('none');
    expect(bubble.style.display).toBe('flex');
  });

  it('enforces allowed origins security restriction', () => {
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const script = document.createElement('script');
    script.setAttribute('data-api-key', 'rag_live_widget1_testpublickey1234567890');
    // Only allow specific origin
    script.setAttribute('data-allowed-origins', 'https://authorized-company.com');
    document.body.appendChild(script);

    const widgetSource = fs.readFileSync(
      path.resolve(__dirname, '../../public/widget.js'),
      'utf8',
    );
    // eslint-disable-next-line no-eval
    window.eval(widgetSource);

    // Because window.location.origin in JSDOM is http://localhost (not authorized-company.com), widget refuses to load
    const container = document.getElementById('dewey-widget-container');
    expect(container).not.toBeInTheDocument();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('is not allowed'),
    );

    consoleWarnSpy.mockRestore();
  });
});
