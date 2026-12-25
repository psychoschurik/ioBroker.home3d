import { bambuFields, bambuColors, openBambuStream, bambuStream, cancelPrinter } from './bambu-controls';
import { pcScreens, pcExtraFields, pcSend, pcBusy } from './pc-controls';
import { PC_TEXT, PC_POINTS, pcRoot, pcOnline, type PcRole } from './pc-monitor';
import {
    PRINTER_POINTS,
    PRINTER_TEXT,
    printerPhase,
    printerFinish,
    printerRoot,
    type PrinterRole,
} from './bambu-printer';
// Glass cards with controls for robot vacuums, robot mowers and coffee machines: a module built into this page
// (registered in modules.ts beside the pool's, see poolMore in tasks.ts). What a card shows and what its buttons
// switch are datapoints linked at the device in the editor; a link left empty is looked for below the same ioBroker
// device as the device's own datapoint, then by name. The buttons write only through the mappings' actions
// (callService → execute()).
import { boatCards, boatFields, boatWatched } from './boat-cards';
import {
    DISTRICT_ON_KW,
    DISTRICT_POINTS,
    DISTRICT_TEXT,
    heatEnergy,
    heatPower,
    heatRate,
    heatSpread,
    heatTemp,
    districtFlow,
    districtKey,
    districtRuns,
    houseBranch,
    houseKey,
    houseRiser,
    houseTrunk,
    riserKey,
    riserOf,
    SHAFT_MEDIA,
    shaftMedia,
    DISTRICT_DEPTH,
    DISTRICT_NATURAL,
    DISTRICT_NEON,
    houseBox,
    nearestShaft,
    type DistrictRole,
    type Vec3,
} from './district-heat';
import { mowerPhase } from './home-data';

