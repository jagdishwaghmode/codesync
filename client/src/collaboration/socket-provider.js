import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';

export class SocketYProvider {
  constructor(socket, fileId, doc, user) {
    this.socket = socket;
    this.fileId = fileId;
    this.doc = doc;
    this.awareness = new Awareness(doc);
    this.destroyed = false;
    this.synced = false;
    this.userState = {
      name: user.username,
      color: colorFor(user.id),
      colorLight: `${colorFor(user.id)}55`,
    };
    this.awareness.setLocalStateField('user', this.userState);
    this.onUpdate = (update, origin) => {
      if (origin !== this && this.socket.connected)
        this.socket.emit('document:update', { fileId: this.fileId, update }, () => {});
    };
    this.onAwareness = ({ added, updated, removed }, origin) => {
      if (origin === this) return;
      const changed = [...added, ...updated, ...removed].filter((id) => id !== this.doc.clientID);
      if (changed.length && this.socket.connected)
        this.socket.emit(
          'document:awareness',
          { fileId: this.fileId, update: encodeAwarenessUpdate(this.awareness, changed) },
          () => {},
        );
    };
    this.doc.on('update', this.onUpdate);
    this.awareness.on('update', this.onAwareness);
    this.handleSync = ({ fileId, state }) => {
      if (fileId === this.fileId) {
        Y.applyUpdate(this.doc, new Uint8Array(state), this);
        this.synced = true;
      }
    };
    this.handleUpdate = ({ fileId, update }) => {
      if (fileId === this.fileId) Y.applyUpdate(this.doc, new Uint8Array(update), this);
    };
    this.handleAwareness = ({ fileId, update }) => {
      if (fileId === this.fileId)
        applyAwarenessUpdate(this.awareness, new Uint8Array(update), this);
    };
    this.handleDisconnect = () => {
      this.synced = false;
      removeAwarenessStates(this.awareness, [this.doc.clientID], 'disconnect');
    };
    this.handleConnect = () => this.join();
    socket.on('document:sync', this.handleSync);
    socket.on('document:update', this.handleUpdate);
    socket.on('document:awareness', this.handleAwareness);
    socket.on('disconnect', this.handleDisconnect);
    socket.on('connect', this.handleConnect);
    if (socket.connected) this.join();
  }
  join() {
    this.socket.emit(
      'document:join',
      { fileId: this.fileId, stateVector: Y.encodeStateVector(this.doc) },
      (response) => {
        if (response?.success && response.data?.state) {
          this.awareness.setLocalStateField('user', this.userState);
          this.handleSync({ fileId: this.fileId, state: response.data.state });
          // Include local operations made while disconnected; state-vector sync alone
          // only asks the server for changes missing from this client.
          this.socket.emit('document:update', {
            fileId: this.fileId,
            update: Y.encodeStateAsUpdate(this.doc),
          });
        }
      },
    );
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.socket.emit('document:leave', { fileId: this.fileId });
    this.doc.off('update', this.onUpdate);
    this.awareness.off('update', this.onAwareness);
    this.socket.off('document:sync', this.handleSync);
    this.socket.off('document:update', this.handleUpdate);
    this.socket.off('document:awareness', this.handleAwareness);
    this.socket.off('disconnect', this.handleDisconnect);
    this.socket.off('connect', this.handleConnect);
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'destroy');
    this.awareness.destroy();
  }
}

function colorFor(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return ['#b497ff', '#55d6be', '#ffad66', '#68c5ff', '#fa80a0', '#c6dc73'][Math.abs(hash) % 6];
}
