import type { StateObject } from "../frontend/model";
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { discover } from "../frontend/entities";
test("object tree preserves channels, stable IDs and same-prefix siblings", async () => {
  const { makeTree, visibleNodes } = await import("../frontend/object-tree.js");
  const items = [
    { id: "a", path: "hm-rpc.0.abc.STATE" },
    { id: "b", path: "hm-rpc.0.abcd.STATE" },
    { id: "c", path: "zigbee.0.lamp.state" },
  ];
  const tree = makeTree(items);
  assert.equal(visibleNodes(tree, new Set()).length, 2);
  const rows = visibleNodes(tree, new Set(), true);
  assert.deepEqual(
    rows.filter((x) => x.node.item).map((x) => x.node.item!.id),
    ["a", "b", "c"],
  );
  assert.equal(rows.find((x) => x.node.id === "hm-rpc.0")!.node.count, 2);
});
test("search combines words, role and room and supports every result", async () => {
  const { matches, makeTree, visibleNodes } =
    await import("../frontend/object-tree.js");
  const item = {
    id: "x",
    path: "alias.0.living.temperature",
    label: "Wohnzimmer",
    role: "value.temperature",
    room: "enum.rooms.living",
  };
  assert.ok(
    matches(item, "wohn temp", "value.temperature", "enum.rooms.living"),
  );
  assert.ok(!matches(item, "wohn", "switch", ""));
  const items = Array.from({ length: 500 }, (_, i) => ({
    ...item,
    id: String(i),
    path: `test.0.channel${i}.value`,
  }));
  assert.equal(
    visibleNodes(makeTree(items), new Set(), true).filter((x) => x.node.item)
      .length,
    500,
  );
});
test("values show their unit when they are numbers", async () => {
  const { display } = await import("../frontend/object-tree.js");
  assert.equal(display(21.5, "°C"), "21.5 °C");
  assert.equal(display("60", "%"), "60 %");
  assert.equal(display(-3, "W"), "-3 W");
  assert.equal(display(true, "%"), "true");
  assert.equal(display("on", "%"), "on");
  assert.equal(display("unavailable", "°C"), "unavailable");
  assert.equal(display(12, undefined), "12");
  assert.equal(display({ a: 1 }, "x"), '{"a":1}');
});
test("discovery exposes object metadata but masks secret previews", () => {
  const obj = (id: string, role: string, type: string): StateObject => ({
    _id: id,
    type: "state",
    common: { name: id, role, type, read: true },
  });
  const result = discover(
    {
      "device.0.token": obj("device.0.token", "text", "string"),
      "device.0.temp": obj("device.0.temp", "value.temperature", "number"),
      "3d-home.0.storage": obj("3d-home.0.storage", "json", "string"),
    },
    {},
    { "device.0.token": { val: "private" }, "device.0.temp": { val: 22 } },
  );
  assert.equal(result.length, 2);
  assert.equal(result[0]._meta!.value, "••••");
  assert.equal(result[1]._meta!.role, "value.temperature");
  assert.equal(result[1]._meta!.value, 22);
});
test("distributed frontend contains no original developer web destinations", () => {
  const bundles = fs.readdirSync("www/vendor").filter((f) => f.endsWith(".js"));
  assert.ok(bundles.length, "no bundles in www/vendor: run `npm run build` first");
  for (const file of bundles) {
    const text = fs.readFileSync(`www/vendor/${file}`, "utf8");
    assert.doesNotMatch(
      text,
      /https?:\/\/(?:[a-z0-9-]+\.)*mastershort\.de|https?:\/\/github\.com\/Mastershort\/home3d|https?:\/\/discord\.gg\/SSdVVFsev7/i,
      file,
    );
  }
  // the MIT copyright of the 3D frontend is kept in NOTICE, which ships with the package
  assert.ok(fs.readFileSync("NOTICE", "utf8").includes("Copyright (c) 2026 Mastershort"));
  assert.ok(JSON.parse(fs.readFileSync("package.json", "utf8")).files.includes("NOTICE"));
});

