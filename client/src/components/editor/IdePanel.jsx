import { useEffect, useRef, useState } from 'react';
import { RotateCcw, TerminalSquare } from 'lucide-react';

export default function IdePanel({ ide }) {
  const [input, setInput] = useState('');
  const endRef = useRef(null);
  useEffect(() => {
    if (ide.tab === 'terminal') endRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [ide.entries, ide.tab]);

  function submit(event) {
    event.preventDefault();
    ide.command(input);
    setInput('');
  }

  return (
    <section className="ide-panel" aria-label="Project terminal and preview">
      <div className="ide-tabs" role="tablist" aria-label="IDE panels">
        <button
          type="button"
          role="tab"
          aria-selected={ide.tab === 'terminal'}
          onClick={() => ide.setTab('terminal')}
        >
          <TerminalSquare size={15} /> Terminal
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={ide.tab === 'preview'}
          onClick={() => ide.setTab('preview')}
        >
          Preview
        </button>
        <span className="ide-panel-note">Isolated project commands</span>
        <button
          className="ide-clear"
          type="button"
          title="Clear terminal"
          aria-label="Clear terminal"
          onClick={() => ide.command('clear')}
        >
          <RotateCcw size={14} />
        </button>
      </div>
      {ide.tab === 'terminal' ? (
        <div className="ide-terminal" role="tabpanel" aria-label="Terminal">
          <div className="ide-terminal-output" aria-live="polite">
            {ide.entries.map((entry, index) => (
              <pre className={`terminal-${entry.kind}`} key={index}>
                {entry.kind === 'command' ? '> ' : ''}
                {entry.text}
              </pre>
            ))}
            <span ref={endRef} />
          </div>
          <form className="ide-terminal-input" onSubmit={submit}>
            <span aria-hidden="true">›</span>
            <input
              aria-label="Project terminal command"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type help for commands"
              autoComplete="off"
              spellCheck="false"
            />
          </form>
        </div>
      ) : (
        <div className="ide-preview" role="tabpanel" aria-label="Preview">
          {ide.preview ? (
            <iframe
              title="Isolated HTML and CSS preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={ide.preview.document}
            />
          ) : (
            <p>Open an HTML or CSS file and select Run to see a preview.</p>
          )}
        </div>
      )}
    </section>
  );
}
