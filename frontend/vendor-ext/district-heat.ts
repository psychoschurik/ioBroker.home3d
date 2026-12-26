// A district heating transfer station ("Fernwärme-Übergabestation", furniture type added in tasks.ts,
// districtHeating): the cabinet where the heat network meets the house. Its glass card (device-cards.ts, kind
// "district") shows the network side — flow and return temperature, the flow rate, the heat taken now and the meter
// reading — and the house side the station hands over to, both as far as their datapoints are linked.
// Built with the low-poly furniture builder of viewer/furniture.ts (local coordinates: x across, z depth with the
// front at +z, y up); its own colours come in a neon and a natural twin, like the house items'.

import type { Color } from 'three';

/** Width, depth, height (m) of a compact transfer station standing on the floor. */
export const DISTRICT_SIZE: [number, number, number] = [0.6, 0.4, 1.85];

/** Width, depth, height (m) of the shaft cover where the pipes meet the network. */
export const HEAT_POINT_SIZE: [number, number, number] = [0.6, 0.6, 0.06];

/** From this much heat the station counts as delivering (kW). */
export const DISTRICT_ON_KW = 0.2;

const DEAD = /^(unavailable|unknown|)$/i;

/** The datapoints a transfer station can be given, in the order its card lists them. */
export const DISTRICT_POINTS = [
    'heat_flow',
    'heat_return',
    'heat_rate',
    'heat_power',
    'heat_energy',
    'house_flow',
    'house_return',
    'heat_store',
] as const;

export type DistrictRole = (typeof DISTRICT_POINTS)[number];

/** A number from a datapoint, its decimal comma and a unit in the state tolerated; null: none or unknown. */
function value(st: { state: string } | null | undefined): number | null {
    if (!st || DEAD.test(String(st.state).trim())) {
        return null;
    }
    const m = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(String(st.state).replace(',', '.'));
    const n = m ? Number(m[0]) : Number.NaN;
    return Number.isFinite(n) ? n : null;
}

const unitOf = (st: { attributes: Record<string, unknown> } | null | undefined): string =>
    typeof st?.attributes.unit_of_measurement === 'string' ? st.attributes.unit_of_measurement.trim() : '';

export interface HeatState {
    state: string;
    attributes: Record<string, unknown>;
}

/** A temperature in °C, °F converted; null: none. */
export function heatTemp(st: HeatState | null | undefined): number | null {
    const n = value(st);
    return n === null ? null : /°?F$/i.test(unitOf(st)) ? ((n - 32) * 5) / 9 : n;
}

/** A flow rate in m³/h, from m³/h, l/h, l/min or l/s; null: none. */
export function heatRate(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st).toLowerCase().replace('³', '3').replace('　', '');
    if (/^l\/?min$/.test(u) || u === 'lpm') {
        return (n * 60) / 1000;
    }
    if (/^l\/?s$/.test(u)) {
        return (n * 3600) / 1000;
    }
    if (/^l\/?h$/.test(u)) {
        return n / 1000;
    }
    return n;
}

/** The heat taken now in kW, from W, kW or MW; null: none. */
export function heatPower(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st);
    if (/^W$/i.test(u)) {
        return n / 1000;
    }
    if (/^MW$/i.test(u)) {
        return n * 1000;
    }
    return n;
}

/** The meter reading in kWh, from Wh, kWh, MWh or GJ; null: none. */
export function heatEnergy(st: HeatState | null | undefined): number | null {
    const n = value(st);
    if (n === null) {
        return null;
    }
    const u = unitOf(st);
    if (/^Wh$/i.test(u)) {
        return n / 1000;
    }
    if (/^MWh$/i.test(u)) {
        return n * 1000;
    }
    if (/^GJ$/i.test(u)) {
        return n * (1000 / 3.6);
    }
    return n;
}

/** The spread between flow and return (K); null: one of them missing. */
export function heatSpread(flow: number | null, back: number | null): number | null {
    return flow === null || back === null ? null : flow - back;
}

