/** Bambu Lab X1C, dimensions from the manufacturer's X1-Carbon technical specifications (389 × 389 × 457 mm). */
interface Part {
    shape: 'box' | 'cyl';
    x: number;
    z: number;
    w: number;
    d: number;
    y: number;
    h: number;
    color: string;
    screen?: boolean;
    axis?: 'x' | 'y' | 'z';
}
const box = (
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    h: number,
    color: string,
    screen = false,
): Part => ({ shape: 'box', x, z, w, d, y, h, color, ...(screen ? { screen: true } : {}) });
const parts: Part[] = [
    box(0, 0, 1, 1, 0.03, 0.09, '#45494d'),
    box(-0.475, 0, 0.05, 1, 0.12, 0.8, '#b6babd'),
    box(0.475, 0, 0.05, 1, 0.12, 0.8, '#b6babd'),
    box(0, -0.475, 0.9, 0.05, 0.12, 0.8, '#4b5055'),
    box(0, 0, 1, 1, 0.92, 0.075, '#a6abad'),
    box(0, 0.01, 0.78, 0.74, 0.995, 0.005, '#303d44'),
    // Dark inner cavity, silver door frame, glass represented by an open view into the chamber.
    box(-0.43, 0.47, 0.035, 0.04, 0.12, 0.79, '#30343a'),
    box(0.43, 0.47, 0.035, 0.04, 0.12, 0.79, '#30343a'),
    box(0, 0.47, 0.86, 0.04, 0.12, 0.035, '#30343a'),
    box(0, 0.47, 0.86, 0.04, 0.875, 0.035, '#30343a'),
    box(0.36, 0.495, 0.035, 0.025, 0.43, 0.2, '#161b21'),
    box(-0.29, 0.45, 0.3, 0.1, 0.81, 0.16, '#171c22'),
    box(-0.29, 0.506, 0.25, 0.008, 0.835, 0.11, '#4b9da9', true),
    box(0, -0.02, 0.72, 0.72, 0.28, 0.025, '#bca568'),
    box(0, -0.02, 0.74, 0.74, 0.25, 0.03, '#292e32'),
    box(0, -0.14, 0.85, 0.025, 0.76, 0.025, '#aeb6bd'),
    box(0, 0.06, 0.85, 0.025, 0.76, 0.025, '#aeb6bd'),
    box(-0.1, -0.04, 0.19, 0.24, 0.64, 0.15, '#252b31'),
    box(-0.1, 0.086, 0.1, 0.014, 0.68, 0.07, '#dadbda'),
    box(-0.1, -0.04, 0.025, 0.025, 0.61, 0.03, '#ae8553'),
];
for (const x of [-0.38, 0.38]) {
    parts.push(box(x, -0.32, 0.018, 0.018, 0.12, 0.72, '#d0d3d4'));
    for (const z of [-0.38, 0.38]) {
        parts.push(box(x, z, 0.16, 0.16, 0, 0.03, '#20262b'));
    }
}
export const BAMBU_PACK = {
    id: 'home3d.printers',
    name: 'ioBroker · 3D-Drucker',
    publisher: 'ioBroker',
    licensee: null,
    release: 1,
    instance: null,
    items: [
        {
            id: 'bambu_x1c',
            name: {
                de: 'Bambu Lab X1C · 3D-Drucker',
                en: 'Bambu Lab X1C · 3D printer',
                ru: 'Bambu Lab X1C · 3D-принтер',
            },
            size: [0.389, 0.389, 0.457] as [number, number, number],
            electric: true,
            mount: 'surface' as const,
            parts,
            group: 'tech',
            room: ['office', 'utility'],
            tags: ['bambu', 'bambulab', 'x1c', 'x1 carbon', 'printer', '3d drucker', '3d принтер'],
            symbol: [{ shape: 'rect' as const, x: 0, z: 0, w: 1, d: 1, fill: true }],
        },
    ],
};

