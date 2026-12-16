import type { PlayerConfig, TeamId } from './types.ts';

/** «Alianzas»: two teams that add up their victory points. */
export const TEAM_IDS: readonly TeamId[] = ['amber', 'obsidian'];

export const TEAMS: Readonly<Record<TeamId, { readonly name: string; readonly color: string }>> = {
  amber: { name: 'Equipo Ámbar', color: '#e8a33d' },
  obsidian: { name: 'Equipo Obsidiana', color: '#8f86b8' },
};

interface TeamMember {
  readonly id: string;
  readonly teamId?: TeamId;
}

interface Table {
  readonly players: readonly TeamMember[];
}

/** Points that a team needs between all its members; null for crews that cannot split in two. */
export function getAllianceTarget(playerCount: number): number | null {
  return playerCount === 4 ? 16 : playerCount === 6 ? 22 : null;
}

export function isAllianceCrew(playerCount: number): boolean {
  return getAllianceTarget(playerCount) !== null;
}

export function isAllianceMatch({ players }: Table): boolean {
  return players.some((p) => p.teamId !== undefined);
}

export function getTeamMates({ players }: Table, playerId: string): string[] {
  const teamId = players.find((p) => p.id === playerId)?.teamId;
  return teamId === undefined
    ? []
    : players.filter((p) => p.teamId === teamId && p.id !== playerId).map((p) => p.id);
}

/** Never true of a player with themselves, nor outside «Alianzas». */
export function areAllies(table: Table, playerId: string, otherId: string): boolean {
  return getTeamMates(table, playerId).includes(otherId);
}

export function getOtherTeam(teamId: TeamId): TeamId {
  return teamId === 'amber' ? 'obsidian' : 'amber';
}

/** The team short of people, Ámbar first: filling seats in order alternates the teams. */
export function getSmallerTeam(players: readonly Pick<TeamMember, 'teamId'>[]): TeamId {
  const count = (teamId: TeamId) => players.filter((p) => p.teamId === teamId).length;
  return count('obsidian') < count('amber') ? 'obsidian' : 'amber';
}

export function areTeamsEven(players: readonly Pick<TeamMember, 'teamId'>[]): boolean {
  return TEAM_IDS.every(
    (teamId) => players.filter((p) => p.teamId === teamId).length * 2 === players.length,
  );
}

/** Turn order that alternates the teams, starting with whoever came first. */
export function seatTeamsAlternately(configs: readonly PlayerConfig[]): PlayerConfig[] {
  const first = configs.filter((p) => p.teamId === configs[0].teamId);
  const second = configs.filter((p) => p.teamId !== configs[0].teamId);
  return first.flatMap((config, index) => [config, second[index]]);
}
