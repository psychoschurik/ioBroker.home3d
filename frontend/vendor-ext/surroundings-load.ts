// Loads the surroundings (surroundings-data.ts) from OpenStreetMap, only on a click in the editor: the Overpass API
// (a second server when the first is busy) and the address search of Nominatim. The 3D view uses what the plan keeps
// and asks nothing on the internet. A file of map data (OSM XML, an Overpass answer, GeoJSON) works without it.
import { featuresFromFile, fromOverpass, overpassQuery, surroundingsOf, type Surroundings } from './surroundings-data';

/** Public Overpass servers that answer a page of any origin; the next one when one is busy or broken. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
/** How long one server may take (ms): a busy one answers late, the next may be quicker. */
const WAIT = 75000;

/** The section around a point from the Overpass API. */
export async function loadSurroundings(lat: number, lon: number, radius: number): Promise<Surroundings> {
    let last: unknown = null;
    for (const url of OVERPASS) {
        try {
            // a form post: no preflight, the servers allow every origin
            const res = await fetch(url, {
                method: 'POST',
                body: new URLSearchParams({ data: overpassQuery(lat, lon, radius) }),
                signal: AbortSignal.timeout(WAIT),
            });
            if (!res.ok) {
                last = new Error(`${new URL(url).host}: ${res.status} ${res.statusText}`.trim());
                continue;
            }
            // a server in trouble answers 200 with a page of HTML, or JSON with a remark and nothing in it
            const json = (await res.json()) as { elements?: unknown[]; remark?: string };
            if (json.remark && !json.elements?.length) {
                last = new Error(`${new URL(url).host}: ${json.remark}`);
                continue;
            }
            return surroundingsOf(fromOverpass(json, lat, lon), {
                lat,
                lon,
                radius,
                source: 'osm',
                date: new Date().toISOString(),
            });
        } catch (e) {
            last = e instanceof Error ? new Error(`${new URL(url).host}: ${e.message}`) : e;
        }
    }
    throw last instanceof Error ? last : new Error(String(last));
}

/** The section around a point from a file of map data. */
export async function surroundingsFromFile(
    file: File,
    lat: number,
    lon: number,
    radius: number,
): Promise<Surroundings> {
    const text = await file.text();
    return surroundingsOf(featuresFromFile(text, lat, lon), {
        lat,
        lon,
        radius,
        source: 'file',
        date: new Date().toISOString(),
    });
}

/** Where an address is (the first hit of Nominatim), or null. */
export async function findAddress(q: string, lang: string): Promise<{ lat: number; lon: number; name: string } | null> {
    const url = `${NOMINATIM}?format=jsonv2&limit=1&accept-language=${encodeURIComponent(lang)}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
        throw new Error(`${res.status} ${res.statusText}`.trim());
    }
    const hits = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
    const hit = Array.isArray(hits) ? hits[0] : undefined;
    const lat = Number(hit?.lat);
    const lon = Number(hit?.lon);
    return hit && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, name: hit.display_name ?? q } : null;
}
