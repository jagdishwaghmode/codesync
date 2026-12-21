import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../services/api';
import { previewDocument, runJavaScript } from '../ide/browser-runner';

const welcome = [
  { kind: 'info', text: 'CodeSync project terminal. Type help for available commands.' },
];

export function useIdeRunner({
  workspaceId,
  activeFile,
  files,
  documentState,
  canEdit,
  getSource,
}) {
  const [entries, setEntries] = useState(welcome);
  const [running, setRunning] = useState(false);
  const [preview, setPreview] = useState(null);
  const [tab, setTab] = useState('terminal');
  const runningRef = useRef(false);
  const generationRef = useRef(0);
  useEffect(() => {
    generationRef.current += 1;
    runningRef.current = false;
    setRunning(false);
    setEntries(welcome);
    setPreview(null);
    setTab('terminal');
  }, [workspaceId]);
  useEffect(() => {
    setPreview(null);
  }, [activeFile?.id]);
  const append = (kind, text) =>
    setEntries((current) => [...current, { kind, text: String(text).slice(0, 20000) }].slice(-150));

  async function run(announce = true) {
    if (runningRef.current) return;
    if (!activeFile || !documentState) {
      append('error', 'Open a file before running it.');
      setTab('terminal');
      return;
    }
    if (!canEdit) {
      append('error', 'Only an owner or editor can run files.');
      setTab('terminal');
      return;
    }
    const source = getSource?.() ?? documentState.text.toString();
    const language = activeFile.language;
    const generation = generationRef.current;
    const emit = (kind, text) => {
      if (generationRef.current === generation) append(kind, text);
    };
    runningRef.current = true;
    setRunning(true);
    if (announce) emit('command', `run ${activeFile.name}`);
    try {
      if (language === 'javascript' && activeFile.name.toLowerCase().endsWith('.jsx')) {
        setTab('terminal');
        emit('error', 'JSX components need a React build. Run a .js file in this browser runner.');
      } else if (language === 'javascript') {
        setTab('terminal');
        const result = await runJavaScript(source, emit);
        emit('info', `${result.status} in ${result.executionTime} ms`);
      } else if (language === 'html' || language === 'css') {
        if (generationRef.current === generation) {
          setPreview({ fileId: activeFile.id, document: previewDocument(source, language) });
          setTab('preview');
        }
        emit('info', 'Preview updated. Scripts and external resource loads are blocked.');
      } else if (language === 'json') {
        setTab('terminal');
        emit('stdout', JSON.stringify(JSON.parse(source), null, 2));
        emit('info', 'Valid JSON.');
      } else if (['python', 'c', 'cpp', 'java'].includes(language)) {
        setTab('terminal');
        const { data } = await api.post(`/workspaces/${workspaceId}/executions`, {
          fileId: activeFile.id,
          source,
        });
        const result = data.data;
        if (result.status === 'disabled') {
          emit(
            'error',
            `${language.toUpperCase()} needs an isolated execution provider. See the README configuration section.`,
          );
        } else {
          if (result.stdout) emit('stdout', result.stdout);
          if (result.stderr) emit('error', result.stderr);
          emit('info', `${result.status} in ${result.executionTime ?? 0} ms`);
        }
      } else {
        setTab('terminal');
        emit('error', `No runner is available for ${language} files.`);
      }
    } catch (error) {
      emit(
        'error',
        error instanceof SyntaxError ? `Invalid JSON: ${error.message}` : errorMessage(error),
      );
      if (generationRef.current === generation) setTab('terminal');
    } finally {
      if (generationRef.current === generation) {
        runningRef.current = false;
        setRunning(false);
      }
    }
  }

  function command(value) {
    const raw = value.trim();
    if (!raw) return;
    if (raw === 'clear' || raw === 'cls') {
      setEntries([]);
      return;
    }
    append('command', raw);
    const [name, ...args] = raw.split(/\s+/);
    switch (name.toLowerCase()) {
      case 'help':
        append('info', 'Commands: help, files (ls), pwd, cat, run, clear, echo <text>');
        append(
          'info',
          'Run uses an isolated browser worker for JavaScript. HTML/CSS open Preview.',
        );
        break;
      case 'files':
      case 'ls':
        append(
          'stdout',
          files.length ? files.map((file) => file.name).join('  ') : 'No files yet.',
        );
        break;
      case 'pwd':
        append('stdout', `/workspace/${workspaceId}`);
        break;
      case 'cat':
        if (!activeFile || !documentState || (args.length && args.join(' ') !== activeFile.name))
          append(
            'error',
            'Open the file in the editor first, then use cat or cat <open filename>.',
          );
        else append('stdout', (getSource?.() ?? documentState.text.toString()) || '(empty file)');
        break;
      case 'echo':
        append('stdout', args.join(' '));
        break;
      case 'run':
        if (args.length && args.join(' ') !== activeFile?.name)
          append('error', 'Open that file in the editor before running it.');
        else void run(false);
        break;
      default:
        append('error', `Unknown project command: ${name}. Type help.`);
    }
    setTab('terminal');
  }

  return { entries, running, preview, tab, setTab, run, command };
}