interface StateLike {
    state: string;
    attributes: Record<string, unknown>;
    last_changed?: string;
}
interface HassLike {
    user?: { is_admin?: boolean };
    states: Record<string, StateLike | undefined>;
    /** The entity registry: the room of an entity (an ioBroker room), to keep the search for a part in its room. */
    entities?: Record<string, { area_id?: string | null } | undefined>;
}
export interface DeviceItem {
    id: string;
    type: string;
    name?: string;
    entity?: string | null;
    device_links?: Partial<Record<DeviceRole, string>> | null;
    device_card?: boolean;
    pc_shutdown_trigger?: string;
    pc_restart_trigger?: string;
    pc_buttons?: { label: string; trigger: string }[];
    print_ams?: boolean;
    print_colors?: (string | null)[];
    print_stream_url?: string;
    print_stream_mode?: string;
    pc_capture?: boolean;
    pc_capture_trigger?: string;
    /** Wallbox: its power and status sensors as the plan already knows them, the car's battery (kWh). */
    power?: string | null;
    status?: string | null;
    device_capacity?: number | null;
    /** Robot vacuum: per room of its floor the datapoint that cleans just that room ("none": no chip). */
    device_rooms?: Record<string, string> | null;
    /** Where it stands in its floor (a transfer station draws its connection from there). */
    x?: number;
    z?: number;
    /** How high it hangs (a radiator: where its pipes come up to). */
    mount_y?: number | null;
    /** A service shaft: the media it carries (`heat`, `power`, `water`, `data`); missing: the heating alone. */
    shaft_media?: string[] | null;
}
export interface RoomLike {
    id: string;
    name?: string;
    /** The room's corners, as the plan draws them (the pipes of a transfer station need the house's bounds). */
    points?: [number, number][];
}
interface FloorLike {
    id: string;
    furniture: DeviceItem[];
    rooms?: RoomLike[];
    /** Where the floor lies and how high it is (the riser of a station needs both). */
    elevation?: number;
    height?: number;
}
interface CableLike {
    id: string;
    floor_id: string;
    points: [number, number][];
}
interface BuildingLike {
    floors: FloorLike[];
}
export interface DeviceHost {
    hass(): HassLike;
    building(): BuildingLike | null;
    language(): string;
    canEdit?(): boolean;
    dimmed?(): boolean;
    /** The look of the view: pale (Day) or dark (Neon, Blueprint); what the colours of a module's lines follow. */
    look?(): 'light' | 'dark';
    notify?(text: string): void;
    updateBuilding?(mutate: (next: BuildingLike) => void): void;
    callService?(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
}

export type DeviceKind =
    'vacuum' | 'mower' | 'coffee' | 'wallbox' | 'climate' | 'fridge' | 'printer' | 'pc' | 'district';
export type DeviceRole =
    | PcRole
    | PrinterRole
    | DistrictRole
    | 'battery'
    | 'start'
    | 'pause'
    | 'home'
    | 'power'
    | 'water'
    | 'beans'
    | 'descale'
    | 'cups'
    | 'drink1'
    | 'drink2'
    | 'drink3'
    | 'charge'
    | 'current'
    | 'mode'
    | 'soc'
    | 'target'
    | 'range'
    | 'energy'
    | 'setpoint'
    | 'actual'
    | 'humidity'
    | 'valve'
    | 'boost'
    | 'window'
    | 'onoff'
    | 'freezer';

export const DEVICE_ROLES: Record<DeviceKind, DeviceRole[]> = {
    pc: ['pc_online', 'pc_wake', 'pc_command', 'pc_status', 'pc_response', 'pc_last_command', 'pc_picture'],
    printer: Object.keys(PRINTER_POINTS) as PrinterRole[],
    vacuum: ['battery', 'start', 'pause', 'home'],
    mower: ['battery', 'start', 'pause', 'home'],
    coffee: ['power', 'water', 'beans', 'descale', 'cups', 'drink1', 'drink2', 'drink3'],
    wallbox: ['power', 'charge', 'current', 'mode', 'soc', 'target', 'range', 'energy'],
    climate: ['setpoint', 'actual', 'humidity', 'valve', 'mode', 'boost', 'window', 'onoff', 'power'],
    fridge: ['actual', 'freezer', 'humidity', 'power'],
    district: [...DISTRICT_POINTS],
};

/** Which card a piece of furniture gets. */
export function deviceKind(type: string): DeviceKind | null {
    if (type === 'pack:home3d.computers:pc_monitor') {
        return 'pc';
    }
    if (type === 'pack:home3d.printers:bambu_x1c') {
        return 'printer';
    }
    if (type === 'robot_vacuum' || /robot_?vacuum|vacuum_dock/.test(type)) {
        return 'vacuum';
    }
    if (type === 'robot_mower' || /robot_?mower/.test(type)) {
        return 'mower';
    }
    if (type === 'coffee_machine' || /coffee_machine|espresso_machine/.test(type)) {
        return 'coffee';
    }
    if (type === 'wallbox' || /wallbox|ev_charger/.test(type)) {
        return 'wallbox';
    }
    if (type === 'radiator' || type === 'ac_unit' || /radiator|ac_unit|thermostat/.test(type)) {
        return 'climate';
    }
    if (/^(fridge|fridge_smart|freezer)$|fridge|freezer|refrigerator/.test(type)) {
        return 'fridge';
    }
    if (type === 'heat_transfer') {
        return 'district';
    }
    return null;
}

const TEXTS: Record<string, Record<string, string>> = {
    de: {
        vacuum: 'Saugroboter',
        mower: 'Mähroboter',
        coffee: 'Kaffeemaschine',
        heading: 'Glaskarte: Steuerung',
        show: 'Glaskarte über dem Gerät zeigen',
        hint: 'Leer gelassen wird ein Datenpunkt unter demselben Gerät oder nach dem Namen gesucht. Die Knöpfe schalten nur verbundene Datenpunkte (Geräte verbinden).',
        battery: 'Akku',
        start: 'Start',
        pause: 'Pause',
        home: 'Zur Station',
        power: 'Leistung (W)',
        water: 'Wassertank',
        beans: 'Bohnen',
        descale: 'Entkalken',
        cups: 'Bezüge',
        drink1: 'Getränk 1',
        drink2: 'Getränk 2',
        drink3: 'Getränk 3',
        drinks: 'Getränk',
        cleaning: 'saugt',
        mowing: 'mäht',
        returning: 'fährt zur Station',
        docked: 'in der Station',
        paused: 'pausiert',
        idle: 'bereit',
        error: 'Störung',
        unknown: 'unbekannt',
        off: 'aus',
        heating: 'heizt',
        ready: 'bereit',
        on: 'Ein',
        off_btn: 'Aus',
        since: 'seit {time}',
        water_empty: 'Wassertank auffüllen',
        beans_empty: 'Bohnen nachfüllen',
        descale_due: 'Entkalken fällig',
        empty: 'leer',
        ok: 'ok',
        due: 'fällig',
        clean_room: 'Raum saugen',
        rooms_hint:
            'Raum saugen: je Raum der Knopf, der genau diesen Raum saugen lässt (z. B. rooms.<Raum>.roomClean bei mihome-vacuum, cleanSpotArea bei ecovacs-deebot). Leer gelassen wird ein Knopf unter dem Roboter gesucht, der den Raum im Namen trägt.',
        climate: 'Heizung / Klima',
        fridge: 'Kühlschrank',
        fridge_part: 'Kühlfach',
        freezer: 'Tiefkühlen',
        watts: 'Leistung',
        door_open: 'Tür offen',
        cool_ok: 'kühlt',
        cool_cold: 'zu kalt',
        cool_warm: 'zu warm',
        cool_hot: 'viel zu warm',
        cool_warm_hint: 'Etwas zu warm: Kühlschrank über 7 °C oder Tiefkühler über −16 °C.',
        cool_hot_hint: 'Viel zu warm: Kühlschrank über 9 °C oder Tiefkühler über −12 °C. Lebensmittel prüfen!',
        climate_mode: 'Betriebsart',
        setpoint: 'Solltemperatur',
        actual: 'Raumtemperatur',
        humidity: 'Luftfeuchte',
        valve: 'Ventil',
        boost: 'Boost',
        window: 'Fenster',
        onoff: 'Ein/Aus',
        heats: 'heizt',
        cools: 'kühlt',
        holds: 'hält',
        climate_off: 'aus',
        room: 'Raum',
        target_short: 'Soll',
        window_open: 'Fenster offen',
        warmer: 'Wärmer',
        cooler: 'Kühler',
        hvac_heat: 'Heizen',
        hvac_cool: 'Kühlen',
        hvac_auto: 'Auto',
        hvac_off: 'Aus',
        hvac_dry: 'Entfeuchten',
        hvac_fan_only: 'Lüften',
        hvac_heat_cool: 'Heizen/Kühlen',
        wallbox: 'Wallbox',
        charge: 'Laden (Start/Stop)',
        current: 'Ladestrom (A)',
        mode: 'Lademodus',
        soc: 'Ladestand des Autos',
        target: 'Ladeziel',
        range: 'Reichweite',
        energy: 'Geladen (Ladevorgang)',
        capacity: 'Akku des Autos (kWh)',
        capacity_hint: 'Für „voll um“; leer: keine Uhrzeit',
        charging: 'lädt',
        plugged: 'angesteckt',
        full: 'Laden beendet',
        free: 'kein Auto',
        charge_start: 'Laden starten',
        charge_stop: 'Laden stoppen',
        full_at: 'Voll um',
        power_now: 'Ladeleistung',
        charged: 'Geladen',
        amps: 'Ladestrom',
        soc_short: 'Ladestand',
        mode_off: 'Aus',
        mode_now: 'Sofort',
        mode_minpv: 'Min+PV',
        mode_pv: 'PV',
    },
    en: {
        vacuum: 'Robot vacuum',
        mower: 'Robot mower',
        coffee: 'Coffee machine',
        heading: 'Glass card: controls',
        show: 'Show a glass card over the device',
        hint: 'Left empty, a datapoint below the same device or by its name is used. The buttons only switch connected datapoints (Connect devices).',
        battery: 'Battery',
        start: 'Start',
        pause: 'Pause',
        home: 'Dock',
        power: 'Power (W)',
        water: 'Water tank',
        beans: 'Beans',
        descale: 'Descaling',
        cups: 'Drinks made',
        drink1: 'Drink 1',
        drink2: 'Drink 2',
        drink3: 'Drink 3',
        drinks: 'Drink',
        cleaning: 'cleaning',
        mowing: 'mowing',
        returning: 'returning to dock',
        docked: 'docked',
        paused: 'paused',
        idle: 'ready',
        error: 'error',
        unknown: 'unknown',
        off: 'off',
        heating: 'heating',
        ready: 'ready',
        on: 'On',
        off_btn: 'Off',
        since: 'since {time}',
        water_empty: 'Refill the water tank',
        beans_empty: 'Refill the beans',
        descale_due: 'Descaling due',
        empty: 'empty',
        ok: 'ok',
        due: 'due',
        clean_room: 'Clean room',
        rooms_hint:
            'Clean a room: per room the button that cleans just that room (e.g. rooms.<room>.roomClean of mihome-vacuum, cleanSpotArea of ecovacs-deebot). Left empty, a button below the robot that names the room is used.',
        climate: 'Heating / AC',
        fridge: 'Fridge',
        fridge_part: 'Fridge',
        freezer: 'Freezer',
        watts: 'Power',
        door_open: 'door open',
        cool_ok: 'cooling',
        cool_cold: 'too cold',
        cool_warm: 'too warm',
        cool_hot: 'far too warm',
        cool_warm_hint: 'A bit too warm: fridge above 7 °C or freezer above −16 °C.',
        cool_hot_hint: 'Far too warm: fridge above 9 °C or freezer above −12 °C. Check the food!',
        climate_mode: 'Mode',
        setpoint: 'Target temperature',
        actual: 'Room temperature',
        humidity: 'Humidity',
        valve: 'Valve',
        boost: 'Boost',
        window: 'Window',
        onoff: 'On/off',
        heats: 'heating',
        cools: 'cooling',
        holds: 'holding',
        climate_off: 'off',
        room: 'Room',
        target_short: 'Target',
        window_open: 'Window open',
        warmer: 'Warmer',
        cooler: 'Cooler',
        hvac_heat: 'Heat',
        hvac_cool: 'Cool',
        hvac_auto: 'Auto',
        hvac_off: 'Off',
        hvac_dry: 'Dry',
        hvac_fan_only: 'Fan',
        hvac_heat_cool: 'Heat/cool',
        wallbox: 'Wallbox',
        charge: 'Charging (start/stop)',
        current: 'Charging current (A)',
        mode: 'Charging mode',
        soc: "Car's state of charge",
        target: 'Charge target',
        range: 'Range',
        energy: 'Charged (session)',
        capacity: "Car's battery (kWh)",
        capacity_hint: 'For "full at"; empty: no time',
        charging: 'charging',
        plugged: 'plugged in',
        full: 'charging done',
        free: 'no car',
        charge_start: 'Start charging',
        charge_stop: 'Stop charging',
        full_at: 'Full at',
        power_now: 'Charging power',
        charged: 'Charged',
        amps: 'Current',
        soc_short: 'Charge',
        mode_off: 'Off',
        mode_now: 'Now',
        mode_minpv: 'Min+PV',
        mode_pv: 'PV',
    },
    ru: {
        vacuum: 'Робот-пылесос',
        mower: 'Робот-газонокосилка',
        coffee: 'Кофемашина',
        heading: 'Стеклянная карточка: управление',
        show: 'Показывать стеклянную карточку над устройством',
        hint: 'Если поле пустое, точка данных ищется у того же устройства или по имени. Кнопки переключают только подключённые точки данных (Подключить устройства).',
        battery: 'Аккумулятор',
        start: 'Старт',
        pause: 'Пауза',
        home: 'На базу',
        power: 'Мощность (Вт)',
        water: 'Бак для воды',
        beans: 'Зёрна',
        descale: 'Удаление накипи',
        cups: 'Приготовлено',
        drink1: 'Напиток 1',
        drink2: 'Напиток 2',
        drink3: 'Напиток 3',
        drinks: 'Напиток',
        cleaning: 'убирает',
        mowing: 'косит',
        returning: 'едет на базу',
        docked: 'на базе',
        paused: 'пауза',
        idle: 'готов',
        error: 'ошибка',
        unknown: 'неизвестно',
        off: 'выкл.',
        heating: 'нагревается',
        ready: 'готова',
        on: 'Вкл.',
        off_btn: 'Выкл.',
        since: 'с {time}',
        water_empty: 'Долейте воду',
        beans_empty: 'Досыпьте зёрна',
        descale_due: 'Пора удалить накипь',
        empty: 'пусто',
        ok: 'ок',
        due: 'пора',
        clean_room: 'Убрать комнату',
        rooms_hint:
            'Уборка комнаты: для каждой комнаты кнопка, запускающая уборку только этой комнаты (например rooms.<комната>.roomClean у mihome-vacuum, cleanSpotArea у ecovacs-deebot). Если поле пустое, ищется кнопка робота с названием комнаты.',
        climate: 'Отопление / климат',
        fridge: 'Холодильник',
        fridge_part: 'Холодильник',
        freezer: 'Морозилка',
        watts: 'Мощность',
        door_open: 'дверь открыта',
        cool_ok: 'охлаждает',
        cool_cold: 'слишком холодно',
        cool_warm: 'тепловато',
        cool_hot: 'слишком тепло',
        cool_warm_hint: 'Тепловато: холодильник выше 7 °C или морозилка выше −16 °C.',
        cool_hot_hint: 'Слишком тепло: холодильник выше 9 °C или морозилка выше −12 °C. Проверьте продукты!',
        climate_mode: 'Режим работы',
        setpoint: 'Заданная температура',
        actual: 'Температура в комнате',
        humidity: 'Влажность',
        valve: 'Клапан',
        boost: 'Буст',
        window: 'Окно',
        onoff: 'Вкл./выкл.',
        heats: 'греет',
        cools: 'охлаждает',
        holds: 'держит',
        climate_off: 'выкл.',
        room: 'Комната',
        target_short: 'Цель',
        window_open: 'Окно открыто',
        warmer: 'Теплее',
        cooler: 'Холоднее',
        hvac_heat: 'Нагрев',
        hvac_cool: 'Охлаждение',
        hvac_auto: 'Авто',
        hvac_off: 'Выкл.',
        hvac_dry: 'Осушение',
        hvac_fan_only: 'Вентиляция',
        hvac_heat_cool: 'Нагрев/охл.',
        wallbox: 'Зарядная станция',
        charge: 'Зарядка (старт/стоп)',
        current: 'Ток зарядки (А)',
        mode: 'Режим зарядки',
        soc: 'Заряд автомобиля',
        target: 'Цель зарядки',
        range: 'Запас хода',
        energy: 'Заряжено (сеанс)',
        capacity: 'Батарея автомобиля (кВт·ч)',
        capacity_hint: 'Для «полностью в»; пусто: без времени',
        charging: 'заряжает',
        plugged: 'подключён',
        full: 'зарядка завершена',
        free: 'нет автомобиля',
        charge_start: 'Начать зарядку',
        charge_stop: 'Остановить зарядку',
        full_at: 'Полностью в',
        power_now: 'Мощность зарядки',
        charged: 'Заряжено',
        amps: 'Ток',
        soc_short: 'Заряд',
        mode_off: 'Выкл.',
        mode_now: 'Сейчас',
        mode_minpv: 'Мин+СЭС',
        mode_pv: 'СЭС',
    },
};

function text(lang: string, key: string, vars: Record<string, string> = {}): string {
    if (key === 'pc' || key.startsWith('pc_')) {
        return PC_TEXT[lang]?.[key] ?? PC_TEXT.en[key] ?? key;
    }
    const printer = PRINTER_TEXT[lang]?.[key] ?? PRINTER_TEXT.en[key];
    if (key.startsWith('print_') || key === 'printer') {
        return printer ?? key;
    }
    const l = lang.slice(0, 2);
    const district = DISTRICT_TEXT[l]?.[key] ?? DISTRICT_TEXT.en[key];
    const s = TEXTS[l]?.[key] ?? district ?? TEXTS.en[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

const DEAD = /^(unavailable|unknown|)$/i;
const str = (v: unknown): string =>
    typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
const domain = (id: string): string => id.slice(0, id.indexOf('.'));
const nameOf = (id: string, st: StateLike | undefined): string =>
    typeof st?.attributes.friendly_name === 'string' ? st.attributes.friendly_name : id;
const roleOf = (st: StateLike | undefined): string =>
    typeof st?.attributes.iobroker_role === 'string' ? st.attributes.iobroker_role : '';

function num(st: StateLike | undefined | null): number | null {
    if (!st || DEAD.test(st.state)) {
        return null;
    }
    const n = Number(st.state);
    return Number.isFinite(n) ? n : null;
}

const ON = /^(on|true|1|an|ein|running|läuft)$/i;
const WRITABLE = /^(switch|button|input_boolean|input_button|script|scene)$/;

/** What a robot vacuum's state says (Home Assistant words, the codes of Xiaomi/Roborock, plain words). */
export type VacuumPhase = 'cleaning' | 'returning' | 'docked' | 'paused' | 'idle' | 'error' | 'unknown';
const ROBOROCK: Record<number, VacuumPhase> = {
    1: 'idle',
    2: 'idle',
    3: 'idle',
    5: 'cleaning',
    6: 'returning',
    7: 'cleaning',
    8: 'docked',
    9: 'error',
    10: 'paused',
    11: 'cleaning',
    12: 'error',
    13: 'idle',
    14: 'idle',
    15: 'returning',
    16: 'cleaning',
    17: 'cleaning',
    18: 'cleaning',
    100: 'docked',
};
/** Its station works on it: empties its dust, washes or dries its mops ("emptying", "washing_mop", "Mopp wird getrocknet"). */
export function stationBusy(value: unknown): boolean {
    const t = str(value).toLowerCase();
    return (
        /(^|[^a-z])(emptying|washing|drying)/.test(t) ||
        /absaug|saugt ab|entleer|wäscht|waschen|trocknet|trocknung/.test(t)
    );
}

export function vacuumPhase(value: unknown): VacuumPhase {
    if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) {
        return ROBOROCK[Number(value)] ?? 'unknown';
    }
    const t = (typeof value === 'string' ? value : str(value)).toLowerCase().trim();
    if (DEAD.test(t)) {
        return 'unknown';
    }
    if (/error|fehler|stuck|trapped|blocked|lifted|alarm|ошибк/.test(t)) {
        return 'error';
    }
    if (/return|going home|back|heim|zurück|docking|возвращ/.test(t)) {
        return 'returning';
    }
    if (/paus|пауз/.test(t)) {
        return 'paused';
    }
    // the robot stands in its station meanwhile
    if (stationBusy(t)) {
        return 'docked';
    }
    if (
        /clean|saug|wisch|sweep|mop|reinig|working|zone|segment|spot|уборк|убира/.test(t) ||
        t === 'on' ||
        t === 'true'
    ) {
        return 'cleaning';
    }
    if (/charg|lädt|laden|dock|station|base|full|заряж|баз/.test(t) || t === 'off' || t === 'false') {
        return 'docked';
    }
    if (/idle|bereit|ready|standby|sleep|wait|готов/.test(t)) {
        return 'idle';
    }
    return 'unknown';
}

/** A Dreame's code in a word that `vacuumPhase` and `stationBusy` read: washing, drying, emptying are its station at work. */
type DreameWord = 'cleaning' | 'returning' | 'docked' | 'paused' | 'idle' | 'error' | 'washing' | 'drying' | 'emptying';
/** The robot's state of the adapter dreame, `status.state` (MIoT 2-1); its numbers are not those of a Roborock. */
const DREAME_STATE: Record<number, DreameWord> = {
    1: 'cleaning',
    2: 'idle',
    3: 'paused',
    4: 'paused',
    5: 'returning',
    6: 'docked',
    7: 'cleaning',
    8: 'drying',
    9: 'washing',
    10: 'returning',
    11: 'cleaning',
    12: 'cleaning',
    13: 'docked',
    14: 'idle',
    15: 'cleaning',
    16: 'idle',
    17: 'returning',
    18: 'returning',
    19: 'washing',
    20: 'washing',
    21: 'paused',
    22: 'emptying',
    23: 'cleaning',
    24: 'docked',
    25: 'cleaning',
    26: 'cleaning',
    27: 'cleaning',
    28: 'returning',
    29: 'idle',
    30: 'washing',
    31: 'returning',
    32: 'washing',
    33: 'emptying',
    34: 'emptying',
    35: 'drying',
    36: 'docked',
    37: 'cleaning',
    38: 'cleaning',
    95: 'paused',
    96: 'cleaning',
    97: 'cleaning',
    98: 'cleaning',
    99: 'paused',
    101: 'cleaning',
    102: 'paused',
    103: 'washing',
    104: 'drying',
    105: 'washing',
    106: 'paused',
    107: 'cleaning',
    108: 'paused',
    116: 'washing',
    117: 'washing',
    121: 'returning',
    122: 'cleaning',
};
/** The cleaning status of the adapter dreame, `status.status` (MIoT 4-1). */
const DREAME_STATUS: Record<number, DreameWord> = {
    0: 'idle',
    1: 'paused',
    2: 'cleaning',
    3: 'returning',
    4: 'cleaning',
    5: 'cleaning',
    6: 'docked',
    7: 'idle',
    10: 'idle',
    12: 'error',
    13: 'cleaning',
    14: 'idle',
    17: 'idle',
    18: 'cleaning',
    19: 'cleaning',
    20: 'cleaning',
    21: 'cleaning',
    22: 'cleaning',
    23: 'cleaning',
    24: 'cleaning',
    25: 'cleaning',
    26: 'cleaning',
};
const DREAME_ID = /^dreame\.\d+\.[^.]+\.status\.(state|status)$/;

/**
 * A robot vacuum's state as `vacuumPhase` and `stationBusy` read it: the numbers of the adapter dreame by its datapoint
 * (attribute `iobroker_id`) in words, every other state as it is.
 */
export function vacuumWord(st: StateLike | null | undefined): string | undefined {
    if (!st) {
        return undefined;
    }
    const id = typeof st.attributes.iobroker_id === 'string' ? st.attributes.iobroker_id : '';
    const kind = DREAME_ID.exec(id)?.[1];
    const n = Number(st.state);
    if (!kind || st.state.trim() === '' || !Number.isInteger(n)) {
        return st.state;
    }
    return (kind === 'state' ? DREAME_STATE : DREAME_STATUS)[n] ?? 'unknown';
}

/** A robot vacuum's state in the words the 3D view's robot drives by (cleaning, returning, error, docked, idle). */
export function robotState(state: string | undefined): string | undefined {
    if (state === undefined) {
        return undefined;
    }
    const p = vacuumPhase(state);
    return p === 'unknown' ? state : p === 'paused' ? 'idle' : p;
}

/** The words that name a device of a kind (for links found by name). */
const KIND_WORD: Record<DeviceKind, RegExp> = {
    pc: /(?!)/,
    printer: /(?!)/,
    vacuum: /saug|vacuum|robo|roborock|deebot|ecovacs|roomba|valetudo|dreame|xiaomi|пылесос/i,
    mower: /mäh|mower|landroid|worx|automower|husqvarna|gardena|indego|navimow|segway|газонокос/i,
    coffee: /kaffee|coffee|espresso|jura|melitta|delonghi|de'longhi|nespresso|siemens eq|кофе/i,
    wallbox:
        /wallbox|wall box|evcc|go-?e|keba|easee|wallbe|openwb|charger|ladestation|ladepunkt|loadpoint|ladesäule|зарядн/i,
    // a radiator's or air conditioner's datapoints only below its own linked datapoint (a name would fit every room)
    climate: /(?!)/,
    fridge: /kühl|fridge|refrigerat|freez|gefrier|холодил|морозил/i,
    district: /fernwärme|fernwarme|nahwärme|district|übergabe|uebergabe|wärmemeng|warmemeng|wärmezähl|теплосч|теплов/i,
};

/** What names the house side of a transfer station, never its network side (those are linked by hand). */
const HOUSE_SIDE = /haus|house|heizkreis|heizung|fußboden|fussboden|\bfbh\b|puffer|speicher|boiler|дом|отоплен/;

/** A freezer (compartment) by its name: the fridge's own temperature and humidity are the other ones. */
const FREEZER = /tiefkühl|gefrier|freez|морозил/i;

/** Whether an entity may serve a role (its domain, then its ioBroker role or name). */
function fits(role: DeviceRole, id: string, st: StateLike): boolean {
    const d = domain(id);
    const r = roleOf(st);
    // the name and the datapoint's own last part (not its path: "mihome-vacuum" is no "home")
    const n = `${nameOf(id, st)} ${str(st.attributes.iobroker_id).split('.').pop() ?? ''}`.toLowerCase();
    const unit = str(st.attributes.unit_of_measurement);
    switch (role) {
        case 'battery':
            return (
                d === 'sensor' && (/battery/.test(r) || /akku|batter|заряд/.test(n)) && !/low|niedrig|schwach/.test(n)
            );
        case 'start':
            return (
                WRITABLE.test(d) &&
                (/start|clean/.test(r) || /start|clean|saugen|reinig|mähen|mow|старт/.test(n)) &&
                !/pause|stop|home|dock|station|heim/.test(n)
            );
        case 'pause':
            return WRITABLE.test(d) && (/pause|stop/.test(r) || /pause|stop|anhalten|пауз/.test(n));
        case 'home':
            return (
                WRITABLE.test(d) &&
                (/home|dock|return/.test(r) || /home|dock|charge|return|heim|station|basis|zurück|park|баз/.test(n))
            );
        case 'power':
            // the power now, not a meter of the energy used
            return (
                d === 'sensor' &&
                (/power/.test(r) || /^k?W$/.test(unit)) &&
                !/k?Wh/.test(unit) &&
                !/consumption|energy|verbrauch|zähler/.test(`${r} ${n}`)
            );
        case 'water':
            return (
                /^(sensor|binary_sensor)$/.test(d) && /wasser|water|tank|вод/.test(n) && !/temp|härte|hardness/.test(n)
            );
        case 'beans':
            return /^(sensor|binary_sensor)$/.test(d) && /bohne|bean|зерн/.test(n);
        case 'descale':
            return /^(sensor|binary_sensor)$/.test(d) && /entkalk|descal|kalk|накип/.test(n);
        case 'charge':
            return (
                WRITABLE.test(d) &&
                /charg|laden|lade|enable|freigabe|allow|start|заряд/.test(n) &&
                !/strom|current|amp|mode|modus|stop/.test(n)
            );
        case 'current':
            return (
                (d === 'number' || (d === 'sensor' && st.attributes.iobroker_write === true)) &&
                (unit === 'A' || /strom|current|ampere|\bamp|ток/.test(n))
            );
        case 'mode':
            return (
                (/^(select|input_select)$/.test(d) || st.attributes.iobroker_write === true) &&
                /mode|modus|режим/.test(n) &&
                !/[^a-z]?power|temp/.test(n)
            );
        case 'soc':
            return (
                d === 'sensor' &&
                (unit === '%' || /soc/.test(n)) &&
                /soc|ladestand|state.?of.?charge|akku|batter|заряд/.test(n) &&
                !/target|ziel|limit|min/.test(n)
            );
        case 'target':
            return /^(sensor|number)$/.test(d) && /target|ziel|limit/.test(n) && (unit === '%' || /soc/.test(n));
        case 'range':
            return d === 'sensor' && (unit === 'km' || unit === 'mi' || /reichweite|range|запас/.test(n));
        case 'energy':
            return d === 'sensor' && /^k?Wh$/.test(unit) && /session|sitzung|geladen|charged|ladevorgang|сесси/.test(n);
        case 'setpoint':
            return (
                (d === 'number' || st.attributes.iobroker_write === true) &&
                (/^°[CF]$/.test(unit) || /level\.temperature/.test(r))
            );
        case 'actual':
            return (
                d === 'sensor' &&
                st.attributes.iobroker_write !== true &&
                (/^°[CF]$/.test(unit) || /value\.temperature/.test(r)) &&
                !/soll|target|setpoint|set_point|ziel/.test(n)
            );
        case 'humidity':
            return d === 'sensor' && (/humidity/.test(r) || (unit === '%' && /humid|feucht|влажн/.test(n)));
        case 'freezer':
            return (
                d === 'sensor' &&
                st.attributes.iobroker_write !== true &&
                (/^°[CF]$/.test(unit) || /value\.temperature/.test(r)) &&
                FREEZER.test(`${nameOf(id, st)} ${str(st.attributes.iobroker_id)}`)
            );
        case 'valve':
            return d === 'sensor' && unit === '%' && /valve|ventil|stellgr|клапан/.test(n);
        case 'boost':
            return WRITABLE.test(d) && /boost|turbo|party/.test(n);
        case 'window':
            return /^(sensor|binary_sensor)$/.test(d) && /window|fenster|окн/.test(n);
        case 'onoff':
            return WRITABLE.test(d) && (/switch\.power/.test(r) || /power|ein\/aus|an\/aus|on\/off|питан/.test(n));
        case 'cups':
            return d === 'sensor' && /tasse|cup|bezug|bezüge|getränke|counter|zähler|drinks|чаш|напит/.test(n);
        // a transfer station: only the network side is looked for by name — which sensor belongs to the house side
        // cannot be told apart from it, so those are linked by hand
        case 'heat_flow':
            return (
                d === 'sensor' &&
                (/^°[CF]$/.test(unit) || /value\.temperature/.test(r)) &&
                /vorlauf|\bvl\b|supply|подач/.test(n) &&
                !/rücklauf|ruecklauf|return|обрат/.test(n) &&
                !HOUSE_SIDE.test(n)
            );
        case 'heat_return':
            return (
                d === 'sensor' &&
                (/^°[CF]$/.test(unit) || /value\.temperature/.test(r)) &&
                /rücklauf|ruecklauf|\brl\b|return|обрат/.test(n) &&
                !HOUSE_SIDE.test(n)
            );
        case 'heat_rate':
            return (
                d === 'sensor' &&
                (/^(m³\/h|m3\/h|m3ph|l\/h|l\/min|lpm|l\/s)$/i.test(unit) ||
                    /durchfluss|volumenstrom|flow.?rate|расход/.test(n))
            );
        case 'heat_power':
            return (
                d === 'sensor' &&
                /^(W|kW|MW)$/i.test(unit) &&
                /wärme|waerme|heat|therm|fernwärme|fernwarme|тепл/.test(`${r} ${n}`)
            );
        case 'heat_energy':
            return (
                d === 'sensor' &&
                /^(Wh|kWh|MWh|GJ)$/i.test(unit) &&
                /wärme|waerme|heat|therm|zähler|zaehler|meter|stand|тепл/.test(`${r} ${n}`)
            );
        case 'house_flow':
        case 'house_return':
        case 'heat_store':
            return false;
        default:
            // a drink: a button or switch named after one
            return (
                WRITABLE.test(d) &&
                /espresso|cappuccino|latte|lungo|ristretto|americano|macchiato|flat.?white|kaffee|coffee|кофе|капучино|эспрессо/.test(
                    n,
                ) &&
                !/power|strom|\bein\b|\baus\b|\bon\b|\boff\b|standby/.test(n)
            );
    }
}

/** The datapoint that tells a device's state (linked by hand, else one of its kind found by name). */
export function mainEntity(hass: HassLike, f: DeviceItem): string | null {
    const kind = deviceKind(f.type);
    if (kind === 'pc') {
        return f.device_links?.pc_online === 'none'
            ? null
            : f.device_links?.pc_online || (f.entity === 'none' ? null : f.entity) || null;
    }
    if (kind === 'printer') {
        return f.device_links?.print_status === 'none'
            ? null
            : f.device_links?.print_status || (f.entity === 'none' ? null : f.entity) || null;
    }
    // a wallbox's state is its status sensor (the plan's own field), else its linked entity
    if (kind === 'wallbox' && f.status && f.status !== 'none') {
        return f.status;
    }
    if (f.entity === 'none') {
        return null;
    }
    if (f.entity) {
        return f.entity;
    }
    if (!kind) {
        return null;
    }
    const ids = Object.keys(hass.states).sort();
    const named = (id: string): boolean => KIND_WORD[kind].test(nameOf(id, hass.states[id]));
    if (kind === 'coffee') {
        const switches = ids.filter(
            id => /^(switch|input_boolean)$/.test(domain(id)) && named(id) && !fits('drink1', id, hass.states[id]!),
        );
        return switches.find(id => /power/.test(roleOf(hass.states[id]))) ?? switches[0] ?? null;
    }
    if (kind === 'wallbox') {
        return (
            ids.find(
                id =>
                    /^(sensor|binary_sensor)$/.test(domain(id)) &&
                    named(id) &&
                    /status|state|zustand|connected|gesteckt|plug|kabel|cable|состоян/i.test(
                        `${nameOf(id, hass.states[id])} ${roleOf(hass.states[id])}`,
                    ),
            ) ?? null
        );
    }
    // a radiator, air conditioner or transfer station only by its own link (an entity found by name would belong to
    // any room, and a station's values are its linked datapoints)
    if (kind === 'climate' || kind === 'fridge' || kind === 'district') {
        return null;
    }
    const own = kind === 'vacuum' ? 'vacuum' : 'lawn_mower';
    return (
        ids.find(id => domain(id) === own) ??
        ids.find(
            id =>
                /^(sensor|select)$/.test(domain(id)) &&
                named(id) &&
                /state|status|zustand|состоян/i.test(`${nameOf(id, hass.states[id])} ${roleOf(hass.states[id])}`),
        ) ??
        null
    );
}

/** The ioBroker device of an entity: its datapoint's id without the last part, `levels` deep (adapter.instance.device…). */
function baseOf(st: StateLike | undefined, levels: number): string | null {
    const id = st?.attributes.iobroker_id;
    if (typeof id !== 'string') {
        return null;
    }
    const parts = id.split('.');
    return parts.length > levels ? `${parts.slice(0, levels).join('.')}.` : null;
}

/** A role's datapoint found by itself: below the main datapoint's device first, then any with the device's word in its name. */
export function autoRole(hass: HassLike, f: DeviceItem, role: DeviceRole): string | null {
    const kind = deviceKind(f.type);
    if (!kind) {
        return null;
    }
    const main = mainEntity(hass, f);
    // a transfer station has no main datapoint: the first one linked by hand stands in for it, so that its device
    // and its room are where the other parts are looked for (#6)
    const anchor =
        main ??
        (kind === 'district'
            ? (Object.values(f.device_links ?? {}).find(
                  v => typeof v === 'string' && v !== 'none' && !!hass.states[v],
              ) ?? null)
            : null);
    const mainSt = anchor ? hass.states[anchor] : undefined;
    if (kind === 'pc') {
        const root = pcRoot(mainSt?.attributes.iobroker_id);
        const suffix = PC_POINTS[role as keyof typeof PC_POINTS];
        return root && suffix
            ? (Object.keys(hass.states).find(id => hass.states[id]?.attributes.iobroker_id === `${root}.${suffix}`) ??
                  null)
            : null;
    }
    if (kind === 'printer') {
        const root = printerRoot(mainSt?.attributes.iobroker_id);
        const suffix = PRINTER_POINTS[role as PrinterRole];
        if (!root || !suffix) {
            return null;
        }
        return (
            Object.keys(hass.states).find(id => hass.states[id]?.attributes.iobroker_id === `${root}.${suffix}`) ?? null
        );
    }
    const ids = Object.keys(hass.states)
        .sort()
        .filter(id => id !== anchor && fits(role, id, hass.states[id]!))
        .filter(
            id =>
                kind !== 'fridge' ||
                role === 'freezer' ||
                role === 'power' ||
                !FREEZER.test(`${nameOf(id, hass.states[id])} ${str(hass.states[id]!.attributes.iobroker_id)}`),
        );
    const drinkIndex = role === 'drink1' ? 0 : role === 'drink2' ? 1 : role === 'drink3' ? 2 : -1;
    const pick = (list: string[]): string | null => (drinkIndex >= 0 ? (list[drinkIndex] ?? null) : (list[0] ?? null));
    // beyond the main datapoint's own device the search reaches other devices (hmip.0.devices is every HmIP device,
    // #6): there only what stands in the main datapoint's room counts, or the one candidate there is
    const area = anchor ? (hass.entities?.[anchor]?.area_id ?? null) : null;
    const near = (list: string[]): string[] => {
        const same = area ? list.filter(id => hass.entities?.[id]?.area_id === area) : [];
        return same.length ? same : list.length === 1 ? list : [];
    };
    let own = true;
    for (const levels of [4, 3, 2]) {
        const base = baseOf(mainSt, levels);
        if (!base) {
            continue;
        }
        const below = ids.filter(id => str(hass.states[id]!.attributes.iobroker_id).startsWith(base));
        const found = own ? below : near(below);
        own = false;
        if (found.length) {
            return pick(found);
        }
    }
    // a Home Assistant style vacuum knows its battery itself
    if (role === 'battery' && typeof mainSt?.attributes.battery_level === 'number') {
        return null;
    }
    return pick(near(ids.filter(id => KIND_WORD[kind].test(nameOf(id, hass.states[id])))));
}

/** The datapoint of a role: chosen by hand ("none" switches it off), else found by itself. */
export function deviceLink(hass: HassLike, f: DeviceItem, role: DeviceRole): string | null {
    const v = f.device_links?.[role];
    if (v === 'none') {
        return null;
    }
    // a wallbox's power sensor as the plan already knows it
    if (!v && role === 'power' && deviceKind(f.type) === 'wallbox' && f.power && f.power !== 'none') {
        return f.power;
    }
    return v || autoRole(hass, f, role);
}

function since(lang: string, st: StateLike | undefined): string | undefined {
    const t = Date.parse(st?.last_changed ?? '');
    if (!Number.isFinite(t) || t <= 0) {
        return undefined;
    }
    const d = new Date(t);
    const sameDay = new Date().toDateString() === d.toDateString();
    const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
    return text(lang, 'since', {
        time: sameDay ? time : `${d.toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${time}`,
    });
}

function batteryOf(hass: HassLike, f: DeviceItem, main: string | null): number | null {
    const id = deviceLink(hass, f, 'battery');
    const v = id ? num(hass.states[id]) : null;
    if (v !== null) {
        return Math.max(0, Math.min(100, v));
    }
    const own = main ? hass.states[main]?.attributes.battery_level : undefined;
    return typeof own === 'number' ? own : null;
}

const batteryColor = (v: number): string => (v < 15 ? '#ff5d5d' : v < 35 ? '#ffb347' : '#4cd97b');

const PHASE_COLOR: Record<string, string> = {
    cleaning: '#37e0ff',
    mowing: '#4cd97b',
    returning: '#ffb347',
    docked: '#9fb3c8',
    paused: '#ffd166',
    idle: '#9fb3c8',
    error: '#ff5d5d',
    unknown: '#9fb3c8',
    off: '#9fb3c8',
    heating: '#ff8a3d',
    ready: '#4cd97b',
};
const PHASE_ICON: Record<string, string> = {
    cleaning: '▶',
    mowing: '▶',
    returning: '↩',
    docked: '⌂',
    paused: '⏸',
    idle: '•',
    error: '⚠',
    unknown: '?',
    off: '○',
    heating: '♨',
    ready: '✓',
};

/** A name as it is compared with a room's: lower case, umlauts written out, letters and digits only. */
const norm = (v: string): string =>
    v
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9а-яё]/g, '');

