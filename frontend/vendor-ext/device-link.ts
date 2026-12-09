// The device of an entity, for the 3D view's searches beside it: a camera's motion and detection sensors (camera
// cockpit), a car's other datapoints (its card), the camera of a doorbell. ioBroker's device comes as `iobroker_device`
// of the entity registry (bridge.ts, `deviceIdOf` in health.ts); `device_id` is left out there, it would also fold the
// entities of a device into one in the lists and judge room sensors by their device.

interface RegistryEntry {
    entity_id: string;
    device_id?: string | null;
    iobroker_device?: string;
}

interface HassLike {
    entities?: Record<string, RegistryEntry>;
    states: Record<string, { attributes: Record<string, unknown> } | undefined>;
}

/** The device of an entity: its ioBroker device (or the device of the registry), null without one. */
export function entityDevice(hass: HassLike, id: string | null | undefined): string | null {
    const e = id ? hass.entities?.[id] : undefined;
    return e?.device_id ?? e?.iobroker_device ?? null;
}

/** The entities of a device (none for null). */
export function deviceEntities(hass: HassLike, device: string | null): string[] {
    if (!device) {
        return [];
    }
    return Object.values(hass.entities ?? {})
        .filter(e => (e.device_id ?? e.iobroker_device) === device)
        .map(e => e.entity_id);
}

const DETECT_CLASSES = new Set(['motion', 'occupancy', 'presence']);
/** Words of a detection, also inside a longer word ("Bewegungsmelder", "person_occupancy"). */
const DETECT_PART = /(motion|occupancy|presence|person|people|human|vehicle|animal|bewegung|präsenz|praesenz|anwesen)/;
/** Short words of a detection, only as a word of their own ("car", not "card"; "cat", not "indicator"). */
const DETECT_WORD = /(^| )(car|pet|dog|cat|bird|auto|fahrzeug|tier|hund|katze|vogel)( |$)/;

/**
 * Whether a binary sensor reports a detection: by its class (motion, occupancy, presence), else, without a class, by
 * its role, datapoint or name (Frigate's person and car, a camera's motion alarm) – ioBroker's datapoints seldom
 * carry a class beyond motion. A door, a window or a smoke detector is none.
 */
export function isDetectionSensor(hass: HassLike, id: string): boolean {
    if (!id.startsWith('binary_sensor.')) {
        return false;
    }
    const a = hass.states[id]?.attributes;
    if (!a) {
        return false;
    }
    const cls = typeof a.device_class === 'string' ? a.device_class : '';
    if (cls) {
        return DETECT_CLASSES.has(cls);
    }
    const text = [a.iobroker_role, a.iobroker_id, a.friendly_name]
        .map(v => (typeof v === 'string' ? v : ''))
        .join(' ')
        .toLowerCase()
        .replace(/[._\-/]+/g, ' ');
    return DETECT_PART.test(text) || DETECT_WORD.test(text);
}

/** The detection sensors of a camera's own device. */
export function cameraDeviceSensors(hass: HassLike, cameraId: string): string[] {
    return deviceEntities(hass, entityDevice(hass, cameraId)).filter(
        id => id !== cameraId && isDetectionSensor(hass, id),
    );
}
