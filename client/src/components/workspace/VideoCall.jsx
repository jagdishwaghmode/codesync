import { useCallback, useEffect, useRef, useState } from 'react';
import { Video, VideoOff, Mic, MicOff, PhoneOff } from 'lucide-react';

function VideoTile({ stream, label, muted = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const video = ref.current;
    if (video) video.srcObject = stream;
    return () => {
      if (video) video.srcObject = null;
    };
  }, [stream]);
  return (
    <div className="video-tile">
      <video ref={ref} autoPlay playsInline muted={muted} />
      <span>{label}</span>
    </div>
  );
}

export default function VideoCall({ socket, workspaceId, username }) {
  const [local, setLocal] = useState(null);
  const [peers, setPeers] = useState([]);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const connections = useRef(new Map());
  const candidates = useRef(new Map());
  const names = useRef(new Map());
  const localRef = useRef(null);

  const stop = useCallback(
    (emit = true) => {
      if (emit && socket?.connected) socket.emit('call:leave', { workspaceId });
      for (const connection of connections.current.values()) connection.close();
      connections.current.clear();
      candidates.current.clear();
      names.current.clear();
      localRef.current?.getTracks().forEach((track) => track.stop());
      localRef.current = null;
      setLocal(null);
      setPeers([]);
      setMicOn(true);
      setCameraOn(true);
    },
    [socket, workspaceId],
  );

  const connect = useCallback(
    (id, name) => {
      if (name !== 'Member') names.current.set(id, name);
      if (connections.current.has(id)) return connections.current.get(id);
      const connection = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      connections.current.set(id, connection);
      localRef.current
        ?.getTracks()
        .forEach((track) => connection.addTrack(track, localRef.current));
      connection.onicecandidate = ({ candidate }) => {
        if (candidate)
          socket.emit('call:signal', {
            workspaceId,
            to: id,
            type: 'ice',
            data: JSON.stringify(candidate),
          });
      };
      connection.ontrack = ({ streams }) => {
        setPeers((current) => [
          ...current.filter((peer) => peer.id !== id),
          { id, name: names.current.get(id) || name, stream: streams[0] },
        ]);
      };
      connection.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(connection.connectionState)) {
          connection.close();
          connections.current.delete(id);
          setPeers((current) => current.filter((peer) => peer.id !== id));
        }
      };
      return connection;
    },
    [socket, workspaceId],
  );

  useEffect(() => {
    if (!socket) return undefined;
    const joined = ({ id, username: name }) => {
      if (localRef.current) connect(id, name);
    };
    const left = ({ id }) => {
      connections.current.get(id)?.close();
      connections.current.delete(id);
      candidates.current.delete(id);
      names.current.delete(id);
      setPeers((current) => current.filter((peer) => peer.id !== id));
    };
    const signal = async ({ from, type, data }) => {
      if (!localRef.current) return;
      try {
        const connection = connect(from, 'Member');
        if (type === 'offer') {
          await connection.setRemoteDescription(JSON.parse(data));
          for (const candidate of candidates.current.get(from) || [])
            await connection.addIceCandidate(candidate);
          candidates.current.delete(from);
          await connection.setLocalDescription(await connection.createAnswer());
          socket.emit('call:signal', {
            workspaceId,
            to: from,
            type: 'answer',
            data: JSON.stringify(connection.localDescription),
          });
        } else if (type === 'answer') {
          await connection.setRemoteDescription(JSON.parse(data));
          for (const candidate of candidates.current.get(from) || [])
            await connection.addIceCandidate(candidate);
          candidates.current.delete(from);
        } else if (type === 'ice') {
          const candidate = JSON.parse(data);
          if (connection.remoteDescription) await connection.addIceCandidate(candidate);
          else candidates.current.set(from, [...(candidates.current.get(from) || []), candidate]);
        }
      } catch {
        setError('The video connection could not be established. Try rejoining.');
      }
    };
    const disconnected = () => stop(false);
    socket.on('call:peer-joined', joined);
    socket.on('call:peer-left', left);
    socket.on('call:signal', signal);
    socket.on('disconnect', disconnected);
    return () => {
      socket.off('call:peer-joined', joined);
      socket.off('call:peer-left', left);
      socket.off('call:signal', signal);
      socket.off('disconnect', disconnected);
      stop();
    };
  }, [socket, workspaceId, connect, stop]);

  async function join() {
    if (!socket?.connected || joining) return;
    setJoining(true);
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      localRef.current = stream;
      const response = await new Promise((resolve) =>
        socket
          .timeout(5000)
          .emit('call:join', { workspaceId }, (failure, result) =>
            resolve(failure ? null : result),
          ),
      );
      if (!response?.success)
        throw new Error(response?.error?.message || 'Unable to join the call.');
      setLocal(stream);
      for (const peer of response.data) {
        const connection = connect(peer.id, peer.username);
        await connection.setLocalDescription(await connection.createOffer());
        socket.emit('call:signal', {
          workspaceId,
          to: peer.id,
          type: 'offer',
          data: JSON.stringify(connection.localDescription),
        });
      }
    } catch (failure) {
      stop();
      setError(
        failure.name === 'NotAllowedError'
          ? 'Allow camera and microphone access to join.'
          : failure.message,
      );
    } finally {
      setJoining(false);
    }
  }

  return (
    <section className="video-call" aria-label="Workspace video call">
      <div className="video-call-heading">
        <strong>Video call</strong>
        {local ? (
          <button className="button secondary" onClick={() => stop()}>
            <PhoneOff size={16} /> Leave call
          </button>
        ) : (
          <button
            className="button secondary"
            disabled={!socket?.connected || joining}
            onClick={join}
          >
            <Video size={16} /> {joining ? 'Joining…' : 'Join call'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!local && (
        <div className="video-empty">
          <Video size={28} />
          <span>Join the call to work together face to face.</span>
        </div>
      )}
      {local && (
        <>
          <div className="video-grid">
            <VideoTile stream={local} label={`${username} (you)`} muted />
            {peers.map((peer) => (
              <VideoTile key={peer.id} stream={peer.stream} label={peer.name} />
            ))}
          </div>
          <div className="video-controls">
            <button
              className="button secondary"
              onClick={() => {
                local.getAudioTracks().forEach((track) => {
                  track.enabled = !micOn;
                });
                setMicOn(!micOn);
              }}
            >
              {micOn ? <Mic size={16} /> : <MicOff size={16} />}
              {micOn ? 'Mute' : 'Unmute'}
            </button>
            <button
              className="button secondary"
              onClick={() => {
                local.getVideoTracks().forEach((track) => {
                  track.enabled = !cameraOn;
                });
                setCameraOn(!cameraOn);
              }}
            >
              {cameraOn ? <Video size={16} /> : <VideoOff size={16} />}
              {cameraOn ? 'Camera off' : 'Camera on'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