/** A datapoint that cleans one room or segment (mihome-vacuum's roomClean, ecovacs-deebot's cleanSpotArea …). */
const ROOM_WORD = /room|raum|zimmer|segment|spot.?area|zone|комнат/i;

/** The datapoint that cleans a room by itself: a button below the robot's device that names the room. */
export function autoRoomCleaner(hass: HassLike, f: DeviceItem, room: RoomLike): string | null {
    const main = mainEntity(hass, f);
    const mainSt = main ? hass.states[main] : undefined;
    const name = norm(room.name ?? '');
    if (name.length < 3) {
        return null;
    }
    for (const levels of [3, 2]) {
        const base = baseOf(mainSt, levels);
        if (!base) {
            continue;
        }
        const hit = Object.keys(hass.states)
            .sort()
            .find(id => {
                const st = hass.states[id]!;
                const path = str(st.attributes.iobroker_id);
                const words = `${nameOf(id, st)} ${path}`;
                return (
                    WRITABLE.test(domain(id)) &&
                    path.startsWith(base) &&
                    ROOM_WORD.test(words) &&
                    norm(words).includes(name)
                );
            });
        if (hit) {
            return hit;
        }
    }
    return null;
}

/** The rooms a robot vacuum can clean one by one: the rooms of its floor with a datapoint each (chosen, else found). */
export function roomCleaners(
    hass: HassLike,
    f: DeviceItem,
    rooms: readonly RoomLike[],
): { room: RoomLike; id: string }[] {
    const out: { room: RoomLike; id: string }[] = [];
    for (const room of rooms) {
        const chosen = f.device_rooms?.[room.id];
        if (chosen === 'none') {
            continue;
        }
        const id = chosen || autoRoomCleaner(hass, f, room);
        if (id) {
            out.push({ room, id });
        }
    }
    return out;
}

