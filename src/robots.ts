// The robot vacuums whose own map is laid over a floor plan (#20, `robot_map` of the dock, frontend/vendor-ext/robot-map.ts):
// which ones there are, the objects below `home3d.0.robots` (`robots.<project>.<plan>.<dock>`: the position in the plan
// as JSON, the way `robot_position` reads it) and the value of each. Pure: main.ts reads the maps and writes.
import {
    planValue,
    readRobotMap,
    robotKey,
    ROBOTS,
    type MapPosition,
    type RobotMap,
} from '../frontend/vendor-ext/robot-map.js';
import type { Project } from './counts.js';
import { projectName, type ObjectDef } from './objects.js';

type Name = ioBroker.StringOrTranslated;

/** A robot whose map is aligned with a plan. */
export interface RobotLink {
    /** Its state below the instance: `robots.<project>.<plan>.<dock>`. */
    id: string;
    project: string;
    plan: string;
    name: string;
    map: RobotMap;
    /** The height of the dock's floor (the position's y) and the plan it belongs to. */
    y: number;
    reference: string;
}

const FOLDER_NAME: Name = {
    en: 'Positions of the robot vacuums in the floor plan',
    de: 'Positionen der Saugroboter im Grundriss',
    ru: 'Положение роботов-пылесосов на плане',
    pt: 'Posições dos robôs aspiradores na planta',
    nl: 'Posities van de robotstofzuigers in de plattegrond',
    fr: 'Positions des robots aspirateurs sur le plan',
    it: 'Posizioni dei robot aspirapolvere nella planimetria',
    es: 'Posiciones de los robots aspiradores en el plano',
    pl: 'Pozycje robotów odkurzających na planie',
    uk: 'Положення роботів-пилососів на плані',
    'zh-cn': '扫地机器人在平面图中的位置',
};
const MAIN_PLAN: Name = {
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
const ROBOT: Name = {
    en: 'Robot vacuum',
    de: 'Saugroboter',
    ru: 'Робот-пылесос',
    pt: 'Robô aspirador',
    nl: 'Robotstofzuiger',
    fr: 'Robot aspirateur',
    it: 'Robot aspirapolvere',
    es: 'Robot aspirador',
    pl: 'Robot odkurzający',
    uk: 'Робот-пилосос',
    'zh-cn': '扫地机器人',
};

/** The robots of all projects whose dock has an aligned map. */
export function robotLinks(projects: ReadonlyMap<string, Project>): RobotLink[] {
    const out: RobotLink[] = [];
    for (const [project, p] of projects) {
        for (const plan of p.plans) {
            for (const floor of plan.building.floors) {
                for (const f of floor.furniture ?? []) {
                    const map = readRobotMap((f as unknown as Record<string, unknown>).robot_map);
                    if (!map) {
                        continue;
                    }
                    out.push({
                        id: `${ROBOTS}.${project}.${robotKey(plan.plan, f.id)}`,
                        project,
                        plan: plan.plan,
                        name: String((f as { name?: string | null }).name || ''),
                        map,
                        y: floor.elevation ?? 0,
                        reference: `home3d.0/${project}/${plan.plan}`,
                    });
                }
            }
        }
    }
    return out;
}

/** The objects below `robots`: a folder per project and plan, a state per robot. */
export function robotObjects(
    projects: ReadonlyMap<string, Project>,
    links: readonly RobotLink[],
): Map<string, ObjectDef> {
    const out = new Map<string, ObjectDef>();
    if (!links.length) {
        return out;
    }
    out.set(ROBOTS, { type: 'folder', common: { name: FOLDER_NAME } });
    for (const link of links) {
        const project = projects.get(link.project);
        const planFolder = link.id.slice(0, link.id.lastIndexOf('.'));
        out.set(`${ROBOTS}.${link.project}`, {
            type: 'folder',
            common: { name: project ? projectName(link.project, project) : link.project },
        });
        const planName = project?.plans.find(p => p.plan === link.plan)?.name;
        out.set(planFolder, { type: 'folder', common: { name: planName || MAIN_PLAN } });
        out.set(link.id, {
            type: 'state',
            common: {
                name: link.name || ROBOT,
                type: 'string',
                role: 'json',
                read: true,
                write: false,
                def: '',
                desc: 'The position of the robot in the floor plan, converted from its own map: {"x", "z" (m), "y" (height of the floor), "reference" (instance/project/plan), "angle" (degrees, 0 = x, 90 = z)}; empty while it is on another map',
            },
        });
    }
    return out;
}

/** The value of a robot's state for a position of its map ('' when it is none or on another map). */
export function robotValue(link: RobotLink, pos: MapPosition | null): string {
    const v = planValue(pos, link.map, { reference: link.reference, y: link.y });
    return v ? JSON.stringify(v) : '';
}
