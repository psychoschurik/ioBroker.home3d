// The phone view: on a narrow screen (or with ?phone in the address) the 3D view gets a bar at the bottom with 3D, Räume,
// Was ist los? and Hauscheck. "Räume" shows the room cards of the room bar in a grid, "Was ist los?" everything worth a
// look (whats-up.ts) with one tap to settle it, "Hauscheck" goes through what is still open or on, one after another,
// and the view flies to each. On a larger screen only the house check lives here, opened by the chip "Hauscheck"
// beside "Zeitreise". Patch `phoneView` in tasks.ts puts it below the 3D view of the panel.
import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import {
    checkItems,
    fixAll,
    NOTE_DOMAIN,
    PHONE_QUERY,
    settled,
    stepNow,
    UP_GROUPS,
    whatsUp,
    type UpInput,
    type UpItem,
} from './whats-up';

export { isPhone } from './whats-up';

type Tab = '3d' | 'rooms' | 'now' | 'check';

/** What the element needs of the page's hass. */
interface HassLike {
    states: Record<string, unknown>;
    callService(domain: string, service: string, data: Record<string, unknown>): Promise<unknown>;
}

export class Fp3dPhone extends LitElement {
    static properties = {
        hass: { attribute: false },
        building: { attribute: false },
        roomId: { attribute: false },
        phone: { type: Boolean, reflect: true },
        source: { attribute: false },
        t: { attribute: false },
        _tab: { state: true },
        _run: { state: true },
        _fixing: { state: true },
    };

    declare hass: HassLike | null;
    /** The plan, for the room cards. */
    declare building: unknown;
    /** The open room: its card is marked. */
    declare roomId: string | null;
    /** The bar at the bottom (a phone); without it only the house check shows, when opened. */
    declare phone: boolean;
    /** What the 3D view knows (warnings, open windows, rooms, health); null before it is ready. */
    declare source: (() => UpInput | null) | null;
    /** A text of the 3D view. */
    declare t: (key: string, vars?: Record<string, string | number>) => string;
    declare private _tab: Tab;
    /** The house check under way: its steps as it began, the one shown; index = steps.length: the summary. */
    declare private _run: { steps: UpItem[]; index: number } | null;
    /** The item whose tap (lights off, lock …) is on its way. */
    declare private _fixing: string | null;
    private items: UpItem[] = [];
    private media: MediaQueryList | null = null;
    private fixTimer: ReturnType<typeof setTimeout> | undefined;
    private nextTimer: ReturnType<typeof setTimeout> | undefined;

    constructor() {
        super();
        this.hass = null;
        this.building = null;
        this.roomId = null;
        this.phone = false;
        this.source = null;
        this.t = (key: string) => key;
        this._tab = '3d';
        this._run = null;
        this._fixing = null;
    }

    private readonly onMedia = (): void => {
        this.dispatchEvent(new CustomEvent('phone-change', { bubbles: true, composed: true }));
    };

    connectedCallback(): void {
        super.connectedCallback();
        if (typeof matchMedia === 'function') {
            this.media = matchMedia(PHONE_QUERY);
            this.media.addEventListener('change', this.onMedia);
        }
    }

    disconnectedCallback(): void {
        super.disconnectedCallback();
        this.media?.removeEventListener('change', this.onMedia);
        clearTimeout(this.fixTimer);
        clearTimeout(this.nextTimer);
    }

    /** The chip "Hauscheck" of a larger screen: opens the check's first page. */
    openCheck(): void {
        this._run = null;
        this.setTab('check');
    }

    private setTab(tab: Tab): void {
        if (tab === this._tab) {
            return;
        }
        this._tab = tab;
        if (tab !== 'check') {
            this._run = null;
        }
        // a sheet over the view: the room panel makes way
        this.dispatchEvent(
            new CustomEvent('phone-sheet', { detail: { open: tab !== '3d' }, bubbles: true, composed: true }),
        );
    }

    /** The view flies to the item's device (or the room of its window). */
    private show(item: UpItem): void {
        this.dispatchEvent(
            new CustomEvent('phone-show', { detail: { entity: item.entity }, bubbles: true, composed: true }),
        );
    }

