// The objects below `home3d.0.counts`: per project (`counts.<project>`) the counts of the whole project, per floor of
// its plans (`counts.<project>.<plan>.<floor>`) those of the floor.
import type { Counts, Project, ProjectCounts } from './counts.js';
import { floorKey } from './counts.js';

export const COUNTS = 'counts';

type Name = ioBroker.StringOrTranslated;

const FOLDER_NAME: Name = {
    en: 'Open windows and lights that are on',
    de: 'Offene Fenster und eingeschaltete Lichter',
    ru: 'Открытые окна и включённый свет',
    pt: 'Janelas abertas e luzes ligadas',
    nl: 'Open ramen en lampen die aan zijn',
    fr: 'Fenêtres ouvertes et lumières allumées',
    it: 'Finestre aperte e luci accese',
    es: 'Ventanas abiertas y luces encendidas',
    pl: 'Otwarte okna i włączone światła',
    uk: 'Відчинені вікна та увімкнене світло',
    'zh-cn': '打开的窗户和开着的灯',
};
const DEFAULT_PROJECT_NAME: Name = {
    en: 'Default project',
    de: 'Standardprojekt',
    ru: 'Проект по умолчанию',
    pt: 'Projeto padrão',
    nl: 'Standaardproject',
    fr: 'Projet par défaut',
    it: 'Progetto predefinito',
    es: 'Proyecto predeterminado',
    pl: 'Projekt domyślny',
    uk: 'Типовий проєкт',
    'zh-cn': '默认项目',
};
const MAIN_PLAN_NAME: Name = {
    en: 'Main floor plan',
    de: 'Hauptgrundriss',
    ru: 'Основной план',
    pt: 'Planta principal',
    nl: 'Hoofdplattegrond',
    fr: 'Plan principal',
    it: 'Planimetria principale',
    es: 'Plano principal',
    pl: 'Główny plan',
    uk: 'Основний план',
    'zh-cn': '主平面图',
};

const number = (name: Name): ioBroker.StateCommon => ({
    name,
    type: 'number',
    role: 'value',
    read: true,
    write: false,
    min: 0,
    def: 0,
});
const text = (name: Name): ioBroker.StateCommon => ({
    name,
    type: 'string',
    role: 'text',
    read: true,
    write: false,
    def: '',
});

/** The states of a project and of a floor, with the value each takes from the counts. */
const STATES: Record<string, { common: ioBroker.StateCommon; value(c: Counts): ioBroker.StateValue }> = {
    open: {
        common: number({
            en: 'Open windows, doors and gates',
            de: 'Offene Fenster, Türen und Tore',
            ru: 'Открытые окна, двери и ворота',
            pt: 'Janelas, portas e portões abertos',
            nl: 'Open ramen, deuren en poorten',
            fr: 'Fenêtres, portes et portails ouverts',
            it: 'Finestre, porte e cancelli aperti',
            es: 'Ventanas, puertas y portones abiertos',
            pl: 'Otwarte okna, drzwi i bramy',
            uk: 'Відчинені вікна, двері та ворота',
            'zh-cn': '打开的窗户、门和大门',
        }),
        value: c => c.open.length,
    },
    openNames: {
        common: text({
            en: 'Which windows, doors and gates are open',
            de: 'Welche Fenster, Türen und Tore offen sind',
            ru: 'Какие окна, двери и ворота открыты',
            pt: 'Que janelas, portas e portões estão abertos',
            nl: 'Welke ramen, deuren en poorten open zijn',
            fr: 'Quelles fenêtres, portes et portails sont ouverts',
            it: 'Quali finestre, porte e cancelli sono aperti',
            es: 'Qué ventanas, puertas y portones están abiertos',
            pl: 'Które okna, drzwi i bramy są otwarte',
            uk: 'Які вікна, двері та ворота відчинені',
            'zh-cn': '哪些窗户、门和大门是打开的',
        }),
        value: c => c.open.join(', '),
    },
    lightsOn: {
        common: number({
            en: 'Lights that are on',
            de: 'Eingeschaltete Lichter',
            ru: 'Включённые светильники',
            pt: 'Luzes ligadas',
            nl: 'Lampen die aan zijn',
            fr: 'Lumières allumées',
            it: 'Luci accese',
            es: 'Luces encendidas',
            pl: 'Włączone światła',
            uk: 'Увімкнені світильники',
            'zh-cn': '开着的灯',
        }),
        value: c => c.lightsOn.length,
    },
    lightsOnNames: {
        common: text({
            en: 'Which lights are on',
            de: 'Welche Lichter eingeschaltet sind',
            ru: 'Какие светильники включены',
            pt: 'Que luzes estão ligadas',
            nl: 'Welke lampen aan zijn',
            fr: 'Quelles lumières sont allumées',
            it: 'Quali luci sono accese',
            es: 'Qué luces están encendidas',
            pl: 'Które światła są włączone',
            uk: 'Які світильники увімкнені',
            'zh-cn': '哪些灯开着',
        }),
        value: c => c.lightsOn.join(', '),
    },
};

/** One part of an ID: the plans' and floors' own IDs may hold a dot. */
const part = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, '_');
const floorId = (project: string, plan: string, floor: string): string =>
    `${COUNTS}.${project}.${part(plan)}.${part(floor)}`;

export type ObjectDef = Pick<ioBroker.SettableObject, 'type' | 'common'>;

/** What a project's folder is called. */
export const projectName = (id: string, project: Project): Name =>
    project.name || (id === 'default' ? DEFAULT_PROJECT_NAME : id);

const statesBelow = (id: string): [string, ObjectDef][] =>
    Object.entries(STATES).map(([key, s]) => [`${id}.${key}`, { type: 'state', common: s.common }]);

/** The objects of the projects by their ID (without the namespace), parents first. */
export function countObjects(projects: ReadonlyMap<string, Project>): Map<string, ObjectDef> {
    const out = new Map<string, ObjectDef>([[COUNTS, { type: 'folder', common: { name: FOLDER_NAME } }]]);
    for (const [id, project] of projects) {
        const top = `${COUNTS}.${id}`;
        out.set(top, { type: 'folder', common: { name: projectName(id, project) } });
        for (const [state, def] of statesBelow(top)) {
            out.set(state, def);
        }
        for (const p of project.plans) {
            const planName = p.name || (p.plan === 'main' ? MAIN_PLAN_NAME : p.plan);
            out.set(`${top}.${part(p.plan)}`, { type: 'folder', common: { name: planName } });
        }
        for (const f of project.floors) {
            const channel = floorId(id, f.plan, f.floor);
            out.set(channel, { type: 'channel', common: { name: f.name } });
            for (const [state, def] of statesBelow(channel)) {
                out.set(state, def);
            }
        }
    }
    return out;
}

/** The values of a project's states by their ID (without the namespace). */
export function countValues(id: string, project: Project, counts: ProjectCounts): Map<string, ioBroker.StateValue> {
    const out = new Map<string, ioBroker.StateValue>();
    const add = (prefix: string, c: Counts | undefined): void => {
        if (c) {
            for (const [key, s] of Object.entries(STATES)) {
                out.set(`${prefix}.${key}`, s.value(c));
            }
        }
    };
    add(`${COUNTS}.${id}`, counts.all);
    for (const f of project.floors) {
        add(floorId(id, f.plan, f.floor), counts.floors.get(floorKey(f.plan, f.floor)));
    }
    return out;
}
