// A wall panel with a display and two keys below it (furniture type "wall_panel", added in tasks.ts), as a Sonoff
// NSPanel: it hangs on the wall like a light switch. Its display is bright while somebody uses it, dim while the
// screensaver shows and dark while the panel is offline; its keys press buttons. Pure logic, no DOM and no three.js.

/** What the display shows. */
export type PanelDisplay = 'bright' | 'dim' | 'dark';

interface PanelState {
    state: string;
    attributes?: Readonly<Record<string, unknown>>;
}

/** A rectangle on the front of the panel, in parts of its width (-0.5 … 0.5) and height (0 … 1). */
export interface PanelRect {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
}

export type Rgb = [number, number, number];

/** The front of an NSPanel (EU) is 86 × 86 mm: millimetres from its middle and from its lower edge. */
const MM = 1 / 86;

/** The rim of the housing around the glass and around each key: less than a millimetre. */
const RIM = 0.8 * MM;

/** The gap in which a key moves. */
const JOINT = 0.2 * MM;

/** The rim between the keys and the glass (its lower edge). */
const BAR = 25 * MM;

/** The glass: deep black, up to the rim. It lies back behind the housing. */
export const PANEL_GLASS: PanelRect = { x0: -0.5 + RIM, x1: 0.5 - RIM, y0: BAR + RIM, y1: 1 - RIM };

/** The picture: 3.5" in landscape in the middle of the glass, with a black border around it. */
export const PANEL_SCREEN: PanelRect = { x0: -36.7 * MM, x1: 36.7 * MM, y0: 31 * MM, y1: 80 * MM };

/** The two keys below the glass, left and right. */
export const PANEL_KEYS: readonly [PanelRect, PanelRect] = [
    { x0: -0.5 + RIM + JOINT, x1: -RIM / 2 - JOINT, y0: RIM + JOINT, y1: BAR - JOINT },
    { x0: RIM / 2 + JOINT, x1: 0.5 - RIM - JOINT, y0: RIM + JOINT, y1: BAR - JOINT },
];

/** The rim of the housing: left, right, above, below, between glass and keys, between the keys. */
export const PANEL_FRAME: readonly PanelRect[] = [
    { x0: -0.5, x1: -0.5 + RIM, y0: 0, y1: 1 },
    { x0: 0.5 - RIM, x1: 0.5, y0: 0, y1: 1 },
    { x0: -0.5 + RIM, x1: 0.5 - RIM, y0: 1 - RIM, y1: 1 },
    { x0: -0.5 + RIM, x1: 0.5 - RIM, y0: 0, y1: RIM },
    { x0: -0.5 + RIM, x1: 0.5 - RIM, y0: BAR, y1: BAR + RIM },
    { x0: -RIM / 2, x1: RIM / 2, y0: RIM, y1: BAR },
];

/** How far the glass lies behind the front (m); the joints around the keys are as deep. */
export const PANEL_RECESS = 0.002;

/** How far the keys stand out of the front (m). */
export const PANEL_KEY_OUT = 0.0005;

/** The housing's colours: its body and keys, the narrow rim (a hairline of light on black), what shows in the joints, and the edges' light side. */
export interface PanelColors {
    body: number;
    rim: number;
    top: number;
    joint: number;
    glass: number;
}

/**
 * Black that stays black. The light styles turn dark colours into greys; these have no green and as much red as blue,
 * which no other part has, so the shader knows them (PANEL_BLACK_GLSL) however much the shading darkens them.
 */
const BLACK = { deep: 0x020002, joint: 0x010001, body: 0x0b000b, rim: 0x180018, top: 0x120012 };

/** In the shader, `c` is a surface's colour (linear): a panel's black is drawn as it is, without its mark. */
export const PANEL_BLACK_GLSL =
    'if (!line && c.r > 0.0 && c.r < 0.01 && c.g < c.r * 0.01 && abs(c.r - c.b) < c.r * 0.01) return vec3(c.r);';

/** The housing is white or black; the glass of the display is black in both. */
export function panelColors(variant: string | null | undefined): PanelColors {
    return variant === 'black'
        ? { body: BLACK.body, rim: BLACK.rim, top: BLACK.top, joint: BLACK.joint, glass: BLACK.deep }
        : { body: 0xffffff, rim: 0xffffff, top: 0xffffff, joint: 0x3c3f43, glass: BLACK.deep };
}