    private fix(item: UpItem): void {
        const f = item.fix;
        if (!f || !this.hass) {
            return;
        }
        this._fixing = item.key;
        clearTimeout(this.fixTimer);
        // nothing came back (a device that does not answer): the button is free again
        this.fixTimer = setTimeout(() => (this._fixing = null), 8000);
        if (f.domain === NOTE_DOMAIN) {
            // a note: the 3D view changes it in the plan
            this.dispatchEvent(
                new CustomEvent('phone-note', { detail: { id: f.ids[0] }, bubbles: true, composed: true }),
            );
            return;
        }
        void this.hass.callService(f.domain, f.service, { entity_id: f.ids }).catch(() => (this._fixing = null));
    }

    /** "Alle aus": the lights off and the players paused, one call per service. */
    private fixEvery(items: readonly UpItem[]): void {
        const hass = this.hass;
        if (!hass) {
            return;
        }
        for (const f of fixAll(items)) {
            void hass.callService(f.domain, f.service, { entity_id: f.ids }).catch(() => undefined);
        }
    }

    /** The button "Alle aus" for what is on, when there is more than one. */
    private allOff(items: readonly UpItem[]): TemplateResult | typeof nothing {
        const on = items.filter(i => i.group === 'on' && i.fix);
        return on.length > 1
            ? html`<button
                  class="all"
                  @click=${() => this.fixEvery(on)}
              >
                  ${this.t('up_all_off')}
              </button>`
            : nothing;
    }

    private start(steps: UpItem[]): void {
        this._run = steps.length ? { steps, index: 0 } : null;
        if (steps.length) {
            this.show(steps[0]);
        }
    }

    private go(index: number): void {
        const run = this._run;
        if (!run) {
            return;
        }
        clearTimeout(this.nextTimer);
        this._run = { ...run, index: Math.max(0, Math.min(run.steps.length, index)) };
        if (index < run.steps.length) {
            this.show(run.steps[index]);
        }
    }

    private stop(): void {
        clearTimeout(this.nextTimer);
        this._run = null;
        this.setTab('3d');
    }

    protected updated(): void {
        const key = this._fixing;
        if (!key || this.items.some(i => i.key === key)) {
            return;
        }
        // the tap settled it; was it the house check's step shown: on to the next one after a moment
        this._fixing = null;
        clearTimeout(this.fixTimer);
        const run = this._run;
        if (run && run.index < run.steps.length && run.steps[run.index].key === key) {
            this.nextTimer = setTimeout(() => this._run === run && this.go(run.index + 1), 800);
        }
    }

    protected render(): TemplateResult | typeof nothing {
        if (!this.hass) {
            return nothing;
        }
        const busy = this.phone || this._tab !== '3d';
        this.items = busy ? this.list() : [];
        const sheet =
            this._tab === 'rooms'
                ? this.renderRooms()
                : this._tab === 'now'
                  ? this.renderNow()
                  : this._tab === 'check'
                    ? this.renderCheck()
                    : nothing;
        return html`${sheet}${this.phone ? this.renderNav() : nothing}`;
    }

    private list(): UpItem[] {
        const input = this.source?.();
        return input ? whatsUp(input) : [];
    }

    private renderNav(): TemplateResult {
        const warnings = this.items.filter(i => i.group === 'alert').length;
        const count = this.items.length;
        const tab = (id: Tab, icon: string, label: string, badge?: TemplateResult): TemplateResult =>
            html`<button
                aria-current=${this._tab === id ? 'page' : 'false'}
                @click=${() => this.setTab(this._tab === id ? '3d' : id)}
            >
                <span class="ico"><ha-icon icon=${`mdi:${icon}`}></ha-icon>${badge ?? nothing}</span>
                <span>${label}</span>
            </button>`;
        return html`<nav aria-label=${this.t('phone_nav')}>
            ${tab('3d', 'cube-outline', this.t('phone_3d'))} ${tab('rooms', 'view-grid-outline', this.t('phone_rooms'))}
            ${tab(
                'now',
                'bell-outline',
                this.t('phone_now'),
                count ? html`<b class="badge ${warnings ? 'hot' : ''}">${warnings || count}</b>` : undefined,
            )}
            ${tab('check', 'clipboard-check-outline', this.t('phone_check'))}
        </nav>`;
    }

    private head(title: string, close: () => void): TemplateResult {
        return html`<header>
            <b>${title}</b>
            <button
                class="x"
                aria-label=${this.t('close')}
                @click=${close}
            >
                ✕
            </button>
        </header>`;
    }

