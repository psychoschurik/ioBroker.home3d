/** A desktop monitor with a stand; linked through ioBroker, never direct HTTP from the browser. */
export const PC_PACK = {
    id: 'home3d.computers',
    name: 'ioBroker · Computer',
    publisher: 'ioBroker',
    licensee: null,
    release: 1,
    instance: null,
    items: [
        {
            id: 'pc_monitor',
            name: {
                de: 'Computerbildschirm · WinCtrl',
                en: 'Computer monitor · WinCtrl',
                ru: 'Монитор компьютера · WinCtrl',
            },
            size: [0.62, 0.2, 0.46] as [number, number, number],
            electric: true,
            mount: 'surface' as const,
            group: 'tech',
            room: ['office', 'kids'],
            tags: ['pc', 'computer', 'monitor', 'bildschirm', 'winctrl', 'wake on lan'],
            parts: [
                { shape: 'box' as const, x: 0, z: 0, w: 0.56, d: 0.9, y: 0, h: 0.035, color: '#292f38' },
                { shape: 'box' as const, x: 0, z: -0.12, w: 0.09, d: 0.14, y: 0.035, h: 0.26, color: '#697581' },
                { shape: 'box' as const, x: 0, z: 0, w: 1, d: 0.14, y: 0.25, h: 0.75, color: '#222932' },
                {
                    shape: 'box' as const,
                    x: 0,
                    z: 0.077,
                    w: 0.95,
                    d: 0.012,
                    y: 0.29,
                    h: 0.67,
                    color: '#235679',
                    screen: true,
                },
                { shape: 'box' as const, x: 0.43, z: 0.077, w: 0.012, d: 0.016, y: 0.266, h: 0.008, color: '#71c6bb' },
            ],
            symbol: [
                { shape: 'rect' as const, x: 0, z: 0, w: 1, d: 0.16, fill: true },
                { shape: 'rect' as const, x: 0, z: -0.2, w: 0.5, d: 0.5 },
            ],
        },
    ],
};
export const PC_POINTS = {
    pc_online: 'info.connection',
    pc_command: 'command',
    pc_status: 'status',
    pc_response: 'response',
    pc_last_command: 'lastCommand',
} as const;
export type PcRole = keyof typeof PC_POINTS | 'pc_wake' | 'pc_picture';
export function pcRoot(id: unknown): string | null {
    return typeof id === 'string'
        ? (id.match(/^(winctrl\.\d+)\.(?:info\.connection|command|status|response|lastCommand)$/)?.[1] ?? null)
        : null;
}
export const PC_TEXT: Record<string, Record<string, string>> = {
    de: {
        pc_restart: 'WinCtrl-Trigger: Neustart',
        restart: 'PC neu starten',
        confirm_restart: 'PC jetzt neu starten? Nicht gespeicherte Arbeit kann verloren gehen.',
        pc_button: 'Eigener Knopf',
        pc_label: 'Beschriftung',
        pc_action: 'WinCtrl-Trigger',
        pc_status: 'WinCtrl-Ausführungsstatus',
        pc_response: 'WinCtrl-Rückgabewert',
        pc_last_command: 'Zuletzt ausgeführter WinCtrl-Trigger',
        pc_picture: 'Screenshot-Datenpunkt (Bild-URL oder Base64)',
        pc_capture: 'Screenshot alle 60 Sekunden anfordern',
        pc_capture_trigger: 'WinCtrl-Trigger: Screenshot',
        pc_capture_hint:
            'Benötigt eine eingerichtete Screenshot-Aktion in WinCtrl. Bild als Daten-URL zurückgeben oder einen eigenen Screenshot-Datenpunkt verknüpfen. Läuft bei geöffneter, sichtbarer 3D-Ansicht; pausiert bei nicht erreichbarem PC oder laufendem Befehl.',
        busy: 'WinCtrl führt einen Befehl aus',
        capture_missing: 'Screenshot: Trigger, Status und Bildquelle verknüpfen.',
        failed: 'WinCtrl-Befehl fehlgeschlagen',
        capture_wait: 'Warte auf Screenshot',
        pc: 'Computer',
        pc_online: 'WinCtrl-Verbindung',
        pc_wake: 'Wake-on-LAN',
        pc_command: 'WinCtrl-Befehlsdatenpunkt',
        pc_trigger: 'WinCtrl-Trigger: PC herunterfahren',
        pc_hint:
            'Genau den in WinCtrl eingerichteten Trigger eintragen (eine Zeile). Wake-on-LAN mit einem beschreibbaren WOL-Button verbinden.',
        online: 'Erreichbar',
        offline: 'Nicht erreichbar',
        unknown: 'Status unbekannt',
        wake: 'PC einschalten (Wake-on-LAN)',
        shutdown: 'PC herunterfahren',
        confirm: 'PC jetzt herunterfahren? Nicht gespeicherte Arbeit kann verloren gehen.',
        missing: 'Herunterfahren-Trigger im Editor eintragen.',
    },
    en: {
        pc_restart: 'WinCtrl restart trigger',
        restart: 'Restart PC',
        confirm_restart: 'Restart the PC now? Unsaved work may be lost.',
        pc_button: 'Custom button',
        pc_label: 'Label',
        pc_action: 'WinCtrl trigger',
        pc_status: 'WinCtrl execution status',
        pc_response: 'WinCtrl return value',
        pc_last_command: 'Last WinCtrl trigger',
        pc_picture: 'Screenshot datapoint (image URL or Base64)',
        pc_capture: 'Request screenshot every 60 seconds',
        pc_capture_trigger: 'WinCtrl screenshot trigger',
        pc_capture_hint:
            'Requires a configured screenshot action in WinCtrl. Return an image data URL or link a separate screenshot datapoint. Runs while the 3D view is open and visible; pauses if the PC is unreachable or a command is running.',
        busy: 'WinCtrl is executing a command',
        capture_missing: 'Screenshot: link trigger, status and image source.',
        failed: 'WinCtrl command failed',
        capture_wait: 'Waiting for screenshot',
        pc: 'Computer',
        pc_online: 'WinCtrl connection',
        pc_wake: 'Wake-on-LAN',
        pc_command: 'WinCtrl command datapoint',
        pc_trigger: 'WinCtrl shutdown trigger',
        pc_hint: 'Enter the exact trigger configured in WinCtrl (one line). Link Wake-on-LAN to a writable WOL button.',
        online: 'Reachable',
        offline: 'Unreachable',
        unknown: 'Unknown status',
        wake: 'Wake PC (Wake-on-LAN)',
        shutdown: 'Shut down PC',
        confirm: 'Shut down the PC now? Unsaved work may be lost.',
        missing: 'Enter the shutdown trigger in the editor.',
    },
    ru: {
        pc_restart: 'Триггер перезагрузки WinCtrl',
        restart: 'Перезагрузить ПК',
        confirm_restart: 'Перезагрузить компьютер? Несохранённые данные могут быть потеряны.',
        pc_button: 'Своя кнопка',
        pc_label: 'Название',
        pc_action: 'Триггер WinCtrl',
        pc_status: 'Состояние выполнения WinCtrl',
        pc_response: 'Результат WinCtrl',
        pc_last_command: 'Последний триггер WinCtrl',
        pc_picture: 'Снимок экрана (URL или Base64)',
        pc_capture: 'Запрашивать снимок каждые 60 секунд',
        pc_capture_trigger: 'Триггер снимка экрана WinCtrl',
        pc_capture_hint:
            'Настройте действие снимка экрана в WinCtrl. Верните data URL изображения или подключите отдельную точку снимка. Работает в открытом видимом 3D-виде; при недоступном ПК или выполнении команды приостанавливается.',
        busy: 'WinCtrl выполняет команду',
        capture_missing: 'Снимок: укажите триггер, состояние и источник изображения.',
        failed: 'Ошибка команды WinCtrl',
        capture_wait: 'Ожидание снимка экрана',
        pc: 'Компьютер',
        pc_online: 'Соединение WinCtrl',
        pc_wake: 'Wake-on-LAN',
        pc_command: 'Точка команд WinCtrl',
        pc_trigger: 'Триггер выключения WinCtrl',
        pc_hint:
            'Введите точный триггер из WinCtrl (одна строка). Для Wake-on-LAN выберите доступную для записи кнопку WOL.',
        online: 'Доступен',
        offline: 'Недоступен',
        unknown: 'Состояние неизвестно',
        wake: 'Включить ПК (Wake-on-LAN)',
        shutdown: 'Выключить ПК',
        confirm: 'Выключить компьютер? Несохранённые данные могут быть потеряны.',
        missing: 'Укажите триггер выключения в редакторе.',
    },
};
export function pcOnline(value: string | undefined): boolean | null {
    if (/^(on|true|1|connected)$/i.test(value ?? '')) {
        return true;
    }
    if (/^(off|false|0|disconnected)$/i.test(value ?? '')) {
        return false;
    }
    return null;
}