/** The room a robot vacuum reports cleaning (its room sensor: a room's name or id), null without one. */
function currentRoomOf(
    hass: HassLike,
    f: DeviceItem & { room_sensor?: string | null },
    rooms: readonly RoomLike[],
): string | null {
    const id = f.room_sensor && f.room_sensor !== 'none' ? f.room_sensor : null;
    const v = id ? norm(str(hass.states[id]?.state)) : '';
    return v ? (rooms.find(r => norm(r.name ?? '') === v || norm(r.id) === v)?.id ?? null) : null;
}

const floorOf = (host: DeviceHost, floorId: string): FloorLike | undefined =>
    host.building()?.floors.find(fl => fl.id === floorId);

/** Switches a datapoint: a button is pressed, a switch turned on; a device's own entity gets its own service. */
function press(host: DeviceHost, id: string, service = 'turn_on'): void {
    const d = domain(id);
    const s = d === 'button' || d === 'input_button' ? 'press' : service;
    void Promise.resolve(host.callService?.(d, s, { entity_id: id })).catch((e: unknown) =>
        console.warn(`home3d: ${d}.${s}`, e),
    );
}

/** A coffee machine's sensor that is either a level (%) or a flag (empty / due): its state in words and whether it wants a look. */
function levelOrFlag(
    lang: string,
    st: StateLike | undefined,
    id: string,
    bad: 'empty' | 'due',
): { value: string; at: number | null; bad: boolean } | null {
    if (!st || DEAD.test(st.state)) {
        return null;
    }
    const n = num(st);
    const name = nameOf(id, st).toLowerCase();
    if (n !== null && !/^(0|1)$/.test(st.state)) {
        const unit = str(st.attributes.unit_of_measurement);
        if (unit === '%') {
            return { value: `${Math.round(n)} %`, at: Math.max(0, Math.min(100, n)), bad: n < 15 };
        }
        return { value: `${Math.round(n)}${unit ? ` ${unit}` : ''}`, at: null, bad: bad === 'due' ? n <= 0 : false };
    }
    const on = ON.test(st.state);
    // "Wassertank leer" on = empty; "Wassertank" on = in place / ok; "Entkalken" on = due
    const flagged = bad === 'due' || /leer|empty|low|fehlt|missing|refill|nachfüll|пуст/.test(name) ? on : !on;
    return { value: text(lang, flagged ? bad : 'ok'), at: null, bad: flagged };
}

/** The glass card of one device. */
export function deviceCard(host: DeviceHost, floorId: string, f: DeviceItem): Record<string, unknown> | null {
    const kind = deviceKind(f.type);
    if (!kind || f.device_card === false) {
        return null;
    }
    const hass = host.hass();
    const lang = host.language();
    const main = mainEntity(hass, f);
    const mainSt = main ? hass.states[main] : undefined;
    const links = Object.fromEntries(DEVICE_ROLES[kind].map(r => [r, deviceLink(hass, f, r)])) as Partial<
        Record<DeviceRole, string | null>
    >;
    if (!mainSt && !Object.values(links).some(Boolean)) {
        return null;
    }
    if (kind === 'pc') {
        return pcCard(host, floorId, f, mainSt, links);
    }
    if (kind === 'printer') {
        return printerCard(host, floorId, f, mainSt, links);
    }
    const base = {
        id: `devices:${f.id}`,
        anchor: { floorId, furnitureId: f.id },
        icon:
            kind === 'vacuum'
                ? '🧹'
                : kind === 'mower'
                  ? '🌱'
                  : kind === 'wallbox'
                    ? '🔌'
                    : kind === 'climate'
                      ? f.type === 'ac_unit'
                          ? '❄️'
                          : '🌡️'
                      : kind === 'fridge'
                        ? '🧊'
                        : kind === 'district'
                          ? '♨️'
                          : '☕',
        title: f.name || text(lang, kind),
    };
    if (kind === 'wallbox') {
        return wallboxCard(host, f, base, main, links);
    }
    if (kind === 'climate') {
        return mainSt ? climateCard(host, f, base, main!, links) : null;
    }
    if (kind === 'fridge') {
        return fridgeCard(host, f, base, links);
    }
    if (kind === 'district') {
        return districtCard(host, f, base, links);
    }
    if (kind === 'coffee') {
        const watts = links.power ? num(hass.states[links.power]) : null;
        const switched = mainSt && !DEAD.test(mainSt.state) ? ON.test(mainSt.state) : null;
        const on = switched ?? (watts !== null ? watts > 5 : null);
        const phase = on === null ? 'unknown' : !on ? 'off' : watts !== null && watts >= 300 ? 'heating' : 'ready';
        const rows: Record<string, unknown>[] = [];
        const hints: string[] = [];
        for (const [role, bad, warn] of [
            ['water', 'empty', 'water_empty'],
            ['beans', 'empty', 'beans_empty'],
            ['descale', 'due', 'descale_due'],
        ] as const) {
            const id = links[role];
            const v = id ? levelOrFlag(lang, hass.states[id], id, bad) : null;
            if (!v) {
                continue;
            }
            rows.push({
                label: text(lang, role),
                value: v.value,
                ...(v.bad ? { color: '#ffb347' } : {}),
                ...(v.at !== null ? { at: v.at, fill: true } : {}),
            });
            if (v.bad) {
                hints.push(text(lang, warn));
            }
        }
        const cups = links.cups ? num(hass.states[links.cups]) : null;
        const drinks = (['drink1', 'drink2', 'drink3'] as const).map(r => links[r]).filter((id): id is string => !!id);
        return {
            ...base,
            live: text(lang, phase),
            liveColor: PHASE_COLOR[phase],
            status: {
                icon: PHASE_ICON[phase],
                text: text(lang, phase),
                since: since(lang, mainSt),
                color: PHASE_COLOR[phase],
            },
            ...(cups !== null ? { main: { text: cups.toLocaleString(lang), sub: text(lang, 'cups') } } : {}),
            ...(watts !== null && watts >= 1
                ? { cells: [{ label: text(lang, 'power').replace(/\s*\(.*\)/, ''), value: `${Math.round(watts)} W` }] }
                : {}),
            rows,
            ...(hints.length ? { hint: { text: hints.join(' · '), color: '#ffb347' } } : {}),
            ...(drinks.length && on !== false
                ? {
                      chips: [
                          {
                              title: text(lang, 'drinks'),
                              items: drinks.map(id => ({
                                  label:
                                      nameOf(id, hass.states[id])
                                          .replace(KIND_WORD.coffee, '')
                                          .replace(/^[\s:·-]+|[\s:·-]+$/g, '') || nameOf(id, hass.states[id]),
                                  onTap: () => press(host, id),
                              })),
                          },
                      ],
                  }
                : {}),
            buttons: main
                ? [
                      {
                          label: '⏻',
                          title: text(lang, on ? 'off_btn' : 'on'),
                          on: !!on,
                          onTap: () => press(host, main, 'toggle'),
                      },
                  ]
                : [],
        };
    }
    const phase: string = kind === 'vacuum' ? vacuumPhase(vacuumWord(mainSt)) : mowerPhase(mainSt?.state);
    const word = phase === 'cleaning' && kind === 'mower' ? 'mowing' : phase;
    const battery = batteryOf(hass, f, main);
    const own = main ? domain(main) : '';
    const services: Record<string, string> =
        own === 'vacuum'
            ? { start: 'start', pause: 'pause', home: 'return_to_base' }
            : own === 'lawn_mower'
              ? { start: 'start_mowing', pause: 'pause', home: 'dock' }
              : {};
    // the card's round buttons hold a symbol; the word is their tooltip
    const button = (role: 'start' | 'pause' | 'home', label: string, on: boolean): Record<string, unknown> | null => {
        const id = links[role];
        const title = text(lang, role);
        if (id) {
            return { label, title, on, onTap: () => press(host, id) };
        }
        return main && services[role] ? { label, title, on, onTap: () => press(host, main, services[role]) } : null;
    };
    const working = phase === 'cleaning' || phase === 'mowing';
    const buttons = [
        button('start', '▶', working),
        button('pause', '⏸', phase === 'paused'),
        button('home', '⌂', phase === 'returning' || phase === 'docked'),
    ].filter(Boolean);
    // a robot vacuum: a chip per room it cleans by itself
    const cleaners = kind === 'vacuum' ? roomCleaners(hass, f, floorOf(host, floorId)?.rooms ?? []) : [];
    // the room it cleans now, when its own room sensor names one (else none is lit)
    const currentRoom = currentRoomOf(hass, f, floorOf(host, floorId)?.rooms ?? []);
    const error = phase === 'error' && mainSt && !/^\d+$/.test(mainSt.state) ? mainSt.state : null;
    return {
        ...base,
        live: text(lang, word),
        liveColor: PHASE_COLOR[word],
        status: {
            icon: PHASE_ICON[word],
            text: text(lang, word),
            since: since(lang, mainSt),
            color: PHASE_COLOR[word],
        },
        rows:
            battery !== null
                ? [
                      {
                          label: text(lang, 'battery'),
                          value: `${Math.round(battery)} %`,
                          at: battery,
                          fill: true,
                          color: batteryColor(battery),
                      },
                  ]
                : [],
        ...(error ? { hint: { text: error, color: '#ff5d5d' } } : {}),
        ...(cleaners.length
            ? {
                  chips: [
                      {
                          title: text(lang, 'clean_room'),
                          items: cleaners.map(c => ({
                              label: c.room.name ?? c.room.id,
                              title: `${text(lang, 'clean_room')}: ${c.room.name ?? c.room.id}`,
                              on: working && currentRoom === c.room.id,
                              onTap: () => press(host, c.id),
                          })),
                      },
                  ],
              }
            : {}),
        buttons,
    };
}

