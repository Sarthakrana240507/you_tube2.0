import type Peer from "peerjs";
import type { MediaConnection } from "peerjs";
import { Circle, Download, Mic, MicOff, Monitor, PhoneOff, Share2, Video, VideoOff } from "lucide-react";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface CallProps {
  myId: string;
  friendId?: string;
}

const getCamera = () => navigator.mediaDevices.getUserMedia({ video: true, audio: true });
const stopTracks = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

export default function VideoCall({ myId, friendId = "" }: CallProps) {
  const router = useRouter();
  const myVideoRef = useRef<HTMLVideoElement>(null);
  const friendVideoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<{ startRecording(): void; stopRecording(cb: () => void): void; getBlob(): Blob } | null>(null);
  const callRef = useRef<MediaConnection | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [target, setTarget] = useState(friendId);
  const [hasStream, setHasStream] = useState(false);
  const [connected, setConnected] = useState(false);
  const [recording, setRecording] = useState(false);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [sharing, setSharing] = useState(false);

  const showStream = (stream: MediaStream) => {
    streamRef.current = stream;
    if (myVideoRef.current) myVideoRef.current.srcObject = stream;
    setHasStream(true);
  };

  const attach = (call: MediaConnection) => {
    callRef.current = call;
    call.on("stream", (remote) => {
      if (friendVideoRef.current) friendVideoRef.current.srcObject = remote;
      setConnected(true);
    });
    call.on("close", () => setConnected(false));
    call.on("error", () => toast.error("Call failed or the other person is not available"));
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { default: PeerClient } = await import("peerjs");
      let stream: MediaStream;
      try {
        stream = await getCamera();
      } catch {
        toast.error("Could not access the camera or microphone");
        return;
      }
      if (cancelled) return stopTracks(stream);
      showStream(stream);
      const peer = new PeerClient(myId);
      peerRef.current = peer;
      peer.on("call", (incoming) => {
        incoming.answer(streamRef.current ?? undefined);
        attach(incoming);
      });
      peer.on("error", (error) => toast.error(`Call service: ${error.type}`));
    })();

    return () => {
      cancelled = true;
      peerRef.current?.destroy();
      stopTracks(streamRef.current);
    };
  }, [myId]);

  const startCall = () => {
    if (!peerRef.current || !streamRef.current || !target.trim()) return;
    toast.info("Calling...");
    attach(peerRef.current.call(target.trim(), streamRef.current));
  };

  const swapStream = (stream: MediaStream) => {
    const previous = streamRef.current;
    showStream(stream);
    const sender = callRef.current?.peerConnection?.getSenders().find((s) => s.track?.kind === "video");
    sender?.replaceTrack(stream.getVideoTracks()[0]);
    stopTracks(previous);
    setMuted(false);
    setVideoOff(false);
  };

  const backToCamera = async () => {
    swapStream(await getCamera());
    setSharing(false);
  };

  const toggleScreenShare = async () => {
    try {
      if (sharing) return await backToCamera();
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screen.getVideoTracks()[0].onended = () => void backToCamera();
      swapStream(screen);
      setSharing(true);
    } catch (error) {
      console.warn("Screen share was not started:", error);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stopRecording(() => {
        const url = URL.createObjectURL(recorderRef.current!.getBlob());
        const link = document.createElement("a");
        link.href = url;
        link.download = `YourTube-Session-${Date.now()}.webm`;
        link.click();
        URL.revokeObjectURL(url);
        setRecording(false);
        toast.success("Recording saved to your device");
      });
    } else if (streamRef.current) {
      const RecordRTC = (await import("recordrtc")).default;
      recorderRef.current = new RecordRTC(streamRef.current, { type: "video", mimeType: "video/webm" });
      recorderRef.current!.startRecording();
      setRecording(true);
      toast.success("Recording started");
    }
  };

  const toggleTracks = (kind: "audio" | "video") => {
    streamRef.current?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = !t.enabled));
    if (kind === "audio") setMuted((v) => !v);
    else setVideoOff((v) => !v);
  };

  const button = "rounded-2xl p-3 transition-colors disabled:opacity-40";
  const tone = (on: boolean) => `${button} ${on ? "bg-red-600" : "bg-white/10 hover:bg-white/20"}`;

  return (
    <div role="dialog" aria-label="Video call" className="fixed inset-0 z-50 flex flex-col items-center gap-6 overflow-y-auto bg-black p-4 text-white">
      <div className="flex w-full max-w-6xl flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Video call</h2>
        <p className="font-mono text-xs opacity-60">Your ID: {myId}</p>
      </div>

      <div className="grid w-full max-w-6xl grid-cols-1 gap-4 md:grid-cols-2">
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-zinc-900">
          <video ref={friendVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
          {!connected && <p className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">Waiting for connection...</p>}
        </div>
        <div className="relative aspect-video overflow-hidden rounded-2xl bg-zinc-900">
          <video ref={myVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
          <span className="absolute bottom-3 left-3 rounded-full bg-black/50 px-3 py-1 text-xs">You {muted && "(muted)"}</span>
        </div>
      </div>

      <input
        aria-label="Friend's call ID"
        placeholder="Friend's call ID"
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        className="w-full max-w-sm rounded-lg border border-white/20 bg-transparent px-3 py-2 text-sm"
      />

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button aria-label="Toggle microphone" disabled={!hasStream} onClick={() => toggleTracks("audio")} className={tone(muted)}>
          {muted ? <MicOff /> : <Mic />}
        </button>
        <button aria-label="Toggle camera" disabled={!hasStream} onClick={() => toggleTracks("video")} className={tone(videoOff)}>
          {videoOff ? <VideoOff /> : <Video />}
        </button>
        <button disabled={!hasStream || !target.trim()} onClick={startCall} className={`${button} flex items-center gap-2 bg-blue-600 px-5 font-bold`}>
          <Share2 /> Start call
        </button>
        <button aria-label="Share screen" disabled={!hasStream} onClick={toggleScreenShare} className={tone(sharing)}>
          <Monitor />
        </button>
        <button aria-label="Record" disabled={!hasStream} onClick={toggleRecording} className={tone(recording)}>
          {recording ? <Download /> : <Circle fill="currentColor" />}
        </button>
        <button aria-label="Leave call" onClick={() => router.back()} className={`${button} bg-zinc-600 hover:bg-red-600`}>
          <PhoneOff />
        </button>
      </div>
      <p className="text-xs text-zinc-500">Calls connect directly between browsers (WebRTC).</p>
    </div>
  );
}
