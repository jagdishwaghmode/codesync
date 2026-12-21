const timeoutMs = 5000;
const maxOutput = 20000;

function workerMain() {
  const format = (value) => {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      return String(value);
    }
  };
  const write = (kind, values) => postMessage({ kind, text: values.map(format).join(' ') });
  for (const level of ['log', 'info', 'warn', 'error']) {
    console[level] = (...values) => write(level === 'error' ? 'stderr' : 'stdout', values);
  }
  self.onmessage = async ({ data }) => {
    try {
      const run = new Function(`return (async () => {\n${data.source}\n})()`);
      const result = await run();
      if (result !== undefined) write('stdout', [result]);
      postMessage({ kind: 'done' });
    } catch (error) {
      write('stderr', [error?.stack || error?.message || String(error)]);
      postMessage({ kind: 'done' });
    }
  };
}

function frameSource(source) {
  const workerSource = `(${workerMain.toString()})()`;
  const safeWorker = JSON.stringify(workerSource).replaceAll('<', '\\u003c');
  const safeSource = JSON.stringify(source).replaceAll('<', '\\u003c');
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src data:; style-src 'unsafe-inline'" /></head><body><script>
    try {
    const blob = new Blob([${safeWorker}], { type: 'text/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);
    worker.onmessage = ({ data }) => parent.postMessage({ source: 'codesync-runner', ...data }, '*');
    worker.onerror = (event) => {
      parent.postMessage({ source: 'codesync-runner', kind: 'stderr', text: event.message }, '*');
      parent.postMessage({ source: 'codesync-runner', kind: 'done' }, '*');
    };
    worker.postMessage({ source: ${safeSource} });
    } catch (error) {
      parent.postMessage({ source: 'codesync-runner', kind: 'stderr', text: error.message }, '*');
      parent.postMessage({ source: 'codesync-runner', kind: 'done' }, '*');
    }
  </script></body></html>`;
}

export function runJavaScript(source, onOutput) {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts';
    frame.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
    frame.setAttribute('aria-hidden', 'true');
    const started = performance.now();
    let outputSize = 0;
    let failed = false;
    let finished = false;
    const finish = (status) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      resolve({ status, executionTime: Math.round(performance.now() - started) });
    };
    const receive = (event) => {
      if (event.source !== frame.contentWindow || event.data?.source !== 'codesync-runner') return;
      const { kind, text } = event.data;
      if (kind === 'done') {
        finish(failed ? 'failed' : 'completed');
        return;
      }
      if (!['stdout', 'stderr'].includes(kind) || typeof text !== 'string') return;
      if (kind === 'stderr') failed = true;
      const remaining = maxOutput - outputSize;
      if (remaining <= 0) return;
      const slice = text.slice(0, remaining);
      outputSize += slice.length;
      onOutput(kind, slice);
      if (outputSize >= maxOutput) onOutput('stderr', 'Output limit reached.');
    };
    const timer = setTimeout(() => {
      onOutput('stderr', 'Execution stopped after 5 seconds.');
      finish('failed');
    }, timeoutMs);
    window.addEventListener('message', receive);
    frame.srcdoc = frameSource(source);
    document.body.append(frame);
  });
}

export function previewDocument(source, language) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:" />`;
  if (language === 'html') {
    if (/<head(?:\s[^>]*)?>/i.test(source))
      return source.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${csp}`);
    if (/^\s*<!doctype[^>]*>/i.test(source))
      return source.replace(/^\s*<!doctype[^>]*>/i, (doctype) => `${doctype}${csp}`);
    return `${csp}${source}`;
  }
  if (language === 'css')
    return `${csp}<style>${source.replaceAll('</style', '<\\/style')}</style><main><h1>Style preview</h1><p>Edit the CSS file and select Run to refresh this preview.</p><button>Example button</button></main>`;
  return '';
}
