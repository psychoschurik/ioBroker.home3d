import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three';

export interface AmsSpec {
    id: string;
    floor: string;
    x: number;
    z: number;
    y: number;
    rotation: number;
    w: number;
    d: number;
    h: number;
    mirror: boolean;
    colors: (string | null)[];
}

/** AMS enclosure with four horizontal reels; metres, sitting on top of a standard X1C. */
export function buildAms(colors: (string | null)[]): Group {
    const g = new Group();
    const add = (geometry: BufferGeometry, color: string, x: number, y: number, z: number, opacity = 1): Mesh => {
        const mesh = new Mesh(
            geometry,
            new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }),
        );
        mesh.position.set(x, y, z);
        g.add(mesh);
        return mesh;
    };
    const box = (
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
        color: string,
        opacity = 1,
    ): void => {
        add(new BoxGeometry(w, h, d), color, x, y, z, opacity);
    };
    box(0.367, 0.024, 0.283, 0, 0.012, 0, '#363c42');
    box(0.367, 0.028, 0.018, 0, 0.038, 0.133, '#aeb8bf');
    for (const x of [-0.177, 0.177]) {
        box(0.013, 0.184, 0.283, x, 0.116, 0, '#434c53');
    }
    box(0.35, 0.17, 0.012, 0, 0.109, -0.135, '#434c53');
    for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.082;
        const reel = add(new CylinderGeometry(0.079, 0.079, 0.058, 24), colors[i] ?? '#888e94', x, 0.108, 0.004);
        reel.rotation.z = Math.PI / 2;
        for (const dx of [-0.032, 0.032]) {
            const flange = add(new CylinderGeometry(0.091, 0.091, 0.006, 24), '#cbd0d1', x + dx, 0.108, 0.004);
            flange.rotation.z = Math.PI / 2;
            const hub = add(new CylinderGeometry(0.023, 0.023, 0.008, 16), '#424a50', x + dx * 1.15, 0.108, 0.004);
            hub.rotation.z = Math.PI / 2;
        }
        box(0.013, 0.006, 0.015, x, 0.054, 0.133, colors[i] ?? '#888e94');
    }
    // Smoked transparent lid: the actual reel colours remain visible from above and the front.
    box(0.367, 0.006, 0.283, 0, 0.224, 0, '#91aeb9', 0.18);
    box(0.35, 0.17, 0.004, 0, 0.139, 0.14, '#91aeb9', 0.12);
    return g;
}

function dispose(g: Group): void {
    g.traverse(o => {
        if (o instanceof Mesh) {
            o.geometry.dispose();
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            ms.forEach(m => m.dispose());
        }
    });
    g.removeFromParent();
}

export class AmsLayer {
    private readonly items = new Map<string, { group: Group; colors: string }>();
    private specs: AmsSpec[] = [];
    set(specs: AmsSpec[]): void {
        this.specs = specs;
    }
    update(root: Group, floors: ReadonlyMap<string, { group: Group; o: number }>): void {
        const keep = new Set<string>();
        for (const spec of this.specs) {
            keep.add(spec.id);
            const colors = JSON.stringify(spec.colors);
            let item = this.items.get(spec.id);
            if (item && item.colors !== colors) {
                dispose(item.group);
                this.items.delete(spec.id);
                item = undefined;
            }
            if (!item) {
                item = { group: buildAms(spec.colors), colors };
                this.items.set(spec.id, item);
                root.add(item.group);
            }
            const floor = floors.get(spec.floor),
                g = item.group;
            g.visible = !!floor?.group.visible && floor.o >= 0.3;
            g.position.set(spec.x, (floor?.group.position.y ?? 0) + spec.y + spec.h, spec.z);
            // Same transform as the procedural furniture (front is local +z).
            g.rotation.y = (-spec.rotation * Math.PI) / 180;
            g.scale.set(((spec.mirror ? -1 : 1) * spec.w) / 0.389, spec.h / 0.457, spec.d / 0.389);
        }
        for (const [id, item] of this.items) {
            if (!keep.has(id)) {
                dispose(item.group);
                this.items.delete(id);
            }
        }
    }
    dispose(): void {
        for (const item of this.items.values()) {
            dispose(item.group);
        }
        this.items.clear();
        this.specs = [];
    }
}
