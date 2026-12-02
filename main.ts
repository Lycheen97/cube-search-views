import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import min2phase from "./vendor/min2phase.cjs";

const faces = "URFDLB";
// From outside each face, list its outward normal, right, and downward directions.
const frames = [
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
  [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]
];
const stickers = frames.flatMap(([normal, right, down]) =>
  Array.from({ length: 9 }, (_, i) => ({
    normal,
    position: normal.map((value, axis) =>
      value + (i % 3 - 1) * right[axis] + (Math.floor(i / 3) - 1) * down[axis])
  }))
);
const stickerIndex = new Map(stickers.map(({ normal, position }, i) =>
  [normal.join(",") + "/" + position.join(","), i]));

function makeView(rotate, reflected = false) {
  const toNewIndex = stickers.map(({ normal, position }) =>
    stickerIndex.get(rotate(normal).join(",") + "/" + rotate(position).join(",")));
  const toNewFace = new Map();
  const toOldFace = new Map();
  for (let i = 0; i < 6; i++) {
    const turned = faces[Math.floor(toNewIndex[i * 9 + 4] / 9)];
    toNewFace.set(faces[i], turned);
    toOldFace.set(turned, faces[i]);
  }
  return {
    cube(original) {
      const turned = new Array(54);
      for (let i = 0; i < 54; i++) turned[toNewIndex[i]] = toNewFace.get(original[i]);
      return turned.join("");
    },
    moves(moves) {
      return moves.map(move => {
        const suffix = !reflected || move.endsWith("2") ? move.slice(1) : move.length === 1 ? "'" : "";
        return toOldFace.get(move[0]) + suffix;
      });
    }
  };
}

const views = [
  ([x, y, z]) => [x, y, z],
  ([x, y, z]) => [z, y, -x],
  ([x, y, z]) => [x, -y, -z],
  ([x, y, z]) => [-y, x, z],
  ([x, y, z]) => [-x, y, -z],
  ([x, y, z]) => [x, z, -y],
  ([x, y, z]) => [-x, -y, z],
  ([x, y, z]) => [y, -x, z]
].map(rotate => makeView(rotate));

const reflectedViews = [
  ([x, y, z]) => [-x, y, z],
  ([x, y, z]) => [x, -y, z],
  ([x, y, z]) => [z, y, x]
].map(rotate => makeView(rotate, true));

// A physical face turn moves the stickers on one layer. The labels keep their
// colors, unlike the whole-cube views above, which rename the centers too.
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
const firstTurns = [];
for (let power = 1; power <= 3; power++) {
  for (let face = 0; face < 6; face++) {
    const n = frames[face][0];
    function rotate(v) {
      for (let step = 0; step < power; step++) {
        const d = dot(n, v);
        const [x, y, z] = v;
        v = [n[0] * d - n[1] * z + n[2] * y,
             n[1] * d - n[2] * x + n[0] * z,
             n[2] * d - n[0] * y + n[1] * x];
      }
      return v;
    }
    const destination = stickers.map(({ normal, position }, i) =>
      dot(n, position) === 1
        ? stickerIndex.get(rotate(normal).join(",") + "/" + rotate(position).join(","))
        : i);
    firstTurns.push({
      move: faces[face] + ["", "", "2", "'"][power],
      apply(original) {
        const next = new Array(54);
        for (let i = 0; i < 54; i++) next[destination[i]] = original[i];
        return next.join("");
      }
    });
  }
}

// Count recursive search calls instead of using elapsed time. This bounds the
// work even on a cube that rules out most second-phase probes in phase one.
const stop = Symbol("search complete");
class MeteredSearch extends min2phase.Search {
  constructor(nodes) {
    super();
    this.remaining = nodes;
    this.shortest = null;
  }
  phase1(node, depth, last) {
    if (--this.remaining < 0) throw stop;
    return super.phase1(node, depth, last);
  }
  phase2(edge, edgeSym, corners, cornerSym, mid, depthLeft, depth, last) {
    if (--this.remaining < 0) throw stop;
    return super.phase2(edge, edgeSym, corners, cornerSym, mid, depthLeft, depth, last);
  }
  solutionToString() {
    const text = super.solutionToString();
    this.shortest = text;
    if (this.sol <= 14) throw stop;
    return text;
  }
}

function tokens(text) {
  return text.trim() ? text.trim().split(/\s+/) : [];
}

function inverse(moves) {
  return moves.slice().reverse().map(move => {
    if (move.endsWith("2")) return move;
    return move.length === 1 ? move + "'" : move[0];
  });
}

// Adjacent turns on opposite faces commute. Keep at most one turn on each
// face in a run about a common axis, including across the ends of a splice.
function reduceMoves(moves) {
  const result = [];
  const suffix = ["", "", "2", "'"];
  const power = value => value.length === 1 ? 1 : value[1] === "2" ? 2 : 3;
  for (const move of moves) {
    const face = move[0];
    const axis = faces.indexOf(face) % 3;
    let pos = result.length - 1;
    while (pos >= 0 && faces.indexOf(result[pos][0]) % 3 === axis && result[pos][0] !== face) pos--;
    if (pos < 0 || result[pos][0] !== face) {
      result.push(move);
      continue;
    }
    const sum = (power(result[pos]) + power(move)) % 4;
    if (sum === 0) result.splice(pos, 1);
    else result[pos] = face + suffix[sum];
  }
  return result;
}