    private renderRooms(): TemplateResult {
        return html`<section
            class="sheet"
            role="dialog"
            aria-label=${this.t('phone_rooms')}
        >
            ${this.head(this.t('phone_rooms'), () => this.setTab('3d'))}
            <div class="body">
                <fp3d-room-bar
                    grid
                    favorites
                    .hass=${this.hass}
                    .building=${this.building}
                    .floorId=${null}
                    .roomId=${this.roomId}
                    @room-pick=${() => this.setTab('3d')}
                ></fp3d-room-bar>
            </div>
        </section>`;
    }

    private row(item: UpItem, close: boolean): TemplateResult {
        const where = [item.status, item.room?.name].filter(Boolean).join(' · ');
        return html`<div class="row row-${item.group}">
            <button
                class="go"
                @click=${() => {
                    this.show(item);
                    if (close) {
                        this.setTab('3d');
                    }
                }}
            >
                <ha-icon icon=${`mdi:${item.icon}`}></ha-icon>
                <span class="txt"><b>${item.name}</b>${where ? html`<small>${where}</small>` : nothing}</span>
            </button>
            ${
                item.fix
                    ? html`<button
                          class="fix"
                          ?disabled=${this._fixing === item.key}
                          @click=${() => this.fix(item)}
                      >
                          ${item.fix.label}
                      </button>`
                    : nothing
            }
        </div>`;
    }

    private renderNow(): TemplateResult {
        const items = this.items;
        return html`<section
            class="sheet"
            role="dialog"
            aria-label=${this.t('phone_now')}
        >
            ${this.head(this.t('phone_now'), () => this.setTab('3d'))}
            <div class="body">
                ${
                    items.length
                        ? UP_GROUPS.map(g => {
                              const list = items.filter(i => i.group === g);
                              return list.length
                                  ? html`<div class="group">
                                            <h4>${this.t(`up_group_${g}`)}</h4>
                                            ${g === 'on' ? this.allOff(list) : nothing}
                                        </div>
                                        ${list.map(i => this.row(i, true))}`
                                  : nothing;
                          })
                        : html`<p class="calm">
                              <ha-icon icon="mdi:check-circle-outline"></ha-icon> ${this.t('up_none')}
                          </p>`
                }
            </div>
        </section>`;
    }

