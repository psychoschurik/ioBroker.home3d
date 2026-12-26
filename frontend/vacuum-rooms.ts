// A robot vacuum's room as one button. The adapter dreame cleans the rooms ticked in the checkboxes of its active map
// (`remote.custom-room-cleaning.map-<map>.<room>`) when `remote.custom-room-cleaning.start` is pressed. The button of
// one room selects that map, ticks only this room and presses start: one action whose rules execute() writes in this
// order, after it has checked all of them.
import type { ActionRule, Mapping, StateObject } from './model.js';

const DREAME_ROOM = /^(dreame\.\d+\.[^.]+\.remote\.custom-room-cleaning)\.map-(\d+)\.[^.]+$/;

/** Whether a datapoint is a room's checkbox of a Dreame (its map's channel and map ID), else null. */
export function roomBox(id: string): { base: string; map: string } | null {
    const m = DREAME_ROOM.exec(id);
    return m ? { base: m[1], map: m[2] } : null;
}

const writable = (o: StateObject | undefined, type: string): boolean =>
    o?.type === 'state' && o.common?.write === true && o.common.type === type;

/**
 * The button that cleans the room of checkbox `id`: `boxes` are the state objects of its map's channel, `objects` hold
 * at least `<base>.start` and, if the adapter has it, `<base>.active-map`. Null if `id` is no writable room checkbox
 * of a Dreame or its start cannot be pressed.
 */
export function roomButton(
    id: string,
    boxes: Record<string, StateObject>,
    objects: Record<string, StateObject>,
    entityId: string,
    name: string,
): Mapping | null {
    const at = roomBox(id);
    if (!at || !writable(boxes[id] ?? objects[id], 'boolean')) {
        return null;
    }
    const start = `${at.base}.start`;
    if (!writable(objects[start], 'boolean')) {
        return null;
    }
    const prefix = `${at.base}.map-${at.map}.`;
    const others = Object.keys(boxes)
        .filter(
            other => other !== id && roomBox(other) && other.startsWith(prefix) && writable(boxes[other], 'boolean'),
        )
        .sort();
    const map = `${at.base}.active-map`;
    const rules: ActionRule[] = [
        ...(writable(objects[map], 'string') ? [{ id: map, value: at.map }] : []),
        ...others.map(other => ({ id: other, value: false })),
        { id, value: true },
        { id: start, value: true },
    ];
    return {
        entity_id: entityId,
        name,
        state: id,
        attributes: {},
        actions: { press: rules, turn_on: rules },
    };
}
