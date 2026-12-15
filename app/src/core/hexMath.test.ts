import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areHexesAdjacent,
  BOARD_RADIUS,
  buildBoardTopology,
  generateBoard,
  generateHexCoords,
  getHexCorners,
  getProbabilityPips,
  isRedNumber,
  latticeToPixel,
  NUMBER_TOKENS,
  TERRAIN_COUNTS,
} from './hexMath.ts';
import type { TerrainType } from './types.ts';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('radius-2 cube grid generates 19 valid hexes, 54 unique vertices, and 72 unique edges', () => {
  const coords = generateHexCoords(BOARD_RADIUS);
  assert.equal(coords.length, 19);

  for (const c of coords) {
    assert.equal(c.q + c.r + c.s, 0);
    assert.ok(Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.s)) <= 2);
  }

  const topology = buildBoardTopology(coords);
  assert.equal(topology.vertices.length, 54);
  assert.equal(topology.edges.length, 72);

  const vertexIds = new Set(topology.vertices.map((v) => v.id));
  const edgeIds = new Set(topology.edges.map((e) => e.id));
  assert.equal(vertexIds.size, 54);
  assert.equal(edgeIds.size, 72);

  // Verify deterministic IDs are independent of input coordinate order
  const reversedTopology = buildBoardTopology([...coords].reverse());
  assert.deepEqual(
    topology.vertices.map((v) => v.id),
    reversedTopology.vertices.map((v) => v.id),
  );
  assert.deepEqual(
    topology.edges.map((e) => e.id),
    reversedTopology.edges.map((e) => e.id),
  );
});

test('vertex and edge graph invariants and Euclidean geometry align exactly', () => {
  const board = generateBoard(createSeededRng(42));
  const hexSize = 60;

  for (const hex of board.hexes) {
    assert.equal(hex.vertexIds.length, 6);
    assert.equal(hex.edgeIds.length, 6);

    const corners = getHexCorners(hex.coord, hexSize);
    hex.vertexIds.forEach((vId, idx) => {
      const vertex = board.verticesById[vId];
      assert.ok(vertex);
      const pixel = latticeToPixel(vertex.u, vertex.v, hexSize);
      assert.ok(Math.abs(pixel.x - corners[idx].x) < 1e-9);
      assert.ok(Math.abs(pixel.y - corners[idx].y) < 1e-9);
      assert.ok(vertex.adjacentHexIds.includes(hex.id));
    });
  }

  for (const edge of board.edges) {
    const [vAId, vBId] = edge.vertexIds;
    assert.notEqual(vAId, vBId);
    const vA = board.verticesById[vAId];
    const vB = board.verticesById[vBId];
    assert.ok(vA && vB);
    assert.ok(vA.adjacentVertexIds.includes(vBId));
    assert.ok(vB.adjacentVertexIds.includes(vAId));
    assert.ok(vA.adjacentEdgeIds.includes(edge.id));
    assert.ok(vB.adjacentEdgeIds.includes(edge.id));
    assert.ok(edge.adjacentHexIds.length === 1 || edge.adjacentHexIds.length === 2);

    const pA = latticeToPixel(vA.u, vA.v, hexSize);
    const pB = latticeToPixel(vB.u, vB.v, hexSize);
    const len = Math.hypot(pA.x - pB.x, pA.y - pB.y);
    assert.ok(Math.abs(len - hexSize) < 1e-9);
  }

  for (const vertex of board.vertices) {
    assert.ok(vertex.adjacentHexIds.length >= 1 && vertex.adjacentHexIds.length <= 3);
    assert.ok(vertex.adjacentVertexIds.length === 2 || vertex.adjacentVertexIds.length === 3);
    assert.equal(vertex.adjacentVertexIds.length, vertex.adjacentEdgeIds.length);
  }
});

test('board generator respects terrain counts, robber placement, tokens, and non-adjacent 6/8 rule', () => {
  const expectedTokens = [...NUMBER_TOKENS].sort((a, b) => a - b);

  for (let seed = 1; seed <= 200; seed++) {
    const board = generateBoard(createSeededRng(seed));

    assert.equal(board.hexes.length, 19);
    assert.equal(board.vertices.length, 54);
    assert.equal(board.edges.length, 72);

    const terrainCounts: Record<TerrainType, number> = {
      wood: 0,
      sheep: 0,
      wheat: 0,
      brick: 0,
      ore: 0,
      desert: 0,
    };

    const tokens: number[] = [];
    let robberCount = 0;

    for (const hex of board.hexes) {
      terrainCounts[hex.terrain]++;
      if (hex.terrain === 'desert') {
        assert.equal(hex.numberToken, null);
        assert.equal(hex.hasRobber, true);
        assert.equal(hex.id, board.robberHexId);
        robberCount++;
      } else {
        assert.ok(hex.numberToken !== null);
        assert.notEqual(hex.numberToken, 7);
        assert.equal(hex.hasRobber, false);
        if (hex.numberToken !== null) {
          tokens.push(hex.numberToken);
        }
      }
    }

    assert.deepEqual(terrainCounts, TERRAIN_COUNTS);
    assert.equal(robberCount, 1);
    assert.deepEqual(
      tokens.sort((a, b) => a - b),
      expectedTokens,
    );

    // No two adjacent hexes may both have red numbers (6 or 8)
    for (let i = 0; i < board.hexes.length; i++) {
      const a = board.hexes[i];
      if (!isRedNumber(a.numberToken)) continue;
      for (let j = i + 1; j < board.hexes.length; j++) {
        const b = board.hexes[j];
        if (!isRedNumber(b.numberToken)) continue;
        assert.equal(areHexesAdjacent(a.coord, b.coord), false);
      }
    }
  }
});

test('probability pips match standard 2d6 distribution', () => {
  assert.equal(getProbabilityPips(2), 1);
  assert.equal(getProbabilityPips(3), 2);
  assert.equal(getProbabilityPips(4), 3);
  assert.equal(getProbabilityPips(5), 4);
  assert.equal(getProbabilityPips(6), 5);
  assert.equal(getProbabilityPips(8), 5);
  assert.equal(getProbabilityPips(9), 4);
  assert.equal(getProbabilityPips(10), 3);
  assert.equal(getProbabilityPips(11), 2);
  assert.equal(getProbabilityPips(12), 1);
  assert.equal(getProbabilityPips(null), 0);
});
