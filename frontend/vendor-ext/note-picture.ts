// The library's picture of a note (furniture type "note"), drawn by the viewer's bundle (patch `houseNotes` in tasks.ts).
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';

/** A yellow sheet with a red pin in it. */
export function notePreview(w: number, d: number): Group {
    const g = new Group();
    const s = Math.min(w, d);
    const sheet = new Mesh(new BoxGeometry(s, s * 0.03, s), new MeshBasicMaterial({ color: 0xffd54a }));
    sheet.rotation.y = 0.2;
    g.add(sheet);
    for (const [i, len] of [0.62, 0.7, 0.4].entries()) {
        const line = new Mesh(
            new BoxGeometry(s * len, s * 0.005, s * 0.035),
            new MeshBasicMaterial({ color: 0xb98a10 }),
        );
        line.position.set((len - 0.7) * s * 0.5, s * 0.02, (0.05 + i * 0.13) * s);
        sheet.add(line);
    }
    const needle = new Mesh(
        new CylinderGeometry(s * 0.012, s * 0.012, s * 0.22),
        new MeshBasicMaterial({ color: 0xc8ccd4 }),
    );
    needle.position.set(0, s * 0.11, -s * 0.28);
    const head = new Mesh(new SphereGeometry(s * 0.085, 20, 14), new MeshBasicMaterial({ color: 0xe5484d }));
    head.position.set(0, s * 0.26, -s * 0.28);
    g.add(needle, head);
    return g;
}
