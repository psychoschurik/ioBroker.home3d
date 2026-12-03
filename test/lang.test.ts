import test from 'node:test';
import assert from 'node:assert/strict';
import { addTexts, hasTexts, lang, LANGS, setLanguage, t, TEXTS, type Lang, type TextKey, type Texts } from '../frontend/lang';
import es from '../frontend/lang/es';
import fr from '../frontend/lang/fr';
import it from '../frontend/lang/it';
import nl from '../frontend/lang/nl';
import pl from '../frontend/lang/pl';
import pt from '../frontend/lang/pt';
import uk from '../frontend/lang/uk';
import zh from '../frontend/lang/zh-cn';

/** The languages in their own files (lang/<code>.ts). */
const MORE: Record<Exclude<Lang, 'de' | 'en' | 'ru'>, Texts> = { pt, nl, fr, it, es, pl, uk, 'zh-cn': zh };

const holders = (s: string): string =>
    (s.match(/\{[a-z_]+\}/g) || [])
        .slice()
        .sort()
        .join(',');

test('every text of the frame is there in all 11 languages, with the same placeholders', () => {
    assert.deepEqual(Object.keys(MORE).sort(), LANGS.filter(l => !['de', 'en', 'ru'].includes(l)).sort());
    for (const [key, texts] of Object.entries(TEXTS)) {
        const all: Record<string, string> = { ...texts };
        for (const [l, more] of Object.entries(MORE)) {
            all[l] = more[key as TextKey];
        }
        for (const l of LANGS) {
            assert.ok(all[l]?.trim(), `${key} ${l} is empty`);
            assert.equal(holders(all[l]), holders(texts.de), `${key} ${l}`);
            if (l !== 'de') {
                assert.doesNotMatch(all[l], /[äöüß]/, `${key} ${l} is German`);
            }
        }
        assert.doesNotMatch(all.uk, /[ыэъё]/i, `${key} uk is Russian`);
    }
    for (const [l, more] of Object.entries(MORE)) {
        assert.deepEqual(Object.keys(more), Object.keys(TEXTS), `the keys of ${l}`);
    }
});

test('the language follows the system, else English; t fills in the values', () => {
    try {
        assert.equal(setLanguage('ru'), 'ru');
        assert.equal(t('connected', { n: 3 }), 'Подключено · устройств: 3');
        assert.equal(setLanguage('nb'), 'en');
        assert.equal(t('changed_apply', { name: 'Tank', id: 'a.0.b' }), 'Tank: a.0.b – save with Apply.');
        assert.equal(setLanguage('de-AT'), 'de');
        assert.equal(t('remove_aria', { name: 'Licht' }), 'Licht aus Zuordnungen entfernen');
        assert.equal(setLanguage('pt-BR'), 'pt');
        assert.equal(setLanguage('uk-UA'), 'uk');
        assert.equal(setLanguage('zh-TW'), 'zh-cn');
        assert.equal(setLanguage(undefined), 'de');
        assert.equal(lang(), 'de');
        // French: English till its texts are loaded
        assert.equal(setLanguage('fr-FR'), 'fr');
        assert.equal(hasTexts('fr'), false);
        assert.equal(t('help'), 'Help');
        addTexts('fr', fr);
        assert.equal(hasTexts('fr'), true);
        assert.equal(t('help'), fr.help);
        assert.equal(t('remove_aria', { name: 'X' }), fr.remove_aria.replace('{name}', 'X'));
    } finally {
        setLanguage('de');
    }
});

test('unknown keys are a type error, known ones are typed', () => {
    const key: TextKey = 'help';
    assert.equal(t(key), 'Hilfe');
});
