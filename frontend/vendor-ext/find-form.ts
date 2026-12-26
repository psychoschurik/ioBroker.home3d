// ⚙ Settings → 📍 Find of the editor: a search field over every piece of furniture and every device of the plan
// (find-items.ts), floor by floor; a click goes there. Patch `findItems` in tasks.ts puts this into the editor.
import { html, nothing, type TemplateResult } from 'lit';
import type { FindRow } from './find-items';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** At most this many rows are drawn; a search narrows them down. */
export const FIND_SHOWN = 300;

export interface FindHost {
    /** The rows matching the query. */
    rows: FindRow[];
    /** How many pieces the plan has in all. */
    total: number;
    query: string;
    /** The floor shown in the editor now. */
    current: string | null;
    t: T;
    setQuery(query: string): void;
    /** Goes to the piece: its floor, selected, in the middle, blinking. */
    show(row: FindRow): void;
}

export function findForm(host: FindHost): TemplateResult {
    const { t, rows } = host;
    const shown = rows.slice(0, FIND_SHOWN);
    const floors: { id: string; name: string; rows: FindRow[] }[] = [];
    for (const r of shown) {
        const last = floors[floors.length - 1];
        if (last?.id === r.floor) {
            last.rows.push(r);
        } else {
            floors.push({ id: r.floor, name: r.floorName, rows: [r] });
        }
    }
    return html`<section class="fp3d-find">
        <input
            class="fp3d-find-input"
            type="search"
            autofocus
            placeholder=${t('seek_search')}
            .value=${host.query}
            @input=${(ev: Event) => host.setQuery((ev.target as HTMLInputElement).value)}
            @keydown=${(ev: KeyboardEvent) => {
                if (ev.key === 'Enter' && rows.length === 1) {
                    host.show(rows[0]);
                }
            }}
        />
        <p class="fp3d-sub">${t('seek_hint')}</p>
        ${
            !host.total
                ? html`<p class="fp3d-sub">${t('seek_empty')}</p>`
                : !rows.length
                  ? html`<p class="fp3d-sub">${t('seek_none')}</p>`
                  : floors.map(
                        f =>
                            html`<h4 class="fp3d-find-floor ${f.id === host.current ? 'fp3d-find-here' : ''}">
                                    ${f.name}
                                </h4>
                                <div class="fp3d-find-rows">
                                    ${f.rows.map(
                                        r =>
                                            html`<button
                                                class="fp3d-find-row"
                                                title=${t('seek_go')}
                                                @click=${() => host.show(r)}
                                            >
                                                <span class="fp3d-find-name"
                                                    >${r.kind === 'device' ? '◉ ' : ''}${r.name}</span
                                                >
                                                <span class="fp3d-find-what">${r.what}</span>
                                                <span class="fp3d-find-room">${r.room}</span>
                                            </button>`,
                                    )}
                                </div>`,
                    )
        }
        ${
            rows.length > FIND_SHOWN
                ? html`<p class="fp3d-sub">${t('seek_more', { n: rows.length - FIND_SHOWN })}</p>`
                : nothing
        }
    </section>`;
}