/** The texts of the card and the form, English where a language is missing. */
export const DISTRICT_TEXT: Record<string, Record<string, string>> = {
    de: {
        district: 'Fernwärme-Übergabestation',
        heat_flow: 'Netz Vorlauf',
        heat_return: 'Netz Rücklauf',
        heat_rate: 'Durchfluss',
        heat_power: 'Wärmeleistung',
        heat_energy: 'Zählerstand',
        house_flow: 'Haus Vorlauf',
        house_return: 'Haus Rücklauf',
        heat_store: 'Speicher (Trinkwasser)',
        district_spread: 'Spreizung',
        district_on: 'liefert Wärme',
        district_off: 'keine Abnahme',
        district_unknown: 'unbekannt',
        shaft_media: 'Medien im Schacht',
        shaft_heat: 'Heizung (Vorlauf und Rücklauf)',
        shaft_power: 'Strom',
        shaft_water: 'Wasser',
        shaft_data: 'Daten / Netzwerk',
        shaft_hint:
            'Heute führt nur die Heizung durch den Schacht; die übrigen Medien merkt sich der Plan, bis es für sie Leitungen gibt.',
        district_hint:
            'Die Station führt die Fernwärme ins Haus. Leer gelassene Felder werden unter demselben ioBroker-Gerät oder nach dem Namen gesucht. Viele Wärmezähler werden nur alle paar Stunden ausgelesen; ihre Werte stehen dann so lange still.',
    },
    en: {
        district: 'District heating station',
        heat_flow: 'Network flow',
        heat_return: 'Network return',
        heat_rate: 'Flow rate',
        heat_power: 'Heat now',
        heat_energy: 'Meter reading',
        house_flow: 'House flow',
        house_return: 'House return',
        heat_store: 'Store (hot water)',
        district_spread: 'Spread',
        district_on: 'delivering heat',
        district_off: 'nothing taken',
        district_unknown: 'unknown',
        shaft_media: 'Media in the shaft',
        shaft_heat: 'Heating (flow and return)',
        shaft_power: 'Electricity',
        shaft_water: 'Water',
        shaft_data: 'Data / network',
        shaft_hint:
            'Only the heating runs through the shaft so far; the plan keeps the other media until there are pipes for them.',
        district_hint:
            'The station brings the district heat into the house. A field left empty is looked for below the same ioBroker device or by its name. Many heat meters are only read every few hours; their values stand still until then.',
    },
    ru: {
        district: 'Станция теплоснабжения',
        heat_flow: 'Подача из сети',
        heat_return: 'Обратка в сеть',
        heat_rate: 'Расход',
        heat_power: 'Тепловая мощность',
        heat_energy: 'Показание счётчика',
        house_flow: 'Подача в дом',
        house_return: 'Обратка из дома',
        heat_store: 'Накопитель (горячая вода)',
        district_spread: 'Перепад',
        district_on: 'подаёт тепло',
        district_off: 'отбора нет',
        district_unknown: 'неизвестно',
        shaft_media: 'Коммуникации в шахте',
        shaft_heat: 'Отопление (подача и обратка)',
        shaft_power: 'Электричество',
        shaft_water: 'Вода',
        shaft_data: 'Данные / сеть',
        shaft_hint:
            'Пока через шахту проходит только отопление; остальные коммуникации план запоминает, пока для них не появятся линии.',
        district_hint:
            'Станция передаёт тепло из сети в дом. Пустое поле ищется под тем же устройством ioBroker или по имени. Многие теплосчётчики опрашиваются раз в несколько часов; до тех пор их значения не меняются.',
    },
    es: {
        district: 'Subestación de calefacción urbana',
        heat_flow: 'Ida de la red',
        heat_return: 'Retorno a la red',
        heat_rate: 'Caudal',
        heat_power: 'Potencia térmica',
        heat_energy: 'Lectura del contador',
        house_flow: 'Ida de la casa',
        house_return: 'Retorno de la casa',
        heat_store: 'Acumulador (agua caliente)',
        district_spread: 'Salto térmico',
        district_on: 'suministra calor',
        district_off: 'sin consumo',
        district_unknown: 'desconocido',
        shaft_media: 'Instalaciones en el patinillo',
        shaft_heat: 'Calefacción (ida y retorno)',
        shaft_power: 'Electricidad',
        shaft_water: 'Agua',
        shaft_data: 'Datos / red',
        shaft_hint:
            'Por ahora solo la calefacción pasa por el patinillo; el plano guarda las demás instalaciones hasta que haya tuberías para ellas.',
        district_hint:
            'La subestación lleva el calor de la red a la casa. Un campo vacío se busca bajo el mismo dispositivo de ioBroker o por su nombre. Muchos contadores de calor solo se leen cada varias horas: hasta entonces sus valores no cambian.',
    },
    fr: {
        district: 'Sous-station de chauffage urbain',
        heat_flow: 'Aller réseau',
        heat_return: 'Retour réseau',
        heat_rate: 'Débit',
        heat_power: 'Puissance thermique',
        heat_energy: 'Index du compteur',
        house_flow: 'Aller maison',
        house_return: 'Retour maison',
        heat_store: 'Ballon (eau chaude)',
        district_spread: 'Écart',
        district_on: 'fournit de la chaleur',
        district_off: 'aucun soutirage',
        district_unknown: 'inconnu',
        shaft_media: 'Réseaux dans la gaine',
        shaft_heat: 'Chauffage (aller et retour)',
        shaft_power: 'Électricité',
        shaft_water: 'Eau',
        shaft_data: 'Données / réseau',
        shaft_hint:
            "Pour l'instant seul le chauffage passe par la gaine ; le plan retient les autres réseaux jusqu'à ce qu'il y ait des conduites pour eux.",
        district_hint:
            "La sous-station amène la chaleur du réseau dans la maison. Un champ laissé vide est recherché sous le même appareil ioBroker ou d'après son nom. Beaucoup de compteurs de chaleur ne sont relevés que toutes les quelques heures : leurs valeurs restent alors figées.",
    },
    it: {
        district: 'Sottostazione di teleriscaldamento',
        heat_flow: 'Mandata rete',
        heat_return: 'Ritorno rete',
        heat_rate: 'Portata',
        heat_power: 'Potenza termica',
        heat_energy: 'Lettura del contatore',
        house_flow: 'Mandata casa',
        house_return: 'Ritorno casa',
        heat_store: 'Accumulo (acqua calda)',
        district_spread: 'Salto termico',
        district_on: 'fornisce calore',
        district_off: 'nessun prelievo',
        district_unknown: 'sconosciuto',
        shaft_media: 'Impianti nel cavedio',
        shaft_heat: 'Riscaldamento (mandata e ritorno)',
        shaft_power: 'Elettricità',
        shaft_water: 'Acqua',
        shaft_data: 'Dati / rete',
        shaft_hint:
            'Per ora solo il riscaldamento passa dal cavedio; la pianta ricorda gli altri impianti finché non ci saranno le tubazioni.',
        district_hint:
            'La sottostazione porta in casa il calore della rete. Un campo lasciato vuoto viene cercato sotto lo stesso dispositivo ioBroker o in base al nome. Molti contatori di calore vengono letti solo ogni poche ore: fino ad allora i loro valori restano fermi.',
    },
    nl: {
        district: 'Afleverset stadsverwarming',
        heat_flow: 'Aanvoer net',
        heat_return: 'Retour net',
        heat_rate: 'Debiet',
        heat_power: 'Warmtevermogen',
        heat_energy: 'Meterstand',
        house_flow: 'Aanvoer woning',
        house_return: 'Retour woning',
        heat_store: 'Boiler (warm water)',
        district_spread: 'Verschil',
        district_on: 'levert warmte',
        district_off: 'geen afname',
        district_unknown: 'onbekend',
        shaft_media: 'Media in de schacht',
        shaft_heat: 'Verwarming (aanvoer en retour)',
        shaft_power: 'Elektriciteit',
        shaft_water: 'Water',
        shaft_data: 'Data / netwerk',
        shaft_hint:
            'Tot nu toe loopt alleen de verwarming door de schacht; de andere media onthoudt het plan tot er leidingen voor zijn.',
        district_hint:
            'Het afleverset brengt de warmte van het net in huis. Een leeg veld wordt gezocht onder hetzelfde ioBroker-apparaat of op naam. Veel warmtemeters worden maar eens per paar uur uitgelezen; tot dan staan hun waarden stil.',
    },
    pl: {
        district: 'Węzeł cieplny',
        heat_flow: 'Zasilanie z sieci',
        heat_return: 'Powrót do sieci',
        heat_rate: 'Przepływ',
        heat_power: 'Moc cieplna',
        heat_energy: 'Stan licznika',
        house_flow: 'Zasilanie domu',
        house_return: 'Powrót z domu',
        heat_store: 'Zasobnik (ciepła woda)',
        district_spread: 'Różnica temperatur',
        district_on: 'dostarcza ciepło',
        district_off: 'brak poboru',
        district_unknown: 'nieznany',
        shaft_media: 'Media w szachcie',
        shaft_heat: 'Ogrzewanie (zasilanie i powrót)',
        shaft_power: 'Prąd',
        shaft_water: 'Woda',
        shaft_data: 'Dane / sieć',
        shaft_hint:
            'Na razie przez szacht przechodzi tylko ogrzewanie; pozostałe media plan zapamiętuje, aż powstaną dla nich przewody.',
        district_hint:
            'Węzeł doprowadza ciepło z sieci do domu. Puste pole jest szukane pod tym samym urządzeniem ioBroker albo po nazwie. Wiele ciepłomierzy odczytywanych jest tylko co kilka godzin; do tego czasu ich wartości stoją w miejscu.',
    },
    pt: {
        district: 'Subestação de aquecimento urbano',
        heat_flow: 'Ida da rede',
        heat_return: 'Retorno à rede',
        heat_rate: 'Caudal',
        heat_power: 'Potência térmica',
        heat_energy: 'Leitura do contador',
        house_flow: 'Ida da casa',
        house_return: 'Retorno da casa',
        heat_store: 'Acumulador (água quente)',
        district_spread: 'Diferença',
        district_on: 'fornece calor',
        district_off: 'sem consumo',
        district_unknown: 'desconhecido',
        shaft_media: 'Instalações na courete',
        shaft_heat: 'Aquecimento (ida e retorno)',
        shaft_power: 'Eletricidade',
        shaft_water: 'Água',
        shaft_data: 'Dados / rede',
        shaft_hint:
            'Por enquanto só o aquecimento passa pela courete; a planta guarda as outras instalações até haver tubagens para elas.',
        district_hint:
            'A subestação leva o calor da rede para dentro de casa. Um campo deixado vazio é procurado no mesmo dispositivo ioBroker ou pelo nome. Muitos contadores de calor só são lidos de poucas em poucas horas; até lá os seus valores ficam parados.',
    },
    uk: {
        district: 'Тепловий пункт',
        heat_flow: 'Подача з мережі',
        heat_return: 'Зворотна в мережу',
        heat_rate: 'Витрата',
        heat_power: 'Теплова потужність',
        heat_energy: 'Показання лічильника',
        house_flow: 'Подача в будинок',
        house_return: 'Зворотна з будинку',
        heat_store: 'Бак (гаряча вода)',
        district_spread: 'Перепад',
        district_on: 'подає тепло',
        district_off: 'відбору немає',
        district_unknown: 'невідомо',
        shaft_media: 'Комунікації в шахті',
        shaft_heat: 'Опалення (подача і зворот)',
        shaft_power: 'Електрика',
        shaft_water: 'Вода',
        shaft_data: 'Дані / мережа',
        shaft_hint:
            "Поки що через шахту проходить лише опалення; інші комунікації план запам'ятовує, доки для них не з'являться лінії.",
        district_hint:
            'Тепловий пункт подає тепло з мережі в будинок. Порожнє поле шукається під тим самим пристроєм ioBroker або за назвою. Багато лічильників тепла опитуються лише раз на кілька годин; доти їхні значення не змінюються.',
    },
    zh: {
        district: '区域供热交接站',
        heat_flow: '管网供水',
        heat_return: '管网回水',
        heat_rate: '流量',
        heat_power: '热功率',
        heat_energy: '表计读数',
        house_flow: '户内供水',
        house_return: '户内回水',
        heat_store: '储热罐（生活热水）',
        district_spread: '温差',
        district_on: '正在供热',
        district_off: '未用热',
        district_unknown: '未知',
        shaft_media: '管道井中的管线',
        shaft_heat: '供暖（供水和回水）',
        shaft_power: '电力',
        shaft_water: '给水',
        shaft_data: '数据 / 网络',
        shaft_hint: '目前只有供暖穿过管道井；其他管线会先记录在平面图中，待有相应管道时再使用。',
        district_hint:
            '交接站把管网的热量送入住宅。留空的字段会在同一个 ioBroker 设备下或按名称查找。许多热量表每隔几小时才读取一次，在此之前数值保持不变。',
    },
};

