/** Build-time integration; keep the imported 3D source unchanged. */
const patches: [string, string, string][] = [
    [
        'components/fun-packs.ts',
        '    const change = (id: string, patch: Partial<Pet>) => set((p) => (p.list = p.list.map((x) => (x.id === id ? { ...x, ...patch } : x))));\n    return html`<section class="fp3d-fun">\n      <p class="fp3d-sub">${this.t("fun_intro_settings")}</p>\n      ${shown.map((f) =>\n        f === "fun_halloween"\n          ? this.renderHalloween(unlocked.has(f))\n',
        '    const change = (id: string, patch: Partial<Pet>) => set((p) => (p.list = p.list.map((x) => (x.id === id ? { ...x, ...patch } : x))));\n    return html`<section class="fp3d-fun">\n      <p class="fp3d-sub">${this.t("fun_intro_settings")}</p>\n      ${this.renderKuzya()}\n      ${shown.map((f) =>\n        f === "fun_halloween"\n          ? this.renderHalloween(unlocked.has(f))\n',
    ],
    [
        'components/fun-packs.ts',
        '   * A fun pack not installed yet: connected, it is already in the customer account and waits among the packs above;\n   * not connected, a free customer account brings it (key by e-mail after the address is confirmed).\n   */\n  private renderFunLocked(icon: string, name: string, feature: string) {\n    const connected = !!this._connected;\n    return html`<div class="fp3d-ext-feature">\n',
        '   * A fun pack not installed yet: connected, it is already in the customer account and waits among the packs above;\n   * not connected, a free customer account brings it (key by e-mail after the address is confirmed).\n   */\n  private renderKuzya() {\n    return html`<div class="fp3d-ext-feature fp3d-ext-on">\n      <b>🧹 Домовёнок Кузя</b><span class="fp3d-sub">${this.t("kuzya_description")}</span>\n      ${this.isAdmin && this.building ? html`<label class="fp3d-check"><input type="checkbox" .checked=${this.building.settings.kuzya?.on === true} @change=${(e: Event) => { const on = (e.target as HTMLInputElement).checked; this.editPlan(b => { b.settings.kuzya = { ...b.settings.kuzya, on }; }); }} /> ${this.t("kuzya_toggle")}</label>` : nothing}\n      <span class="fp3d-sub">${this.t("kuzya_hint")}</span>\n    </div>`;\n  }\n\n  private renderFunLocked(icon: string, name: string, feature: string) {\n    const connected = !!this._connected;\n    return html`<div class="fp3d-ext-feature">\n',
    ],
    [
        'components/view3d.ts',
        '  /** Fun pack "Halloween": the ghost floating through the house now and then. */\n  private ghost: { update(b: Building): void; dispose(): void } | null = null;\n  private ghostLoading = false;\n  private walkKeys: ((e: KeyboardEvent) => void) | null = null;\n  /** The outline of the room one walks in (its glass cards show). */\n  private walkRoomPts: [number, number][] | null = null;\n',
        '  /** Fun pack "Halloween": the ghost floating through the house now and then. */\n  private ghost: { update(b: Building): void; dispose(): void } | null = null;\n  private ghostLoading = false;\n  private kuzya: { update(b: Building): void; dispose(): void } | null = null;\n  private kuzyaLoading = false;\n  private walkKeys: ((e: KeyboardEvent) => void) | null = null;\n  /** The outline of the room one walks in (its glass cards show). */\n  private walkRoomPts: [number, number][] | null = null;\n',
    ],
    [
        'components/view3d.ts',
        '    this.petsFor = null;\n    this.ghost?.dispose();\n    this.ghost = null;\n    this.unlistenReplay?.();\n    this.unlistenReplay = null;\n    this.unwatchDiag?.();\n',
        '    this.petsFor = null;\n    this.ghost?.dispose();\n    this.ghost = null;\n    this.kuzya?.dispose();\n    this.kuzya = null;\n    this.unlistenReplay?.();\n    this.unlistenReplay = null;\n    this.unwatchDiag?.();\n',
    ],
    [
        'components/view3d.ts',
        '      this.syncDevices(true);\n      void this.syncPets();\n      void this.syncGhost();\n      this.viewer.setFloor(this.floorId, false);\n      if (this.roomId) this.viewer.selectRoom(this.roomId);\n    } catch (err) {\n',
        '      this.syncDevices(true);\n      void this.syncPets();\n      void this.syncGhost();\n      void this.syncKuzya();\n      this.viewer.setFloor(this.floorId, false);\n      if (this.roomId) this.viewer.selectRoom(this.roomId);\n    } catch (err) {\n',
    ],
    [
        'components/view3d.ts',
        '    }\n    if (changed.has("building") || changed.has("packs") || changed.has("petsOn")) void this.syncPets();\n    if (changed.has("building") || changed.has("packs") || changed.has("ghostOn")) void this.syncGhost();\n    if (changed.has("startView") && changed.get("startView") !== undefined) {\n      v.setStartView(this.startViewOf());\n      if (this.floorId === null) v.resetView();\n',
        '    }\n    if (changed.has("building") || changed.has("packs") || changed.has("petsOn")) void this.syncPets();\n    if (changed.has("building") || changed.has("packs") || changed.has("ghostOn")) void this.syncGhost();\n    if (changed.has("building")) void this.syncKuzya();\n    if (changed.has("startView") && changed.get("startView") !== undefined) {\n      v.setStartView(this.startViewOf());\n      if (this.floorId === null) v.resetView();\n',
    ],
    [
        'components/view3d.ts',
        '  }\n\n  /** Fun pack "Halloween": while it is unlocked and the ghost switched on, it floats through the house now and then. */\n  private async syncGhost(): Promise<void> {\n    const b = this.building;\n    const on = !!b && hasFeature("fun_halloween") && b.settings.halloween?.ghost !== false && this.ghostOn !== false;\n',
        '  }\n\n  /** Fun pack "Halloween": while it is unlocked and the ghost switched on, it floats through the house now and then. */\n  private async syncKuzya(): Promise<void> {\n    if (!this.viewer || !this.building?.settings.kuzya?.on) {\n      this.kuzya?.dispose(); this.kuzya = null; return;\n    }\n    if (this.kuzya) { this.kuzya.update(this.building); return; }\n    if (this.kuzyaLoading) return;\n    this.kuzyaLoading = true;\n    try {\n      const [fun, mod] = await Promise.all([loadFun(), load3d()]);\n      // A switch-off or disconnected view during the asynchronous bundle load must not start a new actor.\n      if (!this.isConnected || !this.viewer || this.kuzya || !this.building?.settings.kuzya?.on) return;\n      this.kuzya = fun.startKuzya({\n        lib: mod.funLib, viewer: this.viewer as never, building: this.building,\n        makeMap: id => {\n          const b = this.building!; const floor = b.floors.find(f => f.id === id)!;\n          const shut = new Set<string>();\n          for (const o of floor.openings) if (o.type === "door" && o.contact && this.hass?.states[o.contact]?.state === "off") shut.add(o.id);\n          return fun.petMap(mod.FloorMap, b, floor, shut, fun.obstaclesOf(floor, (f, item) => mountBase(f, item)));\n        },\n        base: (floorId, itemId) => { const floor = this.building!.floors.find(f => f.id === floorId)!; return mountBase(floor, floor.furniture.find(f => f.id === itemId)!); },\n      });\n    } catch (error) { console.error("3D Home: Кузя failed to load", error); }\n    finally { this.kuzyaLoading = false; }\n  }\n\n  private async syncGhost(): Promise<void> {\n    const b = this.building;\n    const on = !!b && hasFeature("fun_halloween") && b.settings.halloween?.ghost !== false && this.ghostOn !== false;\n',
    ],
    [
        'fun/entry.ts',
        '// The fun packs\' bundle (pets now, seasonal extras later): loaded only when a fun pack is unlocked and switched on.\nexport { startPets, type PetsController, type PetsContext } from "./pets.ts";\nexport { startGhost, type GhostController, type GhostContext } from "./ghost.ts";\n',
        '// The fun packs\' bundle (pets now, seasonal extras later): loaded only when a fun pack is unlocked and switched on.\nexport { startPets, type PetsController, type PetsContext } from "./pets.ts";\nexport { startGhost, type GhostController, type GhostContext } from "./ghost.ts";\n\nexport { startKuzya } from "../../../frontend/vendor-ext/kuzya.ts";\nexport { petMap, obstaclesOf } from "./pets.ts";\n',
    ],
    [
        'fun/pets.ts',
        ' * tables, cabinets, beds. Lamps, rugs and what hangs on a wall stay out (a place on the sofa is still reached, with a\n * hop at the end).\n */\nfunction obstaclesOf(floor: Floor, base: (floor: Floor, f: Furniture) => number): Obstacle[] {\n  return floor.furniture\n    .filter((f) => f.h >= 0.25 && base(floor, f) < 0.3 && !/lamp|light|leuchte|rug|carpet|teppich|(^|_)mat($|_)|parking|stellplatz/.test(itemOf(f.type)))\n    .map((f) => {\n',
        ' * tables, cabinets, beds. Lamps, rugs and what hangs on a wall stay out (a place on the sofa is still reached, with a\n * hop at the end).\n */\nexport function obstaclesOf(floor: Floor, base: (floor: Floor, f: Furniture) => number): Obstacle[] {\n  return floor.furniture\n    .filter((f) => f.h >= 0.25 && base(floor, f) < 0.3 && !/lamp|light|leuchte|rug|carpet|teppich|(^|_)mat($|_)|parking|stellplatz/.test(itemOf(f.type)))\n    .map((f) => {\n',
    ],
    [
        'model.ts',
        '  person_look?: "figure" | "pin" | "off" | null;\n  /** Fun pack "Halloween": the ghost that floats through the house now and then (on unless switched off). */\n  halloween?: { ghost?: boolean } | null;\n  /** Fun pack "Winter & Christmas": fairy lights along the eaves, snow on roof and lawn, the New Year\'s firework (winter.ts). */\n  winter?: { roof_lights?: boolean; roof_entity?: string | null; roof_color?: boolean; roof_outline?: boolean; snow?: boolean; firework?: boolean } | null;\n  /** Plan lock: rooms, walls, doors, windows and outdoor areas cannot be moved by accident. */\n',
        '  person_look?: "figure" | "pin" | "off" | null;\n  /** Fun pack "Halloween": the ghost that floats through the house now and then (on unless switched off). */\n  halloween?: { ghost?: boolean } | null;\n  /** Домовёнок Кузя, a 50 cm decorative house spirit. Opt-in per project. */\n  kuzya?: { on?: boolean } | null;\n  /** Fun pack "Winter & Christmas": fairy lights along the eaves, snow on roof and lawn, the New Year\'s firework (winter.ts). */\n  winter?: { roof_lights?: boolean; roof_entity?: string | null; roof_color?: boolean; roof_outline?: boolean; snow?: boolean; firework?: boolean } | null;\n  /** Plan lock: rooms, walls, doors, windows and outdoor areas cannot be moved by accident. */\n',
    ],
    [
        'i18n.ts',
        '  fun_intro_settings: "Kostenlose Extras zum Spaß – für jeden mit Kundenkonto. Installiert werden sie unter Erweiterungen bei den Packs; hier stellst du sie ein.",',
        '  kuzya_description: "Ein etwa 50 cm großer Hausgeist: Er läuft durchs Haus, klettert auf Sofas und Stühle und kehrt mit seinem Besen.",\n  kuzya_toggle: "Кузя anzeigen",\n  kuzya_hint: "Taucht an verschiedenen Orten auf sichtbaren Etagen auf.",\n  fun_intro_settings: "Kostenlose Extras zum Spaß – für jeden mit Kundenkonto. Installiert werden sie unter Erweiterungen bei den Packs; hier stellst du sie ein.",',
    ],
    [
        'i18n.ts',
        '  fun_intro_settings: "Free extras for fun – for everyone with a customer account. They are installed under Extensions among the packs; here you set them.",',
        '  kuzya_description: "A little house spirit, about 50 cm tall: he wanders, climbs sofas and chairs, and sweeps with his broom.",\n  kuzya_toggle: "Show Кузя",\n  kuzya_hint: "Appears in different places on visible floors.",\n  fun_intro_settings: "Free extras for fun – for everyone with a customer account. They are installed under Extensions among the packs; here you set them.",',
    ],
];

export function kuzyaPatch(name: string, code: string): string {
    for (const [file, before, after] of patches) {
        if (file !== name) {
            continue;
        }
        if (!code.includes(before)) {
            throw new Error(`Кузя integration anchor missing: ${file}`);
        }
        code = code.replace(before, after);
    }
    return code;
}
