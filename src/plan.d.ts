/**
 * The device logic of the 3D view (src-www/src/devices.ts and model.ts with the patches of tasks.ts), bundled into the
 * process by `buildBackend` in tasks.ts: which datapoints belong to a window, whether it is open, what a lamp is. The
 * process judges the plan with the same code as the page.
 */
declare module 'home3d:plan' {
    import type { OpeningLinks, PlanTools } from '../frontend/vendor-ext/up-input.js';

    export const entityAreaId: PlanTools<any>['entityAreaId'];
    export const entityName: PlanTools<any>['entityName'];
    export const openingState: PlanTools<any>['openingState'];
    export function openingEntities(hass: any, floors: readonly any[]): Map<string, OpeningLinks>;
    /** Whether a piece of furniture is a lamp. */
    export function isLamp(type: string): boolean;
    export function pointInPolygon(p: readonly [number, number], points: readonly (readonly number[])[]): boolean;
    /** Fills in the fields an older plan lacks (in place). */
    export function normalizeBuilding(building: any): any;
}