/** Its own colours. */
export interface DistrictColors {
    shell: number;
    shellTop: number;
    panel: number;
    display: number;
    flow: number;
    back: number;
    cover: number;
    coverTop: number;
}

export const DISTRICT_NEON: DistrictColors = {
    shell: 0x1b2438,
    shellTop: 0x24304a,
    panel: 0x121a2a,
    display: 0x37e0ff,
    flow: 0xff5a46,
    back: 0x3f7bd8,
    cover: 0x263048,
    coverTop: 0x30405e,
};

export const DISTRICT_NATURAL: DistrictColors = {
    shell: 0xe6e5e0,
    shellTop: 0xf0efea,
    panel: 0x6f6e6b,
    display: 0x93a96b,
    flow: 0xc0392b,
    back: 0x2e5fa3,
    cover: 0x6d6f72,
    coverTop: 0x85888c,
};

/** The builder of viewer/furniture.ts, as far as this item uses it. */
export interface StationDraw {
    box(
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        side: number,
        top?: number,
        edges?: Color | null,
    ): void;
    cyl(
        cx: number,
        cz: number,
        r: number,
        y0: number,
        y1: number,
        side: number,
        top?: number,
        n?: number,
        edges?: Color | null,
    ): void;
    seg(xa: number, ya: number, za: number, xb: number, yb: number, zb: number, color?: Color): void;
}