function improve(item, view, nodes, firstTurn, backwards = false) {
  const search = new MeteredSearch(nodes);
  const prefix = firstTurn ? [firstTurn.move] : [];
  const start = backwards ? item.inverseFacelets : item.facelets;
  const facelets = firstTurn ? firstTurn.apply(start) : start;
  try {
    search.solution(view.cube(facelets), item.best.length - 1 - prefix.length, 1e9, 1e9);
  } catch (error) {
    if (error !== stop) throw error;
  }
  if (search.shortest !== null) {
    const found = reduceMoves(prefix.concat(view.moves(tokens(search.shortest))));
    const moves = backwards ? inverse(found) : found;
    if (moves.length < item.best.length) item.best = moves;
  }
  return nodes - Math.max(0, search.remaining);
}

const input = process.env.MAKEFUN_INPUT_DIR || "/input";
const output = process.env.MAKEFUN_OUTPUT_DIR || "/output";
min2phase.initFull();
const puzzles = readdirSync(input, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
  .map(id => {
    const facelets = readFileSync(join(input, id, "cube.txt"), "utf8").trim();
    const best = tokens(min2phase.solve(facelets));
    return { id, facelets, best, inverseFacelets: min2phase.fromScramble(best.join(" ")) };
  });

// Establish a valid solution for each cube before spending the remaining
// effort on shorter solutions. Longer incumbents get a larger share.
let remaining = 39500000;
for (const view of views) {
  for (const puzzle of puzzles) {
    if (puzzle.best.length <= 14 || remaining <= 0) continue;
    const nodes = 220000 + 85000 * Math.max(0, puzzle.best.length - 16);
    remaining -= improve(puzzle, view, Math.min(remaining, nodes));
  }
}
// Try each possible first move on the cubes still furthest from par. Each
// changes the order of the decomposition search even when it saves one turn.
for (let index = 0; index < firstTurns.length && remaining > 0; index++) {
  const difficult = puzzles.filter(puzzle => puzzle.best.length > 15)
    .sort((a, b) => b.best.length - a.best.length);
  for (const puzzle of difficult) {
    if (remaining <= 0) break;
    const nodes = 140000 + 100000 * Math.max(0, puzzle.best.length - 16);
    remaining -= improve(puzzle, views[index % views.length], Math.min(remaining, nodes), firstTurns[index], index % 2 === 1);
  }
}
// A solution is also a chain of intermediate cube states. Resolve a segment
// between two of those states, then keep it if it shortens the whole path.
let fragmentBudget = 6500000 + remaining;
const windows = [[1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2], [2, 2]];
for (const [left, right] of windows) {
  const byLength = puzzles.slice().sort((a, b) => b.best.length - a.best.length);
  for (const puzzle of byLength) {
    if (puzzle.best.length <= 14 || fragmentBudget <= 0) continue;
    const end = puzzle.best.length - right;
    const section = puzzle.best.slice(left, end);
    const segment = { best: section, facelets: min2phase.fromScramble(inverse(section).join(" ")) };
    const limit = Math.min(fragmentBudget, 65000 + 35000 * Math.max(0, puzzle.best.length - 16));
    fragmentBudget -= improve(segment, views[(left + 2 * right) % views.length], limit);
    if (segment.best.length >= section.length) continue;
    const moves = reduceMoves([...puzzle.best.slice(0, left), ...segment.best, ...puzzle.best.slice(end)]);
    if (moves.length < puzzle.best.length) puzzle.best = moves;
  }
}
// Anchor both ends of a candidate. For cube S and outer turns p and q,
// solving q S p gives a middle M with S p M q = identity.
const possibleTurns = firstTurns.map(t => t.move);
const estimate = new min2phase.Search();
for (const puzzle of puzzles) {
  if (puzzle.best.length <= 13) continue;
  const scramble = inverse(puzzle.best).join(" ");
  const choices = [];
  for (let i = 0; i < possibleTurns.length; i++) {
    for (let j = 0; j < possibleTurns.length; j++) {
      const p = possibleTurns[i], q = possibleTurns[j];
      const start = min2phase.fromScramble(q + " " + scramble + " " + p);
      const view = (i + j) % 2 ? reflectedViews[(i + 2 * j) % 3] : views[(i + j) % views.length];
      const facelets = view.cube(start);
      estimate.verify(facelets);
      estimate.initSearch();
      const distances = estimate.urfCoordCube.map(node => node.prun).sort((a, b) => a - b);
      const priority = distances[0] * 12 + distances[1] * 4 + distances[2];
      choices.push({p, q, view, facelets, priority});
    }
  }
  choices.sort((a, b) => a.priority - b.priority);
  for (let i = 0; i < choices.length; i++) {
    const {p, q, view, facelets} = choices[i];
    const nodes = i < 24 ? 24000 : i < 96 ? 7200 : 1600;
    const search = new MeteredSearch(nodes);
    try {
      search.solution(facelets, puzzle.best.length - 2, 1e9, 1e9);
    } catch (error) {
      if (error !== stop) throw error;
    }
    if (search.shortest !== null) {
      const result = reduceMoves([p, ...view.moves(tokens(search.shortest)), q]);
      if (result.length < puzzle.best.length) puzzle.best = result;
    }
  }
}
for (const puzzle of puzzles) {
  const dir = join(output, puzzle.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "solution.txt"), puzzle.best.join(" ") + "\n");
}
