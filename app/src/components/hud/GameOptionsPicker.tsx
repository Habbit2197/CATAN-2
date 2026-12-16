import { GRAND_FLEET_MIN_PLAYERS, isMapModeAvailable, MAP_MODES, RULESETS, SPECIAL_BUILD_SECONDS, TURN_LIMITS, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import type { GameOptions, TurnLimit, VictoryTarget } from '../../core/gameOptions.ts';
import { getAllianceTarget, isAllianceCrew } from '../../core/teams.ts';
import { TIDE_TURNS } from '../../core/obsidianRules.ts';
import type { BoardSize, MapMode, Ruleset } from '../../core/types.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { getT, useT } from '../../i18n/index.ts';

const RULESET_LABELS: Readonly<
  Record<Ruleset, { readonly title: string; readonly hint: string; readonly note: string }>
> = {
  obsidian: {
    get title() { return getT().options.obsidian; },
    get hint() { return getT().options.obsidianHint; },
    get note() { return getT().options.obsidianNote(TIDE_TURNS); },
  },
  classic: {
    get title() { return getT().options.classic; },
    get hint() { return getT().options.classicHint; },
    get note() { return getT().options.classicNote; },
  },
};

const TARGET_LABELS: Readonly<Record<VictoryTarget, string>> = {
  get 8() { return getT().options.quick; },
  get 10() { return getT().options.standard; },
  get 12() { return getT().options.epic; },
};

const MAP_LABELS: Readonly<Record<MapMode, { readonly title: string; readonly hint: string }>> = {
  balanced: { get title() { return getT().options.balanced; }, get hint() { return getT().options.balancedHint; } },
  random: { get title() { return getT().options.random; }, get hint() { return getT().options.randomHint; } },
  fog: { get title() { return getT().options.fog; }, get hint() { return getT().options.fogHint; } },
  obsidian_isle: { get title() { return getT().options.isle; }, get hint() { return getT().options.isleHint; } },
};

const MAP_NOTES: Readonly<Partial<Record<MapMode, string>>> = {
  get fog() { return getT().options.fogNote; },
  get obsidian_isle() { return getT().options.isleNote; },
};


const BOARD_SIZES: readonly {
  readonly id: BoardSize;
  readonly title: string;
  readonly tiles: number;
  /** Land and water of «Rutas y Corsarios». */
  readonly archipelagoTiles: number;
}[] = [
  { id: 'standard', get title() { return getT().options.sizeStandard; }, tiles: 19, archipelagoTiles: 37 },
  { id: 'large', get title() { return getT().options.sizeLarge; }, tiles: 30, archipelagoTiles: 61 },
];

const EXPANSIONS: readonly { readonly isOn: boolean; readonly title: string; readonly hint: string }[] = [
  { isOn: false, get title() { return getT().options.base; }, get hint() { return getT().options.baseHint; } },
  { isOn: true, get title() { return getT().options.routes; }, get hint() { return getT().options.routesHint; } },
];

const TEAM_SIZE_WORDS: Readonly<Record<number, string>> = { get 4() { return getT().options.bothOf; }, get 6() { return getT().options.allThree; } };

const TURN_LIMIT_LABELS: Readonly<Record<TurnLimit, { readonly title: string; readonly hint: string }>> = {
  0: { get title() { return getT().options.noLimit; }, get hint() { return getT().options.noLimitHint; } },
  60: { title: '60 s', get hint() { return getT().options.briskHint; } },
  90: { title: '90 s', get hint() { return getT().options.roomyHint; } },
};

/** Ruleset, teams, victory target, map layout and, in online rooms, the turn clock. Without `onChange` it is a read-only summary (guests). */
export function GameOptionsPicker({
  value,
  onChange,
  withTurnLimit = false,
  crewSize,
}: {
  readonly value: GameOptions;
  readonly onChange?: (next: GameOptions) => void;
  readonly withTurnLimit?: boolean;
  /** Five or six cannot refuse the big map, and only four or six can split into teams. */
  readonly crewSize: number;
}) {
  const t = useT();
  const readOnly = onChange === undefined;
  const ruleset = value.ruleset ?? 'classic';
  const hasRoutes = value.corsairRoutes === true;
  const isFleetRequired = crewSize >= GRAND_FLEET_MIN_PLAYERS;
  const canAlly = isAllianceCrew(crewSize);
  const isAlliance = canAlly && value.alliances === true;
  const isLarge = isFleetRequired || value.grandFleet === true;
  const mapNote =
    isLarge && value.mapMode === 'obsidian_isle' ? t.options.largeIsleNote : MAP_NOTES[value.mapMode];
  const pick = (next: GameOptions) => {
    playUiTap();
    onChange?.(next);
  };
  return (
    <div className={`game-options ${readOnly ? 'is-readonly' : ''}`}>
      <span className="trade-label" id="opt-ruleset-label">
        {t.options.style}
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-ruleset-label">
        {RULESETS.map((id) => (
          <button
            key={id}
            type="button"
            className={`option-btn ${ruleset === id ? 'is-active' : ''}`}
            aria-pressed={ruleset === id}
            disabled={readOnly}
            onClick={() => pick({ ...value, ruleset: id })}
          >
            <strong>{RULESET_LABELS[id].title}</strong>
            <small>{RULESET_LABELS[id].hint}</small>
          </button>
        ))}
      </div>
      <small className="options-note" aria-live="polite">
        {RULESET_LABELS[ruleset].note}
      </small>

      <span className="trade-label" id="opt-mode-label">
        {t.options.mode}
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-mode-label">
        {[false, true].map((isOn) => (
          <button
            key={String(isOn)}
            type="button"
            className={`option-btn ${isAlliance === isOn ? 'is-active' : ''}`}
            aria-pressed={isAlliance === isOn}
            disabled={readOnly || (isOn && !canAlly)}
            onClick={() => pick({ ...value, alliances: isOn })}
          >
            <strong>{isOn ? t.options.alliances : t.options.single}</strong>
            <small>
              {!isOn
                ? t.options.all
                : canAlly
                  ? t.options.versus(crewSize / 2, crewSize / 2)
                  : t.options.needsCrew}
            </small>
          </button>
        ))}
      </div>
      {isAlliance && (
        <small className="options-note" aria-live="polite">
          {t.options.allianceNote(getAllianceTarget(crewSize) ?? '', TEAM_SIZE_WORDS[crewSize])}
        </small>
      )}

      {!isAlliance && (
        <>
          <span className="trade-label" id="opt-target-label">
            {t.options.points}
          </span>
          <div className="option-row" role="group" aria-labelledby="opt-target-label">
            {VICTORY_TARGETS.map((target) => (
              <button
                key={target}
                type="button"
                className={`option-btn ${value.victoryTarget === target ? 'is-active' : ''}`}
                aria-pressed={value.victoryTarget === target}
                disabled={readOnly}
                onClick={() => pick({ ...value, victoryTarget: target })}
              >
                <strong>{t.options.pointsValue(target)}</strong>
                <small>{TARGET_LABELS[target]}</small>
              </button>
            ))}
          </div>
        </>
      )}

      <span className="trade-label" id="opt-expansion-label">
        {t.options.expansion}
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-expansion-label">
        {EXPANSIONS.map(({ isOn, title, hint }) => (
          <button
            key={title}
            type="button"
            className={`option-btn ${hasRoutes === isOn ? 'is-active' : ''}`}
            aria-pressed={hasRoutes === isOn}
            disabled={readOnly}
            onClick={() =>
              pick({
                ...value,
                corsairRoutes: isOn,
                mapMode: isMapModeAvailable(value.mapMode, isOn) ? value.mapMode : 'balanced',
              })
            }
          >
            <strong>{title}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      {hasRoutes && (
        <small className="options-note" aria-live="polite">
          {t.options.expansionNote}
        </small>
      )}

      <span className="trade-label" id="opt-map-label">
        {t.options.map}
      </span>
      <div className="option-row is-pairs" role="group" aria-labelledby="opt-map-label">
        {MAP_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            className={`option-btn ${value.mapMode === mode ? 'is-active' : ''}`}
            aria-pressed={value.mapMode === mode}
            disabled={readOnly || !isMapModeAvailable(mode, hasRoutes)}
            onClick={() => pick({ ...value, mapMode: mode })}
          >
            <strong>{MAP_LABELS[mode].title}</strong>
            <small>{MAP_LABELS[mode].hint}</small>
          </button>
        ))}
      </div>

      {mapNote && (
        <small className="options-note" aria-live="polite">
          {mapNote}
        </small>
      )}

      <span className="trade-label" id="opt-size-label">
        {t.options.size}
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-size-label">
        {BOARD_SIZES.map(({ id, title, tiles, archipelagoTiles }) => {
          const isSelected = (id === 'large') === isLarge;
          return (
            <button
              key={id}
              type="button"
              className={`option-btn ${isSelected ? 'is-active' : ''}`}
              aria-pressed={isSelected}
              disabled={readOnly || isFleetRequired}
              onClick={() => pick({ ...value, grandFleet: id === 'large' })}
            >
              <strong>{title}</strong>
              <small>{t.options.tiles(hasRoutes ? archipelagoTiles : tiles)}</small>
            </button>
          );
        })}
      </div>
      {isLarge && (
        <small className="options-note" aria-live="polite">
          {isFleetRequired
            ? t.options.fleetNote(GRAND_FLEET_MIN_PLAYERS, GRAND_FLEET_MIN_PLAYERS, withTurnLimit ? t.options.eachSeconds(SPECIAL_BUILD_SECONDS) : '')
            : t.options.bigMapNote}
        </small>
      )}

      {withTurnLimit && (
        <>
          <span className="trade-label" id="opt-clock-label">
            {t.options.turnTime}
          </span>
          <div className="option-row" role="group" aria-labelledby="opt-clock-label">
            {TURN_LIMITS.map((limit) => {
              const isSelected = (value.turnLimitSeconds ?? 0) === limit;
              return (
                <button
                  key={limit}
                  type="button"
                  className={`option-btn ${isSelected ? 'is-active' : ''}`}
                  aria-pressed={isSelected}
                  disabled={readOnly}
                  onClick={() => pick({ ...value, turnLimitSeconds: limit })}
                >
                  <strong>{TURN_LIMIT_LABELS[limit].title}</strong>
                  <small>{TURN_LIMIT_LABELS[limit].hint}</small>
                </button>
              );
            })}
          </div>
        </>
      )}
      {readOnly && <small className="options-note">{t.options.hostPicks}</small>}
    </div>
  );
}
