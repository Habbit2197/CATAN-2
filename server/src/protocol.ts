import type { CaptainId } from '../../app/src/core/captains.ts';
import type { ReactionEvent, ReactionId } from '../../app/src/core/reactions.ts';
import type { GameOptions, SeatCount } from '../../app/src/core/gameOptions.ts';
import type {
  BotLevel,
  GameState,
  ResourceHand,
  ResourceType,
} from '../../app/src/core/types.ts';

export type ClientGameAction =
  | { readonly type: 'place_setup_settlement'; readonly vertexId: string }
  | { readonly type: 'place_setup_road'; readonly edgeId: string }
  | { readonly type: 'roll_dice' }
  | {
      readonly type: 'move_robber';
      readonly hexId: string;
      readonly victimId?: string;
      readonly chosenResource?: ResourceType;
    }
  | {
      readonly type: 'steal_from_victim';
      readonly victimId: string;
      readonly chosenResource?: ResourceType;
    }
  | {
      readonly type: 'build_road';
      readonly edgeId: string;
      readonly waivedResource?: 'wood' | 'brick';
    }
  | { readonly type: 'build_settlement'; readonly vertexId: string }
  | { readonly type: 'build_city'; readonly vertexId: string }
  | { readonly type: 'buy_maneuver' }
  | {
      readonly type: 'play_maneuver';
      readonly cardId: string;
      readonly resources?: readonly [ResourceType, ResourceType];
      readonly resource?: ResourceType;
    }
  | {
      readonly type: 'trade_bank';
      readonly giveResource: ResourceType;
      readonly receiveResource: ResourceType;
    }
  | { readonly type: 'redeem_tide'; readonly receiveResource: ResourceType }
  | {
      readonly type: 'PROPOSE_PLAYER_TRADE';
      readonly toPlayerId: string | null;
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    }
  /** `offerId` guards against answering an offer that was replaced meanwhile. */
  | { readonly type: 'ACCEPT_PLAYER_TRADE'; readonly offerId?: string }
  | { readonly type: 'REJECT_PLAYER_TRADE'; readonly offerId?: string }
  | {
      readonly type: 'CONFIRM_PLAYER_TRADE';
      readonly withPlayerId: string;
      readonly offerId?: string;
    }
  | {
      readonly type: 'COUNTER_PLAYER_TRADE';
      readonly offerId?: string;
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    }
  | { readonly type: 'discard_resources'; readonly discard: ResourceHand }
  /** Also passes in the special build of 5-6 player matches. */
  | { readonly type: 'end_turn' };

/** Payload of 'sendReaction'; the room receives a `ReactionEvent` as 'reaction'. */
export interface SendReactionPayload {
  readonly reactionId: ReactionId;
}

export type { ReactionEvent };

export interface RoomPlayerInfo {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly captainId: CaptainId;
  readonly connected: boolean;
  readonly isHost: boolean;
  /** Guests confirm in the lobby; the host and the bots are always ready. */
  readonly ready: boolean;
  readonly isBot: boolean;
  readonly botLevel?: BotLevel;
}

export interface RoomSnapshot {
  readonly code: string;
  readonly hostPlayerId: string;
  readonly maxPlayers: SeatCount;
  readonly started: boolean;
  readonly options: GameOptions;
  readonly players: readonly RoomPlayerInfo[];
  /** Time left when this snapshot was sent; null while no clock is running. */
  readonly turnRemainingMs: number | null;
}

export interface SessionJoinPayload {
  readonly room: RoomSnapshot;
  readonly playerId: string;
  readonly sessionToken: string;
  readonly reconnected: boolean;
  readonly gameState: GameState | null;
}

export interface RoomCallbackResult<T = RoomSnapshot> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
}
