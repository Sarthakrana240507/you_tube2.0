declare module "recordrtc" {
  export default class RecordRTC {
    constructor(stream: MediaStream, options: { type: "video"; mimeType: "video/webm" });
    startRecording(): void;
    stopRecording(callback: () => void): void;
    getBlob(): Blob;
  }
}
