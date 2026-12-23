/**
 * Where one roof section runs into another: the lower roof ends at the higher one's eave also under its gable
 * overhang, and fairy lights and snow stay on what shows of each roof. Plan points are [x, z, height].
 */
export type Pt3 = [number, number, number];

/** A roof plane over other sections, and how deep it hides what lies below it. */
export interface Cover {
    poly: readonly Pt3[];
    depth: number;
}

/** The height of a cover above a plan point, or null where it does not reach. */
function heightAt(poly: readonly Pt3[], x: number, z: number): number | null {
    let side = 0;
    for (let i = 0; i < poly.length; i++) {
        const [ax, az] = poly[i];
        const [bx, bz] = poly[(i + 1) % poly.length];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-7) {
            continue;
        }
        const d = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / len;
        // on the rim counts as under it
        if (Math.abs(d) < 2e-3) {
            continue;
        }
        if (side && Math.sign(d) !== side) {
            return null;
        }
        side = Math.sign(d);
    }
    // the plane through the widest triangle at the first corner (corners may repeat or lie in a row)
    const [ox, oz, oy] = poly[0];
    let best = 0;
    let y: number | null = null;
    for (let i = 1; i < poly.length; i++) {
        for (let k = i + 1; k < poly.length; k++) {
            const [ux, uz, uy] = [poly[i][0] - ox, poly[i][1] - oz, poly[i][2] - oy];
            const [vx, vz, vy] = [poly[k][0] - ox, poly[k][1] - oz, poly[k][2] - oy];
            const det = ux * vz - uz * vx;
            if (Math.abs(det) > Math.abs(best)) {
                best = det;
                y = oy + (((x - ox) * vz - (z - oz) * vx) * uy + ((z - oz) * ux - (x - ox) * uz) * vy) / det;
            }
        }
    }
    return Math.abs(best) < 1e-9 ? null : y;
}

/** Whether a point on a roof lies under another one: by more than a touch, within the cover's depth. */
export function isCovered(covers: readonly Cover[], x: number, y: number, z: number): boolean {
    return covers.some(c => {
        const top = heightAt(c.poly, x, z);
        return top !== null && top - y > 0.01 && top - y < c.depth;
    });
}
