# Older changes
## 0.30.0 (2026-12-28)

- (ticaki) Style "Homely real": a sliding door of glass in an outer wall lets the daylight in, as a door of glass does, and a front door with glass through its panel. No shader warning on Windows (Direct3D) any more.
- (ticaki) A closed door of glass between two rooms lets the light through like an open door: the light of the lamps in every style, and the daylight in "Homely real".
- (ticaki) Sunlight: with "Sunlight on walls and doors too" the sun also shines through the glass of a front door with glass, and on through a door of glass behind it into the next room. The house's own shade on the windows is worked out faster in a large house.
- (ticaki) Furniture packs: 138 pieces no longer flicker when the camera moves (wall fireplace, painting with picture light, mats, glass wall, pellet boiler, dishwashers and others). Two parts of a different colour shared a face; they now lie 2 mm apart, less in a thin mat.
- (ticaki) Wall light: two more forms under "Form" in the editor. "Light panel": the whole face glows, in any size (a panel of 120 × 30 cm on the wall). "Indirect, up and down": a white housing with a strip of light on its top and one below; it lights the wall above and below it and hardly the room, and of the light itself nothing is seen from the front. Neither shows the point of light of the wall light with a shade.
- (ticaki) LED strip: "One line of light (COB)" in the editor. Such a strip glows as one line and shows no points of light in 3D, for accents on furniture and devices.
- (ticaki) Solar field on the ground: "Fill face" no longer makes a field of 69260 modules that hangs the browser. The ground has no edges to fill, so the button is off there, and a field never has more modules than the form takes (40 rows of 60). A plan saved with such a field opens again; set its rows and columns once to repair it.

## 0.29.0 (2026-12-27)

- (tt-tom17) District heating station: the pipes inside the house. A riser where the station stands, through every floor, and from it a branch to each radiator along the floor and up to its foot, flow red and return blue; shown while a floor is open. The new piece "Service shaft" (library "heating", 0.30 × 0.30 × 2.50 m, a clear duct whose media show inside) moves the riser: placed on the station's floor, the trunk runs from the station to it and the pipes go up there; placed on another floor, they come up at it. The shaft knows which media run through it (heating, electricity, water, data, as checks in the editor); today only the heating uses it, the plan keeps the others. Trunk and every branch can be laid by hand in the energy tool, like a cable, under "<station> → <radiator>". The pipes to a radiator that does not heat rest, and the riser runs only towards floors where one heats. A floor at the same height as the station's hangs on the station itself; the pipes belong to the first station of the house; a pack's radiators (towel radiator, tall design radiator) get a branch too; choosing a heating line in the energy tool takes the plan to its floor.
- (ticaki) Sunlight through windows: the house itself shades them. Under the eaves, below a balcony or behind another part of the house a window gets less sun or none, and its patch in the room is cut where the shade lies on the glass. With "Sunlight on walls and doors too", not on the tablet level.
- (ticaki) With the same switch the sun also shines through a door of glass in an outer wall, and a window that is no rectangle lets it in through its own shape: a gable window's triangle, glass up under the roof, a porthole.
- (ticaki) New style "Homely real" (⚙ → 🎨): nothing is brightened. Every room is only as light as the sky outside, its windows, blinds, open doors and lamps make it: warm in the morning and evening, cold under clouds, dark at night but for the lamps. The style follows the sun by itself.

## 0.28.0 (2026-12-27)

- (bluefox) 3D view: the contact or tilt sensor of a window or door shows "open"/"closed" in a room's list also without a device class; a contact with the role `sensor.contact` showed "free" like a motion sensor (#22)
- (ticaki) The soft shadow on the floor along the walls: a short piece of wall between a door and a corner no longer casts a dark bar into the room, and beside doors the shadow runs out softly. Corners at any other angle than a right one no longer show dark wedges.
- (ticaki) New furniture "Frame for sockets and switches (55 mm)": one to four fields, horizontal or vertical, in the wall or surface-mounted. Each field is a Schuko socket, a switch, a double switch, a dimmer, a blind switch, a double network socket, an aerial socket, a blank cover, a cavity wall box flush with the wall (for a relay behind it, without a frame) or a device of Homematic IP (HmIP-BSL with its two lights, HmIP-WRC6, HmIP-WTH and HmIP-STHD with the values on their display, HmIP-STH), and is linked to its own device.
- (ticaki) A light whose colour datapoint is a list of colour names (signal lamps of Homematic IP) shows the right colour; a colour picked freely becomes the nearest of them.
- (ticaki) Sunlight through windows and roof windows also falls on walls and doors and through open doors into the next room, and through the sidelights of a front door; a low sun, whose light meets a wall before it reaches the floor, showed nothing before. "Sunlight on walls and doors too" in the settings switches it off; on the tablet level it stays off, and on a boat with a compass it is off until switched on there.
- (ticaki) The patches of sunlight on the floor end in a straight line at the walls; before, their edges there were stepped.
- (ticaki) Editor, ⚙ Settings → Weather & warnings: a light sensor outside (lx, lux or W/m²), e.g. of a weather station, says how strongly the sun shines through the windows. Without one the clouds of the weather entity decide, as before.

