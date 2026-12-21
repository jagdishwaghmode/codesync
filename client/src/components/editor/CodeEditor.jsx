import { useCallback } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import { MonacoBinding } from 'y-monaco';
import { useTheme } from '../../context/ThemeContext';

loader.config({ monaco });

export default function CodeEditor({ documentState, file, readOnly }) {
  const { theme } = useTheme();
  const attach = useCallback(
    (editor) => {
      if (!documentState || !editor.getModel()) return undefined;
      const binding = new MonacoBinding(
        documentState.text,
        editor.getModel(),
        new Set([editor]),
        documentState.provider.awareness,
      );
      return () => binding.destroy();
    },
    [documentState],
  );
  if (!file) return <div className="editor-placeholder">Choose a file to start editing.</div>;
  return (
    <div className="editor-canvas">
      <Editor
        key={file.id}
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