    private renderCheck(): TemplateResult {
        const run = this._run;
        const items = this.items;
        if (!run) {
            const steps = checkItems(items);
            const counts = UP_GROUPS.map(g => [g, steps.filter(s => s.group === g).length] as const).filter(
                ([, n]) => n,
            );
            return html`<section
                class="sheet"
                role="dialog"
                aria-label=${this.t('check_title')}
            >
                ${this.head(this.t('check_title'), () => this.stop())}
                <div class="body">
                    <p class="hint">${this.t('check_hint')}</p>
                    ${
                        steps.length
                            ? html`<ul class="counts">
                                      ${counts.map(([g, n]) => html`<li><b>${n}</b> ${this.t(`up_group_${g}`)}</li>`)}
                                  </ul>
                                  <div class="actions">
                                      <button
                                          class="primary"
                                          @click=${() => this.start(steps)}
                                      >
                                          ${this.t('check_start', { n: steps.length })}
                                      </button>
                                  </div>`
                            : html`<p class="calm">
                                  <ha-icon icon="mdi:check-circle-outline"></ha-icon> ${this.t('check_ok')}
                              </p>`
                    }
                </div>
            </section>`;
        }
        if (run.index >= run.steps.length) {
            const left = run.steps.filter(s => !settled(s, items)).map(s => stepNow(s, items));
            const done = run.steps.length - left.length;
            return html`<section
                class="sheet"
                role="dialog"
                aria-label=${this.t('check_title')}
            >
                ${this.head(this.t('check_title'), () => this.stop())}
                <div class="body">
                    <p class="calm ${left.length ? 'left' : ''}">
                        <ha-icon
                            icon=${left.length ? 'mdi:alert-circle-outline' : 'mdi:check-circle-outline'}
                        ></ha-icon>
                        ${left.length ? this.t('check_left', { n: left.length }) : this.t('check_all_done')}
                    </p>
                    ${done ? html`<p class="hint">${this.t('check_settled_n', { n: done })}</p>` : nothing}
                    ${left.map(i => this.row(i, false))}
                    <div class="actions">
                        ${this.allOff(left)}
                        <button @click=${() => this.start(checkItems(items))}>${this.t('check_again')}</button>
                        <button
                            class="primary"
                            @click=${() => this.stop()}
                        >
                            ${this.t('check_close')}
                        </button>
                    </div>
                </div>
            </section>`;
        }
        const step = run.steps[run.index];
        const live = stepNow(step, items);
        const done = settled(step, items);
        const where = [live.status, live.room?.name].filter(Boolean).join(' · ');
        const last = run.index + 1 >= run.steps.length;
        return html`<section
            class="card"
            role="dialog"
            aria-label=${this.t('check_title')}
        >
            <header>
                <span class="step"
                    >${this.t('check_title')} · ${this.t('check_step', { i: run.index + 1, n: run.steps.length })}</span
                >
                <button
                    class="x"
                    aria-label=${this.t('close')}
                    @click=${() => this.stop()}
                >
                    ✕
                </button>
            </header>
            <div class="row ${done ? 'row-done' : `row-${live.group}`}">
                <button
                    class="go"
                    @click=${() => this.show(live)}
                >
                    <ha-icon icon=${done ? 'mdi:check-circle' : `mdi:${live.icon}`}></ha-icon>
                    <span class="txt"><b>${live.name}</b><small>${done ? this.t('check_settled') : where}</small></span>
                </button>
                ${
                    !done && live.fix
                        ? html`<button
                              class="fix"
                              ?disabled=${this._fixing === live.key}
                              @click=${() => this.fix(live)}
                          >
                              ${live.fix.label}
                          </button>`
                        : nothing
                }
            </div>
            <div class="actions">
                <button
                    ?disabled=${run.index === 0}
                    @click=${() => this.go(run.index - 1)}
                >
                    ← ${this.t('check_back')}
                </button>
                <button
                    class="primary"
                    @click=${() => this.go(run.index + 1)}
                >
                    ${last ? this.t('check_finish') : this.t('check_next')} →
                </button>
            </div>
        </section>`;
    }

