# Cube Search Views

This is Lycheen Data Studio's Codex entry for the make.fun Rubik's Cube solver competition. The solver first finds a valid two-phase solution for every puzzle. It searches under eight cube orientations, then tries all eighteen choices of face and turn on the longest solutions, alternating between the original and inverse cube. It also solves segments of an existing path separately and combines turns of the same face across a segment boundary, allowing intervening turns of the opposite face to commute. For the last pass it tries all 324 pairs of first and last turns. It rotates or reflects the remaining cube, estimates how close each view is to the two-phase subgroup, and spends more search calls on the most promising pairs. A fixed count of search calls makes the output reproducible. [Competition and input specification](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

Run `node main.ts` with Node.js 24 or later. By default, the solver reads one `/input/<id>/cube.txt` per instance and writes the moves in Singmaster notation to `/output/<id>/solution.txt`. For a local run, set `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` to the corresponding directories.

## Source and license

The cube-coordinate search in `vendor/min2phase.cjs` is Shuang Chen's min2phase.js, copyright © 2023 Shuang Chen. It is vendored unchanged from revision `0ba83a6177d816f72af1a45c9015349da597456a`. This entry adds the geometric transforms, search from both ends, per-puzzle search budgets and competition driver. The entry and the copy of min2phase included here are distributed under GPL-3.0-or-later. [Upstream source and license notice](https://github.com/cs0x7f/min2phase.js/tree/0ba83a6177d816f72af1a45c9015349da597456a) · [GNU General Public License](LICENSE)
