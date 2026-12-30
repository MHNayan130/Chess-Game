import { Chess } from "chess.js";

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Score from the point of view of the side to move.
function score(game: Chess): number {
  let total = 0;
  game.board().forEach((row, r) => row.forEach((p, f) => {
    if (!p) return;
    const centre = p.type === "k" ? 0 : 14 - 2 * (Math.abs(3.5 - r) + Math.abs(3.5 - f));
    total += (p.color === game.turn() ? 1 : -1) * (VALUE[p.type] + centre);
  }));
  return total;
}

function search(game: Chess, depth: number, alpha: number, beta: number): number {
  if (depth === 0) return score(game);
  const moves = game.moves({ verbose: true });
  if (!moves.length) return game.isCheck() ? -100000 - depth : 0;
  moves.sort((a, b) => Number(!!b.captured) - Number(!!a.captured));
  for (const m of moves) {
    game.move(m);
    const value = -search(game, depth - 1, -beta, -alpha);
    game.undo();
    if (value >= beta) return beta;
    alpha = Math.max(alpha, value);
  }
  return alpha;
}

export function bestMove(game: Chess) {
  let best = -Infinity;
  const choices = game.moves({ verbose: true }).map(m => {
    game.move(m);
    const value = game.isDraw() ? 0 : -search(game, 2, -Infinity, Infinity);
    game.undo();
    best = Math.max(best, value);
    return { m, value };
  }).filter(c => c.value === best);
  return choices[Math.floor(Math.random() * choices.length)].m;
}
