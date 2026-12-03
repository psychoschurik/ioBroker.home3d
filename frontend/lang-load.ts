// The texts of the frame in the languages of ioBroker beyond German, English and Russian (`lang/<code>.ts`): one chunk
// each, only the system's language is loaded. Only the page (bridge.ts) loads them: lang.ts keeps them on globalThis,
// so its copy in the 3D frontend's bundle speaks them too, without carrying them.
import { addTexts, hasTexts, type Lang, type Texts } from './lang.js';

const MORE: Record<Exclude<Lang, 'de' | 'en' | 'ru'>, () => Promise<{ default: Texts }>> = {
    pt: () => import('./lang/pt.js'),
    nl: () => import('./lang/nl.js'),
    fr: () => import('./lang/fr.js'),
    it: () => import('./lang/it.js'),
    es: () => import('./lang/es.js'),
    pl: () => import('./lang/pl.js'),
    uk: () => import('./lang/uk.js'),
    'zh-cn': () => import('./lang/zh-cn.js'),
};

/** Loads the texts of a language unless `t` has them; false: not loaded (the page stays English). */
export async function loadTexts(l: Lang): Promise<boolean> {
    if (hasTexts(l)) {
        return true;
    }
    try {
        addTexts(l, (await MORE[l as keyof typeof MORE]()).default);
        return true;
    } catch (e) {
        console.warn(`home3d: texts of the page (${l}) not loaded: ${(e as Error).message}`);
        return false;
    }
}
