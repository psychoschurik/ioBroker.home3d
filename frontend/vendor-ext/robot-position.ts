// The real position of a robot vacuum (patch `robotPosition` in tasks.ts): a datapoint with JSON such as
// {"x":3.42,"y":0,"z":1.85,"reference":"home3d.0/default/main"} puts the robot where it really is instead of on the
// simulated lanes. x and z are metres in the floor plan, y is the height of the storey's floor (without it: the floor of
// the dock), reference names the plan the position belongs to (without it: any plan), angle the direction in degrees
// (0 = x, 90 = z). The position may also come from the robot's own map laid over the plan (robot-map.ts): the process
// converts it, and it wins over a linked datapoint. `dockAt` moves the dock in the plan to a robot standing in it (a button
// of the editor). Pure and tested.

import { openProject } from './project-key';
import { ROBOT_PARKING } from './robot-station';

type Vec2 = [number, number];

/** A position as its datapoint gives it. */
export interface PlanPosition {
    x: number;
    z: number;
    y: number | null;
    reference: string | null;
    /** Degrees, 0 = x, 90 = z; null: none in the value. */
    angle: number | null;
}

/** What a dock's place in the plan is made of. */
export interface DockPlace {
    x: number;
    z: number;
    /** Degrees. */
    rotation: number;
    /** Its depth (m). */
    d: number;
}

/** Where a robot is and which way it faces (as the viewer turns it: 0 = +z; null: the way it drives). */
export interface RobotSpot {
    floorId: string;
    pos: Vec2;
    heading: number | null;
}

/** A robot on its way from one reported position to the next (times in ms). */
export interface RobotGlide {
    floorId: string;
    from: Vec2;
    to: Vec2;
    start: number;
    ms: number;
    turnFrom: number;
    turnTo: number;
    turnStart: number;
}

/**
 * Where the robot parks at a dock: its middle in front of the dock's middle, as a share of the dock's depth (the
 * charging dock and the station of robot-station.ts alike). Another built-in dock gets a line here; for a dock of a
 * pack its model says it.
 */
const PARKING: Record<string, number> = {
    robot_vacuum: ROBOT_PARKING,
};

/** The parking share of a dock; `ofPack` reads it from a pack's model. */
export function parkingShare(type: string, ofPack: () => number): number {
    return PARKING[type] ?? ofPack();
}

/** The place in the plan where the 3D view parks the robot (its middle, not the dock's). */
export function parkingPlace(dock: DockPlace, share: number): Vec2 {
    const a = (dock.rotation * Math.PI) / 180;
    return [dock.x - Math.sin(a) * dock.d * share, dock.z + Math.cos(a) * dock.d * share];
}

/** The parking place as numbers to copy: metres with two decimals. */
export function parkingTexts(dock: DockPlace, share: number, language?: string): { x: string; z: string } {
    const [x, z] = parkingPlace(dock, share).map(v =>
        (Math.round(v * 100) / 100 || 0).toLocaleString(language, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
            useGrouping: false,
        }),
    );
    return { x, z };
}

/** The time between two positions while nothing better is known (at the start, after a rest). */
const USUAL_MS = 2000;
const MIN_MS = 300;
/** A longer gap is a rest, not the rhythm of the positions. */
const MAX_MS = 5000;
const TURN_MS = 500;
/** No robot drives faster (m/s): it was carried or positions are missing, so it appears at its new place. */
const MAX_SPEED = 1.5;
/** On a shorter way (m) the direction is noise. */
const MIN_WAY = 0.03;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The position in a datapoint's value; null when it is none. */
export function readPosition(value: string | undefined): PlanPosition | null {
    if (!value?.trim().startsWith('{')) {
        return null;
    }
    try {
        const { x, y, z, reference, angle } = JSON.parse(value) as Record<string, unknown>;
        if (!isNumber(x) || !isNumber(z) || (reference && typeof reference !== 'string')) {
            return null;
        }
        return {
            x,
            z,
            y: isNumber(y) ? y : null,
            reference: (reference as string) || null,
            angle: isNumber(angle) ? angle : null,
        };
    } catch {
        return null;
    }
}

/** How a position names a floor plan of this page: instance/project/plan. */
export function planReference(planId: string, project = openProject()): string {
    return `home3d.0/${project}/${planId}`;
}

/** The floor whose height is nearest to `y`; the dock's floor without a height and among floors at the same one. */
function floorAt(floors: readonly { id: string; elevation: number }[], y: number | null, dock: string): string {
    if (y === null) {
        return dock;
    }
    const off = (f: { elevation: number }): number => Math.abs(f.elevation - y);
    const best = Math.min(...floors.map(off));
    const near = floors.filter(f => off(f) - best < 0.01);
    return near.some(f => f.id === dock) ? dock : (near[0]?.id ?? dock);
}

/**
 * Where the robot is: by its own map laid over the plan (`fromMap`, the value the process wrote) or else by the linked
 * datapoints; null (no valid position for this plan): it moves as without them. A linked direction wins over the one
 * in the position.
 */
