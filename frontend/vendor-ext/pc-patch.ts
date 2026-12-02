/** Apply lifecycle hooks without editing the imported frontend. */
export function pcPatch(name: string, code: string, root: string): string {
    const replace = (before: string, after: string): void => {
        if (!code.includes(before)) {
            throw new Error(`PC monitor integration anchor missing: ${before}`);
        }
        code = code.replace(before, after);
    };
    if (name === 'viewer/furniture.ts') {
        replace(
            '    const inset = Math.min(0.02, (x1 - x0) * 0.05);',
            '    const inset = f.type === "pack:home3d.computers:pc_monitor" ? 0 : Math.min(0.02, (x1 - x0) * 0.05);',
        );
        return code;
    }
    if (name === 'viewer/viewer3d.ts') {
        replace(
            '    const { w, h } = screenPictureSize(r.x1 - r.x0, r.y1 - r.y0, aspect);',
            '    const { w, h } = f.type === "pack:home3d.computers:pc_monitor" ? { w: r.x1 - r.x0, h: r.y1 - r.y0 } : screenPictureSize(r.x1 - r.x0, r.y1 - r.y0, aspect);',
        );
        return code;
    }
    if (name !== 'components/view3d.ts') {
        return code;
    }
    code = `import { pcTick } from "${root}/frontend/vendor-ext/pc-controls.ts";\n${code}`;
    replace(
        '  connectedCallback(): void {',
        '  private pcTimer?: ReturnType<typeof setInterval>;\n  connectedCallback(): void {',
    );
    replace(
        '    super.connectedCallback();',
        `    super.connectedCallback();
    this.pcTimer ??= setInterval(() => {
      if (this.isConnected && this.hass && this.building && !this.replay && !this.ro && !document.hidden) {
        void pcTick(this.sceneHost(this.hass, this.building));
      }
    }, 5000);`,
    );
    replace(
        '    super.disconnectedCallback();',
        '    super.disconnectedCallback();\n    clearInterval(this.pcTimer);\n    this.pcTimer = undefined;',
    );
    return code;
}
