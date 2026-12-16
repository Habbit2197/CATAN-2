import { useState } from 'react';
import {
  canAfford,
  createEmptyHand,
  getPlayerTradeRatios,
  getTotalResourceCards,
  getTradeableBankResources,
  TIDE_TRADE_COST,
} from '../core/gameEngine.ts';
import { areAllies } from '../core/teams.ts';
import type {
  GameState,
  PlayerState,
  ResourceHand,
  ResourceType,
  TradeOffer,
} from '../core/types.ts';
import { GameIcon } from './hud/GameIcons.tsx';
import { getDocks } from './hud/tradeSuggestions.ts';
import { ResourceIcon } from './ResourceIcon.tsx';
import { RESOURCE_META, RESOURCE_ORDER } from './resourceMeta.ts';
import { getT, showName, useT } from '../i18n/index.ts';

export interface CounterPrefill {
  readonly offerId: string;
  readonly responderId: string;
  readonly toPlayerId: string;
  readonly offering: ResourceHand;
  readonly requesting: ResourceHand;
}

export interface TradeModalProps {
  readonly state: GameState;
  readonly player: PlayerState;
  readonly initialTab?: 'players' | 'bank';
  readonly counterPrefill?: CounterPrefill | null;
  readonly onProposePlayerTrade: (
    toPlayerId: string | null,
    offering: ResourceHand,
    requesting: ResourceHand,
  ) => void;
  readonly onSubmitCounterTrade: (
    responderId: string,
    offering: ResourceHand,
    requesting: ResourceHand,
  ) => void;
  readonly onTradeBank: (give: ResourceType, receive: ResourceType) => void;
  readonly onRedeemTide: (receive: ResourceType) => void;
  readonly onClose: () => void;
}

function adjustHand(
  hand: ResourceHand,
  res: ResourceType,
  delta: number,
  max: number,
): ResourceHand {
  const next = Math.max(0, Math.min(max, hand[res] + delta));
  return { ...hand, [res]: next };
}

function formatCards(count: number): string {
  const t = getT();
  return count === 1 ? t.trade.oneCard : t.trade.cards(count);
}

function HandChips({ hand }: { readonly hand: ResourceHand }) {
  const t = useT();
  // Allies can give or ask for nothing in return
  if (getTotalResourceCards(hand) === 0) {
    return <small className="offer-nothing">{t.trade.nothing}</small>;
  }
  return (
    <div className="offer-chips-row">
      {RESOURCE_ORDER.filter((res) => hand[res] > 0).map((res) => (
        <span key={res} className="offer-chip">
          <ResourceIcon resource={res} size={14} />
          <strong>×{hand[res]}</strong>
        </span>
      ))}
    </div>
  );
}

