/** Apply lifecycle hooks without editing the imported frontend. */
export function pcPatch(name: string, code: string, root: string): string {
    if (name !== 'components/view3d.ts') {
        return code;
    }
    const replace = (before: string, after: string): void => {
        if (!code.includes(before)) {
            throw new Error(`PC monitor integration anchor missing: ${before}`);
        }
        code = code.replace(before, after);
    };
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
