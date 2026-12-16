import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ResourceType, TurnLogEntry } from '../../core/types.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import type { BotActivity } from './botActivity.ts';
import { GameIcon, getLogIcon } from './GameIcons.tsx';
import type { GameIconName } from './GameIcons.tsx';

/* -------------------------------------------------------------------------- */
/* Event toasts (captain abilities, titles, errors)                           */
/* -------------------------------------------------------------------------- */

export interface GameToast {
  readonly id: number;
  readonly icon: GameIconName;
  readonly title: string;
  readonly message?: string;
  readonly accent: string;
  readonly tone?: 'info' | 'error' | 'ability' | 'title';
}

export function EventToasts({
  toasts,
  onDismiss,
}: {
  readonly toasts: readonly GameToast[];
  readonly onDismiss: (id: number) => void;
}) {
  return (
    <div className="event-toasts" aria-live="polite">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({
  toast,
  onDismiss,
}: {
  readonly toast: GameToast;
  readonly onDismiss: (id: number) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.tone === 'error' ? 3600 : 2800);
    return () => window.clearTimeout(timer);
  }, [onDismiss, toast.id, toast.tone]);

  return (
    <button
      type="button"
      className={`event-toast tone-${toast.tone ?? 'info'}`}
      style={{ '--toast-accent': toast.accent } as React.CSSProperties}
      onClick={() => onDismiss(toast.id)}
    >
      <span className="event-toast-icon">
        <GameIcon name={toast.icon} size={18} />
      </span>
      <span className="event-toast-body">
        <strong>{toast.title}</strong>
        {toast.message && <small>{toast.message}</small>}
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Bot activity: one fleeting pill over the sea, never blocks the board       */
/* -------------------------------------------------------------------------- */

const BOT_ACTIVITY_MS = 2000;

/** Render with `key={activity.id}` so each move restarts the animation. */
export function BotActivityPill({
  activity,
  onDone,
}: {
  readonly activity: BotActivity;
  readonly onDone: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, BOT_ACTIVITY_MS);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="bot-activity" role="status">
      <span className="mini-dot" style={{ backgroundColor: activity.color }} aria-hidden="true" />
      <strong>{activity.name}</strong>
      <span className="bot-activity-icon" style={{ color: activity.accent }}>
        <GameIcon name={activity.icon} size={14} />
      </span>
      <span className="bot-activity-text">{activity.text}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Steal animation: a card flies from the victim's chip to the thief's chip   */
/* -------------------------------------------------------------------------- */

export function StealFx({
  stealId,
  thiefId,
  victimId,
  resource,
}: {
  readonly stealId: number;
  readonly thiefId: string;
  readonly victimId: string;
  readonly resource: ResourceType | null;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    const from = document.querySelector(`[data-player-chip="${CSS.escape(victimId)}"]`);
    const to = document.querySelector(`[data-player-chip="${CSS.escape(thiefId)}"]`);
    if (!el || !from || !to) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const sx = a.left + a.width / 2;
    const sy = a.top + a.height / 2;
    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
    const dx = b.left + b.width / 2 - sx;
    const dy = b.top + b.height / 2 - sy;
    const animation = el.animate(
      [
        { transform: 'translate(-50%, -50%) translate(0, 0) rotate(0deg) scale(0.6)', opacity: 0 },
        { transform: 'translate(-50%, -50%) translate(0, 34px) rotate(-8deg) scale(1.1)', opacity: 1, offset: 0.25 },
        { transform: `translate(-50%, -50%) translate(${dx * 0.5}px, ${dy * 0.5 + 64}px) rotate(180deg) scale(1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) rotate(360deg) scale(0.55)`, opacity: 0 },
      ],
      { duration: 1150, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'both' },
    );
    for (const chip of [from, to]) {
      chip.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], {
        duration: 600,
        delay: chip === from ? 0 : 900,
      });
    }
    return () => animation.cancel();
  }, [stealId, thiefId, victimId]);

  return createPortal(
    <div className="steal-fx-layer" aria-hidden="true">
      <div ref={ref} className={`steal-fx-card ${resource ? 'is-known' : ''}`}>
        {resource ? <ResourceIcon resource={resource} size={22} /> : <GameIcon name="corsair" size={20} />}
      </div>
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* Phase bar: always one clear line about what to do now                      */
/* -------------------------------------------------------------------------- */

export interface PhaseInfo {
  readonly step: string;
  readonly title: string;
  readonly hint?: string;
  readonly icon: GameIconName;
  readonly tone: 'mine' | 'waiting' | 'alert';
}

export function PhaseBar({
  info,
  children,
}: {
  readonly info: PhaseInfo;
  readonly children?: React.ReactNode;
}) {
  return (
    <div className={`phase-bar tone-${info.tone}`} role="status">
      <span className="phase-bar-icon">
        <GameIcon name={info.icon} size={18} />
      </span>
      <span className="phase-bar-text">
        <small>{info.step}</small>
        <strong>{info.title}</strong>
        {info.hint && <span className="phase-bar-hint">{info.hint}</span>}
      </span>
      {children && <span className="phase-bar-actions">{children}</span>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Compact log ticker + log rows with icons                                   */
/* -------------------------------------------------------------------------- */

export function LogRow({ entry }: { readonly entry: TurnLogEntry }) {
  return (
    <li className="turn-log-item">
      <span className="log-icon" style={{ color: entry.playerColor }}>
        <GameIcon name={getLogIcon(entry.message)} size={15} />
      </span>
      <div className="log-body">
        <div className="log-meta">
          <strong>{entry.playerName}</strong>
          <span>Turno {entry.turn}</span>
        </div>
        <p>{entry.message}</p>
      </div>
    </li>
  );
}

export function LogTicker({
  logs,
  onOpen,
}: {
  readonly logs: readonly TurnLogEntry[];
  readonly onOpen: () => void;
}) {
  const latest = logs.slice(0, 2);
  if (latest.length === 0) return null;
  return (
    <button type="button" className="log-ticker" onClick={onOpen} aria-label="Abrir bitácora completa">
      {latest.map((entry, idx) => (
        <span key={entry.id} className={`log-ticker-row ${idx === 0 ? 'is-latest' : ''}`}>
          <span className="log-icon" style={{ color: entry.playerColor }}>
            <GameIcon name={getLogIcon(entry.message)} size={13} />
          </span>
          <span className="log-ticker-text">
            <strong>{entry.playerName.replace(' (IA)', '')}</strong> {entry.message}
          </span>
        </span>
      ))}
    </button>
  );
}