export function TradeModal({
  state,
  player,
  initialTab = 'players',
  counterPrefill = null,
  onProposePlayerTrade,
  onSubmitCounterTrade,
  onTradeBank,
  onRedeemTide,
  onClose,
}: TradeModalProps) {
  const t = useT();
  const isCounterMode = counterPrefill !== null;
  const [tab, setTab] = useState<'players' | 'bank'>(
    isCounterMode ? 'players' : initialTab,
  );

  // Player-to-player state
  const [targetPlayerId, setTargetPlayerId] = useState<string | null>(
    counterPrefill ? counterPrefill.toPlayerId : null,
  );
  const [offering, setOffering] = useState<ResourceHand>(() =>
    counterPrefill ? counterPrefill.offering : createEmptyHand(),
  );
  const [requesting, setRequesting] = useState<ResourceHand>(() =>
    counterPrefill ? counterPrefill.requesting : createEmptyHand(),
  );

  // Bank & Tide state
  const ratios = getPlayerTradeRatios(state, player.id);
  const tradeable = getTradeableBankResources(player.resources, ratios);
  const [giveResource, setGiveResource] = useState<ResourceType>(
    tradeable[0] ?? 'wood',
  );
  const [receiveResource, setReceiveResource] = useState<ResourceType>(() => {
    const first = tradeable[0] ?? 'wood';
    return RESOURCE_ORDER.find((r) => r !== first) ?? 'brick';
  });
  const [tideReceive, setTideReceive] = useState<ResourceType>('wheat');

  const isAlly = (id: string) => areAllies(state, player.id, id);
  const partners = state.players
    .filter((p) => p.id !== player.id)
    .sort((a, b) => Number(isAlly(b.id)) - Number(isAlly(a.id)));
  const ally = partners.find((p) => p.id === targetPlayerId && isAlly(p.id));
  const totalOffering = getTotalResourceCards(offering);
  const totalRequesting = getTotalResourceCards(requesting);
  const isGift = ally !== undefined && totalOffering > 0 && totalRequesting === 0;
  const canSendPlayerOffer =
    (ally ? totalOffering + totalRequesting > 0 : totalOffering > 0 && totalRequesting > 0) &&
    canAfford(player.resources, offering);

  const activeRatio = ratios[giveResource];
  const canConfirmBank =
    player.resources[giveResource] >= activeRatio &&
    giveResource !== receiveResource;
  const docks = getDocks(state, player);
  const usableDocks = docks.filter((dock) => dock.gives.length > 0);
  const dockGives = new Set(usableDocks.flatMap((dock) => dock.gives));
  const canRedeemTide = player.tideTokens >= TIDE_TRADE_COST;

  const handleSelectGive = (res: ResourceType) => {
    setGiveResource(res);
    if (receiveResource === res) {
      const fallback = RESOURCE_ORDER.find((r) => r !== res);
      if (fallback) {
        setReceiveResource(fallback);
      }
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card trade-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={t.trade.label}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>
            {isCounterMode
              ? t.trade.counterTitle
              : tab === 'players'
                ? t.trade.playersTitle
                : t.trade.bankTitle}
          </h2>
          <button
            type="button"
            className="log-close-btn"
            onClick={onClose}
            aria-label={t.trade.close}
          >
            <GameIcon name="close" size={16} />
          </button>
        </div>

        {!isCounterMode && (
          <div className="mode-tabs trade-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'players'}
              className={`mode-tab ${tab === 'players' ? 'is-active' : ''}`}
              onClick={() => setTab('players')}
            >
              {t.trade.withPlayers}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'bank'}
              className={`mode-tab ${tab === 'bank' ? 'is-active' : ''}`}
              onClick={() => setTab('bank')}
            >
              {t.trade.bankTab}
              {usableDocks.length > 0 && (
                <span className="dock-badge">
                  {usableDocks.length}
                  <span className="sr-only"> {t.trade.usableDocks}</span>
                </span>
              )}
            </button>
          </div>
        )}

        {tab === 'players' ? (
          <div className="player-trade-panel">
            {!isCounterMode && (
              <div className="trade-section">
                <span className="trade-label">{t.trade.sendTo}</span>
                <div className="trade-target-pills">
                  <button
                    type="button"
                    className={`kind-pill ${targetPlayerId === null ? 'is-active' : ''}`}
                    onClick={() => setTargetPlayerId(null)}
                  >
                    {t.trade.everyone}
                  </button>
                  {partners.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={`kind-pill ${
                        targetPlayerId === r.id ? 'is-active' : ''
                      }`}
                      onClick={() => setTargetPlayerId(r.id)}
                    >
                      <span
                        className="mini-dot"
                        style={{ backgroundColor: r.color }}
                        aria-hidden="true"
                      />
                      {showName(r.name)}{' '}
                      {isAlly(r.id) && <small className="ally-tag">{t.trade.ally}</small>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {ally && (
              <small className="options-note" aria-live="polite">
                {t.trade.allyNote(showName(ally.name))}
              </small>
            )}

            <div className="trade-section">
              <div className="trade-section-head">
                <span className="trade-label">{t.trade.youOffer}</span>
                {totalOffering > 0 && (
                  <button
                    type="button"
                    className="clear-mini-btn"
                    onClick={() => setOffering(createEmptyHand())}
                  >
                    {t.trade.clear}
                  </button>
                )}
              </div>
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => {
                  const available = player.resources[res];
                  const selectedCount = offering[res];
                  const disabled = available === 0 || requesting[res] > 0;

                  return (
                    <div key={`off-${res}`} className="tap-resource-cell">
                      <button
                        type="button"
                        disabled={disabled}
                        className={`trade-chip tap-chip ${
                          selectedCount > 0 ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          setOffering((prev) =>
                            adjustHand(prev, res, 1, available),
                          )
                        }
                      >
                        <ResourceIcon resource={res} size={17} />
                        <span>{RESOURCE_META[res].shortLabel}</span>
                        <small>
                          {selectedCount > 0 ? `×${selectedCount}` : `(${available})`}
                        </small>
                      </button>
                      {selectedCount > 0 && (
                        <button
                          type="button"
                          className="dec-chip-btn"
                          aria-label={t.trade.removeOne(RESOURCE_META[res].label)}
                          onClick={() =>
                            setOffering((prev) =>
                              adjustHand(prev, res, -1, available),
                            )
                          }
                        >
                          −
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="trade-section">
              <div className="trade-section-head">
                <span className="trade-label">{t.trade.youAsk}</span>
                {totalRequesting > 0 && (
                  <button
                    type="button"
                    className="clear-mini-btn"
                    onClick={() => setRequesting(createEmptyHand())}
                  >
                    {t.trade.clear}
                  </button>
                )}
              </div>
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => {
                  const selectedCount = requesting[res];
                  const disabled = offering[res] > 0;

                  return (
                    <div key={`req-${res}`} className="tap-resource-cell">
                      <button
                        type="button"
                        disabled={disabled}
                        className={`trade-chip tap-chip ${
                          selectedCount > 0 ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          setRequesting((prev) => adjustHand(prev, res, 1, 5))
                        }
                      >
                        <ResourceIcon resource={res} size={17} />
                        <span>{RESOURCE_META[res].shortLabel}</span>
                        <small>{selectedCount > 0 ? `×${selectedCount}` : '+'}</small>
                      </button>
                      {selectedCount > 0 && (
                        <button
                          type="button"
                          className="dec-chip-btn"
                          aria-label={t.trade.removeOne(RESOURCE_META[res].label)}
                          onClick={() =>
                            setRequesting((prev) => adjustHand(prev, res, -1, 5))
                          }
                        >
                          −
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="primary-cta-btn cta-roll"
              disabled={!canSendPlayerOffer}
              onClick={() => {
                if (isCounterMode && counterPrefill) {
                  onSubmitCounterTrade(
                    counterPrefill.responderId,
                    offering,
                    requesting,
                  );
                } else {
                  onProposePlayerTrade(targetPlayerId, offering, requesting);
                }
              }}
            >
              {isGift
                ? t.trade.give(formatCards(totalOffering), showName(ally.name))
                : ally && totalOffering === 0 && totalRequesting > 0
                  ? t.trade.askFor(formatCards(totalRequesting), showName(ally.name))
                  : isCounterMode
                    ? t.trade.sendCounter
                    : t.trade.send}
            </button>
          </div>
        ) : (
          <div className="player-trade-panel">
            {docks.length > 0 && (
              <div className="trade-section">
                <span className="trade-label">{t.trade.yourDocks}</span>
                <div className="dock-row">
                  {docks.map((dock) => {
                    const isUsable = dock.gives.length > 0;
                    const isChosen = dock.gives.includes(giveResource);
                    return (
                      <button
                        key={dock.id}
                        type="button"
                        className={`dock-chip ${isUsable ? 'is-usable' : ''}`}
                        disabled={!isUsable}
                        aria-pressed={isChosen}
                        onClick={() => {
                          if (!isChosen) handleSelectGive(dock.gives[0]);
                        }}
                      >
                        {dock.resource ? (
                          <ResourceIcon resource={dock.resource} size={18} />
                        ) : (
                          <GameIcon name="anchor" size={18} />
                        )}
                        <span>
                          <strong>
                            {dock.ratio}:1 {dock.resource ? RESOURCE_META[dock.resource].shortLabel : t.trade.any}
                          </strong>
                          <small>{isUsable ? t.trade.usable : t.trade.short}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="trade-section">
              <span className="trade-label">
                {t.trade.youGive(activeRatio)}
              </span>
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => {
                  const meta = RESOURCE_META[res];
                  const available = player.resources[res];
                  const ratio = ratios[res];
                  const enabled = available >= ratio;
                  const selected = giveResource === res;

                  return (
                    <button
                      key={res}
                      type="button"
                      disabled={!enabled}
                      className={`trade-chip ${dockGives.has(res) ? 'has-dock' : ''} ${selected ? 'is-selected' : ''}`}
                      onClick={() => handleSelectGive(res)}
                    >
                      <ResourceIcon resource={res} size={16} />
                      <span>{meta.shortLabel}</span>
                      <small>
                        {available} ({ratio}:1)
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="trade-section">
              <span className="trade-label">{t.trade.youReceive}</span>
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => {
                  const meta = RESOURCE_META[res];
                  const disabled = res === giveResource;
                  const selected = receiveResource === res;

                  return (
                    <button
                      key={res}
                      type="button"
                      disabled={disabled}
                      className={`trade-chip ${selected ? 'is-selected' : ''}`}
                      onClick={() => setReceiveResource(res)}
                    >
                      <ResourceIcon resource={res} size={16} />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="primary-cta-btn cta-roll"
              disabled={!canConfirmBank}
              onClick={() => onTradeBank(giveResource, receiveResource)}
            >
              {t.trade.exchange(activeRatio, RESOURCE_META[giveResource].shortLabel, RESOURCE_META[receiveResource].shortLabel)}
            </button>

            <div className="tide-trade-box">
              <div className="trade-label">
                {t.trade.tideTokens} <strong>{player.tideTokens}</strong> (
                {t.trade.tideRate(TIDE_TRADE_COST)}
              </div>
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => (
                  <button
                    key={`tide-${res}`}
                    type="button"
                    className={`trade-chip ${tideReceive === res ? 'is-selected' : ''}`}
                    onClick={() => setTideReceive(res)}
                  >
                    <ResourceIcon resource={res} size={15} />
                    <span>{RESOURCE_META[res].shortLabel}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="primary-cta-btn cta-end-turn"
                disabled={!canRedeemTide}
                onClick={() => onRedeemTide(tideReceive)}
              >
                {t.trade.redeem(TIDE_TRADE_COST, RESOURCE_META[tideReceive].shortLabel)}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function IncomingTradeCard({
  state,
  offer,
  isOnline,
  onlineViewerId,
  onAccept,
  onReject,
  onConfirm,
  onStartCounter,
}: {
  readonly state: GameState;
  readonly offer: TradeOffer;
  readonly isOnline: boolean;
  readonly onlineViewerId: string | null;
  readonly onAccept: (responderId: string, offerId: string) => void;
  readonly onReject: (responderId: string, offerId: string) => void;
  /** Online: the proposer closes an open offer with one of the rivals who agreed. */
  readonly onConfirm: (withPlayerId: string, offerId: string) => void;
  readonly onStartCounter: (offer: TradeOffer, responderId: string) => void;
}) {
  const t = useT();
  const proposer = state.players.find((p) => p.id === offer.fromPlayerId);
  const eligibleResponders = state.players.filter(
    (p) =>
      p.id !== offer.fromPlayerId &&
      !p.isBot &&
      (offer.toPlayerId === null || offer.toPlayerId === p.id) &&
      !offer.rejectedByPlayerIds.includes(p.id),
  );

  const [selectedLocalResponderId, setSelectedLocalResponderId] = useState<string>(
    () => eligibleResponders[0]?.id ?? '',
  );

  if (!proposer) {
    return null;
  }

  // Online mode: viewer is either the proposer or one of the rivals
  if (isOnline) {
    if (!onlineViewerId) return null;
    if (onlineViewerId === offer.fromPlayerId) {
      const recipients = state.players.filter(
        (p) =>
          p.id !== offer.fromPlayerId &&
          (offer.toPlayerId === null || offer.toPlayerId === p.id),
      );
      const canDeliver = canAfford(proposer.resources, offer.offering);
      const targetName = offer.toPlayerId
        ? state.players.find((p) => p.id === offer.toPlayerId)?.name ?? t.trade.aRival
        : t.trade.allRivals;
      return (
        <div className="incoming-trade-card" role="status">
          <div className="incoming-trade-head">
            <span className="incoming-badge">{t.trade.sentTo(showName(targetName))}</span>
            <button
              type="button"
              className="pill-cancel-btn"
              onClick={() => onReject(onlineViewerId, offer.id)}
            >
              {t.trade.withdraw}
            </button>
          </div>
          <div className="incoming-trade-flow">
            <div className="flow-side">
              <small>{t.trade.give2}</small>
              <HandChips hand={offer.offering} />
            </div>
            <span className="trade-arrow">⇄</span>
            <div className="flow-side">
              <small>{t.trade.receive}</small>
              <HandChips hand={offer.requesting} />
            </div>
          </div>
          <ul className="trade-answers">
            {recipients.map((p) => {
              const hasAccepted = offer.acceptedByPlayerIds?.includes(p.id) ?? false;
              const hasRejected = offer.rejectedByPlayerIds.includes(p.id);
              return (
                <li key={p.id}>
                  <span className="mini-dot" style={{ backgroundColor: p.color }} aria-hidden="true" />
                  <span className="trade-answer-name">{p.name.replace(' (IA)', '')}</span>
                  {hasAccepted ? (
                    <button
                      type="button"
                      className="trade-resp-btn resp-accept"
                      disabled={!canDeliver}
                      onClick={() => onConfirm(p.id, offer.id)}
                    >
                      {t.trade.closeDeal}
                    </button>
                  ) : (
                    <small>{hasRejected ? t.trade.rejects : t.trade.thinking}</small>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    const isEligibleOnline =
      (offer.toPlayerId === null || offer.toPlayerId === onlineViewerId) &&
      !offer.rejectedByPlayerIds.includes(onlineViewerId);
    if (!isEligibleOnline) {
      return null;
    }

    const viewer = state.players.find((p) => p.id === onlineViewerId);
    const canAccept = viewer ? canAfford(viewer.resources, offer.requesting) : false;

    if (offer.acceptedByPlayerIds?.includes(onlineViewerId)) {
      return (
        <div className="incoming-trade-card" role="status">
          <div className="incoming-trade-head">
            <span className="incoming-badge">
              {t.trade.accepted(showName(proposer.name))}
            </span>
            <button
              type="button"
              className="pill-cancel-btn"
              onClick={() => onReject(onlineViewerId, offer.id)}
            >
              {t.trade.stepBack}
            </button>
          </div>
        </div>
      );
    }
    // A counteroffer would replace an offer that others have already agreed to
    const canCounter = !offer.acceptedByPlayerIds?.length;

    return (
      <div className="incoming-trade-card" role="region" aria-label={t.trade.incoming}>
        <div className="incoming-trade-head">
          <div className="incoming-proposer">
            <span
              className="player-dot"
              style={{ backgroundColor: proposer.color }}
              aria-hidden="true"
            />
            <strong>
              {showName(proposer.name)} {offer.isCounter ? t.trade.counterOffers : t.trade.proposes}
            </strong>
          </div>
        </div>

        <div className="incoming-trade-flow">
          <div className="flow-side">
            <small>{t.trade.givesYou}</small>
            <HandChips hand={offer.offering} />
          </div>
          <span className="trade-arrow">⇄</span>
          <div className="flow-side">
            <small>{t.trade.asks}</small>
            <HandChips hand={offer.requesting} />
          </div>
        </div>

        <div className="incoming-trade-actions">
          <button
            type="button"
            className="trade-resp-btn resp-accept"
            disabled={!canAccept}
            onClick={() => onAccept(onlineViewerId, offer.id)}
          >
            {t.trade.accept}
          </button>
          <button
            type="button"
            className="trade-resp-btn resp-counter"
            disabled={!canCounter}
            onClick={() => onStartCounter(offer, onlineViewerId)}
          >
            {t.trade.counter}
          </button>
          <button
            type="button"
            className="trade-resp-btn resp-reject"
            onClick={() => onReject(onlineViewerId, offer.id)}
          >
            {t.trade.reject}
          </button>
        </div>
        {!canAccept && <small className="trade-shortage">{t.trade.cannotPay}</small>}
      </div>
    );
  }

  // Local mode (Pass-and-Play or Vs Bots)
  const activeResponder =
    eligibleResponders.find((p) => p.id === selectedLocalResponderId) ??
    eligibleResponders[0];

  if (!activeResponder) {
    // Waiting on bots to respond
    return (
      <div className="incoming-trade-card" role="status">
        <div className="incoming-trade-head">
          <span className="incoming-badge">{t.trade.botsThinking}</span>
          <button
            type="button"
            className="pill-cancel-btn"
            onClick={() => onReject(offer.fromPlayerId, offer.id)}
          >
            {t.trade.withdraw}
          </button>
        </div>
      </div>
    );
  }

  const canAccept = canAfford(activeResponder.resources, offer.requesting);

  return (
    <div className="incoming-trade-card" role="region" aria-label={t.trade.incomingLocal}>
      <div className="incoming-trade-head">
        <div className="incoming-proposer">
          <span
            className="player-dot"
            style={{ backgroundColor: proposer.color }}
            aria-hidden="true"
          />
          <strong>
            {showName(proposer.name)} {offer.isCounter ? t.trade.counterOffers : t.trade.proposes}
          </strong>
        </div>
        <button
          type="button"
          className="pill-cancel-btn"
          onClick={() => onReject(offer.fromPlayerId, offer.id)}
        >
          {t.trade.withdraw}
        </button>
      </div>

      {eligibleResponders.length > 1 && (
        <div className="responder-tabs">
          <span>{t.trade.answers}</span>
          {eligibleResponders.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`kind-pill ${activeResponder.id === r.id ? 'is-active' : ''}`}
              onClick={() => setSelectedLocalResponderId(r.id)}
            >
              <span
                className="mini-dot"
                style={{ backgroundColor: r.color }}
                aria-hidden="true"
              />
              {showName(r.name)}
            </button>
          ))}
        </div>
      )}

      <div className="incoming-trade-flow">
        <div className="flow-side">
          <small>{t.trade.gives}</small>
          <HandChips hand={offer.offering} />
        </div>
        <span className="trade-arrow">⇄</span>
        <div className="flow-side">
          <small>{t.trade.asks}</small>
          <HandChips hand={offer.requesting} />
        </div>
      </div>

      <div className="incoming-trade-actions">
        <button
          type="button"
          className="trade-resp-btn resp-accept"
          disabled={!canAccept}
          onClick={() => onAccept(activeResponder.id, offer.id)}
        >
          {t.trade.acceptAs(showName(activeResponder.name))}
        </button>
        <button
          type="button"
          className="trade-resp-btn resp-counter"
          onClick={() => onStartCounter(offer, activeResponder.id)}
        >
          {t.trade.counter}
        </button>
        <button
          type="button"
          className="trade-resp-btn resp-reject"
          onClick={() => onReject(activeResponder.id, offer.id)}
        >
          {t.trade.reject}
        </button>
      </div>
    </div>
  );
}
