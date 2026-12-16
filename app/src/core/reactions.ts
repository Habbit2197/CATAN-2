/** Quick table talk for online rooms, shared by the client and the server. */
export const REACTIONS = [
  { id: 'need_resources', text: 'Busco recursos' },
  { id: 'good_deal', text: '¡Buen trato!' },
  { id: 'beware_corsair', text: 'Cuidado con el corsario' },
  { id: 'open_to_offers', text: 'Acepto ofertas' },
  { id: 'close_call', text: '¡Por los pelos!' },
  { id: 'well_played', text: 'Buena jugada' },
] as const;

export type ReactionId = (typeof REACTIONS)[number]['id'];

/** Broadcast to the room once; nobody stores it. */
export interface ReactionEvent {
  readonly playerId: string;
  readonly reactionId: ReactionId;
}

/** How long the bubble stays beside its sender. */
export const REACTION_VISIBLE_MS = 3000;
/** Minimum time between two reactions of the same player. */
export const REACTION_COOLDOWN_MS = 1500;

export function getReactionText(id: unknown): string | null {
  return REACTIONS.find((reaction) => reaction.id === id)?.text ?? null;
}
