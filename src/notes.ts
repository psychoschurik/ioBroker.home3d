// The objects and values below `home3d.0.notes`: per project how many notes of its plans are due, which, and the next
// one to come. Whether a note is due is decided by the same code as on the page (frontend/vendor-ext/notes.ts). Pure:
// main.ts writes them and asks again on every new day.
import { dueNotes, notesOf, validDay, type PlacedNote } from '../frontend/vendor-ext/notes.js';
import { pointInPolygon } from 'home3d:plan';
import type { Project } from './counts.js';
import { projectName, type ObjectDef } from './objects.js';

export const NOTES = 'notes';

type Name = ioBroker.StringOrTranslated;

const FOLDER_NAME: Name = {
    en: 'Notes and tasks in the floor plans',
    de: 'Notizen und Aufgaben in den Grundrissen',
    ru: 'Заметки и задачи на планах',
    pt: 'Notas e tarefas nas plantas',
    nl: 'Notities en taken in de plattegronden',
    fr: 'Notes et tâches dans les plans',
    it: 'Note e attività nelle planimetrie',
    es: 'Notas y tareas en los planos',
    pl: 'Notatki i zadania na planach',
    uk: 'Нотатки та завдання на планах',
    'zh-cn': '平面图中的便签和任务',
};

interface NoteValues {
    due: PlacedNote[];
    next: PlacedNote | null;
}

const common = (type: 'number' | 'string', role: string, name: Name): ioBroker.StateCommon => ({
    name,
    type,
    role,
    read: true,
    write: false,
    def: type === 'number' ? 0 : '',
});

/** "Filter wechseln (Keller)": the room unless the title says it already. */
function spoken(n: PlacedNote): string {
    const title = n.title || '?';
    const room = n.room?.name;
    return room && !title.toLowerCase().includes(room.toLowerCase()) ? `${title} (${room})` : title;
}

const STATES: Record<string, { common: ioBroker.StateCommon; value(v: NoteValues): ioBroker.StateValue }> = {
    due: {
        common: common('number', 'value', {
            en: 'Tasks that are due',
            de: 'Fällige Aufgaben',
            ru: 'Задачи, срок которых наступил',
            pt: 'Tarefas a fazer',
            nl: 'Taken die nu moeten gebeuren',
            fr: 'Tâches à faire',
            it: 'Attività in scadenza',
            es: 'Tareas pendientes',
            pl: 'Zadania do wykonania',
            uk: 'Завдання, термін яких настав',
            'zh-cn': '到期的任务',
        }),
        value: v => v.due.length,
    },
    dueNames: {
        common: common('string', 'text', {
            en: 'Which tasks are due',
            de: 'Welche Aufgaben fällig sind',
            ru: 'Какие задачи пора выполнить',
            pt: 'Que tarefas há a fazer',
            nl: 'Welke taken nu moeten gebeuren',
            fr: 'Quelles tâches sont à faire',
            it: 'Quali attività sono in scadenza',
            es: 'Qué tareas están pendientes',
            pl: 'Które zadania są do wykonania',
            uk: 'Які завдання час виконати',
            'zh-cn': '哪些任务到期',
        }),
        value: v => v.due.map(spoken).join(', '),
    },
    nextDate: {
        common: common('string', 'date', {
            en: 'Day of the next task (YYYY-MM-DD)',
            de: 'Tag der nächsten Aufgabe (JJJJ-MM-TT)',
            ru: 'День следующей задачи (ГГГГ-ММ-ДД)',
            pt: 'Dia da próxima tarefa (AAAA-MM-DD)',
            nl: 'Dag van de volgende taak (JJJJ-MM-DD)',
            fr: 'Jour de la prochaine tâche (AAAA-MM-JJ)',
            it: 'Giorno della prossima attività (AAAA-MM-GG)',
            es: 'Día de la próxima tarea (AAAA-MM-DD)',
            pl: 'Dzień następnego zadania (RRRR-MM-DD)',
            uk: 'День наступного завдання (РРРР-ММ-ДД)',
            'zh-cn': '下一个任务的日期 (YYYY-MM-DD)',
        }),
        value: v => v.next?.note.due ?? '',
    },
    nextName: {
        common: common('string', 'text', {
            en: 'The next task to come',
            de: 'Die nächste kommende Aufgabe',
            ru: 'Следующая предстоящая задача',
            pt: 'A próxima tarefa',
            nl: 'De volgende taak',
            fr: 'La prochaine tâche',
            it: 'La prossima attività',
            es: 'La próxima tarea',
            pl: 'Następne zadanie',
            uk: 'Наступне завдання',
            'zh-cn': '下一个任务',
        }),
        value: v => (v.next ? spoken(v.next) : ''),
    },
};

/** The objects of the projects by their ID (without the namespace), parents first. */
export function noteObjects(projects: ReadonlyMap<string, Project>): Map<string, ObjectDef> {
    const out = new Map<string, ObjectDef>([[NOTES, { type: 'folder', common: { name: FOLDER_NAME } }]]);
    for (const [id, project] of projects) {
        out.set(`${NOTES}.${id}`, { type: 'channel', common: { name: projectName(id, project) } });
        for (const [key, s] of Object.entries(STATES)) {
            out.set(`${NOTES}.${id}.${key}`, { type: 'state', common: s.common });
        }
    }
    return out;
}

/** The values of a project's states by their ID (without the namespace) on a day. */
export function noteValues(id: string, project: Project, today: string): Map<string, ioBroker.StateValue> {
    const all = project.plans.flatMap(p => notesOf(p.building as any, pointInPolygon));
    const due = dueNotes(all, today);
    const later = all
        .filter(n => validDay(n.note.due) && !due.includes(n))
        .sort((a, b) => a.note.due!.localeCompare(b.note.due!) || a.title.localeCompare(b.title));
    const values: NoteValues = { due, next: later[0] ?? null };
    return new Map(Object.entries(STATES).map(([key, s]) => [`${NOTES}.${id}.${key}`, s.value(values)]));
}
