// The furniture packs that come with the page (www/packs/furniture.json): rooms, kitchen, bath, garden, vehicles and more,
// built from boxes, cylinders and lofts like the 3D view's own furniture (see NOTICE for where they come from). Fetched
// once, when the 3D view asks for the packs (`packs/list` of the store), and given to it in the page's language.
import { lang } from './lang.js';

export const FURNITURE_URL = 'packs/furniture.json';

/** A pack as the file holds it: its name in German and English, the pieces' names likewise. */
export interface FilePack {
    id: string;
    name: Record<string, string>;
    publisher: string;
    release?: number;
    items: { id: string; name: Record<string, string> }[];
}

/** As the 3D view takes it: one name for the pack (its pieces keep theirs by language). */
export interface ServedPack extends Omit<FilePack, 'name'> {
    name: string;
    licensee: null;
}

/** The packs of the file in a language: German for German, English for every other. */
export function servedPacks(file: unknown, language: string): ServedPack[] {
    const packs = (file as { packs?: FilePack[] } | null)?.packs;
    if (!Array.isArray(packs)) {
        return [];
    }
    const de = language.split('-')[0] === 'de';
    return packs
        .filter(p => typeof p?.id === 'string' && Array.isArray(p.items))
        .map(p => ({ ...p, name: (de ? p.name?.de : p.name?.en) ?? p.name?.en ?? p.id, licensee: null }));
}

let file: Promise<unknown> | null = null;

/** The packs that come with the page; none when the file cannot be read (it is fetched again next time). */
export async function furniturePacks(): Promise<ServedPack[]> {
    file ??= fetch(FURNITURE_URL).then(res => {
        if (!res.ok) {
            throw new Error(`${FURNITURE_URL}: ${res.status}`);
        }
        return res.json() as Promise<unknown>;
    });
    try {
        return servedPacks(await file, lang());
    } catch (e) {
        file = null;
        console.warn('Furniture packs:', e);
        return [];
    }
}
