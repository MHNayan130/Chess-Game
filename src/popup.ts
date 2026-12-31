const el = document.getElementById("popup")!;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
// Start and end of each slash, in percent of the page.
const LINES = [[0,50,100,50],[50,0,50,100],[0,0,100,100],[100,0,0,100]];
const SWORD = `<svg viewBox="0 0 80 260"><defs><linearGradient id="steel"><stop stop-color="#5d6b7c"/><stop offset=".55" stop-color="#eef4fa"/><stop offset="1" stop-color="#8795a8"/></linearGradient></defs>
<path d="M22 260V95Q24 40 66 4Q70 70 56 130V260Z" fill="url(#steel)"/><path d="M40 260V100Q42 60 60 26" stroke="#56657a" stroke-width="3" fill="none"/>
<path d="M66 4Q69 45 62 82Q55 66 52 84Q49 62 40 62Q50 26 66 4Z" fill="#8d0010"/><circle cx="46" cy="98" r="5" fill="#8d0010"/><circle cx="36" cy="120" r="3" fill="#8d0010"/></svg>`;

export const isOpen = () => !el.hidden;
let timer = 0;
export const closePopup = () => { clearTimeout(timer); el.hidden = true; el.innerHTML = ""; };

function add(tag: string, className: string, css: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.style.cssText = css;
  el.append(node);
  return node;
}

function blood(className: string, viewBox: string, shapes: string, css: string): void {
  add("div", className, css).innerHTML = `<svg viewBox="${viewBox}">${shapes}</svg>`;
}

// An irregular splash with smaller specks flung around it.
function splat(x: number, y: number, size: number, delay: number): void {
  const points = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2;
    const r = i % 5 === 0 ? rand(26, 40) : rand(13, 25);
    return `${50 + Math.cos(angle) * r},${50 + Math.sin(angle) * r}`;
  });
  let shapes = `<polygon points="${points.join(" ")}" stroke-linejoin="round" stroke-width="5"/>`;
  for (let i = 0; i < 11; i++) {
    const angle = rand(0, Math.PI * 2), r = rand(32, 48);
    shapes += `<circle cx="${50 + Math.cos(angle) * r}" cy="${50 + Math.sin(angle) * r}" r="${rand(0.8, 4.5)}"/>`;
  }
  blood("splat", "0 0 100 100", shapes, `left:${x}%;top:${y}%;width:${size}px;animation-delay:${delay}s`);
}

// A thick run of blood ending in a heavy bead, growing downward.
function drip(x: number, y: number, length: number, delay: number): void {
  const end = length - 9;
  const shapes = `<path d="M0 0Q14 3 17 16L18.5 ${end}Q13 ${length - 7} 14 ${length - 5}A6 6 0 1 0 26 ${length - 5}Q27 ${length - 7} 21.5 ${end}L23 16Q26 3 40 0Z"/>
<path d="M18 ${length - 7}v4" stroke="#ff8a8a" stroke-width="1.5" stroke-linecap="round"/>`;
  blood("drip", `0 0 40 ${length}`, shapes, `left:calc(${x}% - 20px);top:${y}%;width:40px;height:${length}px;animation-delay:${delay}s`);
}

export function showPopup(text: string, slashes: number, buttons: [string, () => void][]): void {
  closePopup();
  el.hidden = false;
  el.classList.toggle("plain", !slashes); // checkmate and win pages
  timer = window.setTimeout(closePopup, 5000);
  for (let i = 0; i < (slashes ? 22 : 0); i++) splat(rand(0, 94), rand(0, 90), rand(30, 130), rand(0.2, 1.8));
  LINES.slice(0, slashes).forEach(([x1, y1, x2, y2], n) => {
    const delay = n * 350;
    const w = innerWidth, h = innerHeight;
    const dx = ((x2 - x1) / 100) * w, dy = ((y2 - y1) / 100) * h;
    // A thin glowing cut, pointed at both ends, drawn from start to end.
    const cut = add("div", "cut", `left:${x1}%;top:${y1}%;width:${Math.hypot(dx, dy)}px;rotate:${Math.atan2(dy, dx)}rad`);
    cut.animate([{ clipPath: "inset(-30px 100% -30px 0)" }, { clipPath: "inset(-30px 0 -30px 0)" }], { duration: 400, delay, easing: "ease-in", fill: "both" });
    const sword = add("div", "blade", "");
    sword.innerHTML = SWORD;
    const at = (x: number, y: number) => ({ left: `${x}%`, top: `${y}%`, opacity: 1 });
    sword.animate([at(x1, y1), at(x2, y2)], { duration: 400, delay, easing: "ease-in" });
    for (let i = 1; i < 9; i++) {
      const t = i / 9 + rand(-0.03, 0.03);
      drip(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, rand(40, 190), (delay + t * 400) / 1000);
    }
  });
  add("h2", "", "").textContent = text;
  const row = add("div", "actions", "");
  for (const [label, action] of buttons) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => { closePopup(); action(); };
    row.append(b);
  }
}

