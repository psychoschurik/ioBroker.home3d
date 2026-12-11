import test from 'node:test';
import assert from 'node:assert/strict';
import {
    alignNorth,
    alignShift,
    buildingAt,
    buildingHeights,
    clipLineToCircle,
    clipToCircle,
    featuresFromFile,
    fromOverpass,
    lengthOf,
    mapToPlan,
    onPlan,
    planToMap,
    signedArea,
    stitchRings,
    surroundingsOf,
    toLatLon,
    toMetres,
    woodTrees,
    type Vec2,
} from '../frontend/vendor-ext/surroundings-data';

const LAT = 49;
const LON = 8.4;
/** A point so many metres east and north of the middle, as the map gives it. */
const at = (e: number, n: number): { lat: number; lon: number } => toLatLon(e, n, LAT, LON);
const near = (a: number, b: number, eps = 0.05): void => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('metres from the middle and back, and the turn of the map into the plan', () => {
    const p = at(30, -20);
    const [e, n] = toMetres(p.lat, p.lon, LAT, LON);
    near(e, 30, 0.001);
    near(n, -20, 0.001);
    // north up: east is right (+x), north is up (-z)
    assert.deepEqual(mapToPlan(10, 5, 0).map(v => Math.round(v * 1000) / 1000), [10, -5]);
    // north to the right (90°): north is +x, east is down (+z)
    const [x, z] = mapToPlan(10, 5, 90);
    near(x, 5, 1e-9);
    near(z, 10, 1e-9);
    // back again, with a shift
    const [e2, n2] = planToMap(...(mapToPlan(7, -3, 33, 2, 4) as [number, number]), 33, 2, 4);
    near(e2, 7, 1e-9);
    near(n2, -3, 1e-9);
});

test('a building, a road, a wood and a tree from an Overpass answer, cut to the circle', () => {
    const ring = (pts: [number, number][]): { lat: number; lon: number }[] => [...pts, pts[0]].map(([e, n]) => at(e, n));
    const json = {
        elements: [
            { type: 'node', id: 1, ...at(5, 5), tags: { natural: 'tree', leaf_type: 'needleleaved' } },
            { type: 'node', id: 2, ...at(500, 0), tags: { natural: 'tree' } },
            {
                type: 'way',
                id: 10,
                nodes: [1, 2, 3, 4, 1],
                geometry: ring([[20, 20], [32, 20], [32, 28], [20, 28]]),
                tags: { building: 'house', 'building:levels': '2', 'roof:colour': 'red' },
            },
            { type: 'way', id: 11, nodes: [5, 6], geometry: [at(-300, 0), at(300, 0)], tags: { highway: 'residential' } },
            { type: 'way', id: 12, nodes: [7, 8], geometry: [at(0, -10), at(0, 10)], tags: { highway: 'footway', tunnel: 'yes' } },
            { type: 'way', id: 13, nodes: [9, 10, 11, 12, 9], geometry: ring([[-500, -500], [500, -500], [500, -40], [-500, -40]]), tags: { landuse: 'forest' } },
            { type: 'way', id: 14, nodes: [9, 10, 11, 12, 9], geometry: ring([[-60, 40], [-40, 40], [-40, 60], [-60, 60]]), tags: { landuse: 'residential' } },
        ],
    };
    const s = surroundingsOf(fromOverpass(json, LAT, LON), { lat: LAT, lon: LON, radius: 100, source: 'osm', date: '2026-12-11T00:00:00Z' });
    assert.equal(s.buildings.length, 1);
    const b = s.buildings[0];
    assert.equal(b.id, 'w10');
    // two storeys, a gable roof over 8 m width at 38°
    assert.equal(b.h, 6);
    assert.ok(b.roof && b.roof > 2.5 && b.roof < 3.5, String(b.roof));
    assert.equal(b.roof_color, '#a84a3a');
    // the road is cut to the circle; the footway in a tunnel and the residential zone are left out
    assert.equal(s.roads.length, 1);
    assert.equal(s.roads[0].k, 'minor');
    near(Math.abs(s.roads[0].p[0]), 100, 0.15);
    // the forest is cut to the circle: an area below the middle, not reaching above it
    assert.equal(s.areas.length, 1);
    assert.equal(s.areas[0].k, 'wood');
    const ns = s.areas[0].p.filter((_, i) => i % 2 === 1);
    assert.ok(Math.max(...ns) <= -39.9 && Math.min(...ns) >= -100.1);
    // the tree within the circle, a needle tree; the one 500 m away is not
    assert.deepEqual(s.trees, [5, 5]);
    assert.deepEqual(s.conifers, [0]);
    // a wood gets its trees when it is drawn, all inside it
    const trees = woodTrees(s.areas[0]);
    assert.ok(trees.length > 50);
    assert.ok(trees.every(([, n]) => n < -39));
});

test('a multipolygon is stitched from its ways, its hole kept', () => {
    const outer: Vec2[][] = [
        [[0, 0], [10, 0], [10, 10]],
        [[0, 10], [0, 0]],
        [[10, 10], [0, 10]],
    ];
    const rings = stitchRings(outer);
    assert.equal(rings.length, 1);
    assert.equal(rings[0].length, 4);
    near(Math.abs(signedArea(rings[0])), 100, 1e-9);
});

