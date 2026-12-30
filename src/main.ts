import { Chess, type Move, type Square } from "chess.js";
import Peer, { type DataConnection } from "peerjs";
import { bestMove } from "./ai";
import "./style.css";

// Put your clips in public/videos/ using these names.
const VIDEOS: Record<string, string> = {
  p: "pawn-dies.mp4",
  n: "knight-dies.mp4",
  b: "bishop-dies.mp4",
  r: "rook-dies.mp4",
  q: "queen-dies.mp4",
  castle: "castle.mp4",
  promotion: "promotion.mp4",
  checkmate: "checkmate.mp4",
};
const GLYPHS: Record<string, string> = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const board = $("board");
const overlay = $("overlay");
const video = $<HTMLVideoElement>("video");

const game = new Chess();
let selected: Square | null = null;
type Mode = "offline" | "computer" | "friend";
type Result = "win" | "lose" | "draw" | "offline";
let mode: Mode = "offline";
let myColor: "w" | "b" = "w";
let busy = false;
let round = 0; // changes when a game is left, so old computer moves are ignored
let peer: Peer | null = null;
let conn: DataConnection | null = null;
let limit = 0; // milliseconds per player, 0 = unlimited
let spent = { w: 0, b: 0 };
let last = Date.now();
let ended = ""; // set when a game is stopped by time or forfeit
let drawPending = false;

function render(): void {
  const targets = selected ? game.moves({ square: selected, verbose: true }).map(m => m.to) : [];
  board.innerHTML = "";
  const flip = myColor === "b";
  const rows = game.board().map((row, r) => row.map((piece, f) => ({ piece, r, f })));
  const cells = rows.flat();
  if (flip) cells.reverse();
  cells.forEach(({ piece, r, f }) => {
      const name = ("abcdefgh"[f] + (8 - r)) as Square;
      const el = document.createElement("button");
      el.className = "sq";
      el.dataset.square = name;
      el.setAttribute("aria-label", piece ? `${name} ${piece.color}${piece.type}` : name);
      if ((r + f) % 2) el.classList.add("dark");
      const previous = game.history({ verbose: true }).at(-1);
      if (previous?.from === name) el.classList.add("from");
      if (game.isCheck() && piece?.type === "k" && piece.color === game.turn()) el.classList.add("check");
      if (name === selected) el.classList.add("selected");
      if (targets.includes(name)) el.classList.add("hint");
      if (piece) el.innerHTML = `<span class="piece ${piece.color}">${GLYPHS[piece.type]}\uFE0E</span>`;
      el.onclick = () => click(name);
      
      board.append(el);
  });
  const side = game.turn() === "w" ? "White" : "Black";
  for (const c of ["w", "b"] as const) {
    $(c === "w" ? "lostW" : "lostB").innerHTML = game.history({ verbose: true })
      .filter(m => m.captured && m.color !== c)
      .map(m => `<span class="piece ${c}">${GLYPHS[m.captured!]}\uFE0E</span>`).join("");
  }
  $("status").textContent = ended ? ended : game.isCheckmate()
    ? `Checkmate. ${side === "White" ? "Black" : "White"} wins.`
    : isOver() ? "Draw." : `${side} to move${game.isCheck() ? " (check)" : ""}`
      + (loneMoves() >= 0 ? `. ${30 - loneMoves()} moves left to checkmate` : "");
}

const find = (sq: string) => board.querySelector<HTMLElement>(`[data-square="${sq}"]`)!;

function slide(from: string, to: string): Promise<unknown> {
  const a = find(from).getBoundingClientRect();
  const target = find(to);
  const b = target.getBoundingClientRect();
  const piece = target.querySelector(".piece")!;
  return piece.animate(
    [{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: "none" }],
    { duration: 300, easing: "ease-in-out" }
  ).finished;
}

function eventFor(move: Move): string | undefined {
  if (game.isCheckmate()) return "checkmate";
  if (move.captured) return move.captured;
  if (move.promotion) return "promotion";
  if (move.flags.includes("k") || move.flags.includes("q")) return "castle";
  return undefined;
}

function closeVideo(): void {
  video.pause();
  overlay.hidden = true;
  if (drawPending) showDraw();
}

function playVideo(file: string): void {
  overlay.hidden = false;
  video.src = `videos/${file}`;
  video.play().catch(closeVideo); // missing or blocked video: carry on
}

