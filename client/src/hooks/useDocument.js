import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { SocketYProvider } from '../collaboration/socket-provider';

export function useDocument(socket, file, user) {
  const docs = useRef(new Map());
  const [documentState, setDocumentState] = useState(null);
  const fileId = file?.id;
  useEffect(() => {
    if (!fileId || !socket) {
      setDocumentState(null);
      return undefined;
    }
    const registry = docs.current;
    let entry = registry.get(fileId);
    if (!entry) {
      const doc = new Y.Doc();
      const provider = new SocketYProvider(socket, fileId, doc, user);
      entry = { fileId, socket, doc, provider, text: doc.getText('content'), refs: 0 };
      registry.set(fileId, entry);
    }
    entry.refs += 1;
    setDocumentState(entry);
    return () => {
      entry.refs -= 1;
      if (entry.refs === 0) {
        entry.provider.destroy();
        entry.doc.destroy();
        registry.delete(fileId);
      }
    };
  }, [fileId, socket, user]);
  return documentState?.fileId === fileId && documentState?.socket === socket
    ? documentState
    : null;
}
