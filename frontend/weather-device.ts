// The weather device of the plan (`weather.*`) from a weather adapter: any datapoint of its current weather chosen at
// "Wetter-Entität" is enough, the condition and the values beside it are found by role and name. Pure functions
// (datapoint.ts reads the objects and saves the device).
import { hash, weatherCondition } from './entities.js';
import type { Binding, Mapping, StateObject, StateValue } from './model.js';

/** A value of the current weather: the attribute of the 3D view, its roles, its name if no role says it. */
const VALUES: { key: string; unit?: string; role: RegExp; name: RegExp }[] = [
    { key: 'temperature', unit: 'temperature_unit', role: /^value\.temperature$/, name: /^(temp|temperature)$/ },
    { key: 'dew_point', role: /^value\.temperature\.dewpoint$/, name: /^dew_?point$/ },
    { key: 'humidity', role: /^value\.humidity$/, name: /^(relative_?)?humidity$/ },
    { key: 'cloud_coverage', role: /^value\.clouds$/, name: /^(clouds|cloud_?cover(age)?)$/ },
    { key: 'visibility', unit: 'visibility_unit', role: /^value\.distance\.visibility$/, name: /^visibility$/ },
    { key: 'wind_speed', unit: 'wind_speed_unit', role: /^value\.speed\.wind$/, name: /^wind_?speed(_10m?)?$/ },
    { key: 'wind_gust_speed', role: /^value\.speed\.wind\.gust$/, name: /^wind_?gusts?(_?speed)?(_10m?)?$/ },
    { key: 'wind_bearing', role: /^value\.direction\.wind$/, name: /^wind_?(bearing|direction)(_10m?)?$/ },
];

const leaf = (id: string): string => id.slice(id.lastIndexOf('.') + 1).toLowerCase();

/** A weather code of the WMO by its name (weather_code, weathercode, wmo …): other services count differently. */
const isWmo = (id: string, o: StateObject | undefined): boolean =>
    o?.common?.type === 'number' && /^(wmo(_?code)?|weather_?code)$/.test(leaf(id));

/** A neighbour that may tell the condition of now: by role or name, and not one of a later hour or day (`_d1`, `12h_`). */
const isCondition = (id: string, o: StateObject): boolean =>
    !/\d/.test(leaf(id)) &&
    (/^weather\.(icon|state)(\.forecast\.0)?$/.test(o.common?.role ?? '') || /^(icon|condition)$/.test(leaf(id)));

/**
 * The datapoint that tells the condition, in the channel of the chosen one: the name of the weather symbol (it knows
 * most and is never translated), else the chosen one or one beside it whose text is a condition, else a WMO code.
 */
function conditionOf(
    chosen: string,
    objects: Record<string, StateObject>,
    states: Record<string, StateValue | undefined>,
): string | null {
    // the chosen one first, then "icon" before "icon_special"
    const ids = [chosen, ...Object.keys(objects).sort()];
    const tells = (id: string): boolean =>
        objects[id].common?.type !== 'number' && weatherCondition(states[id]?.val) !== 'unknown';
    return (
        ids.find(id => objects[id].common?.role === 'weather.icon.name') ??
        (tells(chosen) ? chosen : undefined) ??
        ids.find(id => isCondition(id, objects[id]) && tells(id)) ??
        ids.find(id => isWmo(id, objects[id])) ??
        null
    );
}

/**
 * The weather device of the channel a chosen datapoint lies in (`under`: the state objects below that channel); null:
 * nothing there tells whether it rains, snows or is clear.
 */
export function weatherDevice(
    chosen: string,
    under: Record<string, StateObject>,
    states: Record<string, StateValue | undefined>,
    name: string,
): Mapping | null {
    const base = chosen.slice(0, chosen.lastIndexOf('.') + 1);
    const objects = Object.fromEntries(
        Object.entries(under).filter(
            ([id, o]) => o?.type === 'state' && id.startsWith(base) && !id.slice(base.length).includes('.'),
        ),
    );
    const state = objects[chosen] ? conditionOf(chosen, objects, states) : null;
    if (!state) {
        return null;
    }
    const attributes: Record<string, string | Binding> = {};
    const numbers = Object.keys(objects)
        .filter(id => objects[id].common?.type === 'number')
        .sort();
    for (const v of VALUES) {
        const byRole = numbers.filter(id => v.role.test(objects[id].common?.role ?? ''));
        // several of one role (the temperature and the felt one): the one called so
        const id = byRole.find(x => v.name.test(leaf(x))) ?? byRole[0] ?? numbers.find(x => v.name.test(leaf(x)));
        if (!id) {
            continue;
        }
        // -999: how weather services write "not available"
        attributes[v.key] = { id, map: { '-999': null } };
        const unit = objects[id].common?.unit;
        if (v.unit && unit) {
            attributes[v.unit] = unit;
        }
    }
    return {
        entity_id: `weather.${hash(state)}`,
        name,
        state,
        convert: isWmo(state, objects[state]) ? 'wmo' : 'weather',
        attributes,
        actions: {},
    };
}