async function perform(from: string, to: string): Promise<void> {
  const current = round;
  tick(); // add the thinking time to the player who is moving
  // Pawns promote to a queen automatically.
  const move = game.move({ from, to, promotion: "q" });
  busy = true;
  selected = null;
  render();

  const animations = [slide(move.from, move.to)];
  const rank = move.from[1];
  if (move.flags.includes("k")) animations.push(slide(`h${rank}`, `f${rank}`));
  if (move.flags.includes("q")) animations.push(slide(`a${rank}`, `d${rank}`));
  await Promise.all(animations).catch(() => {});
  if (current !== round) return;
  busy = false;

  const event = eventFor(move);
  if (event) playVideo(VIDEOS[event]);

  if (isOver()) {
    const winner = game.isCheckmate() ? move.color : null;
    save(!winner ? "draw" : mode === "offline" ? "offline" : winner === myColor ? "win" : "lose");
    render();
    if (!winner) announceDraw(loneMoves() >= 30 ? "No checkmate within 30 moves." : "");
  } else if (mode === "computer" && game.turn() !== myColor) {
    busy = true;
    setTimeout(() => {
      if (current !== round || ended) return;
      const reply = bestMove(game);
      void perform(reply.from, reply.to);
    }, 400);
  }
}

function click(square: Square): void {
  if (busy || isOver() || (mode !== "offline" && game.turn() !== myColor)) return;
  const legal = selected
    ? game.moves({ square: selected, verbose: true }).find(m => m.to === square)
    : undefined;
  if (!legal) {
    selected = game.get(square)?.color === game.turn() ? square : null;
    render();
    return;
  }
  tick();
  conn?.send({ from: legal.from, to: legal.to, spent: spent[game.turn()] });
  void perform(legal.from, legal.to);
}

// Screens
function show(id: string): void {
  document.querySelectorAll("section").forEach(s => (s.hidden = s.id !== id));
}

function newGame(next: Mode, color: "w" | "b" = "w"): void {
  round++;
  drawPending = false;
  mode = next;
  myColor = color;
  busy = false;
  selected = null;
  game.reset();
  closeVideo();
  spent = { w: 0, b: 0 };
  last = Date.now();
  ended = "";
  drawPending = false;
  layout();
  showClocks();
  show("game");
  render();
}

function leave(): void {
  round++;
  drawPending = false;
  peer?.destroy();
  peer = conn = null;
  $("invite").hidden = true;
  $("netmsg").textContent = "";
  closeVideo();
}

// Friend games: a direct browser-to-browser connection (PeerJS)
function connect(c: DataConnection, color: "w" | "b"): void {
  conn = c;
  if (color === "w") c.on("open", () => { c.send({ limit }); newGame("friend", "w"); });
  c.on("data", data => {
    const msg = data as { from: string; to: string; spent: number; limit?: number; timeout?: boolean; forfeit?: boolean };
    if (msg.limit !== undefined && color === "b") { limit = msg.limit; newGame("friend", "b"); return; }
    if (msg.timeout) { endOnTime(); return; }
    if (msg.forfeit) { forfeit(myColor === "w" ? "b" : "w"); return; }
    const { from, to } = msg;
    if (ended || game.turn() === myColor) return;
    spent[game.turn()] = msg.spent;
    last = Date.now();
    try { void perform(from, to); } catch { /* ignore illegal moves */ }
  });
  c.on("close", () => {
    if (conn !== c) return;
    busy = true;
    $("status").textContent = "Your friend left the game.";
  });
}

function startPeer(onReady: (p: Peer, id: string) => void): void {
  leave();
  show("online");
  $("netmsg").textContent = "Connecting...";
  const p = new Peer();
  peer = p;
  p.on("open", id => onReady(p, id));
  p.on("error", e => ($("netmsg").textContent = `Could not connect (${e.type}). Go back and try again.`));
}

function host(): void {
  startPeer((p, id) => {
    $<HTMLInputElement>("link").value = `${location.origin}${location.pathname}?join=${id}`;
    $("invite").hidden = false;
    $("netmsg").textContent = "Send this link to your friend and keep this page open.";
    p.on("connection", c => {
      if (conn) c.on("open", () => c.close());
      else connect(c, "w");
    });
  });
}

// Clocks and side panels
function layout(): void {
  const offline = mode === "offline";
  const put = (side: string, ids: string[]) => $(side).replaceChildren(...ids.map(id => $(id)));
  const parts = {
    left: offline ? ["clockB", "lostB", "ctrlB"] : ["lostB", "lostW"],
    right: offline ? ["clockW", "lostW", "ctrlW"] : ["clockB", "clockW", "ctrlW"],
  };
  // Park everything first so unused parts stay available.
  const park = $("game").lastElementChild!;
  park.append(...["clockW", "clockB", "lostW", "lostB", "ctrlW", "ctrlB"].map(id => $(id)));
  put("left", parts.left);
  put("right", parts.right);
}