## 0.27.0 (2026-12-26)

- (bluefox) Editor: every datapoint field of a glass card (start, pause, battery, the rooms of a robot vacuum …) and of the other modules has the button "ioBroker …", which chooses the datapoint in the object browser and connects it at once
- (bluefox) Robot vacuums: a Dreame cleans a single room from its glass card; its room's checkbox chosen at "Clean room" becomes a button that selects the map, ticks only this room and starts

## 0.26.0 (2026-12-26)

- (bluefox) Editor: "⚙ Settings → 📍 Find" lists all furniture and devices of every floor with their room and a search field; a click switches to the floor, selects the piece, brings it to the middle and lets an orange ring blink around it (a robot vacuum under a table is found again)
- (bluefox) Robot vacuums: the state of a Dreame (`status.state` or `status.status` of the adapter dreame) is read by its own numbers, no longer by those of a Roborock; "charging completed" now counts as docked, washing, drying and emptying let the station light blink

## 0.25.0 (2026-12-26)

- (bluefox) Robot vacuums: the map of a Dreame (adapter dreame with "Get Map" switched on, `map.mergedCloud`) can be aligned with the floor plan at its dock like that of a Roborock; the instance converts its positions into the plan, on the floor the robot was on while aligning (#20)

## 0.24.0 (2026-12-25)

- (bluefox) Robot vacuums: the map of a Roborock can be aligned with the floor plan at its dock (by the shape of the rooms, or moved, turned, sized and mirrored by hand); the adapter's instance then converts every position from the map into the plan and writes it to `home3d.0.robots`, so the robot drives where it really is (#20)

## 0.23.0 (2026-12-25)

- (bluefox) Boats: a lamp or a light strip over a berth with a tank under it switches again; before, a tap within a metre of the tank opened the tank
- (bluefox) Warnings can be acknowledged with ✓: an acknowledged warning disappears on every screen and shows again only once it was OK and reports an alarm again (new state `home3d.0.acknowledged`)
- (bluefox) `?quality=low` (or `high`, `auto`) in the address fixes the quality level of the 3D view, also in a kiosk browser that forgets its settings on a restart
- (bluefox) Floors at the same height (e.g. a floor of its own for the garden) stay together when the house view pulls the floors apart
- (bluefox) Own 3D objects: the shadow on the floor can be square, round or none
- (ticaki) Furniture builder: kitchen units. A base, wall or tall unit to the millimetre, its front row by row from top to bottom (drawers, doors, flaps, panels, open compartments, an oven, a dishwasher) with their heights, plinth, worktop with overhang and colour, a sink with a draining board or a hob, filler panels. The worktop and the plinth of one unit can go on over and under its neighbours, which then have none of their own, and into a corner. The help describes it step by step. A unit with an oven or a dishwasher shows its running time and "Done!" like the appliances.

## 0.22.0 (2026-12-25)

- (ticaki) Wall panel with display (NSPanel): "reachable" can also be linked with a datapoint that is on while the panel is not reachable (`info.unreachable`, role `indicator.maintenance.unreach`). The room's list of sensors then marks the panel only while it is offline, not all the time.
- (ticaki) The wall-hung toilets of the furniture library look like real ones: a bowl that hangs free of the floor, round at the front and narrowing downwards, with seat and lid at the usual height and a flush plate with two buttons. Placed ones change by themselves.
- (ticaki) Robot vacuum: with a position datapoint (JSON with `x`, `z`, `y` and `reference`, role `value.coordinates`) and optionally its direction, the robot in the 3D view drives where it really is, on the right floor, instead of in simulated lanes. While it reports `docked` it stands exactly in its dock. A button in the editor puts the dock where the robot stands, and the robot's parking position (X and Z) is shown there.
- (ticaki) Robot vacuum with station: besides the charging dock, a robot vacuum can have a tall station that empties it and washes its mop, with water tanks, a dust bag and a niche the robot parks in. A light bar shows its state: white while the robot is on its way, slowly blinking white while the station empties, washes or dries, red for a fault or maintenance, otherwise off; two optional datapoints tell that the station works or has a problem. It is in the furniture library, and "Model" changes a placed charging dock into it. The robot drives in and out at the front and cleans around the station.
- (ticaki) A robot vacuum without a position datapoint drives home in the 3D view when it is reported docked before it is drawn there, e.g. when it was carried back or "returning" was missed; before, it stopped where it was.
- (tt-tom17) New piece of furniture "District heating station": the cabinet where the heat network meets the house, with a glass card for flow and return temperature, the flow rate, the heat taken now, the meter reading and the house side (#3)
- (tt-tom17) The pipes of a district heating station can be laid by hand in the energy tool, like a cable (#3)
- (tt-tom17) New piece of furniture "District heating shaft": the cover outside where the pipes meet the network; the pipes end at it, so moving it moves their end (#3)
- (tt-tom17) The station and its shaft stand in the energy tool beside the meter and the grid point, where their pipes are laid (#3)

## 0.21.0 (2026-12-24)

- (bluefox) Technik: a Shelly battery device that sleeps between its reports (smoke, flood, H&T) no longer shows as unreachable right after each report. The Shelly adapter now writes "unreachable" together with "online" when such a device goes to sleep; both count only after 48 hours without a sign of life, as "online" did before.
- (bluefox) A deck hatch stands at its height ("Height" in the editor), e.g. on the coachroof or on the deck of an own 3D model, and opens there; before, it always stood on the floor and stayed hidden under such a deck.
- (bluefox) A boat's anchor is a Rocna now: a concave fluke with roll-bar, in true size, lying on the bow roller with its shank, hanging on the chain or dug into the seabed. The mounting height of the anchor in the editor sets the height of the roller.
- (bluefox) Anchor type in the editor: a Rocna (roll-bar), a Delta (plough) or the classic stock anchor, each lying in the roller, hanging and dug in as it does, with its own symbol in the plan.
- (bluefox) Flexible solar modules: a plan file can lay the modules of a field on a curved surface such as a boat's coachroof (`drape`: the heights of their corners), without frame and posts.
- (bluefox) Display for all devices: "For all devices" under ⚙ of the 3D view saves the display of this browser (room bar, walls, look, symbols, glass cards …) as the project's default. Every device takes it over once the next time it opens the page, a new tablet right away, and can change it on its own afterwards; "House default" brings it back at once (#12).
- (bluefox) Windows, doors and roof windows can have a name ("Kitchen window left"): their sensors, also those assigned by room, are named so in the room's list, under "What's up?", in the house check and in the counts, instead of the datapoint's name (#13).
- (bluefox) Furniture builder: "🛠 Build your own piece" at the top of the furniture library builds a cabinet (doors, drawers, plinth or feet, handles), a shelf, a table (square or round, on legs or a column), a lamp (floor, table, pendant or wall light) or a device with a screen, to your own measures in centimetres and in colours of your own, with a picture that follows every change. The pieces are kept in the pack "Own furniture" of the project, go along with its backup and floor plan files, and "Change in the builder" at a placed piece changes it everywhere it stands.
- (bluefox) More furniture: the library of the editor has some 600 more pieces in 24 packs (kitchen, bathroom, bedroom, kids' room, living room, office, home cinema, music, pets, building services, stairs, garden, workshop, vehicles, seasonal decoration and more), sorted by kind and found by room or search. They come with the adapter and need no internet.
- (bluefox) Sun hours: ⚙ Settings → ☀ Sun hours in the editor shows for a day (today, 21 March, 21 June, 21 December or any date) how long the sun shines straight through the windows of each room and onto the terrace, balcony and garden, with a strip of the day. The house shades itself with its walls, balconies and the eaves of its roof, and the houses and trees of the surroundings count when they are loaded. On a boat the heading of the compass counts, an open deck is lit like an area outside and a deck hatch lets the sun into the cabin below.
- (bluefox) 3D print: ⚙ Settings → 🧊 3D print (STL) in the editor saves the house as an STL file for a 3D printer, at 1:50, 1:87 (H0), 1:100, 1:160 (N) or 1:200: the walls with their doors and windows as openings, the floors, the stairs and the roof, in one piece or every floor on its own to lift off, furniture and outdoor areas on request. It shows the size and warns when a piece gets too big for most printers or the inner walls too thin to print.
- (bluefox) The plan on paper: a room's name and area no longer lie on the opening of a stair or on the stair itself.
- (ticaki) New window style "Gable window" for walls under the roof: a triangular or trapezoid window with a frame, from its sill up to the roof slope. Fixed glass, or a sash hung at its tall side (turn and tilt) or at the bottom (tilt) that follows the window contact and the tilt sensor.
- (ticaki) New furniture "Wall panel with display (NSPanel)": it hangs on the wall like a light switch, with a white or black housing. The display is bright while the panel is used, dim with the screensaver and dark while it is offline; a tap opens a menu with its two keys, which press a button or toggle a switch.

## 0.20.0 (2026-12-23)

- (bluefox) The adapter has a small process now. It writes how many windows, doors and gates are open and how many lights are on, with their names, per project and per floor to `home3d.0.counts`, also while no browser is open. The interface works without it as before. After the update, an administrator has to open the interface once, which switches an existing instance over.
- (bluefox) The editor checks the floor plan (⚙ Settings → 🔍 Check the plan): rooms that overlap or have gaps, doors and windows without a wall, devices that are no longer connected, datapoints that no longer exist, connected devices that are nowhere in the plan, furniture standing twice in the same place and more. Each finding can be shown in the plan, most can be repaired with one click, and what is meant to be like this can be left out.
- (bluefox) Notes in the house: a pin exactly where it belongs, with a text, a photo, a due day and a repetition ("every 6 months"), placed in the editor with a right click ("Note here") or from the library. From the due day on it is orange and listed in "What's up?" and under "Today in the household", "Done" sets the next date. The due tasks are also in `home3d.0.notes`, without an open browser.
- (bluefox) Plan versions: in ⚙ Settings → 💾 Backup the editor saves the plan under a name ("Before the renovation") and keeps it until it is deleted. Every version and restore point can be compared with the plan as it is now, as a list floor by floor and drawn over the plan. As the editor already said, a restore point is now kept while editing (at most every 10 minutes) and before every restore and import.
- (bluefox) Living area and the plan on paper: ⚙ Settings → 📐 Living area counts it room by room as the German Wohnflächenverordnung does (full from 2 m, half from 1 m under a roof slope, without stairs, balconies and terraces a quarter, cellars and garages not), each room and balcony can be set by hand. "Print the plan / PDF" puts every floor on a sheet at 1:100 with walls, doors, windows, stairs, furniture, the outer dimensions and the table of areas. The plan versions compare the living area counted the same way.
- (bluefox) Energy cables: the meter, an inverter and a home battery no longer get a consumer cable from the meter (#4), and the cables of an inverter and a wall battery meet the device at the height it is mounted, not always at 1.1 m (#5).
- (bluefox) Device cards: a part found by itself (e.g. the valve of a radiator) no longer comes from any device of the house when the device's own datapoints do not have it: beyond its own device only what is in the same room counts (#6).
- (ticaki) Roofs of several sections: a lower roof running into a higher one ends at its edge also under the gable overhang instead of sticking out below it. The fairy lights and the snow keep to the parts of each roof that show; they ran on through the rooms below.
- (ticaki) New furniture "Air purifier (round, standing)": a round purifier on the floor. While its fan runs, clean air rises from its top, thicker and faster with the stage, and the ring in its lid shows the air quality from a PM2.5 sensor (blue, green, orange, red); it is dark while the purifier is off. Its filter can be entered as the household's consumable.

## 0.19.0 (2026-12-19)

- (bluefox) The first start creates the project also when the server reports the missing data.json in a form the page did not understand (socket.io sends it as an empty object): the page stopped with an error and saved nothing.

## 0.18.0 (2026-12-17)

- (bluefox) A window whose contact reports closed is drawn closed, even if its tilt sensor or tilt angle sensor still reports tilted.
- (bluefox) A click on a car no longer switches its "at home" datapoint (the car drove away when that datapoint was writable): it opens the car's menu, or without car datapoints its details.

## 0.17.0 (2026-12-17)

- (bluefox) A connected device whose datapoint has since disappeared (e.g. renamed by its adapter) no longer blocks choosing datapoints for other devices ("Datapoint missing"); it shows as unavailable until it is connected again.
- (bluefox) Media players in "Connect devices" take the volume from the channel of their play state (an Echo's player volume, not its speak volume) and prefer the next/previous track buttons over the seek buttons.

## 0.16.0 (2026-12-16)

- (bluefox) Car at the wallbox: the cable also follows the car's own datapoints "Cable plugged in" and "Charging" (set in the car's settings) while the wallbox reports nothing that is understood. The wallbox status now also understands a writable "cable plugged in" flag, a 0/1 or true/false named after the cable, and texts such as "eingesteckt" or "nicht eingesteckt".

## 0.15.0 (2026-12-16)

- Bambu Lab X1C: AMS with four live or manually coloured reels and selectable RTSP/browser livestream.
- Printer card: configured printer name, print file, localized finishTime and a confirmed cancel-print action.
- AMS slots show a colour dot and the live filament type instead of a hex colour code.
- (bluefox) Choosing datapoints ("Geräte verbinden" and the datapoint of a field): the object tree shows the names and icons of devices, channels and folders as the object browser of ioBroker does (e.g. "Plug Wohnzimmer" instead of 000d6f0014bb5e33), the icons of the datapoints and adapters too, and whether each is a device, channel or folder, sorted by what it shows; the search also finds a datapoint by the name of its device or channel.

## 0.14.0 (2026-12-11)

- (bluefox) New lamps: ceiling spots and floor spots. One item stands for a whole row or grid of spots that one light switches together; the spots per row, the rows and the spacing are set in the editor, the light colour comes from the light or is chosen (warm, neutral or cool white, colours, any colour). Ceiling spots shine down and can be lowered under wall cabinets; floor spots sit flush in the floor or the terrace and shine up.

## 0.13.0 (2026-12-11)

- (bluefox) Surroundings from map data: the editor (⚙ → Surroundings) fetches the neighbouring houses, roads, paths, meadows, woods, water and trees around the house from OpenStreetMap once (address search, a radius of 50–400 m, or a file with map data) and stores them in the plan; the 3D view draws them in the colours of every style, the editor under the floor plan. "Lay onto the house" and "North from the map" place them on the house.

## 0.12.0 (2026-12-10)

- (bluefox) Names of devices and rooms are taken in the system's language (before: German, else English).
- (bluefox) Device names are shown as they were given: no longer cut by the name of the ioBroker room in front ("Schlafzimmer Licht" showed as "Licht", which looked like the channel's name), and a name given to the device in the plan counts everywhere (room panel, quick menu …), not only on its label in 3D.
- (bluefox) Announcements on selected screens: `home3d.0.announce` takes words, or JSON with `message` and `screens`; a screen is named in the editor (voice control) or with `?screen=` in the address, the named ones are listed in `home3d.0.screens`.

## 0.11.0 (2026-12-10)

- (bluefox) Camera cockpit: camera wall, motion trail, detection pins at the cameras and the live director that flies to the door when the doorbell rings (switched on per browser, on a tablet with `?director`).
- (bluefox) A camera's motion and detection sensors and a car's datapoints are found on the same ioBroker device.
- (bluefox) Car card over the parked car with charge, range, charging and buttons for climate, charging and lock.
- (bluefox) Phone view: a bar at the bottom with 3D, rooms as cards, "What's up?" (warnings, open windows and doors, unlocked locks, lights and music on, device health, each settled with one tap) and the house check (`?phone` forces it).
- (bluefox) House check before leaving or going to bed: goes through what is open, unlocked or on one by one and flies the view to each; on larger screens from the chip beside "Time travel".
- (bluefox) The room bar is available on every screen (menu "Show").
- (bluefox) On a phone the header takes two rows: ⚙ beside the logo, the version is left out.
- (bluefox) Colour and material per piece of furniture: cover or front, wood, light parts (mattress, worktop) and metal, from materials such as linen, oak, walnut, concrete or brass or in a colour of one's own; shown by the homely styles, the neon styles keep their look.
- (bluefox) Furniture that moves with a datapoint: the standing desk's top, the TV lift, the adjustable bed's head section, wardrobe and cabinet doors and drawers on a contact.
- (bluefox) The plain fridge opens its doors in 3D on two door sensors, the fridge above and the freezer below; the warning "Fridge open" counts both.

## 0.10.0 (2026-12-03)

- WinCtrl monitor: restart, three named action buttons, picture on the screen and a configurable screenshot request.
- A running WinCtrl command blocks further commands and the automatic screenshot request.
- Separate Windows helper with screen sharing, a local request connection and JPEG upload to ioBroker.
- Bambu Lab X1C as 3D furniture with a live card and the datapoints of the Bambu Lab adapter.
- Fun extras: Kuzya the little house spirit with walking, climbing and broom animations.
- (bluefox) `home3d.0.show` reacts again after its description changed (the socket of web has no `extendObject`); names and descriptions of `show` and `places` in all 11 languages.
- (bluefox) The detail dialog of a camera takes the whole width of the screen.
- (bluefox) The texts of the page are there in all 11 languages of ioBroker (before: German, English and Russian).
- (bluefox) An exported floor plan without a name is called `floor-plan` instead of `grundriss`.

## 0.9.0 (2026-11-27)

- (bluefox) Initial release
