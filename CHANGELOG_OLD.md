# Older changes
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