function showClocks(): void {
  for (const c of ["w", "b"] as const) {
    const total = Math.floor(spent[c] / 1000);
    const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
    const el = $(c === "w" ? "clockW" : "clockB");
    el.textContent = `${c === "w" ? "White" : "Black"} ${mmss(total)}${limit ? ` / ${mmss(limit / 1000)}` : ""}`;
    el.classList.toggle("active", game.turn() === c && !isOver());
  }
}

// Moves made by the stronger side since the other side was left with only a king (-1 if not yet).
function loneMoves(): number {
  let count = -1;
  for (const m of game.history({ verbose: true })) {
    const lone = (fen: string, color: "w" | "b") =>
      fen.split(" ")[0].replace(color === "w" ? /[^A-Z]/g : /[^a-z]/g, "").toLowerCase() === "k";
    const other = m.color === "w" ? "b" : "w";
    if (count >= 0 && lone(m.before, other)) count++;
    else if (count < 0 && lone(m.after, other)) count = 0;
  }
  return count;
}

function isOver(): boolean {
  return !!ended || game.isGameOver() || loneMoves() >= 30;
}

function showDraw(): void {
  drawPending = false;
  const current = round;
  show("draw");
  setTimeout(() => {
    if (current !== round || $("draw").hidden) return;
    leave();
    show("home");
  }, 4000);
}

// Waits for a video to finish before showing the draw page.
function announceDraw(reason: string): void {
  $("why").textContent = reason;
  if (overlay.hidden) showDraw();
  else drawPending = true;
}

function endOnTime(): void {
  if (isOver()) return;
  ended = "Time is up. Draw.";
  selected = null;
  save("draw");
  render();
  drawPending = false;
  closeVideo();
  announceDraw("Time is up.");
}

function forfeit(loser: "w" | "b"): void {
  if (isOver()) return;
  const [name, other] = loser === "w" ? ["White", "Black"] : ["Black", "White"];
  ended = `${name} forfeited. ${other} wins.`;
  selected = null;
  save(mode === "offline" ? "offline" : loser === myColor ? "lose" : "win");
  render();
  showClocks();
}

function tick(): void {
  const now = Date.now();
  const passed = now - last;
  last = now;
  // Clocks stop on other screens, after the game, and while a video plays.
  if ($("game").hidden || isOver() || !overlay.hidden) return;
  if (mode === "friend" && !conn?.open) return;
  const turn = game.turn();
  spent[turn] += passed;
  if (limit && spent[turn] >= limit) {
    spent[turn] = limit;
    // In a friend game, only the player whose time ran out announces it.
    if (mode !== "friend" || turn === myColor) {
      conn?.send({ timeout: true });
      endOnTime();
    }
  }
  showClocks();
}
setInterval(tick, 200);

// History (saved in this browser)
const KEY = "video-chess-history";
const load = (): Result[] => {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as Result[]).filter(r => r !== "offline"); } catch { return []; }
};
function save(result: Result): void {
  if (mode === "offline") return; // offline games are not counted
  try { localStorage.setItem(KEY, JSON.stringify([...load(), result])); } catch { /* storage off */ }
}
function showStats(): void {
  const all = load();
  const count = (r: Result) => all.filter(x => x === r).length;
  const rate = (n: number) => (all.length ? `${Math.round((n / all.length) * 100)}%` : "0%");
  const rows: [string, string | number][] = [
    ["Games played", all.length], ["Matches won", count("win")], ["Matches lost", count("lose")],
    ["Draws", count("draw")], ["Win rate", rate(count("win"))], ["Lose rate", rate(count("lose"))],
  ];
  $("stats").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
}

video.onended = closeVideo;
video.onerror = closeVideo;
$("skip").onclick = closeVideo;
document.querySelectorAll<HTMLElement>("[data-go]").forEach(button => {
  button.onclick = () => {
    leave();
    if (button.dataset.go === "history") showStats();
    show(button.dataset.go!);
  };
});
let pick: "computer" | "friend" = "computer";
$("offline").onclick = () => { limit = 0; newGame("offline"); };
for (const id of ["computer", "friend"] as const) {
  $(id).onclick = () => { leave(); pick = id; show("time"); };
}
document.querySelectorAll<HTMLElement>("[data-min]").forEach(button => {
  button.onclick = () => {
    limit = Number(button.dataset.min) * 60000;
    if (pick === "computer") newGame("computer");
    else host();
  };
});
// The first click asks for confirmation; a second click within 5 seconds runs the action.
function confirmClick(button: HTMLButtonElement, question: string, needed: () => boolean, action: () => void): void {
  const label = button.textContent!;
  let timer = 0;
  const reset = () => { clearTimeout(timer); timer = 0; button.textContent = label; };
  button.onclick = () => {
    if (timer || !needed()) { reset(); action(); return; }
    button.textContent = question;
    timer = window.setTimeout(reset, 5000);
  };
}

const playing = () => !isOver() && (mode !== "friend" || !!conn?.open);

