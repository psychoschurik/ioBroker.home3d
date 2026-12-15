/** Add AMS rendering through build hooks; the imported renderer remains unchanged on disk. */
export function bambuPatch(name: string, code: string, root: string): string {
    const replace = (before: string, after: string): void => {
        if (!code.includes(before)) {
            throw new Error(`Bambu AMS integration anchor missing: ${before}`);
        }
        code = code.replace(before, after);
    };
    if (name === 'viewer/viewer3d.ts') {
        code = `import { AmsLayer, type AmsSpec } from "${root}/frontend/vendor-ext/bambu-ams.ts";\n${code}`;
        replace(
            '  dispose(): void {',
            '  private fp3dAms = new AmsLayer();\n  fp3dSetAms(specs: AmsSpec[]): void { this.fp3dAms.set(specs); this.invalidate(); }\n  dispose(): void {\n    this.fp3dAms.dispose();',
        );
        replace(
            '    this.fp3dSkyMoving = moving && !this.lowQuality;',
            '    this.fp3dAms.update(this.root, this.floorMap);\n    this.fp3dSkyMoving = moving && !this.lowQuality;',
        );
    }
    if (name === 'components/view3d.ts') {
        replace(
            '<b style=${styled(r.color)}>${r.value}</b>',
            '<b style=${styled(r.color)}>${fp3dAmsDot(r)}${r.value}</b>',
        );
        code = `import { bambuColors, filamentDot as fp3dAmsDot } from "${root}/frontend/vendor-ext/bambu-controls.ts";\n${code}`;
        replace(
            '    v.fp3dSetModels(',
            `    v.fp3dSetAms(b.floors.flatMap(fl => fl.furniture
      .filter(f => f.type === "pack:home3d.printers:bambu_x1c" && (f as any).print_ams !== false)
      .map(f => ({ id: f.id, floor: fl.id, x: f.x, z: f.z, y: mountBase(fl, f),
        rotation: f.rotation ?? 0, w: f.w, d: f.d, h: f.h, mirror: !!f.mirror,
        colors: bambuColors(this.sceneHost(hass, b), f) }))));
    v.fp3dSetModels(`,
        );
    }
    return code;
}