/** The outlines this item borrows. */
export interface StationEdges {
    furn: Color;
    faint: Color;
    glow: Color;
}

/**
 * A transfer station standing at the origin, its door at the front (+z): a slim cabinet with the joint of its two
 * covers across it, the control panel with its display on the right, and the two pipes of the network going down out
 * of it — the flow in red, the return in blue.
 */
export function districtStation(
    b: StationDraw,
    dc: DistrictColors,
    e: StationEdges,
    w: number,
    d: number,
    h: number,
): void {
    const x0 = -w / 2;
    const x1 = w / 2;
    const z0 = -d / 2;
    const z1 = d / 2;
    // the cabinet, its plinth set back a little so it looks as if it stands on feet
    const plinth = Math.min(0.06, h * 0.05);
    b.box(x0 + 0.02, x1 - 0.02, 0, plinth, z0 + 0.02, z1 - 0.02, dc.panel, dc.panel, e.faint);
    b.box(x0, x1, plinth, h, z0, z1, dc.shell, dc.shellTop, e.furn);
    // the joint between the upper and the lower cover
    const joint = plinth + (h - plinth) * 0.62;
    b.seg(x0, joint, z1, x1, joint, z1, e.faint);
    b.seg(x0, joint, z0, x1, joint, z0, e.faint);
    // the control panel with its display, on the right of the front
    const px1 = x1 - 0.02;
    const px0 = Math.max(x0 + 0.02, px1 - Math.min(0.11, w * 0.22));
    const py0 = plinth + (h - plinth) * 0.72;
    const py1 = Math.min(h - 0.03, py0 + 0.19);
    b.box(px0, px1, py0, py1, z1, z1 + 0.012, dc.panel, dc.panel, e.furn);
    b.box(px0 + 0.012, px1 - 0.012, py1 - 0.065, py1 - 0.03, z1 + 0.012, z1 + 0.016, dc.display, dc.display, e.glow);
    // the pipes of the network, out of the bottom: the flow at the left, the return at the right
    const r = Math.min(0.018, w * 0.04);
    const pz = z0 + d * 0.3;
    b.cyl(x0 + w * 0.25, pz, r, -0.1, plinth + 0.08, dc.flow, dc.flow, 10, e.faint);
    b.cyl(x1 - w * 0.25, pz, r, -0.1, plinth + 0.08, dc.back, dc.back, 10, e.faint);
}

