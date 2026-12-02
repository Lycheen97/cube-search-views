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

function makeView(rotate) {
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
      return moves.map(move => toOldFace.get(move[0]) + move.slice(1));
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
].map(makeView);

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

function improve(item, view, nodes, firstTurn) {
  const search = new MeteredSearch(nodes);
  const prefix = firstTurn ? [firstTurn.move] : [];
  const facelets = firstTurn ? firstTurn.apply(item.facelets) : item.facelets;
  try {
    search.solution(view.cube(facelets), Math.min(18, item.best.length - 1) - prefix.length, 1e9, 1e9);
  } catch (error) {
    if (error !== stop) throw error;
  }
  if (search.shortest !== null) {
    const moves = prefix.concat(view.moves(tokens(search.shortest)));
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
    return { id, facelets, best };
  });

// Establish a valid solution for each cube before spending the remaining
// effort on shorter solutions. Longer incumbents get a larger share.
let remaining = 46000000;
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
    remaining -= improve(puzzle, views[index % views.length], Math.min(remaining, nodes), firstTurns[index]);
  }
}
for (const puzzle of puzzles) {
  const dir = join(output, puzzle.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "solution.txt"), puzzle.best.join(" ") + "\n");
}