test("rebuilt locating bundle retains custom element registration", () => {
  const bundle = fs.readFileSync("www/vendor/home3d-locate.js", "utf8");
  // the minifier may write the name with "…" or `…`
  assert.match(bundle, /customElements\.define\(["'`]fp3d-locate-setup["'`]/);
});
test("devices and channels show their names, sort by them and are found by them", async () => {
  const { makeTree, visibleNodes, titleOf, folderNames, matches } =
    await import("../frontend/object-tree.js");
  const folders = new Map([
    ["zigbee.0.000d6f0014bb5e33", { name: "Plug Wohnzimmer", type: "device" }],
    ["zigbee.0.00158d0002741d24", { name: "Fridge Keller", type: "device" }],
    ["zigbee.0.aaaa", { name: "", type: "device" }],
  ]);
  const items = [
    { id: "a", path: "zigbee.0.000d6f0014bb5e33.state", label: "On/off state of the switch" },
    { id: "b", path: "zigbee.0.000d6f0014bb5e33.available", label: "Available" },
    { id: "c", path: "zigbee.0.00158d0002741d24.state", label: "On/off state of the switch" },
    { id: "d", path: "zigbee.0.aaaa.state", label: "State" },
  ];
  const rows = visibleNodes(makeTree(items, folders), new Set(), true);
  const devices = rows.filter((r) => r.depth === 2).map((r) => titleOf(r.node));
  // the name, else the id part; sorted by what is shown
  assert.deepEqual(devices, ["aaaa", "Fridge Keller", "Plug Wohnzimmer"]);
  const plug = rows.find((r) => r.node.id === "zigbee.0.000d6f0014bb5e33")!;
  assert.equal(plug.node.folder!.type, "device");
  // its datapoints by their names: Available before On/off
  const below = rows.filter((r) => r.node.item?.path.startsWith("zigbee.0.000d6f0014bb5e33."));
  assert.deepEqual(below.map((r) => r.node.item!.id), ["b", "a"]);
  // the search finds a datapoint by the name of its device
  assert.equal(folderNames(items[0].path, folders), "Plug Wohnzimmer");
  assert.ok(matches(items[0], "wohnzimmer state", "", "", folderNames(items[0].path, folders)));
  assert.ok(!matches(items[2], "wohnzimmer", "", "", folderNames(items[2].path, folders)));
  // without the names the tree is as before
  assert.equal(titleOf(visibleNodes(makeTree(items), new Set(), true)[2].node), "000d6f0014bb5e33");
});
test("icons are found as the object browser finds them, never on another host", async () => {
  const { iconOf } = await import("../frontend/object-tree.js");
  // a file in the admin folder of the object's adapter, served by web under /adapter/ (the page is /home3d/)
  assert.deepEqual(iconOf("zigbee.0.000d6f0014bb5e33", "img/plug.png"), { src: "../adapter/zigbee/img/plug.png" });
  assert.deepEqual(iconOf("zigbee.0.000d6f0014bb5e33", "/img/plug.png"), { src: "../adapter/zigbee/img/plug.png" });
  // an adapter or instance node: the instance's icon in the adapter's folder
  assert.deepEqual(iconOf("zigbee.0", "zigbee.png"), { src: "../adapter/zigbee/zigbee.png" });
  assert.deepEqual(iconOf("zigbee", "zigbee.png"), { src: "../adapter/zigbee/zigbee.png" });
  const svg = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
  assert.deepEqual(iconOf("alias.0.x", svg), { src: svg });
  assert.deepEqual(iconOf("0_userdata.0.x", "🔌"), { text: "🔌" });
  assert.equal(iconOf("zigbee.0.x", "https://example.com/a.png"), null);
  assert.equal(iconOf("zigbee.0.x", "//example.com/a.png"), null);
  assert.equal(iconOf("zigbee.0.x", "javascript:alert(1)"), null);
  assert.equal(iconOf("zigbee.0.x", ""), null);
  assert.equal(iconOf("zigbee.0.x", undefined), null);
});