/** How far out of the house the connection is drawn (m). */
export const DISTRICT_REACH = 3;

/** How deep under the floor the two pipes run (m). */
export const DISTRICT_DEPTH = 0.35;

/** The two pipes side by side, half this apart (m). */
const GAP = 0.12;

export type Vec3 = [number, number, number];

/** The house as the pipes see it: the outer bounds of its rooms on that floor. */
export interface HouseBox {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}

/** The outer bounds of a floor's rooms: where its walls are, as far as the pipes need to know. */
export function houseBox(rooms: { points?: [number, number][] }[] | undefined): HouseBox | null {
    const pts = (rooms ?? []).flatMap(r => r.points ?? []);
    if (pts.length < 3) {
        return null;
    }
    const xs = pts.map(q => q[0]);
    const zs = pts.map(q => q[1]);
    return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

/** The shaft nearest to a station on its floor, if one stands there; else null. */
export function nearestShaft(
    items: { type: string; x?: number; z?: number }[] | undefined,
    x: number,
    z: number,
): [number, number] | null {
    let best: [number, number] | null = null;
    let near = Infinity;
    for (const f of items ?? []) {
        if (f.type !== 'heat_point' || typeof f.x !== 'number' || typeof f.z !== 'number') {
            continue;
        }
        const dist = Math.hypot(f.x - x, f.z - z);
        if (dist < near) {
            near = dist;
            best = [f.x, f.z];
        }
    }
    return best;
}

/** The key under which a station's pipe keeps a way laid by hand, as the energy cables do. */
export function districtKey(furnitureId: string, side: 'flow' | 'return'): string {
    return `heat:${furnitureId}:${side}`;
}

/**
 * Where the two pipes of the network run: from under the station straight to the nearest outer wall and out to the
 * street, both in the ground beside each other. The flow comes in, so its points lead towards the station; the
 * return leaves, so its points lead away — the light then runs the way the water does.
 */
export function districtRuns(
    x: number,
    z: number,
    box: HouseBox,
    reach = DISTRICT_REACH,
    shaft?: [number, number] | null,
): { flow: Vec3[]; back: Vec3[] } {
    const d = DISTRICT_DEPTH;
    // which wall is nearest: west, east, north or south
    const ways: [number, number, number][] = [
        [x - box.x0, -1, 0],
        [box.x1 - x, 1, 0],
        [z - box.z0, 0, -1],
        [box.z1 - z, 0, 1],
    ];
    const [, sx, sz] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
    // the point where they leave the house, and how far out they go
    const wallX = sx === 0 ? x : sx < 0 ? box.x0 : box.x1;
    const wallZ = sz === 0 ? z : sz < 0 ? box.z0 : box.z1;
    // with a shaft outside the pipes end there, else a few metres past the wall
    const outX = shaft ? shaft[0] : wallX + sx * reach;
    const outZ = shaft ? shaft[1] : wallZ + sz * reach;
    // the pipes lie beside each other, across the way they run
    const aX = -sz * (GAP / 2);
    const aZ = sx * (GAP / 2);
    const run = (ox: number, oz: number): Vec3[] => [
        [x + ox, 0.05, z + oz],
        [x + ox, -d, z + oz],
        [wallX + ox, -d, wallZ + oz],
        [outX + ox, -d, outZ + oz],
    ];
    return { flow: run(aX, aZ).reverse(), back: run(-aX, -aZ) };
}

/**
 * How fast the light runs in the pipes, from the flow rate (m³/h) on the scale of watts on a cable: resting without
 * a rate, a slow glow at a trickle, as fast as a strong cable at 1 m³/h.
 */
export function districtFlow(rate: number | null): number {
    if (rate === null || rate <= 0.0005) {
        return 0;
    }
    return Math.min(2500, 300 + rate * 2200);
}

/**
 * The shaft where the pipes meet the network, lying in the ground outside: a round cover in its frame, with the
 * two bars of its lid. It is the counterpart of the grid point on the electric side — moving it moves the end of
 * the pipes.
 */
export function heatShaft(b: StationDraw, dc: DistrictColors, e: StationEdges, w: number, d: number, h: number): void {
    const r = Math.min(w, d) / 2;
    b.cyl(0, 0, r, 0, h * 0.5, dc.cover, dc.coverTop, 24, e.furn);
    b.cyl(0, 0, r * 0.88, h * 0.4, h, dc.coverTop, dc.coverTop, 24, e.faint);
    for (const z of [-r * 0.3, r * 0.3]) {
        b.box(-r * 0.55, r * 0.55, h, h + 0.004, z - 0.015, z + 0.015, dc.cover, dc.cover, e.faint);
    }
}

/** How high over the floor the pipes to the radiators are drawn (m): a real pipe lies in the screed, where nothing shows. */
export const HOUSE_Y = 0.03;

/** The foot of a radiator that has no mount height of its own (m), as the viewer hangs it. */
export const RADIATOR_BASE = 0.12;

/** A piece of furniture as the house pipes need it: where it stands and how high it hangs. */
export interface HeatItem {
    id: string;
    type: string;
    x?: number;
    z?: number;
    mount_y?: number | null;
}

/** The key under which a radiator's branch keeps a way laid by hand (the station first, then the radiator). */
export function houseKey(stationId: string, radiatorId: string): string {
    return `heat:${stationId}:rad:${radiatorId}`;
}

/** The station and the radiator of a branch's key, null for any other key. */
export function houseKeyParts(key: string): { station: string; radiator: string } | null {
    const m = /^heat:([^:]+):rad:([^:]+)$/.exec(key);
    return m ? { station: m[1], radiator: m[2] } : null;
}

/**
 * The branch from the riser to one radiator: from where the station stands (the riser comes up there on every floor)
 * along the floor to the radiator and up to its foot. A way laid by hand replaces the middle. The flow runs towards
 * the radiator, the return comes back; both lie beside each other, across the way they run.
 */
export function houseBranch(
    riser: [number, number],
    radiator: { x: number; z: number; mount_y?: number | null },
    laid?: [number, number][] | null,
): { flow: Vec3[]; back: Vec3[] } {
    const y = HOUSE_Y;
    const foot = (typeof radiator.mount_y === 'number' ? radiator.mount_y : RADIATOR_BASE) + 0.03;
    const mid: Vec3[] = (laid ?? []).map(q => [q[0], y, q[1]]);
    const way: Vec3[] = [[riser[0], y, riser[1]], ...mid, [radiator.x, y, radiator.z], [radiator.x, foot, radiator.z]];
    // beside each other, across the direction from the riser to the radiator
    const len = Math.hypot(radiator.x - riser[0], radiator.z - riser[1]) || 1;
    const ox = (-(radiator.z - riser[1]) / len) * (GAP / 2);
    const oz = ((radiator.x - riser[0]) / len) * (GAP / 2);
    const shift = (sign: number): Vec3[] => way.map((p): Vec3 => [p[0] + sign * ox, p[1], p[2] + sign * oz]);
    return { flow: shift(1), back: shift(-1).reverse() };
}

/** How far the riser reaches into the slab under a floor it comes up through (m), as the energy cables do. */
export const RISER_SLAB = 0.2;

/**
 * The riser's piece on one floor, as the energy cables draw theirs at the meter: on the station's floor from its foot
 * up to the ceiling (or down into the slab) towards the floors that have radiators; on another floor out of the slab
 * (or down from the ceiling) to the height the branches run at - or, when a floor beyond it is served too, right
 * through to the ceiling (the slab). Each floor shows only its own piece, so nothing cuts through a ceiling. The flow
 * runs away from the station, the return back, beside each other.
 */
export function houseRiser(
    riser: [number, number],
    onStationFloor: boolean,
    up: boolean,
    floorHeight: number,
    through = false,
): { flow: Vec3[]; back: Vec3[] } {
    const [x, z] = riser;
    // `through` on another floor: the piece that goes on past the branches, from their height to the ceiling (the
    // slab) - drawn on its own, so that it can rest while the floor's own radiators are fed
    const way: Vec3[] = onStationFloor
        ? [
              [x, up ? 0.05 : HOUSE_Y, z],
              [x, up ? floorHeight : -RISER_SLAB, z],
          ]
        : through
          ? [
                [x, HOUSE_Y, z],
                [x, up ? floorHeight : -RISER_SLAB, z],
            ]
          : [
                [x, up ? -RISER_SLAB : floorHeight, z],
                [x, HOUSE_Y, z],
            ];
    const shift = (sign: number): Vec3[] => way.map((p): Vec3 => [p[0] + (sign * GAP) / 2, p[1], p[2]]);
    return { flow: shift(1), back: shift(-1).reverse() };
}

/** Width, depth, height (m) of the service shaft: a square duct from the floor to the ceiling, the media rising in it. */
export const MEDIA_SHAFT_SIZE: [number, number, number] = [0.3, 0.3, 2.5];

/** The riser shaft of a floor, if one stands there: where the pipes go up, and where they come up. */
export function riserOf(
    items: { type: string; x?: number; z?: number; shaft_media?: string[] | null }[] | undefined,
): [number, number] | null {
    const r = (items ?? []).find(
        f =>
            f.type === 'media_shaft' &&
            shaftMedia(f).includes('heat') &&
            typeof f.x === 'number' &&
            typeof f.z === 'number',
    );
    return r ? [r.x!, r.z!] : null;
}

/** The media a service shaft can carry. Today only the heating runs through it; the others are kept for what comes. */
export const SHAFT_MEDIA = ['heat', 'power', 'water', 'data'] as const;

export type ShaftMedium = (typeof SHAFT_MEDIA)[number];

/** The media of a shaft as they are set: the heating alone when nothing is set. */
export function shaftMedia(item: { shaft_media?: string[] | null }): ShaftMedium[] {
    const m = item.shaft_media;
    return Array.isArray(m) ? SHAFT_MEDIA.filter(x => m.includes(x)) : ['heat'];
}

/** The key under which the way from the station to the riser shaft keeps a way laid by hand. */
export function riserKey(stationId: string): string {
    return `heat:${stationId}:riser`;
}

/**
 * The trunk on the station's floor when the riser shaft stands elsewhere: from the station's foot along the floor
 * to the shaft, a way laid by hand replacing the middle; the flow towards the shaft, the return back, side by side.
 */
export function houseTrunk(
    station: [number, number],
    riser: [number, number],
    laid?: [number, number][] | null,
): { flow: Vec3[]; back: Vec3[] } {
    const y = HOUSE_Y;
    const way: Vec3[] = [
        [station[0], 0.05, station[1]],
        [station[0], y, station[1]],
        ...(laid ?? []).map((q): Vec3 => [q[0], y, q[1]]),
        [riser[0], y, riser[1]],
    ];
    const len = Math.hypot(riser[0] - station[0], riser[1] - station[1]) || 1;
    const ox = (-(riser[1] - station[1]) / len) * (GAP / 2);
    const oz = ((riser[0] - station[0]) / len) * (GAP / 2);
    const shift = (sign: number): Vec3[] => way.map((p): Vec3 => [p[0] + sign * ox, p[1], p[2] + sign * oz]);
    return { flow: shift(1), back: shift(-1).reverse() };
}

/**
 * The service shaft drawn: a duct from the floor to the ceiling, clear like the glass walls of a shower - only its
 * edges show, so what rises in it stays in view. The edges are slim posts and a rim, not lines: the viewer picks
 * furniture by its faces, and a duct of lines alone could not be tapped. The heating's flow and return are not drawn here: they are the
 * riser the scene lays through the shaft, with the light running in them. The other media stand beside them in a
 * row - a cable for the electricity, a pipe for the water, a thin line for the data - each only when the shaft
 * carries it.
 */
export function mediaShaft(
    b: StationDraw,
    dc: DistrictColors,
    e: StationEdges,
    w: number,
    d: number,
    h: number,
    media: readonly string[] = ['heat'],
): void {
    // a plinth on the floor, four slim posts up the corners and a rim at the top; the sides stay open
    const p = 0.02;
    const top = Math.max(0.3, h);
    b.box(-w / 2, w / 2, 0, Math.min(0.15, top / 2), -d / 2, d / 2, dc.cover, dc.coverTop, e.furn);
    for (const [x, z] of [
        [-w / 2, -d / 2],
        [w / 2 - p, -d / 2],
        [w / 2 - p, d / 2 - p],
        [-w / 2, d / 2 - p],
    ] as const) {
        b.box(x, x + p, 0, top, z, z + p, dc.cover, dc.coverTop, e.faint);
    }
    b.box(-w / 2, w / 2, top - p, top, -d / 2, -d / 2 + p, dc.cover, dc.coverTop, e.faint);
    b.box(-w / 2, w / 2, top - p, top, d / 2 - p, d / 2, dc.cover, dc.coverTop, e.faint);
    b.box(-w / 2, -w / 2 + p, top - p, top, -d / 2, d / 2, dc.cover, dc.coverTop, e.faint);
    b.box(w / 2 - p, w / 2, top - p, top, -d / 2, d / 2, dc.cover, dc.coverTop, e.faint);
    // the heating's pair runs through the middle (the scene draws it); the rest in a row behind it
    const runs: [number, number, number, number][] = [];
    if (media.includes('power')) {
        runs.push([-w * 0.28, d * 0.28, 0.018, dc.panel]);
    }
    if (media.includes('water')) {
        runs.push([0, d * 0.28, 0.02, dc.shell]);
    }
    if (media.includes('data')) {
        runs.push([w * 0.28, d * 0.28, 0.01, dc.display]);
    }
    for (const [x, z, r, col] of runs) {
        b.cyl(x, z, r, 0.03, top, col, col, 12, e.faint);
    }
}