/** The entity of a link, null for none. */
export function linked(id: string | null | undefined): string | null {
    return id && id !== 'none' ? id : null;
}

const yes = (s: string): boolean => /^(on|true|1|open|home|online|connected)$/i.test(s.trim());
const gone = (st: PanelState | undefined): boolean => !st || /^(unavailable|unknown|)$/i.test(st.state.trim());

/** A datapoint that is on while its device is NOT reachable, by its role (`info.unreachable` of an NSPanel). */
function inverted(st: PanelState): boolean {
    const role = st.attributes?.iobroker_role;
    return typeof role === 'string' && /^indicator(?:\.maintenance)?\.unreach$/.test(role);
}

/**
 * What the display shows by the links "reachable" and "screensaver". "Reachable" may also be a datapoint that says
 * the opposite (role `indicator.maintenance.unreach`): the room's list marks it only while the panel is offline. A link that is not set does not count: a panel
 * without any is bright. A linked "reachable" without a value is offline; a screensaver without a value is not on.
 */
export function panelDisplay(
    states: Readonly<Record<string, PanelState | undefined>>,
    online: string | null | undefined,
    standby: string | null | undefined,
): PanelDisplay {
    const on = linked(online);
    if (on && (gone(states[on]) || yes(states[on]!.state) === inverted(states[on]!))) {
        return 'dark';
    }
    const saver = linked(standby);
    return saver && !gone(states[saver]) && yes(states[saver]!.state) ? 'dim' : 'bright';
}

/** A button by the role of its datapoint (`button`, `button.play` …). */
export function isButton(role: unknown): boolean {
    return typeof role === 'string' && /^button(?:\.|$)/.test(role);
}

/**
 * How a key is pressed: a button is always written `true` (its datapoint often still holds the `true` of the last
 * press, toggled it would get `false`), anything else (a relay, a boolean datapoint) is switched over.
 */
export function pressCall(entityId: string, role: unknown): [domain: string, service: string] {
    return [entityId.slice(0, entityId.indexOf('.')), isButton(role) ? 'turn_on' : 'toggle'];
}

const TILES: readonly Rgb[] = [
    [0.5, 0.26, 0.02],
    [0.03, 0.22, 0.5],
    [0.04, 0.4, 0.12],
    [0.5, 0.07, 0.05],
    [0.03, 0.22, 0.5],
    [0.3, 0.32, 0.36],
];

/**
 * The light of the display as rectangles in parts of the display's own width and height (0 … 1), the background first:
 * a page with a heading and six tiles, or a screensaver with its clock and the row of the forecast. Nothing while dark.
 */
export function panelLight(display: PanelDisplay): (PanelRect & { color: Rgb })[] {
    if (display === 'dark') {
        return [];
    }
    if (display === 'dim') {
        const out: (PanelRect & { color: Rgb })[] = [{ x0: 0, x1: 1, y0: 0, y1: 1, color: [0.001, 0.002, 0.004] }];
        // the clock: hours and minutes
        for (const x of [0.2, 0.34, 0.54, 0.68]) {
            out.push({ x0: x, x1: x + 0.11, y0: 0.52, y1: 0.82, color: [0.022, 0.025, 0.031] });
        }
        for (let i = 0; i < 4; i++) {
            out.push({ x0: 0.1 + i * 0.22, x1: 0.22 + i * 0.22, y0: 0.14, y1: 0.28, color: [0.005, 0.009, 0.015] });
        }
        return out;
    }
    const out: (PanelRect & { color: Rgb })[] = [
        { x0: 0, x1: 1, y0: 0, y1: 1, color: [0.02, 0.045, 0.1] },
        { x0: 0.25, x1: 0.75, y0: 0.86, y1: 0.93, color: [0.35, 0.38, 0.42] },
    ];
    TILES.forEach((color, i) => {
        const x = 0.09 + (i % 3) * 0.3;
        const y = i < 3 ? 0.48 : 0.1;
        out.push({ x0: x, x1: x + 0.22, y0: y, y1: y + 0.28, color });
    });
    return out;
}

/** How strongly the display lights the wall around it (0 … 1). */
export function panelHalo(display: PanelDisplay): number {
    return display === 'bright' ? 0.09 : display === 'dim' ? 0.002 : 0;
}