test('heights: given, by storeys, by kind; a roof on posts', () => {
    const box: Vec2[] = [[0, 0], [10, 0], [10, 8], [0, 8]];
    assert.deepEqual(buildingHeights({ building: 'garage' }, box), { h: 3, roof: 0, min: 0 });
    assert.equal(buildingHeights({ building: 'apartments' }, box).h, 12);
    const tall = buildingHeights({ building: 'house', height: '9 m', 'roof:shape': 'gabled', 'roof:height': '3' }, box);
    assert.deepEqual(tall, { h: 6, roof: 3, min: 0 });
    const flat = buildingHeights({ building: 'yes', 'roof:shape': 'flat', 'building:levels': '3' }, box);
    assert.deepEqual(flat, { h: 9, roof: 0, min: 0 });
    const roof = buildingHeights({ building: 'roof', height: '5' }, box);
    assert.equal(roof.h, 5);
    assert.ok(roof.min > 4.5);
    assert.equal(lengthOf('40 ft')?.toFixed(2), '12.19');
    assert.equal(lengthOf('12,5'), 12.5);
    assert.equal(lengthOf('high'), null);
});

test('clipping to the circle', () => {
    const sq: Vec2[] = [[-200, -200], [200, -200], [200, 200], [-200, 200]];
    const c = clipToCircle(sq, 50);
    near(Math.abs(signedArea(c)), Math.PI * 2500, 60);
    const pieces = clipLineToCircle([[-100, 0], [0, 0], [100, 0], [100, 10]], 50);
    assert.equal(pieces.length, 1);
    near(pieces[0][0][0], -50, 1e-9);
    near(pieces[0][pieces[0].length - 1][0], 50, 1e-9);
    // a segment passing through the circle with both ends outside
    const through = clipLineToCircle([[-100, 10], [100, 10]], 50);
    assert.equal(through.length, 1);
});

test('the house of the map laid onto the plan, north from its walls', () => {
    // the house in the map: 12 × 8 m, turned 30° (counter-clockwise, seen from above), its middle 4 m east of the point
    const a = (30 * Math.PI) / 180;
    const turn = ([e, n]: Vec2): Vec2 => [4 + e * Math.cos(a) - n * Math.sin(a), e * Math.sin(a) + n * Math.cos(a)];
    const pts: Vec2[] = ([[-6, -4], [6, -4], [6, 4], [-6, 4]] as Vec2[]).map(turn);
    const sur = surroundingsOf(
        [
            { id: 'w1', tags: { building: 'house' }, outer: [pts] },
            { id: 'w2', tags: { building: 'house' }, outer: [([[30, 30], [40, 30], [40, 40], [30, 40]] as Vec2[]).map(turn)] },
        ],
        { lat: LAT, lon: LON, radius: 100, source: 'file', date: '' },
    );
    const house = buildingAt(sur, 0, 0);
    assert.equal(house?.id, 'w1');
    // the plan: the same house along x, from (0, 0) to (12, 8)
    const rooms: Vec2[][] = [[[0, 0], [12, 0], [12, 8], [0, 8]]];
    const north = alignNorth(house!, rooms, 0);
    // its long side runs 30° north of east: the map turned 30° clockwise lays it along x, north points to 30°
    assert.equal(north, 30);
    const shift = alignShift(house!, rooms, north!);
    assert.ok(shift);
    // laid on: the map's house stands on the plan, the other one not
    assert.ok(onPlan(house!, rooms, north!, shift.dx, shift.dz));
    assert.ok(!onPlan(sur.buildings.find(b => b.id === 'w2')!, rooms, north!, shift.dx, shift.dz));
    const corners = house!.p.length / 2;
    let fit = 0;
    for (let i = 0; i < corners; i++) {
        const [x, z] = mapToPlan(house!.p[i * 2], house!.p[i * 2 + 1], north!, shift.dx, shift.dz);
        fit = Math.max(fit, Math.min(...rooms[0].map(([rx, rz]) => Math.hypot(rx - x, rz - z))));
    }
    assert.ok(fit < 0.15, `corners off by ${fit}`);
});

test('a file: OSM XML and GeoJSON', () => {
    const p = [at(0, 0), at(10, 0), at(10, 10), at(0, 10)];
    const xml = `<?xml version="1.0"?><osm version="0.6">
        ${p.map((q, i) => `<node id="${i + 1}" lat="${q.lat}" lon="${q.lon}"/>`).join('\n')}
        <way id="7"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="building" v="garage"/><tag k="name" v="A &amp; B"/></way>
    </osm>`;
    const fx = featuresFromFile(xml, LAT, LON);
    assert.equal(fx.length, 1);
    assert.equal(fx[0].id, 'w7');
    assert.equal(fx[0].tags.name, 'A & B');
    assert.equal(fx[0].outer?.[0].length, 4);
    const geo = JSON.stringify({
        type: 'FeatureCollection',
        features: [
            { type: 'Feature', id: 'way/8', properties: { highway: 'service' }, geometry: { type: 'LineString', coordinates: p.map(q => [q.lon, q.lat]) } },
            { type: 'Feature', properties: { natural: 'tree' }, geometry: { type: 'Point', coordinates: [p[1].lon, p[1].lat] } },
        ],
    });
    const fg = featuresFromFile(geo, LAT, LON);
    assert.equal(fg[0].id, 'w8');
    assert.equal(fg[0].line?.length, 4);
    near(fg[1].point![0], 10, 0.01);
});