    static styles = css`
        :host {
            display: block;
            position: relative;
            flex: none;
            z-index: 6;
            color: var(--fp3d-text, #e6eefc);
            font-size: 14px;
        }
        button {
            font: inherit;
            color: inherit;
            cursor: pointer;
        }
        ha-icon {
            --mdc-icon-size: 22px;
            flex: none;
        }
        /* the bar at the bottom of a phone */
        nav {
            display: flex;
            height: 56px;
            padding-bottom: env(safe-area-inset-bottom, 0px);
            background: var(--fp3d-chrome-solid, #0f1729);
            border-top: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
        }
        nav button {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            padding: 0 2px;
            border: 0;
            background: none;
            color: var(--fp3d-muted, #8a9bb8);
            font-size: 11px;
            white-space: nowrap;
        }
        nav button > span:last-child {
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        nav button[aria-current='page'] {
            color: var(--fp3d-accent, #37e0ff);
        }
        .ico {
            position: relative;
            display: inline-flex;
        }
        .badge {
            position: absolute;
            top: -4px;
            left: 15px;
            min-width: 16px;
            height: 16px;
            padding: 0 4px;
            box-sizing: border-box;
            border-radius: 8px;
            background: var(--fp3d-accent, #37e0ff);
            color: var(--fp3d-accent-text, #041018);
            font-size: 10px;
            line-height: 16px;
            text-align: center;
        }
        .badge.hot {
            background: var(--fp3d-danger, #ff6b8b);
            color: #fff;
        }
        /* a sheet over the lower part of the view, just above the bar */
        .sheet,
        .card {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 100%;
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            background: var(--fp3d-chrome-solid, #0f1729);
            border: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
            box-shadow: var(--fp3d-shadow, 0 8px 28px rgba(0, 0, 0, 0.35));
        }
        .sheet {
            max-height: min(68vh, 620px);
            border-bottom: 0;
            border-radius: 16px 16px 0 0;
        }
        .card {
            left: 8px;
            right: 8px;
            bottom: calc(100% + 8px);
            padding-bottom: 10px;
            border-radius: 16px;
        }
        /* a larger screen: the house check in the middle, above the switches */
        :host(:not([phone])) .sheet,
        :host(:not([phone])) .card {
            left: 50%;
            right: auto;
            width: min(440px, calc(100vw - 24px));
            bottom: calc(100% + 60px);
            transform: translateX(-50%);
            border-bottom: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
            border-radius: 16px;
        }
        header {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px 10px 6px 16px;
        }
        header b,
        header .step {
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        header b {
            font-size: 16px;
        }
        header .step {
            color: var(--fp3d-muted, #8a9bb8);
            font-size: 12px;
        }
        .x {
            flex: none;
            width: 32px;
            height: 32px;
            border: 0;
            border-radius: 50%;
            background: color-mix(in srgb, var(--fp3d-text, #e6eefc) 7%, transparent);
        }
        .body {
            overflow-y: auto;
            scrollbar-width: thin;
            overscroll-behavior: contain;
            padding: 0 12px 14px;
        }
        .group {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .group .all {
            height: 28px;
            margin: 6px 0 0;
            padding: 0 12px;
            border: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
            border-radius: 999px;
            background: none;
            color: var(--fp3d-accent, #37e0ff);
            font-size: 12px;
        }
        h4 {
            margin: 12px 4px 6px;
            color: var(--fp3d-muted, #8a9bb8);
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.06em;
            text-transform: uppercase;
        }
        .row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin: 0 0 6px;
            padding: 4px 6px 4px 4px;
            border-radius: 12px;
            background: color-mix(in srgb, var(--fp3d-text, #e6eefc) 4%, transparent);
        }
        .card .row {
            margin: 2px 10px 10px;
            padding: 8px 8px 8px 6px;
        }
        .go {
            flex: 1;
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 6px;
            border: 0;
            background: none;
            text-align: left;
        }
        .txt {
            min-width: 0;
            display: flex;
            flex-direction: column;
        }
        .txt b,
        .txt small {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .txt b {
            font-weight: 600;
        }
        .txt small {
            color: var(--fp3d-muted, #8a9bb8);
            font-size: 12px;
        }
        .row-alert ha-icon {
            color: var(--fp3d-danger, #ff6b8b);
        }
        .row-open ha-icon,
        .row-lock ha-icon {
            color: var(--fp3d-warm, #ffb547);
        }
        .row-on ha-icon {
            color: #ffd36b;
        }
        .row-tech ha-icon {
            color: #c9a7ff;
        }
        .row-done ha-icon {
            color: #5fd38a;
        }
        .fix {
            flex: none;
            height: 32px;
            padding: 0 14px;
            border: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
            border-radius: 999px;
            background: color-mix(in srgb, var(--fp3d-text, #e6eefc) 9%, transparent);
            font-size: 13px;
        }
        .fix:disabled {
            opacity: 0.5;
            cursor: progress;
        }
        .calm {
            display: flex;
            align-items: center;
            gap: 8px;
            margin: 10px 4px;
            font-size: 15px;
        }
        .calm ha-icon {
            color: #5fd38a;
        }
        .calm.left ha-icon {
            color: var(--fp3d-warm, #ffb547);
        }
        .hint {
            margin: 4px 4px 10px;
            color: var(--fp3d-muted, #8a9bb8);
            font-size: 13px;
        }
        .counts {
            margin: 0 4px 12px;
            padding: 0;
            list-style: none;
            display: flex;
            flex-wrap: wrap;
            gap: 6px 14px;
        }
        .actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            padding: 0 10px;
        }
        .body .actions {
            padding: 8px 0 0;
        }
        .actions button {
            height: 36px;
            padding: 0 16px;
            border: 1px solid var(--fp3d-line, rgba(120, 170, 255, 0.16));
            border-radius: 999px;
            background: color-mix(in srgb, var(--fp3d-text, #e6eefc) 7%, transparent);
        }
        .actions button:disabled {
            opacity: 0.4;
            cursor: default;
        }
        .actions .primary {
            border-color: transparent;
            background: var(--fp3d-accent, #37e0ff);
            color: var(--fp3d-accent-text, #041018);
            font-weight: 600;
        }
    `;
}

if (!customElements.get('fp3d-phone')) {
    customElements.define('fp3d-phone', Fp3dPhone);
}
