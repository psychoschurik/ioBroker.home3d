// How the power of a plant is shared among its solar fields when only the sum is measured (tasks.ts patches energy.ts and
// view3d.ts): by what each field can make now, its peak power times the light on its modules (the angle of the sun to
// the glass, and the light of the sky), not by the number of modules alone.

type V3 = readonly [number, number, number];

/** The light of the sky on a flat field, as a share of the direct sun on a module facing it. */
export const SKY = 0.2;

/** The light on a module with the normal `n`; `sun`: the direction to the sun, null while it is down. */
export function moduleLight(n: V3, sun: V3 | null): number {
    if (!sun || sun[1] <= 0) {
        // no sun: nothing tells the fields apart
        return 1;
    }
    const len = Math.hypot(...n) || 1;
    const facing = (n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]) / len;
    // a tilted module sees only a part of the sky, one facing down next to nothing of it
    const sky = Math.max(0.05, (1 + n[1] / len) / 2);
    return Math.max(0, facing) + SKY * sky;
}

/**
 * Where north lies in the plan now (° clockwise from up): the setting, on a boat turned back by the heading of its
 * compass (`heading`: the sensor's state; whole degrees, as the 3D view's `setHeading` takes it).
 */
export function planNorth(north: number | null | undefined, heading: unknown): number {
    const course = typeof heading === 'number' ? heading : typeof heading === 'string' ? parseFloat(heading) : NaN;
    return (north ?? 0) - (Number.isFinite(course) ? ((Math.round(course) % 360) + 360) % 360 : 0);
}

/** The modules of a field: rows of different length and modules left out are taken into account. */
export function countModules(counts: readonly number[], skip: readonly string[] | null | undefined): number {
    const gone = new Set(skip ?? []);
    let n = 0;
    counts.forEach((count, r) => {
        for (let c = 0; c < count; c++) {
            if (!gone.has(`${r}:${c}`)) {
                n++;
            }
        }
    });
    return Math.max(1, n);
}
