import { describe, expect, it } from 'vitest';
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

describe('hexMath', () => {
  it('generates 19 valid hexes, 54 unique vertices, and 72 unique edges', () => {
    const coords = generateHexCoords(BOARD_RADIUS);
    expect(coords).toHaveLength(19);

    for (const c of coords) {
      expect(c.q + c.r + c.s).toBe(0);
      expect(Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.s))).toBeLessThanOrEqual(2);
    }

    const topology = buildBoardTopology(coords);
    expect(topology.vertices).toHaveLength(54);
    expect(topology.edges).toHaveLength(72);

    const vertexIds = new Set(topology.vertices.map((v) => v.id));
    const edgeIds = new Set(topology.edges.map((e) => e.id));
    expect(vertexIds.size).toBe(54);
    expect(edgeIds.size).toBe(72);

    const reversedTopology = buildBoardTopology([...coords].reverse());
    expect(topology.vertices.map((v) => v.id)).toEqual(
      reversedTopology.vertices.map((v) => v.id),
    );
    expect(topology.edges.map((e) => e.id)).toEqual(
      reversedTopology.edges.map((e) => e.id),
    );
  });

  it('maintains vertex/edge invariants, exact geometry, and 9 spaced coastal ports', () => {
    const board = generateBoard(createSeededRng(42));
    const hexSize = 60;

    for (const hex of board.hexes) {
      expect(hex.vertexIds).toHaveLength(6);
      expect(hex.edgeIds).toHaveLength(6);

      const corners = getHexCorners(hex.coord, hexSize);
      hex.vertexIds.forEach((vId, idx) => {
        const vertex = board.verticesById[vId];
        expect(vertex).toBeDefined();
        const pixel = latticeToPixel(vertex.u, vertex.v, hexSize);
        expect(Math.abs(pixel.x - corners[idx].x)).toBeLessThan(1e-9);
        expect(Math.abs(pixel.y - corners[idx].y)).toBeLessThan(1e-9);
        expect(vertex.adjacentHexIds).toContain(hex.id);
      });
    }

    for (const edge of board.edges) {
      const [vAId, vBId] = edge.vertexIds;
      expect(vAId).not.toBe(vBId);
      const vA = board.verticesById[vAId];
      const vB = board.verticesById[vBId];
      expect(vA.adjacentVertexIds).toContain(vBId);
      expect(vB.adjacentVertexIds).toContain(vAId);
      expect(vA.adjacentEdgeIds).toContain(edge.id);
      expect(vB.adjacentEdgeIds).toContain(edge.id);
      expect([1, 2]).toContain(edge.adjacentHexIds.length);

      const pA = latticeToPixel(vA.u, vA.v, hexSize);
      const pB = latticeToPixel(vB.u, vB.v, hexSize);
      expect(Math.abs(Math.hypot(pA.x - pB.x, pA.y - pB.y) - hexSize)).toBeLessThan(1e-9);
    }

    // 9 ports on outer edges: 4 generic 3:1 + 5 specific 2:1, no shared vertices
    expect(board.ports).toHaveLength(9);
    const genericPorts = board.ports.filter((p) => p.ratio === 3 && p.resource === null);
    const resourcePorts = board.ports.filter((p) => p.ratio === 2 && p.resource !== null);
    expect(genericPorts).toHaveLength(4);
    expect(resourcePorts).toHaveLength(5);
    expect(new Set(resourcePorts.map((p) => p.resource)).size).toBe(5);

    const portVertices = new Set<string>();
    for (const port of board.ports) {
      const edge = board.edgesById[port.edgeId];
      expect(edge.adjacentHexIds).toHaveLength(1);
      for (const vId of port.vertexIds) {
        expect(portVertices.has(vId)).toBe(false);
        portVertices.add(vId);
      }
    }
  });

  it('respects terrain counts, robber placement, tokens, and non-adjacent 6/8 across 200 seeds', () => {
    const expectedTokens = [...NUMBER_TOKENS].sort((a, b) => a - b);

    for (let seed = 1; seed <= 200; seed++) {
      const board = generateBoard(createSeededRng(seed));
      expect(board.hexes).toHaveLength(19);
      expect(board.vertices).toHaveLength(54);
      expect(board.edges).toHaveLength(72);
      expect(board.ports).toHaveLength(9);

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
          expect(hex.numberToken).toBeNull();
          expect(hex.hasRobber).toBe(true);
          expect(hex.id).toBe(board.robberHexId);
          robberCount++;
        } else {
          expect(hex.numberToken).not.toBeNull();
          expect(hex.numberToken).not.toBe(7);
          expect(hex.hasRobber).toBe(false);
          if (hex.numberToken !== null) {
            tokens.push(hex.numberToken);
          }
        }
      }

      expect(terrainCounts).toEqual(TERRAIN_COUNTS);
      expect(robberCount).toBe(1);
      expect(tokens.sort((a, b) => a - b)).toEqual(expectedTokens);

      for (let i = 0; i < board.hexes.length; i++) {
        const a = board.hexes[i];
        if (!isRedNumber(a.numberToken)) continue;
        for (let j = i + 1; j < board.hexes.length; j++) {
          const b = board.hexes[j];
          if (!isRedNumber(b.numberToken)) continue;
          expect(areHexesAdjacent(a.coord, b.coord)).toBe(false);
        }
      }
    }
  });

  it('random map mode keeps the token pool but allows adjacent 6/8', () => {
    const expectedTokens = [...NUMBER_TOKENS].sort((a, b) => a - b);
    let boardsWithAdjacentReds = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const board = generateBoard(createSeededRng(seed), 'random');
      expect(board.mapMode).toBe('random');
      const tokens = board.hexes.flatMap((h) => (h.numberToken === null ? [] : [h.numberToken]));
      expect(tokens.sort((a, b) => a - b)).toEqual(expectedTokens);
      const reds = board.hexes.filter((h) => isRedNumber(h.numberToken));
      if (reds.some((a) => reds.some((b) => areHexesAdjacent(a.coord, b.coord)))) {
        boardsWithAdjacentReds++;
      }
    }
    expect(boardsWithAdjacentReds).toBeGreaterThan(0);
    expect(generateBoard(createSeededRng(1)).mapMode).toBe('balanced');
  });

  it('computes standard 2d6 probability pips', () => {
    expect(getProbabilityPips(2)).toBe(1);
    expect(getProbabilityPips(3)).toBe(2);
    expect(getProbabilityPips(4)).toBe(3);
    expect(getProbabilityPips(5)).toBe(4);
    expect(getProbabilityPips(6)).toBe(5);
    expect(getProbabilityPips(8)).toBe(5);
    expect(getProbabilityPips(9)).toBe(4);
    expect(getProbabilityPips(10)).toBe(3);
    expect(getProbabilityPips(11)).toBe(2);
    expect(getProbabilityPips(12)).toBe(1);
    expect(getProbabilityPips(null)).toBe(0);
  });
});
