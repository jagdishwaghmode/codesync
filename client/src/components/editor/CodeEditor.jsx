import { useCallback, useEffect, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import { MonacoBinding } from 'y-monaco';
import { useTheme } from '../../context/ThemeContext';

loader.config({ monaco });

export default function CodeEditor({ documentState, file, readOnly, onEditorReady }) {
  const { theme } = useTheme();
  const bindingRef = useRef(null);
  useEffect(() => () => bindingRef.current?.destroy(), []);
  const attach = useCallback(
    (editor) => {
      if (!documentState || !editor.getModel()) return undefined;
      bindingRef.current?.destroy();
      onEditorReady?.(editor, file.id, documentState.doc);
      bindingRef.current = new MonacoBinding(
        documentState.text,
        editor.getModel(),
        new Set([editor]),
        documentState.provider.awareness,
      );
    },
    [documentState, file.id, onEditorReady],
  );
  if (!file) return <div className="editor-placeholder">Choose a file to start editing.</div>;
  return (
    <div className="editor-canvas">
      <Editor
        key={`${file.id}:${documentState.doc.clientID}`}
        path={file.id}
        height="100%"
        language={file.language}
        theme={theme === 'dark' ? 'vs-dark' : 'vs'}
        onMount={attach}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 14,
          automaticLayout: true,
          scrollBeyondLastLine: false,
          tabSize: 2,
          padding: { top: 18 },
        }}
      />
    </div>
  );
}