document.querySelectorAll<HTMLButtonElement>(".forfeit").forEach(button => {
  confirmClick(button, "Click again to forfeit", playing, () => {
    if (!playing()) return;
    if (mode === "friend") conn?.send({ forfeit: true });
    forfeit(mode === "offline" ? (button.dataset.side as "w" | "b") : myColor);
  });
});

const homeButton = document.querySelector<HTMLButtonElement>("#game .home")!;
confirmClick(homeButton, "Click again to leave", playing, () => { leave(); show("home"); });
$("clear").onclick = () => { localStorage.removeItem(KEY); showStats(); };
$("copy").onclick = async () => {
  const input = $<HTMLInputElement>("link");
  try {
    await navigator.clipboard.writeText(input.value);
    $("copy").textContent = "Copied";
  } catch {
    input.select(); // the person can then press Ctrl+C
  }
  setTimeout(() => ($("copy").textContent = "Copy Link"), 1500);
};
$("yes").onclick = () => { show("bye"); window.close(); };

const joinId = new URLSearchParams(location.search).get("join");
if (joinId) {
  history.replaceState(null, "", location.pathname);
  startPeer(p => connect(p.connect(joinId, { reliable: true }), "b"));
}

// Home page particles: 3 of each colour, pushed away on hover and drifting slowly back.
const SPOTS = [[8,12],[22,78],[15,45],[85,18],[78,82],[92,55],[30,10],[70,8],[10,88],[88,90],[25,30],[75,40]];
const fx = document.querySelector<HTMLElement>("#home .fx")!;
SPOTS.forEach(([x, y], i) => {
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.cssText = `left:${x}%;top:${y}%;--c:${["#ff3b3b", "#3b82ff", "#2ee66b", "#ffffff"][i % 4]}`;
  let timer = 0;
  dot.onpointerenter = () => {
    const angle = Math.random() * Math.PI * 2;
    dot.classList.add("pushed");
    dot.style.transform = `translate(${Math.cos(angle) * 90}px, ${Math.sin(angle) * 90}px)`;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      dot.classList.remove("pushed");
      dot.style.transform = "";
    }, 500);
  };
  fx.append(dot);
});

// Pixel wave: spreads out from the buttons for 5 seconds, then returns for 5 seconds.
const canvas = document.querySelector<HTMLCanvasElement>(".wave")!;
const pen = canvas.getContext("2d")!;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let screenId = "";
let since = 0;
// white, red, orange, yellow, green, cyan, blue, purple, pink
const COLORS = ["#ffffff", "#ff3b3b", "#ff8c1a", "#ffe033", "#2ee66b", "#22d3ee", "#3b82ff", "#a855f7", "#ff4fa3"];
let colorIndex = 0;
let waveOut = false;
function drawWave(time: number): void {
  requestAnimationFrame(drawWave);
  const screen = document.querySelector<HTMLElement>("#home:not([hidden]), #online:not([hidden]), #time:not([hidden]), #draw:not([hidden])");
  canvas.hidden = !screen;
  if (!screen) { screenId = ""; return; }
  if (screen.id !== screenId) { screenId = screen.id; since = time; } // start at the buttons
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  pen.clearRect(0, 0, w, h);
  const boxes = Array.from(screen.querySelectorAll("button")).map(b => b.getBoundingClientRect()).filter(b => b.width);
  const phase = calm ? 0.25 : (1 - Math.cos(((time - since) / 5000) * Math.PI)) / 2;
  const radius = phase * (Math.hypot(w, h) / 2 + 80);
  // Switch color while the wave is off the screen, so it comes back in the new one.
  if (phase > 0.99 && !waveOut) { colorIndex = (colorIndex + 1) % COLORS.length; waveOut = true; }
  if (phase < 0.5) waveOut = false;
  pen.fillStyle = COLORS[colorIndex];
  for (let x = 6; x < w; x += 12) {
    for (let y = 6; y < h; y += 12) {
      // Distance to the nearest button, and the direction away from it.
      let distance = Infinity, dx = 0, dy = 0;
      for (const b of boxes) {
        const ox = x - Math.max(b.left, Math.min(x, b.right));
        const oy = y - Math.max(b.top, Math.min(y, b.bottom));
        const d = Math.hypot(ox, oy);
        if (d < distance) { distance = d; dx = ox; dy = oy; }
      }
      const strength = Math.max(0, 1 - Math.abs(distance - radius) / 90);
      if (!strength || !distance) continue; // nothing is drawn inside a button
      const push = (strength * 10) / distance;
      pen.globalAlpha = strength * 0.4;
      pen.fillRect(x + dx * push, y + dy * push, 3, 3);
    }
  }
}
requestAnimationFrame(drawWave);
