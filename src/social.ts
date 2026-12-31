// Text chat and voice for friend games.
import type Peer from "peerjs";
import type { DataConnection, MediaConnection } from "peerjs";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Mic = "mute" | "push" | "auto";
let peer: Peer | null = null;
let conn: DataConnection | null = null;
let stream: MediaStream | null = null;
let call: MediaConnection | null = null;
let mode: Mic = "mute";
let session = 0;
const speaker = new Audio();

function setLive(live: boolean): void {
  stream?.getAudioTracks().forEach(t => (t.enabled = live));
  $("talk").classList.toggle("on", live && mode === "push");
  $("micBtn").classList.toggle("on", live);
}

async function setMic(next: Mic): Promise<void> {
  mode = next;
  $("micMenu").hidden = true;
  $("talk").hidden = next !== "push";
  document.querySelectorAll<HTMLElement>("[data-mic]").forEach(b => b.classList.toggle("on", b.dataset.mic === next));
  setLive(false);
  if (next === "mute") return;
  if (!stream) {
    const current = session;
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
      // Left the game, or already got a microphone, while waiting for permission.
      if (current !== session || stream) { got.getTracks().forEach(t => t.stop()); }
      else {
        stream = got;
        if (peer && conn) call = peer.call(conn.peer, stream);
      }
      if (current !== session) return;
    } catch {
      addChat("Game", "Microphone is blocked or not available.");
      void setMic("mute");
      return;
    }
  }
  setLive(mode === "auto");
}

export function listenForVoice(p: Peer, friendId: string): void {
  p.on("call", incoming => {
    if (incoming.peer !== friendId) return incoming.close();
    incoming.answer();
    incoming.on("stream", remote => {
      speaker.srcObject = remote;
      // If the browser blocks sound, start it on the next click.
      speaker.play().catch(() => addEventListener("pointerdown", () => void speaker.play(), { once: true }));
    });
  });
}

export function addChat(from: string, text: string): void {
  const line = document.createElement("div");
  line.textContent = `${from}: ${text}`;
  $("log").append(line);
  $("log").scrollTop = $("log").scrollHeight;
  if ($("chat").hidden) $("chatBtn").textContent = "💬 •";
}

export function showSocial(on: boolean, p: Peer | null, c: DataConnection | null): void {
  peer = p;
  conn = c;
  $("social").hidden = !on;
}

export function stopSocial(): void {
  session++;
  stream?.getTracks().forEach(t => t.stop());
  call?.close();
  stream = null;
  call = null;
  speaker.srcObject = null;
  void setMic("mute");
  $("chat").hidden = true;
  $("log").textContent = "";
  $("chatBtn").textContent = "💬";
  $("social").hidden = true;
}

$("chatBtn").onclick = () => {
  $("chat").hidden = !$("chat").hidden;
  $("micMenu").hidden = true;
  $("chatBtn").textContent = "💬";
};
$("micBtn").onclick = () => { $("micMenu").hidden = !$("micMenu").hidden; $("chat").hidden = true; };
document.querySelectorAll<HTMLElement>("[data-mic]").forEach(b => (b.onclick = () => void setMic(b.dataset.mic as Mic)));
$<HTMLInputElement>("msg").onkeydown = e => {
  const input = $<HTMLInputElement>("msg");
  const text = input.value.trim();
  if (e.key !== "Enter" || !text || !conn?.open) return;
  conn.send({ chat: text });
  addChat("You", text);
  input.value = "";
};
const talk = $("talk");
talk.onpointerdown = e => { talk.setPointerCapture(e.pointerId); setLive(true); };
talk.onpointerup = talk.onpointercancel = talk.onlostpointercapture = () => setLive(false);