export const PRINTER_POINTS = {
    print_status: 'gcode_state',
    print_progress: 'mc_percent',
    print_remaining: 'mc_remaining_time',
    print_nozzle: 'nozzle_temper',
    print_bed: 'bed_temper',
    print_layer: 'layer_num',
    print_layers: 'total_layer_num',
    print_job: 'subtask_name',
    print_file: 'gcode_file',
    print_finish: 'finishTime',
    print_name: 'name',
    print_stop: 'control.stop',
    print_error: 'print_error',
    print_pause: 'control.pause',
    print_resume: 'control.resume',
    print_color_1: 'ams.ams.0.tray.0.tray_color',
    print_color_2: 'ams.ams.0.tray.1.tray_color',
    print_color_3: 'ams.ams.0.tray.2.tray_color',
    print_color_4: 'ams.ams.0.tray.3.tray_color',
    print_type_1: 'ams.ams.0.tray.0.tray_type',
    print_type_2: 'ams.ams.0.tray.1.tray_type',
    print_type_3: 'ams.ams.0.tray.2.tray_type',
    print_type_4: 'ams.ams.0.tray.3.tray_type',
    print_stream: 'ipcam.rtsp_url',
} as const;
export type PrinterRole = keyof typeof PRINTER_POINTS;
export const PRINTER_TEXT: Record<string, Record<string, string>> = {
    de: {
        print_file: 'Druckdatei',
        print_finish: 'Fertig um',
        print_name: 'Druckername',
        print_stop: 'Auftrag abbrechen',
        print_stop_confirm: 'Druckauftrag wirklich abbrechen? Der laufende Druck wird beendet.',
        print_type_1: 'AMS 1 · Filamenttyp',
        print_type_2: 'AMS 2 · Filamenttyp',
        print_type_3: 'AMS 3 · Filamenttyp',
        print_type_4: 'AMS 4 · Filamenttyp',
        print_stream: 'Livestream-Datenpunkt',
        print_color_1: 'AMS 1 · Filamentfarbe',
        print_color_2: 'AMS 2 · Filamentfarbe',
        print_color_3: 'AMS 3 · Filamentfarbe',
        print_color_4: 'AMS 4 · Filamentfarbe',
        printer: 'Bambu Lab X1C',
        print_status: 'Druckstatus',
        print_progress: 'Fortschritt',
        print_remaining: 'Restzeit (min)',
        print_nozzle: 'Düse',
        print_bed: 'Druckbett',
        print_layer: 'Schicht',
        print_layers: 'Schichten gesamt',
        print_job: 'Druckauftrag',
        print_error: 'Druckfehler',
        print_pause: 'Druck pausieren',
        print_resume: 'Druck fortsetzen',
        printing: 'Druckt',
        paused: 'Pausiert',
        finished: 'Fertig',
        idle: 'Bereit',
        failed: 'Fehler',
        unknown: 'Unbekannt',
        prepare: 'Vorbereitung',
    },
    en: {
        print_file: 'Print file',
        print_finish: 'Finish time',
        print_name: 'Printer name',
        print_stop: 'Cancel print',
        print_stop_confirm: 'Cancel this print job? The current print will be stopped.',
        print_type_1: 'AMS 1 · Filament type',
        print_type_2: 'AMS 2 · Filament type',
        print_type_3: 'AMS 3 · Filament type',
        print_type_4: 'AMS 4 · Filament type',
        print_stream: 'Livestream datapoint',
        print_color_1: 'AMS 1 · Filament colour',
        print_color_2: 'AMS 2 · Filament colour',
        print_color_3: 'AMS 3 · Filament colour',
        print_color_4: 'AMS 4 · Filament colour',
        printer: 'Bambu Lab X1C',
        print_status: 'Print status',
        print_progress: 'Progress',
        print_remaining: 'Remaining (min)',
        print_nozzle: 'Nozzle',
        print_bed: 'Bed',
        print_layer: 'Layer',
        print_layers: 'Total layers',
        print_job: 'Print job',
        print_error: 'Print error',
        print_pause: 'Pause print',
        print_resume: 'Resume print',
        printing: 'Printing',
        paused: 'Paused',
        finished: 'Finished',
        idle: 'Ready',
        failed: 'Error',
        unknown: 'Unknown',
        prepare: 'Preparing',
    },
    ru: {
        print_file: 'Файл печати',
        print_finish: 'Завершение',
        print_name: 'Имя принтера',
        print_stop: 'Отменить печать',
        print_stop_confirm: 'Отменить задание? Текущая печать будет остановлена.',
        print_type_1: 'AMS 1 · Тип филамента',
        print_type_2: 'AMS 2 · Тип филамента',
        print_type_3: 'AMS 3 · Тип филамента',
        print_type_4: 'AMS 4 · Тип филамента',
        print_stream: 'Поток камеры',
        print_color_1: 'AMS 1 · Цвет филамента',
        print_color_2: 'AMS 2 · Цвет филамента',
        print_color_3: 'AMS 3 · Цвет филамента',
        print_color_4: 'AMS 4 · Цвет филамента',
        printer: 'Bambu Lab X1C',
        print_status: 'Состояние печати',
        print_progress: 'Прогресс',
        print_remaining: 'Осталось (мин)',
        print_nozzle: 'Сопло',
        print_bed: 'Стол',
        print_layer: 'Слой',
        print_layers: 'Всего слоёв',
        print_job: 'Задание',
        print_error: 'Ошибка печати',
        print_pause: 'Приостановить',
        print_resume: 'Продолжить',
        printing: 'Печать',
        paused: 'Пауза',
        finished: 'Завершено',
        idle: 'Готов',
        failed: 'Ошибка',
        unknown: 'Неизвестно',
        prepare: 'Подготовка',
    },
};
export function printerPhase(state: string | undefined): string {
    return (
        (
            {
                RUNNING: 'printing',
                PAUSE: 'paused',
                FINISH: 'finished',
                IDLE: 'idle',
                FAILED: 'failed',
                PREPARE: 'prepare',
                SLICING: 'prepare',
                INIT: 'prepare',
            } as Record<string, string>
        )[state?.toUpperCase() ?? ''] ?? 'unknown'
    );
}
export function printerRoot(id: unknown): string | null {
    return typeof id === 'string' ? (id.match(/^(bambulab\.\d+\.[^.]+)\./)?.[1] ?? null) : null;
}

/** Bambu reports RRGGBBAA; the spool stays opaque even for transparent filament. */
export function filamentColor(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const hex = value.trim().replace(/^#/, '');
    return /^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex) ? `#${hex.slice(0, 6).toLowerCase()}` : null;
}

/** Local browser date/time, accepting the adapter's ISO value and epoch seconds/milliseconds. */
export function printerFinish(value: unknown, language: string): string | null {
    if (typeof value !== 'string' && typeof value !== 'number') {
        return null;
    }
    const text = String(value).trim();
    if (!text || /^(unknown|unavailable|null|none)$/i.test(text)) {
        return null;
    }
    const n = Number(text);
    const date = Number.isFinite(n) ? new Date(n > 0 && n < 1e12 ? n * 1000 : n) : new Date(text);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= 0) {
        return null;
    }
    return date.toLocaleString(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}
