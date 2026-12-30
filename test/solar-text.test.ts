import assert from 'node:assert/strict';
import test from 'node:test';
import { solarTextBox } from '../frontend/vendor-ext/solar-text';

type V3 = [number, number, number];

/** A module of 1 × 2 m lying flat, `c` modules along the eave (x) and `r` up the slope (-z). */
const module = (r: number, c: number): V3[] => [
    [c, 3, -2 * r],
    [c + 1, 3, -2 * r],
    [c + 1, 3, -2 * r - 2],
    [c, 3, -2 * r - 2],
];
const rows = (...counts: number[]): V3[][] =>
    counts.flatMap((n, r) => Array.from({ length: n }, (_, c) => module(r, c)));
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a full field: its middle and its whole size', () => {
    const box = solarTextBox(rows(4, 4));
    near(box.center.x, 2);
    near(box.center.z, -2);
    near(box.lu, 4);
    near(box.lv, 4);
});

test('a longer row counts only with its modules', () => {
    const box = solarTextBox(rows(5, 5, 7));
    near(box.center.x, (5 * 2.5 + 5 * 2.5 + 7 * 3.5) / 17);
    near(box.lu, (5 * 5 + 5 * 5 + 7 * 7) / 17);
    // five columns of three modules, two of one
    near(box.lv, (15 * 6 + 2 * 2) / 17);
});

test('a hole between modules counts as filled, a corner left out does not', () => {
    const all = rows(4, 4, 4);
    const hole = solarTextBox(
        all.filter((_, i) => i !== 5),
        [all[5]],
    );
    near(hole.center.x, 2);
    near(hole.center.z, -3);
    near(hole.lu, 4);
    near(hole.lv, 6);
    const corner = solarTextBox(all.slice(0, 11), [all[11]]);
    assert.ok(corner.center.x < 2 && corner.lu < 4 && corner.lv < 6);
});

test('the writing stays on the modules of the shorter rows', () => {
    // the middle lies at 2.91, the two rows of five end at 5: the box is no wider than twice what is left
    const box = solarTextBox(rows(5, 5, 7));
    assert.ok(box.along * 0.96 <= 2 * (5 - box.center.x) + 0.04, `${box.along}`);
    assert.ok(box.along > 3.5);
    // a full field keeps its 85 %
    near(solarTextBox(rows(4, 4)).along, 3.4);
});
