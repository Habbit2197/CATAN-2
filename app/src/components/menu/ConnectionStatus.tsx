import { useEffect, useState } from 'react';
import type { useMultiplayerGame } from '../../hooks/useMultiplayerGame.ts';
import { useT } from '../../i18n/index.ts';

type Multiplayer = ReturnType<typeof useMultiplayerGame>;

/** After this long the server is probably asleep (Render spins it down when idle). */
const SLOW_AFTER_MS = 4000;
/** Retrying sooner would only restart an attempt that is still on its way. */
const RETRY_AFTER_S = 10;

/** Whole seconds since `since`, ticking while it is set. */
function useElapsedSeconds(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

/**
 * Where the link with the server stands, and why it failed when it did. Connecting shows a
 * seconds counter with Cancel, and anything that stopped shows Retry.
 */
export function ConnectionStatus({
  mp,
  canCancel = false,
  onRetry,
}: {
  readonly mp: Pick<
    Multiplayer,
    | 'status'
    | 'connectingSince'
    | 'connectionIssue'
    | 'lastConnectError'
    | 'serverWake'
    | 'serverUrl'
    | 'cancelConnection'
    | 'retryConnection'
  >;
  /** Only where leaving the attempt makes sense (not inside a match). */
  readonly canCancel?: boolean;
  /** Instead of a fresh connection, e.g. to claim a saved seat back. */
  readonly onRetry?: () => void;
}) {
  const t = useT();
  const { status, connectionIssue: issue } = mp;
  // While reconnecting there is no start time: count from when the link dropped
  const [droppedAt, setDroppedAt] = useState<number | null>(null);
  useEffect(() => {
    setDroppedAt(status === 'reconnecting' ? Date.now() : null);
  }, [status]);
  const seconds = useElapsedSeconds(status === 'connecting' ? mp.connectingSince : droppedAt);
  const retry = () => {
    if (onRetry) onRetry();
    else mp.retryConnection().catch(() => {});
  };

  if (issue?.kind === 'config' && issue.problem !== 'mixed') {
    const isMissing = issue.problem === 'missing';
    return (
      <div className="connection-status is-idle is-problem" role="alert">
        <span className="connection-light" aria-hidden="true" />
        <span className="connection-text">
          {isMissing ? t.connection.notConfigured : t.connection.invalidUrl}
          <small>{isMissing ? t.connection.notConfiguredHint : t.connection.invalidUrlHint}</small>
        </span>
      </div>
    );
  }

  let label: string;
  if (status === 'connecting') {
    label =
      mp.serverWake === 'awake'
        ? t.connection.awakeOpening(seconds)
        : seconds * 1000 >= SLOW_AFTER_MS || mp.serverWake === 'waking'
          ? t.connection.waking(seconds)
          : t.connection.connectingFor(seconds);
  } else if (status === 'reconnecting') {
    label = t.connection.reconnectingFor(seconds);
  } else if (status === 'connected') {
    label = t.connection.connected;
  } else if (issue?.kind === 'timeout') {
    label = t.connection.timeoutTitle;
  } else if (issue?.kind === 'load_failed') {
    label = t.connection.loadFailed;
  } else {
    label = t.connection.idle;
  }

  const isBusy = status === 'connecting' || status === 'reconnecting';
  const hasFailed = status === 'idle' && (issue?.kind === 'timeout' || issue?.kind === 'load_failed');

  return (
    <div
      className={`connection-status is-${status} ${hasFailed ? 'is-problem' : ''}`}
      role={hasFailed ? 'alert' : 'status'}
    >
      <span className="connection-light" aria-hidden="true" />
      <span className="connection-text">
        {label}
        {issue?.kind === 'config' && issue.problem === 'mixed' && <small>{t.connection.mixedContent}</small>}
        {issue?.kind === 'timeout' && (
          <span className="connection-causes">
            <small>{t.connection.causes}</small>
            <ul>
              {mp.serverWake !== 'unreachable' && <li>{t.connection.causeSlowWake}</li>}
              <li>{t.connection.causeDown}</li>
              {mp.serverUrl && <li>{t.connection.causeUrl(mp.serverUrl)}</li>}
              <li>{t.connection.causeNetwork}</li>
            </ul>
          </span>
        )}
        {(isBusy || hasFailed) && mp.lastConnectError && (
          <small className="connection-detail">{t.connection.lastError(mp.lastConnectError)}</small>
        )}
      </span>
      <span className="connection-actions">
        {isBusy && canCancel && (
          <button type="button" className="connection-retry is-quiet" onClick={mp.cancelConnection}>
            {t.connection.cancel}
          </button>
        )}
        {(status === 'idle' || (isBusy && seconds >= RETRY_AFTER_S)) && (
          <button type="button" className="connection-retry" onClick={retry}>
            {t.connection.retry}
          </button>
        )}
      </span>
    </div>
  );
}
