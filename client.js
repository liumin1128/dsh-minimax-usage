/**
 * dsh-minimax-usage — browser half.
 *
 * A compact, text-free concentric ring button at the right end of the
 * composer model-selector row. The outer ring is the weekly quota and the
 * inner ring the 5-hour quota, both showing the used percentage. Hover shows
 * details; click pins the panel open. The Host owns credentials and network
 * access, so this module only reads its own JSON route.
 */
window.__ModuleLoader__.load({
  id: 'dsh-minimax-usage',
  factory: (require) => {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const h = React.createElement;

    const NS = 'minimax-usage';
    const POLL_MS = 60_000;
    const RETRY_MS = 15_000;
    const PANEL_GAP = 8;
    const HOVER_OPEN_MS = 160;
    const HOVER_CLOSE_MS = 200;
    const OUTER_RADIUS = 6.2;
    const INNER_RADIUS = 3.1;
    const OUTER_CIRCUMFERENCE = 2 * Math.PI * OUTER_RADIUS;
    const INNER_CIRCUMFERENCE = 2 * Math.PI * INNER_RADIUS;

    const EN = {
      title: 'MiniMax Token Plan',
      'region.cn': 'China',
      'region.global': 'International',
      'ring.outer': 'Outer ring · weekly',
      'ring.inner': 'Inner ring · 5 hours',
      used: 'Used {percent}',
      remaining: 'Remaining {percent}',
      resetsIn: 'Resets in {time}',
      resetNow: 'Reset',
      'duration.days': '{d}d',
      'duration.hours': '{h}h',
      'duration.daysHours': '{d}d {h}h',
      'duration.hoursMinutes': '{h}h {m}m',
      'duration.minutes': '{m}m',
      'duration.seconds': '{s}s',
      loading: 'Reading usage…',
      empty: 'No usage data',
      notIncluded: 'Not in this plan',
      updated: 'Updated {time}',
      stale: 'Showing the last reading; refresh failed',
      aria: 'MiniMax Token Plan: weekly quota {weekly} used, 5-hour quota {interval} used. Click for details.',
      'error.unconfigured': 'No MiniMax subscription key configured. Add one in Settings → Models.',
      'error.auth': 'The MiniMax key is invalid or is not a Token Plan subscription key.',
      'error.timeout': 'The MiniMax request timed out.',
      'error.network': 'Could not reach MiniMax.',
      'error.payload': 'Could not read the MiniMax usage response.',
      'error.http': 'MiniMax request failed (HTTP {status}).',
      'error.api': 'MiniMax returned an error.',
      'error.unknown': 'Could not read MiniMax usage.',
    };

    const ZH = {
      title: 'MiniMax Token Plan',
      'region.cn': '国内站',
      'region.global': '国际站',
      'ring.outer': '外圈 · 周额度',
      'ring.inner': '内圈 · 5 小时额度',
      used: '已用 {percent}',
      remaining: '剩余 {percent}',
      resetsIn: '{time}后重置',
      resetNow: '已重置',
      'duration.days': '{d}天',
      'duration.hours': '{h}小时',
      'duration.daysHours': '{d}天{h}小时',
      'duration.hoursMinutes': '{h}小时{m}分',
      'duration.minutes': '{m}分',
      'duration.seconds': '{s}秒',
      loading: '读取用量…',
      empty: '暂无用量数据',
      notIncluded: '未包含在套餐内',
      updated: '更新于 {time}',
      stale: '刷新失败，显示上次数据',
      aria: 'MiniMax Token Plan：周额度已用 {weekly}，5 小时额度已用 {interval}。点击查看详情。',
      'error.unconfigured': '未配置 MiniMax 订阅 Key，请在 设置 → 模型 中填写。',
      'error.auth': 'Key 无效或不是订阅 Key。Token Plan 用量查询必须使用订阅 Key。',
      'error.timeout': 'MiniMax 查询超时。',
      'error.network': '无法连接 MiniMax。',
      'error.payload': '无法解析 MiniMax 用量数据。',
      'error.http': 'MiniMax 查询失败（HTTP {status}）。',
      'error.api': 'MiniMax 返回错误。',
      'error.unknown': '无法读取 MiniMax 用量。',
    };

    // `conversation.input.right` renders before the model seat inside the
    // composer's flex row. `order:1` places this control visually after the
    // model selector without reading or modifying the model control.
    const CSS = `
.mmr-root{display:inline-flex;flex:none;align-items:center;order:1;height:28px;margin:0}
.mmr-button{position:relative;appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#fff);cursor:pointer;font:inherit;line-height:1;transition:background .14s ease,opacity .14s ease,transform .14s ease}
@media (hover:hover){.mmr-button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14))}}
.mmr-button[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14))}
.mmr-button:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#7aa2ff))}
.mmr-button:active{transform:scale(.97)}
.mmr-button[data-loading="true"] .mmr-svg{opacity:.55;animation:mmr-pulse 1.6s ease-in-out infinite}
.mmr-button[data-error="true"] .mmr-track{stroke:var(--dsw-alias-state-error-primary,#ef4444);stroke-opacity:.5}
.mmr-button[data-stale="true"]::after{content:"";position:absolute;top:3px;right:3px;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-warn-label,#d97706)}
@keyframes mmr-pulse{0%,100%{opacity:.35}50%{opacity:.7}}
.mmr-svg{display:block;width:16px;height:16px;overflow:visible;filter:drop-shadow(0 0 .6px rgba(0,0,0,.65))}
.mmr-track{fill:none;stroke:var(--mmr-ring-color,#fff);stroke-opacity:.22;stroke-width:1.7}
.mmr-fill{fill:none;stroke:var(--mmr-ring-color,#fff);stroke-width:1.7;stroke-linecap:round;transition:stroke-dasharray .4s cubic-bezier(.3,.7,.4,1)}
.mmr-panel{position:fixed;z-index:1100;box-sizing:border-box;width:min(248px,calc(100vw - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;padding:12px;border:0;border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay,#1b1d22));backdrop-filter:var(--dsw-menu-backdrop-filter,none);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);box-shadow:var(--dsw-elevation-prominent,0 14px 34px rgba(0,0,0,.28));color:var(--dsw-alias-label-secondary,#a0a6b2);font-size:12px;line-height:18px;cursor:default;scrollbar-width:thin}
.mmr-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.mmr-heading{min-width:0}
.mmr-title{color:var(--dsw-alias-label-primary,#f4f6f9);font-size:12px;font-weight:600;line-height:16px}
.mmr-sub{margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8b93a1);font-size:10px;line-height:14px}
.mmr-live{flex:none;color:var(--dsw-alias-label-tertiary,#8b93a1);font-size:10px;line-height:14px;white-space:nowrap}
.mmr-rows{display:flex;flex-direction:column;gap:10px;margin-top:11px}
.mmr-row{display:flex;flex-direction:column;gap:1px}
.mmr-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.mmr-label{color:var(--dsw-alias-label-secondary,#a0a6b2);font-size:11px;line-height:16px}
.mmr-value{color:var(--dsw-alias-label-primary,#f4f6f9);font-size:12px;font-weight:600;line-height:16px;font-variant-numeric:tabular-nums}
.mmr-detail{color:var(--dsw-alias-label-tertiary,#8b93a1);font-size:10px;line-height:14px;font-variant-numeric:tabular-nums}
.mmr-error{margin-top:9px;padding:6px 8px;border-radius:var(--dsw-radius-md,8px);background:rgba(239,68,68,.12);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 12%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444);font-size:10px;line-height:15px;word-break:break-word}
.mmr-stale{margin-top:9px;color:var(--dsw-alias-state-warn-label,#d97706);font-size:10px;line-height:14px}
.mmr-empty{margin-top:9px;color:var(--dsw-alias-label-tertiary,#8b93a1);font-size:10px;line-height:15px}
@media (prefers-reduced-motion:reduce){.mmr-fill{transition:none}.mmr-button[data-loading="true"] .mmr-svg{animation:none;opacity:.55}}
`;

    const EMPTY_STATE = { current: null, status: 'idle' };

    function regionOf(provider) {
      if (typeof provider !== 'string') return undefined;
      const id = provider.toLowerCase();
      if (id === 'minimax-cn') return 'cn';
      if (id === 'minimax') return 'global';
      return undefined;
    }

    function usedOf(remaining) {
      if (typeof remaining !== 'number' || !Number.isFinite(remaining)) return null;
      return Math.max(0, Math.min(100, 100 - remaining));
    }

    function formatPercent(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      return Math.round(value) + '%';
    }

    function pickModel(models, currentModel) {
      const list = Array.isArray(models) ? models : [];
      const wanted = typeof currentModel === 'string' ? currentModel.toLowerCase() : '';
      const exact = wanted.length > 0
        ? list.find((model) => model && typeof model.name === 'string' && model.name.toLowerCase() === wanted)
        : undefined;
      const general = list.find(
        (model) => model
          && typeof model.name === 'string'
          && model.name.toLowerCase() === 'general'
          && model.included !== false,
      );
      return exact
        ?? general
        ?? list.find((model) => model && model.included !== false)
        ?? list[0];
    }

    function formatDuration(ms, t) {
      if (!Number.isFinite(ms) || ms <= 0) return t('resetNow');
      const totalMinutes = Math.floor(ms / 60_000);
      const days = Math.floor(totalMinutes / 1_440);
      const hours = Math.floor((totalMinutes % 1_440) / 60);
      const minutes = totalMinutes % 60;

      if (days > 0) {
        return hours > 0
          ? t('duration.daysHours', { d: days, h: hours })
          : t('duration.days', { d: days });
      }
      if (hours > 0) {
        return minutes > 0
          ? t('duration.hoursMinutes', { h: hours, m: minutes })
          : t('duration.hours', { h: hours });
      }
      if (minutes > 0) return t('duration.minutes', { m: minutes });
      return t('duration.seconds', { s: Math.max(1, Math.floor(ms / 1_000)) });
    }

    function resetText(endAt, now, t) {
      if (typeof endAt !== 'number' || !Number.isFinite(endAt)) return '';
      return endAt <= now ? t('resetNow') : t('resetsIn', { time: formatDuration(endAt - now, t) });
    }

    function formatTime(timestamp) {
      if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return '';
      try {
        return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } catch {
        return '';
      }
    }

    function errorTextOf(data, t) {
      if (!data) return '';
      switch (data.errorCode) {
        case 'unconfigured':
          return t('error.unconfigured');
        case 'auth':
          return t('error.auth');
        case 'timeout':
          return t('error.timeout');
        case 'network':
          return t('error.network');
        case 'payload':
          return t('error.payload');
        case 'http':
          return t('error.http', { status: data.status ?? '?' });
        case 'api':
          return data.error || t('error.api');
        case undefined:
        case null:
          return '';
        default:
          return data.error || t('error.unknown');
      }
    }

    function useUsage(enabled, region) {
      const [data, setData] = React.useState(null);
      const sequence = React.useRef(0);

      React.useEffect(() => {
        sequence.current += 1;
        setData(null);
        if (!enabled) return undefined;

        let cancelled = false;
        let timer;
        const schedule = (delay) => {
          timer = setTimeout(load, delay);
        };
        const load = () => {
          const run = ++sequence.current;
          fetch('/minimax-usage/api/usage?region=' + encodeURIComponent(region), {
            headers: { Accept: 'application/json' },
          })
            .then((response) => {
              if (!response.ok) throw new Error('HTTP ' + response.status);
              const type = response.headers.get('content-type') ?? '';
              if (!type.includes('json')) throw new Error('Unexpected response');
              return response.json();
            })
            .then((body) => {
              if (cancelled || run !== sequence.current) return;
              setData(body);
              schedule(body && body.ok !== false && !body.error ? POLL_MS : RETRY_MS);
            })
            .catch((error) => {
              if (cancelled || run !== sequence.current) return;
              setData({
                region,
                ok: false,
                fetchedAt: null,
                models: [],
                errorCode: 'network',
                error: error instanceof Error ? error.message : String(error),
              });
              schedule(RETRY_MS);
            });
        };

        load();
        return () => {
          cancelled = true;
          clearTimeout(timer);
        };
      }, [enabled, region]);

      return data;
    }

    function useNow(active) {
      const [now, setNow] = React.useState(() => Date.now());
      React.useEffect(() => {
        if (!active) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 15_000);
        return () => clearInterval(timer);
      }, [active]);
      return now;
    }

    function useAnchorPosition(anchorRef, panelRef, open, revision) {
      const [position, setPosition] = React.useState({ left: 0, top: 0, ready: false });

      React.useLayoutEffect(() => {
        if (!open) {
          setPosition((current) => (current.ready ? { left: 0, top: 0, ready: false } : current));
          return undefined;
        }

        const update = (event) => {
          if (event?.target instanceof Node && panelRef.current?.contains(event.target)) return;
          const anchor = anchorRef.current;
          const panel = panelRef.current;
          if (anchor === null || panel === null) return;

          const rect = anchor.getBoundingClientRect();
          const width = panel.offsetWidth || 248;
          const height = panel.offsetHeight || 160;
          const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
          const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
          const overlayTop = Number.parseFloat(
            window.getComputedStyle(panel).getPropertyValue('--dsh-frame-overlay-top'),
          ) || 12;
          const margin = Math.max(12, overlayTop);

          let left = rect.right - width;
          left = Math.max(margin, Math.min(left, viewportWidth - width - margin));

          let top = rect.top - height - PANEL_GAP;
          if (top < margin) top = rect.bottom + PANEL_GAP;
          if (top + height > viewportHeight - margin) {
            top = Math.max(margin, viewportHeight - height - margin);
          }

          setPosition({ left, top, ready: true });
        };

        update();
        window.addEventListener('resize', update);
        window.addEventListener('scroll', update, true);
        return () => {
          window.removeEventListener('resize', update);
          window.removeEventListener('scroll', update, true);
        };
      }, [anchorRef, panelRef, open, revision]);

      return position;
    }

    function MetricRow(props) {
      const { label, used, endAt, included, now, t } = props;
      const hasValue = included !== false && used !== null;
      const detail = [];

      if (hasValue) {
        detail.push(t('remaining', { percent: formatPercent(100 - used) }));
      }
      if (hasValue && endAt !== undefined) {
        const reset = resetText(endAt, now, t);
        if (reset.length > 0) detail.push(reset);
      }

      return h('div', { className: 'mmr-row' },
        h('div', { className: 'mmr-line' },
          h('span', { className: 'mmr-label' }, label),
          h('span', { className: 'mmr-value' },
            included === false
              ? t('notIncluded')
              : hasValue ? t('used', { percent: formatPercent(used) }) : '—',
          ),
        ),
        detail.length > 0
          ? h('div', { className: 'mmr-detail' }, detail.join(' · '))
          : null,
      );
    }

    function MiniMaxRings(props) {
      const directory = props.directory;
      const t = props.t;
      const subscribe = React.useCallback(
        (listener) => directory === undefined ? () => {} : directory.subscribe(listener),
        [directory],
      );
      const getSnapshot = React.useCallback(
        () => directory === undefined ? EMPTY_STATE : directory.getSnapshot(),
        [directory],
      );
      const directoryState = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

      const current = directoryState?.current;
      const provider = current?.provider;
      const region = regionOf(provider);
      const enabled = region !== undefined;
      const data = useUsage(enabled, region);
      const model = data ? pickModel(data.models, current?.model) : undefined;

      const [pinned, setPinned] = React.useState(false);
      const [hovered, setHovered] = React.useState(false);
      const [suppressed, setSuppressed] = React.useState(false);
      const open = enabled && (pinned || (hovered && !suppressed));

      const rootRef = React.useRef(null);
      const buttonRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const hoverTimer = React.useRef(undefined);
      const closeTimer = React.useRef(undefined);
      const panelId = 'mmr-panel-' + React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
      const position = useAnchorPosition(buttonRef, panelRef, open, data);
      const now = useNow(open);

      React.useEffect(() => {
        if (!enabled) {
          setPinned(false);
          setHovered(false);
          setSuppressed(false);
        }
      }, [enabled]);

      React.useEffect(() => () => {
        if (hoverTimer.current !== undefined) clearTimeout(hoverTimer.current);
        if (closeTimer.current !== undefined) clearTimeout(closeTimer.current);
      }, []);

      React.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
          setPinned(false);
          setHovered(false);
          setSuppressed(true);
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          setPinned(false);
          setHovered(false);
          setSuppressed(true);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);

      if (!enabled) return null;

      const enter = () => {
        if (closeTimer.current !== undefined) clearTimeout(closeTimer.current);
        setSuppressed(false);
        if (hoverTimer.current !== undefined) return;
        hoverTimer.current = setTimeout(() => {
          hoverTimer.current = undefined;
          setHovered(true);
        }, HOVER_OPEN_MS);
      };
      const leave = () => {
        if (hoverTimer.current !== undefined) {
          clearTimeout(hoverTimer.current);
          hoverTimer.current = undefined;
        }
        if (closeTimer.current !== undefined) clearTimeout(closeTimer.current);
        closeTimer.current = setTimeout(() => {
          closeTimer.current = undefined;
          setHovered(false);
          setSuppressed(false);
        }, HOVER_CLOSE_MS);
      };

      const weeklyUsed = model ? usedOf(model.weeklyRemainingPercent) : null;
      const intervalUsed = model ? usedOf(model.intervalRemainingPercent) : null;
      const loading = data === null;
      const errorText = errorTextOf(data, t);
      const summary = model
        ? t('aria', {
            weekly: formatPercent(weeklyUsed),
            interval: formatPercent(intervalUsed),
          })
        : errorText || (loading ? t('loading') : t('empty'));

      const outerLength = weeklyUsed === null ? 0 : OUTER_CIRCUMFERENCE * weeklyUsed / 100;
      const innerLength = intervalUsed === null ? 0 : INNER_CIRCUMFERENCE * intervalUsed / 100;

      return h('span', {
        className: 'mmr-root',
        'data-minimax-usage': 'true',
        'data-provider': provider,
        'data-region': region,
        onMouseEnter: enter,
        onMouseLeave: leave,
      },
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: 'mmr-button',
          'aria-label': summary,
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-controls': open ? panelId : undefined,
          'data-loading': loading ? 'true' : undefined,
          'data-error': errorText.length > 0 && model === undefined ? 'true' : undefined,
          'data-stale': data?.stale ? 'true' : undefined,
          onMouseDown: (event) => {
            event.preventDefault();
          },
          onClick: (event) => {
            event.stopPropagation();
            if (pinned) {
              setPinned(false);
              setSuppressed(true);
            } else {
              setPinned(true);
              setSuppressed(false);
            }
          },
        },
          h('svg', {
            className: 'mmr-svg',
            viewBox: '0 0 16 16',
            width: 16,
            height: 16,
            'aria-hidden': 'true',
          },
            h('circle', {
              className: 'mmr-track',
              cx: 8,
              cy: 8,
              r: OUTER_RADIUS,
            }),
            h('circle', {
              className: 'mmr-track',
              cx: 8,
              cy: 8,
              r: INNER_RADIUS,
            }),
            outerLength > 0
              ? h('circle', {
                  className: 'mmr-fill',
                  cx: 8,
                  cy: 8,
                  r: OUTER_RADIUS,
                  strokeDasharray: outerLength + ' ' + OUTER_CIRCUMFERENCE,
                  transform: 'rotate(-90 8 8)',
                })
              : null,
            innerLength > 0
              ? h('circle', {
                  className: 'mmr-fill',
                  cx: 8,
                  cy: 8,
                  r: INNER_RADIUS,
                  strokeDasharray: innerLength + ' ' + INNER_CIRCUMFERENCE,
                  transform: 'rotate(-90 8 8)',
                })
              : null,
          ),
        ),
        open ? createPortal(
          h('div', {
            ref: panelRef,
            id: panelId,
            className: 'mmr-panel',
            role: 'dialog',
            'aria-label': t('title'),
            style: {
              left: position.left,
              top: position.top,
              visibility: position.ready ? 'visible' : 'hidden',
            },
            onMouseEnter: enter,
            onMouseLeave: leave,
            onClick: (event) => {
              event.stopPropagation();
            },
          },
            h('div', { className: 'mmr-head' },
              h('div', { className: 'mmr-heading' },
                h('div', { className: 'mmr-title' }, t('title')),
                h('div', { className: 'mmr-sub' },
                  t('region.' + region) + (data?.planName ? ' · ' + data.planName : ''),
                ),
              ),
              data?.fetchedAt
                ? h('span', { className: 'mmr-live' }, t('updated', { time: formatTime(data.fetchedAt) }))
                : null,
            ),
            errorText.length > 0 && !data?.stale
              ? h('div', { className: 'mmr-error' }, errorText)
              : null,
            data?.stale
              ? h('div', { className: 'mmr-stale' }, t('stale'))
              : null,
            model
              ? h('div', { className: 'mmr-rows' },
                  h(MetricRow, {
                    label: t('ring.outer'),
                    used: weeklyUsed,
                    endAt: model.weeklyEndAt,
                    included: model.included,
                    now,
                    t,
                  }),
                  h(MetricRow, {
                    label: t('ring.inner'),
                    used: intervalUsed,
                    endAt: model.intervalEndAt,
                    included: model.included,
                    now,
                    t,
                  }),
                )
              : errorText.length === 0
                ? h('div', { className: 'mmr-empty' }, loading ? t('loading') : t('empty'))
                : null,
          ),
          document.body,
        ) : null,
      );
    }

    const inject = ['locale', 'slots'];

    function apply(ctx) {
      ctx.effect(
        () => ctx.locale.register(NS, { en: EN, zh: ZH }),
        'dsh-minimax-usage: dictionaries',
      );

      ctx.effect(() => {
        const style = document.createElement('style');
        style.dataset.plugin = 'dsh-minimax-usage';
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, 'dsh-minimax-usage: styles');

      if (typeof ctx.inject !== 'function') return;

      ctx.inject(['slots', 'modelDirectories'], (scope) => {
        const t = ctx.locale.bind(NS);
        const models = scope.modelDirectories;

        scope.slots.inject('conversation.input.right', () => scope.slots.register({
          name: 'conversation.input.right',
          id: 'minimax-usage',
          order: 30,
          label: t('title'),
          inject: (sessionId) => {
            let directory;
            try {
              directory = models.directoryFor(sessionId).store;
            } catch {
              directory = undefined;
            }
            return { directory, t };
          },
        }, MiniMaxRings));
      });
    }

    const module = { exports: {} };
    module.exports.inject = inject;
    module.exports.apply = apply;
    return module.exports;
  },
});