export function robotSpot(
    states: Record<string, { state: string } | undefined>,
    robot: { robot_position?: string | null; robot_angle?: string | null },
    plan: { reference: string; floors: readonly { id: string; elevation: number }[]; dockFloor: string },
    fromMap?: string | null,
): RobotSpot | null {
    const p =
        readPosition(fromMap ?? undefined) ??
        readPosition(robot.robot_position ? states[robot.robot_position]?.state : undefined);
    if (!p || (p.reference && p.reference !== plan.reference)) {
        return null;
    }
    const value = robot.robot_angle ? states[robot.robot_angle]?.state : undefined;
    const linked = value?.trim() ? Number(value) : NaN;
    const angle = Number.isFinite(linked) ? linked : (p.angle ?? NaN);
    return {
        floorId: floorAt(plan.floors, p.y, plan.dockFloor),
        pos: [p.x, p.z],
        // 0° looks along x, 90° along z
        heading: Number.isFinite(angle) ? wrap(Math.PI / 2 - (angle * Math.PI) / 180) : null,
    };
}

/**
 * Where the robot is drawn: at the reported position, but on its parking place while it says it is docked. The robot
 * knows that better than its map, whose few centimetres off would let it stand beside its dock or in it. `mode` is what
 * the linked vacuum does; without a link only the position counts.
 */
export function drawnSpot(
    spot: RobotSpot | null,
    mode: string | undefined,
    dock: { floorId: string; rest: Vec2; restHeading: number },
): RobotSpot | null {
    return spot && mode === 'docked' ? { floorId: dock.floorId, pos: dock.rest, heading: dock.restHeading } : spot;
}

/**
 * The dock moved so that its parking place (`share`, see `parkingShare`) lies where the robot
 * reports to be. With a direction it is turned too: robots dock forwards or backwards, so of the two ways round the one
 * nearer to the dock's rotation so far counts.
 */
export function dockAt(spot: RobotSpot, dock: DockPlace, share: number): Pick<DockPlace, 'x' | 'z' | 'rotation'> {
    let rotation = dock.rotation;
    if (spot.heading !== null) {
        // the viewer parks the robot facing away from its dock: heading = -rotation
        const away = (-spot.heading * 180) / Math.PI;
        const turn = (((away - rotation) % 180) + 180) % 180;
        rotation = (((Math.round((rotation + (turn > 90 ? turn - 180 : turn)) * 10) / 10) % 360) + 360) % 360;
    }
    const [x, z] = parkingPlace({ ...dock, rotation }, share);
    const mm = (v: number): number => Math.round(v * 1000) / 1000;
    return { x: mm(dock.x + spot.pos[0] - x), z: mm(dock.z + spot.pos[1] - z), rotation };
}

/** Where a gliding robot is at `now`. */
export function glideAt(g: RobotGlide, now: number): { pos: Vec2; heading: number; moving: boolean } {
    const part = (start: number, ms: number): number => (ms > 0 ? Math.min(1, Math.max(0, (now - start) / ms)) : 1);
    const way = part(g.start, g.ms);
    const turn = g.turnFrom === g.turnTo ? 1 : part(g.turnStart, TURN_MS);
    return {
        pos: [g.from[0] + (g.to[0] - g.from[0]) * way, g.from[1] + (g.to[1] - g.from[1]) * way],
        heading: wrap(g.turnFrom + wrap(g.turnTo - g.turnFrom) * turn),
        moving: way < 1 || turn < 1,
    };
}

/**
 * The way to a newly reported spot: from where the robot is drawn now, in the time the positions take to follow each
 * other. The first position, another floor and a way no robot drives in that time put it there at once. `heading`: how
 * the robot stands so far. The same spot again leaves the way as it is.
 */
export function glideTo(before: RobotGlide | null, spot: RobotSpot, heading: number, now: number): RobotGlide {
    const at = before && glideAt(before, now);
    if (
        before &&
        at &&
        before.floorId === spot.floorId &&
        before.to[0] === spot.pos[0] &&
        before.to[1] === spot.pos[1]
    ) {
        return spot.heading === null || spot.heading === before.turnTo
            ? before
            : { ...before, turnFrom: at.heading, turnTo: spot.heading, turnStart: now };
    }
    const gap = before ? now - before.start : Infinity;
    const ms = gap > MAX_MS ? USUAL_MS : Math.max(MIN_MS, gap);
    const from = at?.pos ?? spot.pos;
    const dx = spot.pos[0] - from[0];
    const dz = spot.pos[1] - from[1];
    const way = Math.hypot(dx, dz);
    if (!before || !at || before.floorId !== spot.floorId || way > (MAX_SPEED * ms) / 1000) {
        const turned = spot.heading ?? at?.heading ?? heading;
        return {
            floorId: spot.floorId,
            from: spot.pos,
            to: spot.pos,
            start: now,
            ms: 0,
            turnFrom: turned,
            turnTo: turned,
            turnStart: now,
        };
    }
    const turnTo = spot.heading ?? (way > MIN_WAY ? Math.atan2(dx, dz) : before.turnTo);
    return { floorId: spot.floorId, from, to: spot.pos, start: now, ms, turnFrom: at.heading, turnTo, turnStart: now };
}