/** How a compartment's temperature is: fine, too warm, far too warm (or too cold for a fridge). */
export function coolLevel(kind: 'fridge' | 'freezer', t: number): 'ok' | 'cold' | 'warm' | 'hot' {
    if (kind === 'freezer') {
        return t > -12 ? 'hot' : t > -16 ? 'warm' : 'ok';
    }
    return t > 9 ? 'hot' : t > 7 ? 'warm' : t < 0.5 ? 'cold' : 'ok';
}
const COOL_COLOR = { ok: '#4cd97b', cold: '#37b6ff', warm: '#ffb347', hot: '#ff5d5d' };

/** A fridge's card: its compartments' temperatures (fridge and freezer), the humidity, a door open, its power. */
function fridgeCard(
    host: DeviceHost,
    f: DeviceItem & { door_left?: string | null; door_right?: string | null },
    base: Record<string, unknown>,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> | null {
    const hass = host.hass();
    const lang = host.language();
    const fridgeSt = links.actual ? hass.states[links.actual] : undefined;
    const freezerSt = links.freezer ? hass.states[links.freezer] : undefined;
    const fridgeT = num(fridgeSt);
    const freezerT = num(freezerSt);
    if (fridgeT === null && freezerT === null) {
        return null;
    }
    const levels = [
        ...(fridgeT !== null ? [coolLevel('fridge', fridgeT)] : []),
        ...(freezerT !== null ? [coolLevel('freezer', freezerT)] : []),
    ];
    const worst = (['hot', 'warm', 'cold', 'ok'] as const).find(l => levels.includes(l))!;
    const doors = [f.door_left, f.door_right].filter((d): d is string => !!d && d !== 'none');
    const open = doors.some(d => ON.test(str(hass.states[d]?.state)) || /open|offen/i.test(str(hass.states[d]?.state)));
    const word = open ? 'door_open' : worst === 'ok' ? 'cool_ok' : `cool_${worst}`;
    const color = open ? COOL_COLOR.warm : COOL_COLOR[worst];
    const deg = (t: number): string =>
        `${t.toLocaleString(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} °C`;
    const rows: Record<string, unknown>[] = [];
    // a bar per compartment: where the temperature lies between its good and its bad end
    if (fridgeT !== null) {
        rows.push({
            label: text(lang, 'fridge_part'),
            value: deg(fridgeT),
            at: Math.max(0, Math.min(100, (fridgeT / 12) * 100)),
            fill: true,
            color: COOL_COLOR[coolLevel('fridge', fridgeT)],
        });
    }
    if (freezerT !== null) {
        rows.push({
            label: text(lang, 'freezer'),
            value: deg(freezerT),
            at: Math.max(0, Math.min(100, ((freezerT + 24) / 16) * 100)),
            fill: true,
            color: COOL_COLOR[coolLevel('freezer', freezerT)],
        });
    }
    const humidity = links.humidity ? num(hass.states[links.humidity]) : null;
    if (humidity !== null) {
        rows.push({ label: text(lang, 'humidity'), value: `${Math.round(humidity)} %`, minor: true });
    }
    const watts = links.power ? num(hass.states[links.power]) : null;
    const main = fridgeT !== null ? fridgeT : freezerT!;
    return {
        ...base,
        title: f.name || text(lang, 'fridge'),
        live: [fridgeT, freezerT]
            .filter((t): t is number => t !== null)
            .map(t => deg(t))
            .join(' · '),
        liveColor: color,
        status: {
            icon: open ? '🚪' : worst === 'ok' ? '✓' : worst === 'cold' ? '❄' : '⚠',
            text: text(lang, word),
            since: since(lang, fridgeSt ?? freezerSt),
            color,
        },
        main: {
            text: deg(main),
            sub: text(lang, fridgeT !== null ? 'fridge_part' : 'freezer'),
            ...(fridgeT !== null && freezerT !== null
                ? {
                      side: {
                          text: deg(freezerT),
                          sub: text(lang, 'freezer'),
                          color: COOL_COLOR[coolLevel('freezer', freezerT)],
                      },
                  }
                : {}),
        },
        rows,
        ...(watts !== null
            ? { cells: [{ label: text(lang, 'watts'), value: `${Math.round(watts).toLocaleString(lang)} W` }] }
            : {}),
        ...(worst === 'hot' || worst === 'warm' ? { hint: { text: text(lang, `cool_${worst}_hint`), color } } : {}),
    };
}

/**
 * A district heating transfer station: what the network delivers right now (flow and return temperature side by
 * side, their spread and the flow rate) and the meter reading, below it the house side it hands over to as far as
 * those sensors are linked. Without a single value it shows no card.
 */
function districtCard(
    host: DeviceHost,
    f: DeviceItem,
    base: Record<string, unknown>,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> | null {
    const hass = host.hass();
    const lang = host.language();
    const at = (role: DeviceRole): StateLike | undefined => {
        const id = links[role];
        return id ? hass.states[id] : undefined;
    };
    const flowSt = at('heat_flow');
    const returnSt = at('heat_return');
    const powerSt = at('heat_power');
    const flow = heatTemp(flowSt);
    const back = heatTemp(returnSt);
    const kw = heatPower(powerSt);
    const rate = heatRate(at('heat_rate'));
    const meter = heatEnergy(at('heat_energy'));
    const houseFlow = heatTemp(at('house_flow'));
    const houseReturn = heatTemp(at('house_return'));
    const store = heatTemp(at('heat_store'));
    const spread = heatSpread(flow, back);
    if ([flow, back, kw, rate, meter, houseFlow, houseReturn, store].every(v => v === null)) {
        return null;
    }
    const n = (v: number, digits: number): string =>
        v.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    const deg = (t: number): string => `${n(t, 1)} °C`;
    const taking = kw === null ? (rate === null ? null : rate > 0.001) : kw >= DISTRICT_ON_KW;
    const color = taking === null ? '#9fb3c8' : taking ? '#ff8a3d' : '#9fb3c8';
    const rows: Record<string, unknown>[] = [];
    // the network's two ends under each other, their spread right below them
    if (flow !== null) {
        rows.push({ label: text(lang, 'heat_flow'), value: deg(flow) });
    }
    if (back !== null) {
        rows.push({ label: text(lang, 'heat_return'), value: deg(back) });
    }
    if (spread !== null) {
        rows.push({ label: text(lang, 'district_spread'), value: `${n(spread, 1)} K`, minor: true });
    }
    if (rate !== null) {
        rows.push({ label: text(lang, 'heat_rate'), value: `${n(rate, 3)} m³/h` });
    }
    for (const [role, v] of [
        ['house_flow', houseFlow],
        ['house_return', houseReturn],
        ['heat_store', store],
    ] as [DeviceRole, number | null][]) {
        if (v !== null) {
            rows.push({ label: text(lang, role), value: deg(v), minor: true });
        }
    }
    return {
        ...base,
        title: f.name || text(lang, 'district'),
        ...(kw !== null ? { live: `${n(kw, 1)} kW`, liveColor: color } : {}),
        status: {
            icon: taking ? '♨' : '○',
            text: text(lang, taking === null ? 'district_unknown' : taking ? 'district_on' : 'district_off'),
            since: since(lang, powerSt ?? flowSt ?? returnSt),
            color,
        },
        ...(rows.length ? { rows } : {}),
        ...(meter !== null
            ? {
                  cells: [
                      {
                          label: text(lang, 'heat_energy'),
                          value:
                              meter >= 1000
                                  ? `${n(meter / 1000, 3)} MWh`
                                  : `${n(meter, meter >= 100 ? 0 : meter >= 10 ? 1 : 3)} kWh`,
                      },
                  ],
              }
            : {}),
    };
}

/** What a wallbox's status says (go-e's car state 1–5, words of evcc, OCPP and others, a plugged-in flag). */
export type WallboxPhase = 'charging' | 'plugged' | 'full' | 'free' | 'error' | 'unknown';
const GO_E: Record<number, WallboxPhase> = { 0: 'free', 1: 'free', 2: 'charging', 3: 'plugged', 4: 'full', 5: 'error' };
const OFF = /^(off|false|0|aus)$/i;
/** A datapoint named after the cable or the plug ("Kabel eingesteckt", "plugged", "connected"). */
const PLUG_NAME = /plug|cable|kabel|steck|connect|verbunden|angeschlossen|подключ|кабел/i;
/** A datapoint named after charging. */
const CHARGE_NAME = /charg|lädt|laden|заряж/i;
export function wallboxPhase(st: StateLike | undefined, id: string | null, watts: number | null): WallboxPhase {
    const raw = st && !DEAD.test(st.state) ? st.state.trim() : '';
    const t = raw.toLowerCase();
    if (/error|fehler|fault|störung|faulted|ошибк/.test(t)) {
        return 'error';
    }
    if (watts !== null && watts > 50) {
        return 'charging';
    }
    const name = id ? nameOf(id, st) : '';
    const d = id ? domain(id) : '';
    // a flag "charging" or "plugged in": a binary sensor; a switch, 0/1 or true/false only when named after the cable
    // (a switch "Laden erlauben" says nothing of a car)
    if (
        d === 'binary_sensor' ||
        (PLUG_NAME.test(name) && (/^(switch|input_boolean)$/.test(d) || /^(0|1|true|false)$/.test(t)))
    ) {
        if (ON.test(t)) {
            return CHARGE_NAME.test(name) && !PLUG_NAME.test(name) ? 'charging' : 'plugged';
        }
        return OFF.test(t) ? 'free' : 'unknown';
    }
    if (/^\d+$/.test(t)) {
        return GO_E[Number(t)] ?? 'unknown';
    }
    if (!t) {
        return 'unknown';
    }
    if (
        /disconnect|not.?connected|nicht.?verbunden|nicht.?(ein|an)?gesteckt|(aus|ab)gesteckt|getrennt|available|frei|kein|no.?car|unplugged|not.?plugged|^a$|отключ/.test(
            t,
        )
    ) {
        return 'free';
    }
    if (/complete|beendet|finish|voll|full|done|заверш/.test(t)) {
        return 'full';
    }
    if (/^c\d?$|charg|lädt|laden|заряж/.test(t) && !/not|nicht|kein/.test(t)) {
        return 'charging';
    }
    if (/^b\d?$|connect|plug|ready|gesteckt|verbunden|wait|paused|suspend|bereit|подключ/.test(t)) {
        return 'plugged';
    }
    return 'unknown';
}

/** What one of a car's datapoints says of its cable (`charging`: its charging datapoint, else its cable's). */
function carPoint(st: StateLike | undefined, id: string | null, charging: boolean): WallboxPhase {
    if (!st || !id || DEAD.test(st.state)) {
        return 'unknown';
    }
    const t = st.state.trim().toLowerCase();
    const unit = str(st.attributes.unit_of_measurement);
    if (/^k?W$/.test(unit)) {
        // a charging power: charging, or nothing said of the cable
        const n = Number(t);
        return charging && Number.isFinite(n) && n * (unit === 'kW' ? 1000 : 1) > 50 ? 'charging' : 'unknown';
    }
    if (ON.test(t)) {
        return charging ? 'charging' : 'plugged';
    }
    if (OFF.test(t)) {
        // not charging says nothing of the cable
        return charging ? 'unknown' : 'free';
    }
    if (/^\d+$/.test(t)) {
        return 'unknown';
    }
    // a text such as Tesla's charging state ("Charging", "Complete", "Disconnected") or "eingesteckt"
    return wallboxPhase(st, id, null);
}

/**
 * What a car says of its cable and charging, by its datapoints "Kabel eingesteckt" and "Laden" (its card's links,
 * chosen or found on its device): charging, plugged in, full, not plugged in or unknown.
 */
export function carPlugPhase(
    plug: StateLike | undefined,
    plugId: string | null,
    charge: StateLike | undefined,
    chargeId: string | null,
): WallboxPhase {
    const charging = carPoint(charge, chargeId, true);
    const cable = carPoint(plug, plugId, false);
    if (charging === 'charging' || charging === 'error') {
        return charging;
    }
    if (cable === 'unknown') {
        return charging;
    }
    return cable === 'plugged' && charging === 'full' ? 'full' : cable;
}

/**
 * What the cable between a car and its wallbox shows: the wallbox's word when it says something, the car's while the
 * wallbox says nothing that is understood (no status, or one in other words); charging or full from the car while the
 * wallbox only says plugged in.
 */
export function chargePhase(box: WallboxPhase, car: WallboxPhase): WallboxPhase {
    if (box === 'unknown') {
        return car;
    }
    return box === 'plugged' && (car === 'charging' || car === 'full') ? car : box;
}

/** The time a car is full at: what is missing of its battery at today's charging power. */
export function fullAt(
    soc: number | null,
    target: number | null,
    capacity: number | null,
    watts: number | null,
    now = Date.now(),
): Date | null {
    const goal = target ?? 100;
    if (soc === null || !capacity || !watts || watts < 500 || soc >= goal) {
        return null;
    }
    const hours = (((goal - soc) / 100) * capacity) / (watts / 1000);
    return hours > 0 && hours < 72 ? new Date(now + hours * 3600000) : null;
}

const EVCC_MODES = ['off', 'now', 'minpv', 'pv'];

function setValue(host: DeviceHost, id: string, value: number | string): void {
    const d = domain(id);
    void Promise.resolve(host.callService?.(d, 'set_value', { entity_id: id, value })).catch((e: unknown) =>
        console.warn(`home3d: ${d}.set_value`, e),
    );
}

function wallboxCard(
    host: DeviceHost,
    f: DeviceItem,
    base: Record<string, unknown>,
    main: string | null,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> {
    const hass = host.hass();
    const lang = host.language();
    const mainSt = main ? hass.states[main] : undefined;
    const val = (role: DeviceRole): number | null => {
        const id = links[role];
        return id ? num(hass.states[id]) : null;
    };
    const fmt = (n: number, digits = 0): string =>
        n.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    const watts = val('power');
    const phase = wallboxPhase(mainSt, main, watts);
    const color = {
        charging: '#4cd97b',
        plugged: '#ffd166',
        full: '#4cd97b',
        free: '#9fb3c8',
        error: '#ff5d5d',
        unknown: '#9fb3c8',
    }[phase];
    const icon = { charging: '⚡', plugged: '🔌', full: '✓', free: '○', error: '⚠', unknown: '?' }[phase];
    const soc = val('soc');
    const target = val('target');
    const amps = val('current');
    const power =
        watts !== null && watts >= 50 ? (watts >= 1000 ? `${fmt(watts / 1000, 1)} kW` : `${fmt(watts)} W`) : null;
    const cells: Record<string, unknown>[] = [];
    const range = val('range');
    if (range !== null) {
        const rangeId = links.range!;
        cells.push({
            label: text(lang, 'range'),
            value: `${fmt(range)} ${str(hass.states[rangeId]?.attributes.unit_of_measurement) || 'km'}`,
        });
    }
    const energy = val('energy');
    if (energy !== null) {
        const kwh = str(hass.states[links.energy!]?.attributes.unit_of_measurement) === 'Wh' ? energy / 1000 : energy;
        cells.push({ label: text(lang, 'charged'), value: `${fmt(kwh, 1)} kWh` });
    }
    if (amps !== null) {
        cells.push({ label: text(lang, 'amps'), value: `${fmt(amps)} A`, minor: true });
    }
    const full = phase === 'charging' ? fullAt(soc, target, f.device_capacity ?? null, watts) : null;
    if (full) {
        cells.push({
            label: text(lang, 'full_at'),
            value: full.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
            color: '#4cd97b',
        });
    }
    const chips: { title: string; items: Record<string, unknown>[] }[] = [];
    const currentId = links.current;
    if (currentId) {
        const steps = [6, 8, 10, 13, 16];
        if (amps !== null && amps > 16) {
            steps.push(Math.round(amps));
        }
        chips.push({
            title: text(lang, 'amps'),
            items: [...new Set(steps)].map(a => ({
                label: `${a} A`,
                on: amps === a,
                onTap: () => setValue(host, currentId, a),
            })),
        });
    }
    const modeId = links.mode;
    const mode = modeId ? str(hass.states[modeId]?.state).toLowerCase() : '';
    if (modeId && EVCC_MODES.includes(mode)) {
        chips.push({
            title: text(lang, 'mode'),
            items: EVCC_MODES.map(m => ({
                label: text(lang, `mode_${m}`),
                on: mode === m,
                onTap: () => setValue(host, modeId, m),
            })),
        });
    }
    const chargeId = links.charge;
    const enabled = chargeId ? ON.test(str(hass.states[chargeId]?.state)) : false;
    const charging = phase === 'charging';
    const buttons = chargeId
        ? [
              {
                  label: '⚡',
                  title: text(lang, charging || enabled ? 'charge_stop' : 'charge_start'),
                  on: charging || enabled,
                  onTap: () => {
                      const d = domain(chargeId);
                      press(
                          host,
                          chargeId,
                          d === 'button' || d === 'input_button'
                              ? 'press'
                              : charging || enabled
                                ? 'turn_off'
                                : 'turn_on',
                      );
                  },
              },
          ]
        : [];
    return {
        ...base,
        live:
            power && charging
                ? `${text(lang, 'charging')} · ${power}`
                : text(lang, phase === 'unknown' ? 'unknown' : phase),
        liveColor: color,
        status: { icon, text: text(lang, phase === 'unknown' ? 'unknown' : phase), since: since(lang, mainSt), color },
        ...(soc !== null
            ? {
                  main: {
                      text: `${fmt(soc)} %`,
                      sub: text(lang, 'soc_short'),
                      color: batteryColor(soc),
                      ...(power ? { side: { text: power, sub: text(lang, 'power_now'), color: '#4cd97b' } } : {}),
                  },
                  rows: [
                      {
                          label: text(lang, 'soc_short'),
                          value: target !== null ? `${fmt(soc)} → ${fmt(target)} %` : `${fmt(soc)} %`,
                          at: Math.max(0, Math.min(100, soc)),
                          fill: true,
                          color: batteryColor(soc),
                      },
                  ],
              }
            : power
              ? { main: { text: power, sub: text(lang, 'power_now'), color: '#4cd97b' } }
              : {}),
        ...(cells.length ? { cells } : {}),
        ...(chips.length ? { chips } : {}),
        buttons,
    };
}

/** A value as the datapoint wants it: a number for a number datapoint, a boolean for a boolean one. */
function typed(st: StateLike | undefined, key: string): number | string | boolean {
    const type = str(st?.attributes.iobroker_type);
    return type === 'number' && Number.isFinite(Number(key)) ? Number(key) : type === 'boolean' ? key === 'true' : key;
}

/**
 * Whether water runs through a radiator right now: switched off by its own datapoint, else the hvac action, the
 * power of an electric heater, the valve - open at all, where the card says "heating" only from 5 % on - else the
 * target against the room. Null without a datapoint that could tell. The pipes to a radiator that does not heat rest.
 */
export function radiatorHeats(hass: HassLike, f: DeviceItem): boolean | null {
    const main = mainEntity(hass, f);
    const mainSt = main ? hass.states[main] : undefined;
    if (!main || !mainSt) {
        return null;
    }
    const own = domain(main) === 'climate';
    const a = mainSt.attributes;
    const link = (role: DeviceRole): string | null => deviceLink(hass, f, role);
    const setId = link('setpoint') ?? (!own && fits('setpoint', main, mainSt) ? main : null);
    const actualId = link('actual') ?? (!own && fits('actual', main, mainSt) ? main : null);
    const target = own
        ? typeof a.temperature === 'number'
            ? a.temperature
            : null
        : num(setId ? hass.states[setId] : undefined);
    const actual = own
        ? typeof a.current_temperature === 'number'
            ? a.current_temperature
            : null
        : actualId
          ? num(hass.states[actualId])
          : null;
    const valveId = link('valve');
    const valve = valveId ? num(hass.states[valveId]) : null;
    const powerId = link('power');
    const watts = powerId ? num(hass.states[powerId]) : null;
    const onoffId = link('onoff') ?? (!own && WRITABLE.test(domain(main)) ? main : null);
    if (onoffId ? !ON.test(str(hass.states[onoffId]?.state)) : own && mainSt.state === 'off') {
        return false;
    }
    if (str(a.hvac_action) === 'heating' || (watts !== null && watts > 20)) {
        return true;
    }
    if (watts === null && valve !== null) {
        return valve > 0;
    }
    if (target !== null && actual !== null) {
        return target > actual + 0.3;
    }
    return null;
}

function climateCard(
    host: DeviceHost,
    f: DeviceItem,
    base: Record<string, unknown>,
    main: string,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> {
    const hass = host.hass();
    const lang = host.language();
    const mainSt = hass.states[main]!;
    const own = domain(main) === 'climate';
    const a = mainSt.attributes;
    // the linked datapoint itself may be the target or the room temperature
    const setId = links.setpoint ?? (!own && fits('setpoint', main, mainSt) ? main : null);
    const actualId = links.actual ?? (!own && fits('actual', main, mainSt) ? main : null);
    const setSt = setId ? hass.states[setId] : undefined;
    const target = own ? (typeof a.temperature === 'number' ? a.temperature : null) : num(setSt);
    const actual = own
        ? typeof a.current_temperature === 'number'
            ? a.current_temperature
            : null
        : actualId
          ? num(hass.states[actualId])
          : null;
    const valve = links.valve ? num(hass.states[links.valve]) : null;
    // an electric heater on a switched socket: its power tells whether it heats
    const watts = links.power ? num(hass.states[links.power]) : null;
    const humidity = links.humidity
        ? num(hass.states[links.humidity])
        : typeof a.current_humidity === 'number'
          ? a.current_humidity
          : null;
    // a heater switched by its own datapoint (a socket): that switch is its on/off
    const onoffId = links.onoff ?? (!own && WRITABLE.test(domain(main)) ? main : null);
    const switchedOff = onoffId ? !ON.test(str(hass.states[onoffId]?.state)) : own && mainSt.state === 'off';
    const ac = f.type === 'ac_unit';
    const action = str(a.hvac_action);
    const phase = switchedOff
        ? 'climate_off'
        : action === 'heating' ||
            (watts !== null && watts > 20) ||
            (watts === null && valve !== null
                ? valve > 5
                : !ac && !own && target !== null && actual !== null && target > actual + 0.3)
          ? 'heats'
          : action === 'cooling' || (ac && !own && target !== null && actual !== null && target < actual - 0.3)
            ? 'cools'
            : 'holds';
    const color = { heats: '#ff8a3d', cools: '#37b6ff', holds: '#4cd97b', climate_off: '#9fb3c8' }[phase];
    const icon = { heats: '♨', cools: '❄', holds: '✓', climate_off: '○' }[phase];
    const unit = str(own ? '°C' : hass.states[actualId ?? setId ?? main]?.attributes.unit_of_measurement) || '°C';
    const fmt = (n: number, digits = 1): string =>
        n.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    const rows: Record<string, unknown>[] = [];
    if (valve !== null) {
        rows.push({
            label: text(lang, 'valve'),
            value: `${Math.round(valve)} %`,
            at: Math.max(0, Math.min(100, valve)),
            fill: true,
            color: '#ff8a3d',
        });
    }
    const cells =
        watts !== null && !switchedOff
            ? [
                  {
                      label: text(lang, 'power').replace(/\s*\(.*\)/, ''),
                      value: `${Math.round(watts).toLocaleString(lang)} W`,
                      color: watts > 20 ? '#ff8a3d' : undefined,
                  },
              ]
            : [];
    if (humidity !== null) {
        rows.push({
            label: text(lang, 'humidity'),
            value: `${Math.round(humidity)} %`,
            at: Math.max(0, Math.min(100, humidity)),
            minor: true,
        });
    }
    const windowSt = links.window ? hass.states[links.window] : undefined;
    const windowOpen =
        !!windowSt &&
        !DEAD.test(windowSt.state) &&
        (ON.test(windowSt.state) || /open|offen|tilt|kipp|открыт/i.test(windowSt.state) || (num(windowSt) ?? 0) > 0);
    // − and +: half a degree (or the climate's own step), within its range
    const step = typeof a.target_temp_step === 'number' ? a.target_temp_step : 0.5;
    const min =
        typeof (own ? a.min_temp : setSt?.attributes.iobroker_min) === 'number'
            ? ((own ? a.min_temp : setSt?.attributes.iobroker_min) as number)
            : 5;
    const max =
        typeof (own ? a.max_temp : setSt?.attributes.iobroker_max) === 'number'
            ? ((own ? a.max_temp : setSt?.attributes.iobroker_max) as number)
            : 30;
    const setTo = (v: number): void => {
        const next = Math.min(max, Math.max(min, Math.round(v / step) * step));
        if (own) {
            void Promise.resolve(
                host.callService?.('climate', 'set_temperature', { entity_id: main, temperature: next }),
            ).catch((e: unknown) => console.warn('home3d: climate.set_temperature', e));
        } else if (setId) {
            setValue(host, setId, next);
        }
    };
    const buttons: Record<string, unknown>[] = [];
    if (target !== null && (own || setId)) {
        buttons.push({ label: '−', title: text(lang, 'cooler'), onTap: () => setTo(target - step) });
        buttons.push({ label: '+', title: text(lang, 'warmer'), onTap: () => setTo(target + step) });
    }
    const boostId = links.boost;
    if (boostId) {
        const on = ON.test(str(hass.states[boostId]?.state));
        buttons.push({
            label: '🔥',
            title: text(lang, 'boost'),
            on,
            onTap: () => press(host, boostId, on ? 'turn_off' : 'turn_on'),
        });
    }
    if (onoffId) {
        buttons.push({
            label: '⏻',
            title: text(lang, switchedOff ? 'on' : 'off_btn'),
            on: !switchedOff,
            onTap: () => press(host, onoffId, switchedOff ? 'turn_on' : 'turn_off'),
        });
    }
    const chips: { title: string; items: Record<string, unknown>[] }[] = [];
    if (own && Array.isArray(a.hvac_modes) && a.hvac_modes.length > 1) {
        chips.push({
            title: text(lang, 'climate_mode'),
            items: (a.hvac_modes as unknown[])
                .map(str)
                .filter(Boolean)
                .map(m => ({
                    label: TEXTS[lang.slice(0, 2)]?.[`hvac_${m}`] ?? TEXTS.en[`hvac_${m}`] ?? m,
                    on: mainSt.state === m,
                    onTap: () =>
                        void Promise.resolve(
                            host.callService?.('climate', 'set_hvac_mode', { entity_id: main, hvac_mode: m }),
                        ).catch((e: unknown) => console.warn('home3d: climate.set_hvac_mode', e)),
                })),
        });
    } else if (links.mode) {
        const modeId = links.mode;
        const modeSt = hass.states[modeId];
        const texts = modeSt?.attributes.iobroker_states;
        if (texts && typeof texts === 'object') {
            chips.push({
                title: text(lang, 'climate_mode'),
                items: Object.entries(texts as Record<string, string>).map(([key, label]) => ({
                    label: label.charAt(0).toUpperCase() + label.slice(1).toLowerCase(),
                    on: modeSt?.state === key || modeSt?.state === label,
                    onTap: () => setValue(host, modeId, typed(modeSt, key) as number | string),
                })),
            });
        }
    }
    return {
        ...base,
        title: f.name || text(lang, 'climate'),
        live:
            target !== null && phase !== 'climate_off'
                ? `${text(lang, phase)} · ${fmt(target)} ${unit}`
                : text(lang, phase),
        liveColor: color,
        status: { icon, text: text(lang, phase), since: since(lang, mainSt), color },
        ...(actual !== null || target !== null
            ? {
                  main: {
                      text: actual !== null ? `${fmt(actual)} ${unit}` : `${fmt(target!)} ${unit}`,
                      sub: text(lang, actual !== null ? 'room' : 'target_short'),
                      ...(actual !== null && target !== null
                          ? { side: { text: `${fmt(target)} ${unit}`, sub: text(lang, 'target_short'), color } }
                          : {}),
                  },
              }
            : {}),
        ...(rows.length ? { rows } : {}),
        ...(cells.length ? { cells } : {}),
        ...(windowOpen ? { hint: { text: text(lang, 'window_open'), color: '#37b6ff' } } : {}),
        ...(chips.length ? { chips } : {}),
        buttons,
    };
}

function devicesOf(b: BuildingLike | null): { floorId: string; f: DeviceItem }[] {
    return (b?.floors ?? []).flatMap(fl =>
        fl.furniture.filter(f => deviceKind(f.type)).map(f => ({ floorId: fl.id, f })),
    );
}

export function deviceCards(host: DeviceHost): unknown[] {
    return devicesOf(host.building())
        .map(({ floorId, f }) => deviceCard(host, floorId, f))
        .filter(Boolean);
}

export function deviceWatched(host: DeviceHost): string[] {
    const hass = host.hass();
    const out = new Set<string>();
    for (const { f } of devicesOf(host.building())) {
        const kind = deviceKind(f.type)!;
        const main = mainEntity(hass, f);
        if (main) {
            out.add(main);
        }
        for (const r of DEVICE_ROLES[kind]) {
            const id = deviceLink(hass, f, r);
            if (id) {
                out.add(id);
            }
        }
    }
    return [...out];
}

const ROLE_DOMAIN: Record<DeviceRole, RegExp> = {
    pc_status: /^sensor$/,
    pc_response: /^(sensor|text|input_text)$/,
    pc_last_command: /^(sensor|text|input_text)$/,
    pc_picture: /^(sensor|text|input_text|camera)$/,
    pc_online: /^(sensor|binary_sensor)$/,
    pc_wake: WRITABLE,
    pc_command: /^(sensor|text|input_text)$/,
    ...(Object.fromEntries(
        Object.keys(PRINTER_POINTS).map(r => [
            r,
            /pause|resume|stop/.test(r) ? WRITABLE : /^(sensor|number|select|text|input_text|camera)$/,
        ]),
    ) as Record<PrinterRole, RegExp>),
    battery: /^sensor$/,
    start: WRITABLE,
    pause: WRITABLE,
    home: WRITABLE,
    power: /^sensor$/,
    water: /^(sensor|binary_sensor)$/,
    beans: /^(sensor|binary_sensor)$/,
    descale: /^(sensor|binary_sensor)$/,
    cups: /^sensor$/,
    setpoint: /^(sensor|number)$/,
    actual: /^sensor$/,
    humidity: /^sensor$/,
    valve: /^sensor$/,
    boost: WRITABLE,
    window: /^(sensor|binary_sensor)$/,
    onoff: WRITABLE,
    freezer: /^sensor$/,
    charge: WRITABLE,
    current: /^(sensor|number)$/,
    mode: /^(sensor|select|input_select)$/,
    soc: /^sensor$/,
    target: /^(sensor|number)$/,
    range: /^sensor$/,
    energy: /^sensor$/,
    drink1: WRITABLE,
    drink2: WRITABLE,
    drink3: WRITABLE,
    heat_flow: /^sensor$/,
    heat_return: /^sensor$/,
    heat_rate: /^sensor$/,
    heat_power: /^sensor$/,
    heat_energy: /^sensor$/,
    house_flow: /^sensor$/,
    house_return: /^sensor$/,
    heat_store: /^sensor$/,
};

/** The robot vacuum's form: per room of its floor the datapoint that cleans just that room. */
function roomFields(host: DeviceHost, item: DeviceItem, update: (mutate: (f: DeviceItem) => void) => void): unknown[] {
    const hass = host.hass();
    const lang = host.language();
    const floor = host.building()?.floors.find(fl => fl.furniture.some(x => x.id === item.id));
    const rooms = (floor?.rooms ?? []).filter(r => r.name);
    if (!rooms.length) {
        return [];
    }
    return [
        { kind: 'text', text: text(lang, 'rooms_hint') },
        ...rooms.map(room => ({
            kind: 'entity',
            label: `${text(lang, 'clean_room')}: ${room.name}`,
            value: item.device_rooms?.[room.id] ?? null,
            auto: autoRoomCleaner(hass, item, room),
            filter: (id: string) => WRITABLE.test(domain(id)),
            set: (v: string | null) =>
                update(f => {
                    const links = { ...(f.device_rooms ?? {}) };
                    if (v === null) {
                        delete links[room.id];
                    } else {
                        links[room.id] = v;
                    }
                    if (Object.keys(links).length) {
                        f.device_rooms = links;
                    } else {
                        delete f.device_rooms;
                    }
                }),
        })),
    ];
}

/** The device's form in the editor: whether it has a card, and a field per datapoint. */
export function deviceFields(host: DeviceHost, item: DeviceItem): unknown[] {
    const kind = deviceKind(item.type);
    if (!kind) {
        return [];
    }
    const hass = host.hass();
    const lang = host.language();
    const update = (mutate: (f: DeviceItem) => void): void =>
        host.updateBuilding?.(b => {
            const f = b.floors.flatMap(fl => fl.furniture).find(x => x.id === item.id);
            if (f) {
                mutate(f);
            }
        });
    return [
        { kind: 'heading', text: text(lang, 'heading') },
        {
            kind: 'check',
            label: text(lang, 'show'),
            value: item.device_card !== false,
            set: (v: boolean) =>
                update(f => {
                    if (v) {
                        delete f.device_card;
                    } else {
                        f.device_card = false;
                    }
                }),
        },
        ...DEVICE_ROLES[kind].map(role => ({
            kind: 'entity',
            label: text(
                lang,
                kind === 'climate' && role === 'mode'
                    ? 'climate_mode'
                    : kind === 'fridge' && role === 'actual'
                      ? 'fridge_part'
                      : role,
            ),
            value: item.device_links?.[role] ?? null,
            auto: autoRole(hass, item, role),
            filter: (id: string) => ROLE_DOMAIN[role].test(domain(id)),
            set: (v: string | null) =>
                update(f => {
                    const links = { ...(f.device_links ?? {}) };
                    if (v === null) {
                        delete links[role];
                    } else {
                        links[role] = v;
                    }
                    if (Object.keys(links).length) {
                        f.device_links = links;
                    } else {
                        delete f.device_links;
                    }
                }),
        })),
        ...(kind === 'pc'
            ? [
                  {
                      kind: 'lines',
                      label: text(lang, 'pc_trigger'),
                      value: item.pc_shutdown_trigger ? [item.pc_shutdown_trigger] : [],
                      placeholder: 'shutdown',
                      set: (values: string[]) =>
                          update(f => {
                              f.pc_shutdown_trigger = (values.find(v => v.trim()) ?? '').trim();
                          }),
                  },
                  ...pcExtraFields(host, item, update),
                  { kind: 'text', text: text(lang, 'pc_hint') },
              ]
            : []),
        ...(kind === 'printer' ? bambuFields(host, item, update) : []),
        ...(kind === 'vacuum' ? roomFields(host, item, update) : []),
        ...(kind === 'wallbox'
            ? [
                  {
                      kind: 'number',
                      label: text(lang, 'capacity'),
                      value: item.device_capacity ?? null,
                      step: 1,
                      min: 5,
                      max: 250,
                      hint: text(lang, 'capacity_hint'),
                      set: (v: number | null) =>
                          update(f => {
                              if (v === null) {
                                  delete f.device_capacity;
                              } else {
                                  f.device_capacity = v;
                              }
                          }),
                  },
              ]
            : []),
        { kind: 'text', text: text(lang, kind === 'district' ? 'district_hint' : 'hint') },
    ];
}

/**
 * What a transfer station adds to the scene: the badge over it with the heat it takes right now (a tap opens its
 * card, like the badges of the house's own devices), and its connection to the street — two pipes in the ground,
 * the flow red towards the house and the return blue away from it, the light running with the flow rate the meter
 * reports. The lines take the look of the energy cables (comets), not the "pipe" look: its light is too faint to
 * read the direction. The pipes need a floor whose rooms the plan knows; the badge does not.
 */
export function districtScene(host: DeviceHost): unknown[] {
    const out: unknown[] = [];
    const lang = host.language();
    // the pipes' colours follow the look of the view (neon in the dark looks), not the dimming at night
    const dark = host.look?.() === 'dark';
    const c = dark ? DISTRICT_NEON : DISTRICT_NATURAL;
    const rgb = (hex: number): [number, number, number] => [
        ((hex >> 16) & 255) / 255,
        ((hex >> 8) & 255) / 255,
        (hex & 255) / 255,
    ];
    for (const floor of host.building()?.floors ?? []) {
        const box = houseBox(floor.rooms);
        for (const f of floor.furniture) {
            if (deviceKind(f.type) !== 'district') {
                continue;
            }
            const at = (role: DeviceRole): StateLike | undefined => {
                const id = deviceLink(host.hass(), f, role);
                return id ? host.hass().states[id] : undefined;
            };
            const rate = heatRate(at('heat_rate'));
            const kw = heatPower(at('heat_power'));
            const temp = heatTemp(at('heat_flow'));
            const taking = kw === null ? (rate === null ? null : rate > 0.001) : kw >= DISTRICT_ON_KW;
            // the datapoint the badge stands for: the heat it takes, else the flow it comes in with
            const lead = deviceLink(host.hass(), f, 'heat_power') ?? deviceLink(host.hass(), f, 'heat_flow');
            const digits = { maximumFractionDigits: 1, minimumFractionDigits: 1 };
            // the badge over it: the heat it takes, else how hot the network comes in
            const label =
                kw !== null
                    ? `${kw.toLocaleString(lang, digits)} kW`
                    : temp !== null
                      ? `${temp.toLocaleString(lang, digits)} °C`
                      : '';
            out.push({
                kind: 'marker',
                id: `district:${f.id}`,
                floorId: floor.id,
                furnitureId: f.id,
                emoji: '♨',
                name: f.name || text(lang, 'district'),
                ...(label ? { text: label } : {}),
                // like the house's own badges: its state shows in its room and while it is working, not always,
                // and in the colour they all have
                full: false,
                ...(taking ? { active: true } : {}),
                // a tap shows the datapoint behind the value, like the house's own pins do
                ...(lead ? { entity: lead } : {}),
                card: `devices:${f.id}`,
            });
            if (!box || typeof f.x !== 'number' || typeof f.z !== 'number') {
                continue;
            }
            const flow = districtFlow(rate);
            const runs = districtRuns(f.x, f.z, box, undefined, nearestShaft(floor.furniture, f.x, f.z));
            // a way laid by hand in the energy tool wins over the one worked out here: its points replace the
            // middle of the run, the ends stay at the station and where the pipes leave the house
            // the plan carries more than the cards need; its cables are read where they are used
            const cables =
                (host.building() as { settings?: { roof?: { cables?: CableLike[] } } } | null)?.settings?.roof
                    ?.cables ?? [];
            const shaped = (run: Vec3[], side: 'flow' | 'return'): Vec3[] => {
                // a way of another floor is not this station's: the key names the station, the floor the plan
                const laid = cables.find(c => c.id === districtKey(f.id, side) && c.floor_id === floor.id);
                if (!laid?.points.length) {
                    return run;
                }
                const mid = laid.points.map((q): Vec3 => [q[0], -DISTRICT_DEPTH, q[1]]);
                // the editor lays every way from the station outwards; the flow runs the other way round, so
                // that its light travels into the house - its points have to be turned round here
                if (side === 'flow') {
                    mid.reverse();
                }
                // the drop under the station stays: from its foot down into the ground, then along the way laid
                const last = run.length - 1;
                return side === 'flow'
                    ? [run[0], ...mid, run[last - 1], run[last]]
                    : [run[0], run[1], ...mid, run[last]];
            };
            // the pipes in the house: a riser where the station stands, through every floor, and from it one branch
            // to each radiator along the floor and up to its foot; shown while that floor is open, and laid by hand
            // per radiator in the energy tool
            const floors = host.building()?.floors ?? [];
            // where a floor lies: by its elevation, else by its place in the list
            const level = (fl: FloorLike): number =>
                typeof fl.elevation === 'number' ? fl.elevation : floors.indexOf(fl);
            const served = new Set<string>();
            // the floors with a radiator that heats (or cannot tell): only towards them the riser and the trunk flow
            const hot = new Set<string>();
            // where the pipes go up: a riser shaft on the station's floor, else straight up from the station; on
            // another floor they come up at its own shaft, else over the nearest shaft between it and the station
            const shaft = riserOf(floor.furniture);
            const shaftOf = (fl: FloorLike): [number, number] | null =>
                fl.id === floor.id ? shaft : riserOf(fl.furniture);
            const riserAt = (fl: FloorLike): [number, number] => {
                const own = shaftOf(fl);
                if (own) {
                    return own;
                }
                const up = level(fl) > level(floor);
                const between = floors
                    .filter(
                        x =>
                            x.id !== fl.id &&
                            (up
                                ? level(x) < level(fl) && level(x) >= level(floor)
                                : level(x) > level(fl) && level(x) <= level(floor)),
                    )
                    .sort((a, b) => (up ? level(b) - level(a) : level(a) - level(b)));
                return between.map(shaftOf).find((r): r is [number, number] => r !== null) ?? [f.x!, f.z!];
            };
            for (const fl of floors) {
                for (const r of fl.furniture) {
                    if (r.type !== 'radiator' || typeof r.x !== 'number' || typeof r.z !== 'number') {
                        continue;
                    }
                    served.add(fl.id);
                    // a radiator that does not heat: its branch stands, but nothing runs in it
                    const heats = radiatorHeats(host.hass(), r) !== false;
                    if (heats) {
                        hot.add(fl.id);
                    }
                    const laid = cables.find(c => c.id === houseKey(f.id, r.id) && c.floor_id === fl.id);
                    const branch = houseBranch(
                        fl.id === floor.id ? [f.x, f.z] : riserAt(fl),
                        { x: r.x, z: r.z, mount_y: r.mount_y },
                        laid?.points,
                    );
                    for (const [side, points] of [
                        ['flow', branch.flow],
                        ['return', branch.back],
                    ] as const) {
                        out.push({
                            kind: 'line',
                            floorId: fl.id,
                            points,
                            colors: [rgb(side === 'flow' ? c.flow : c.back)],
                            flow: heats ? flow : 0,
                            width: 1.5,
                            look: 'flow',
                            views: 'floor',
                        });
                    }
                }
            }
            // whether anything flows in a riser piece: a heating radiator on that floor or beyond it, in its direction
            const hotBeyond = (fl: FloorLike, up: boolean): boolean =>
                [...hot].some(id => {
                    const other = floors.find(x => x.id === id)!;
                    return up ? level(other) >= level(fl) : level(other) <= level(fl);
                });
            // the riser: on the station's floor up to the ceiling (down into the slab) towards every other floor with
            // radiators, on those floors out of the slab (down from the ceiling) - each floor its own piece
            const pieces: { fl: FloorLike; onStation: boolean; up: boolean; through?: boolean }[] = [];
            // the riser reaches every floor with a radiator - and every floor with a shaft that carries the heating:
            // a shaft set by hand shows its pipes, even before a radiator hangs there (nothing flows in them then)
            const reach = new Set(served);
            for (const fl of floors) {
                if (fl.id !== floor.id && riserOf(fl.furniture)) {
                    reach.add(fl.id);
                }
            }
            const above = [...reach].some(id => level(floors.find(x => x.id === id)!) > level(floor));
            const below = [...reach].some(id => level(floors.find(x => x.id === id)!) < level(floor));
            if (above || shaft) {
                pieces.push({ fl: floor, onStation: true, up: true });
            }
            if (below) {
                pieces.push({ fl: floor, onStation: true, up: false });
            }
            for (const fl of floors) {
                if (fl.id === floor.id) {
                    continue;
                }
                // a floor beyond this one served as well: the riser runs through, up to the ceiling (or the slab)
                const up = level(fl) > level(floor);
                const through = [...reach].some(id => {
                    const other = floors.find(x => x.id === id)!;
                    return up ? level(other) > level(fl) : level(other) < level(fl);
                });
                // the piece that comes up to the branches, and - when the riser goes on - the one past them
                if (reach.has(fl.id) || through) {
                    pieces.push({ fl, onStation: false, up, through: false });
                }
                if (through) {
                    pieces.push({ fl, onStation: false, up, through: true });
                }
            }
            // the trunk from the station to its riser shaft, when the shaft stands elsewhere on the floor
            if (shaft) {
                const laid = cables.find(c => c.id === riserKey(f.id) && c.floor_id === floor.id);
                const trunk = houseTrunk([f.x, f.z], shaft, laid?.points);
                for (const [side, points] of [
                    ['flow', trunk.flow],
                    ['return', trunk.back],
                ] as const) {
                    out.push({
                        kind: 'line',
                        floorId: floor.id,
                        points,
                        colors: [rgb(side === 'flow' ? c.flow : c.back)],
                        flow: [...hot].some(id => id !== floor.id) ? flow : 0,
                        width: 1.5,
                        look: 'flow',
                        views: 'floor',
                    });
                }
            }
            for (const p of pieces) {
                const r = houseRiser(riserAt(p.fl), p.onStation, p.up, p.fl.height ?? 2.6, p.through);
                // the piece up to a floor's branches runs when that floor or one beyond it heats; the piece past them,
                // and the station floor's, only when a floor beyond heats
                const beyond = (fl: FloorLike): boolean =>
                    [...hot].some(id => {
                        const l = level(floors.find(x => x.id === id)!);
                        return p.up ? l > level(fl) : l < level(fl);
                    });
                const runs = p.onStation || p.through ? beyond(p.fl) : hotBeyond(p.fl, p.up);
                for (const [side, points] of [
                    ['flow', r.flow],
                    ['return', r.back],
                ] as const) {
                    out.push({
                        kind: 'line',
                        floorId: p.fl.id,
                        points,
                        colors: [rgb(side === 'flow' ? c.flow : c.back)],
                        flow: runs ? flow : 0,
                        width: 1.5,
                        look: 'flow',
                        views: 'floor',
                    });
                }
            }
            out.push(
                {
                    kind: 'line',
                    floorId: floor.id,
                    points: shaped(runs.flow, 'flow'),
                    colors: [rgb(c.flow)],
                    flow,
                    width: 2,
                    look: 'flow',
                },
                {
                    kind: 'line',
                    floorId: floor.id,
                    points: shaped(runs.back, 'return'),
                    colors: [rgb(c.back)],
                    flow,
                    width: 2,
                    look: 'flow',
                },
            );
        }
    }
    return out;
}

/**
 * The fields of a service shaft in the editor: which media run through it. Today only the heating uses the shaft (its
 * riser goes up there); the others are kept in the plan for the day there are pipes for them, and a line says so.
 */
export function shaftFields(host: DeviceHost, item: DeviceItem): unknown[] {
    const lang = host.language();
    const media = shaftMedia(item);
    return [
        { kind: 'heading', text: text(lang, 'shaft_media') },
        ...SHAFT_MEDIA.map(m => ({
            kind: 'check',
            label: text(lang, `shaft_${m}`),
            value: media.includes(m),
            set: (v: boolean) =>
                host.updateBuilding?.(b => {
                    const f = b.floors.flatMap(fl => fl.furniture).find(x => x.id === item.id);
                    if (!f) {
                        return;
                    }
                    const next = SHAFT_MEDIA.filter(x => (x === m ? v : shaftMedia(f).includes(x)));
                    // the heating alone is the default and needs no field of its own
                    if (next.length === 1 && next[0] === 'heat') {
                        delete f.shaft_media;
                    } else {
                        f.shaft_media = next;
                    }
                }),
        })),
        { kind: 'text', text: text(lang, 'shaft_hint') },
    ];
}

/** The module as the 3D frontend's module interface wants it. */
export const deviceModule = {
    api: 1,
    id: 'home3d.devices',
    scene: (host: DeviceHost): unknown[] => [...pcScreens(host), ...districtScene(host)],
    watched: (host: DeviceHost): string[] => [...deviceWatched(host), ...boatWatched(host)],
    // the boat's gear (anchor, tanks) has its cards here too
    cards: (host: DeviceHost): unknown[] => [...deviceCards(host), ...boatCards(host)],
    furnitureFields: (host: DeviceHost, item: DeviceItem): unknown[] =>
        item.type === 'media_shaft'
            ? shaftFields(host, item)
            : deviceKind(item.type)
              ? deviceFields(host, item)
              : boatFields(host, item),
};

/** Live printer card. Commands are offered only for a known matching state; no command is issued during discovery. */
function printerCard(
    host: DeviceHost,
    floorId: string,
    f: DeviceItem,
    main: StateLike | undefined,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> {
    const lang = host.language().split('-')[0];
    const words = PRINTER_TEXT[lang] ?? PRINTER_TEXT.en;
    const state = (r: PrinterRole): StateLike | undefined => (links[r] ? host.hass().states[links[r]] : undefined);
    const value = (r: PrinterRole): number | null => num(state(r));
    const phase = printerPhase(main?.state);
    const rawProgress = value('print_progress');
    const progress = rawProgress === null ? null : Math.max(0, Math.min(100, rawProgress));
    const error = state('print_error')?.state;
    const failed = phase === 'failed' || (!!error && !/^(0|0x0+|none|unknown|unavailable)$/i.test(error));
    const color = failed ? '#ef6767' : phase === 'printing' ? '#48bfa2' : phase === 'paused' ? '#eab653' : '#62a7cf';
    const rows: Record<string, unknown>[] = [];
    if (progress !== null) {
        rows.push({ label: words.print_progress, value: `${progress.toFixed(0)} %`, at: progress, fill: true, color });
    }
    for (const role of ['print_nozzle', 'print_bed', 'print_remaining'] as const) {
        const n = value(role);
        if (n !== null) {
            rows.push({
                label: words[role],
                value: `${Math.max(0, n).toLocaleString(lang)} ${role === 'print_remaining' ? 'min' : '°C'}`,
            });
        }
    }
    const layer = value('print_layer'),
        layers = value('print_layers');
    if (layer !== null) {
        rows.push({ label: words.print_layer, value: `${layer}${layers !== null ? ` / ${layers}` : ''}` });
    }
    const job = state('print_job')?.state;
    if (job && !DEAD.test(job)) {
        rows.push({ label: words.print_job, value: job });
    }
    const file = state('print_file')?.state;
    if (file && !DEAD.test(file)) {
        rows.push({ label: words.print_file, value: file.split(/[\\/]/).pop() || file });
    }
    const finish = printerFinish(state('print_finish')?.state, lang);
    if (finish) {
        rows.push({ label: words.print_finish, value: finish });
    }
    const buttons: Record<string, unknown>[] = [];
    if (f.print_ams !== false) {
        bambuColors(host, f).forEach((color, i) => {
            const material = state(`print_type_${i + 1}` as PrinterRole)?.state?.trim();
            rows.push({
                label: `AMS ${i + 1}`,
                value: material && !DEAD.test(material) ? material : '—',
                swatch: color,
            });
        });
    }
    if (bambuStream(host, f)) {
        buttons.push({ label: '📹', title: words.print_stream, onTap: () => openBambuStream(host, f) });
    }
    const role = phase === 'printing' ? 'print_pause' : phase === 'paused' ? 'print_resume' : null;
    if (role) {
        const id = links[role];
        if (id && WRITABLE.test(domain(id)) && host.hass().states[id]?.attributes.iobroker_write === true) {
            buttons.push({
                label: role === 'print_pause' ? '⏸' : '▶',
                title: words[role],
                onTap: () => press(host, id),
            });
        }
    }
    const stop = links.print_stop;
    if (
        stop &&
        ['printing', 'paused', 'prepare'].includes(phase) &&
        host.hass().user?.is_admin !== false &&
        !host.dimmed?.() &&
        host.hass().states[stop]?.attributes.iobroker_write === true
    ) {
        buttons.push({
            label: '⏹',
            title: words.print_stop,
            onTap: () => {
                void cancelPrinter(host, f);
            },
        });
    }
    const printerName = state('print_name')?.state?.trim();
    return {
        id: `devices:${f.id}`,
        anchor: { floorId, furnitureId: f.id },
        icon: '🖨️',
        title: printerName && !DEAD.test(printerName) ? printerName : f.name || 'Bambu Lab X1C',
        live: words[phase],
        liveColor: color,
        status: { text: words[phase], color, icon: failed ? '⚠' : '🖨️' },
        main: { text: progress === null ? '—' : `${progress.toFixed(0)} %`, sub: words.print_progress },
        rows,
        buttons,
        ...(failed
            ? { hint: { text: `${words.print_error}: ${error && error !== '0' ? error : words.failed}`, color } }
            : {}),
    };
}

export function pcCard(
    host: DeviceHost,
    floorId: string,
    f: DeviceItem,
    main: StateLike | undefined,
    links: Partial<Record<DeviceRole, string | null>>,
): Record<string, unknown> {
    const words = PC_TEXT[host.language().split('-')[0]] ?? PC_TEXT.en;
    const online = pcOnline(main?.state);
    const status = online === true ? words.online : online === false ? words.offline : words.unknown;
    const buttons: Record<string, unknown>[] = [];
    const custom: Record<string, unknown>[] = [];
    const wake = links.pc_wake;
    if (
        host.hass().user?.is_admin !== false &&
        !host.dimmed?.() &&
        online !== true &&
        wake &&
        WRITABLE.test(domain(wake)) &&
        host.hass().states[wake]?.attributes.iobroker_write === true
    ) {
        buttons.push({ label: '⏻', title: words.wake, onTap: () => press(host, wake) });
    }
    const command = links.pc_command;
    const trigger = f.pc_shutdown_trigger?.trim();
    const busy = pcBusy(host, f);
    const allowed = host.hass().user?.is_admin !== false && !host.dimmed?.();
    if (
        allowed &&
        !busy &&
        online === true &&
        command &&
        trigger &&
        host.hass().states[command]?.attributes.iobroker_write === true
    ) {
        buttons.push({
            label: '⏻',
            title: words.shutdown,
            onTap: () => {
                if (window.confirm(words.confirm)) {
                    void pcSend(host, f, trigger);
                }
            },
        });
    }
    if (
        allowed &&
        !busy &&
        online === true &&
        command &&
        host.hass().states[command]?.attributes.iobroker_write === true
    ) {
        if (f.pc_restart_trigger?.trim()) {
            buttons.push({
                label: '↻',
                title: words.restart,
                onTap: () => {
                    if (window.confirm(words.confirm_restart)) {
                        void pcSend(host, f, f.pc_restart_trigger!.trim());
                    }
                },
            });
        }
        for (const [i, button] of (f.pc_buttons ?? []).slice(0, 3).entries()) {
            if (button.trigger?.trim()) {
                custom.push({
                    label: button.label?.trim() || `${words.pc_button} ${i + 1}`,
                    title: button.label?.trim() || button.trigger,
                    onTap: () => {
                        void pcSend(host, f, button.trigger.trim());
                    },
                });
            }
        }
    }
    return {
        id: `devices:${f.id}`,
        anchor: { floorId, furnitureId: f.id },
        icon: '🖥️',
        title: f.name || words.pc,
        live: status,
        liveColor: online === true ? '#59c79c' : '#92a1b3',
        status: { icon: '●', text: status },
        main: { text: status, sub: 'WinCtrl' },
        buttons,
        ...(custom.length ? { chips: [{ title: 'WinCtrl', items: custom }] } : {}),
        ...(busy ? { hint: { text: words.busy } } : {}),
    };
}
