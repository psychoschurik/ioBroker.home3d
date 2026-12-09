// The car's card on our own cars. The 3D view hangs a car's card (charge, range, charging, lock, climate, its menu on
// a long press) on a parking spot that shows a vehicle of a furniture pack; ioBroker has no such packs, so a car of the
// furniture (saloon, hatchback, van; cars.ts) carries the same links (`car`) and gets the same card while it is home.
import { isCarKind } from './cars';
import { carPresent, type StateLike } from './home-data';

interface Item {
    type: string;
    entity?: unknown;
}

/** Whether an item may carry a car's card: a parking spot or one of our cars. */
export function carSpot(f: Item): boolean {
    return f.type === 'parking' || isCarKind(f.type);
}

/**
 * The vehicle standing there now: a parking spot's by its own rule (`parked`), our car while its presence datapoint
 * says it is home (without one always), null while it is away.
 */
export function carParked<F extends Item>(
    states: Record<string, StateLike | undefined>,
    f: F,
    parked: (f: F) => string | null,
): string | null {
    if (!isCarKind(f.type)) {
        return parked(f);
    }
    const entity = typeof f.entity === 'string' && f.entity !== 'none' ? f.entity : null;
    return !entity || carPresent(states[entity]) ? f.type : null;
}
