![Logo](admin/home3d.svg)

# ioBroker.home3d

3D floor plan editor and live visualization for ioBroker. The interface runs entirely in the **web adapter**, like
vis-2: no server of its own, no port of its own, no access key of its own.

## Usage

After the installation:

|                                                  | Address                                            |
|--------------------------------------------------|----------------------------------------------------|
| Interface (3D view and editor)                   | `http://<server>:8082/home3d/index.html`           |
| Kiosk (wall tablet, without the bars at the top) | `http://<server>:8082/home3d/index.html?kiosk`     |
| Only the 3D card (as an iframe in vis)           | `http://<server>:8082/home3d/index.html?view=card` |
| Another project (see below)                      | `http://<server>:8082/home3d/index.html?project=<id>` |

The first two addresses are also linked in the **Instances** tab. The instance has no settings.

**Projects**: like vis-2, there can be several projects (a house and a boat, say), each with its own floor plans,
pictures, 3D models, restore points, devices and settings. In the editor, **Projects** opens, creates, renames,
duplicates, deletes, exports and imports them. `?project=<id>` combines with the other parameters
(`?kiosk&project=boat`, `?view=card&project=boat`); without it, the default project opens.

1. **Connect devices** opens the ioBroker object tree. Select datapoints and apply them.
2. In the **Editor**, create floors, rooms, doors and furniture and assign them to the ioBroker rooms
   (`enum.rooms.*`).
3. In the **3D view**, open rooms and control devices.

### How the data flows

- **Login and permissions** come from the web adapter. If authentication is enabled there, you log in on the login
  page of web.
- **Values** are subscribed with `subscribeState`, and only for the datapoints assigned to devices. Changes arrive
  at once as a push, not by polling.
- **Objects** are read only for the assigned datapoints. The complete object tree is loaded only when the dialog
  "Connect devices" is opened, and values there only for the visible rows.
- **Switching** writes with `ack: false` directly over the socket. Type, range (`min`/`max`) and write permission are
  checked first.
- **Saving**: floor plans, restore points, images and device assignments are stored as files in the ioBroker file
  storage of the instance `home3d.0`, each project in its folder `home3d.0/<id>/` (the default project in
  `home3d.0/default/`):
  - `data.json`: floor plans, assignments, order
  - `history/<plan>.json`: up to 30 restore points per floor plan
  - `images/<image>.<png|jpg|webp|gif>`: background images
  - `models/<model>.<glb|gltf|obj|stl>`: own 3D models
  - exported files (floor plans, projects) go to `home3d.0/exports/`
- Several browsers at the same time: changes to `data.json` are reported to all open pages with `subscribeFiles`.
  Saving over an outdated state is refused with "Saved elsewhere in the meantime".

### Permissions

The logged-in user needs read permission on the objects and states of the assigned datapoints, write permission on
the states to switch them, and write permission on files to save floor plans.

## Computerbildschirm mit WinCtrl

Im Möbel-Editor den WinCtrl-Verbindungsdatenpunkt und einen beschreibbaren Wake-on-LAN-Datenpunkt auswählen.
Für **PC aus**, **Neustart** und **drei eigene Knöpfe** jeweils den exakt in WinCtrl eingerichteten Trigger eintragen.
Die drei eigenen Knöpfe haben eine frei wählbare Beschriftung. Es werden Aktionsnamen an 'winctrl.N.command'
übergeben, keine beliebigen Shell-Befehle. Neustart und Ausschalten fragen vor der Ausführung nach.
Die Windows-Freigabe zum Herunterfahren wird nicht verändert.

Für das Bild auf dem 3D-Monitor entweder einen **Screenshot-Datenpunkt** mit Bild-URL/Base64 zuordnen oder eine
Screenshot-Aktion verwenden, die eine PNG/JPEG/WebP-Daten-URL über 'winctrl.N.response' zurückgibt.
Bei Rückgabewerten werden 'status=2' und der passende 'lastCommand' geprüft; Antworten anderer Knöpfe ersetzen das Bild nicht.
**Screenshot alle 60 Sekunden anfordern** und der zugehörige Trigger sind optional und anfangs ausgeschaltet.
Die Abfrage läuft nur in einer geöffneten, sichtbaren und beschreibbaren 3D-Ansicht, bei erreichbarem PC und freiem WinCtrl.
Die letzte erfolgreiche Aufnahme bleibt während anderer Befehle sichtbar. Das ist kein Hintergrunddienst.
Bei bereits verknüpften Monitoren die zusätzlichen Datenpunkte 'status', 'response' und 'lastCommand' hinzufügen;
bei einer neuen WinCtrl-Auswahl werden sie automatisch angeboten.

**Voraussetzung für echte Screenshots:** Die geprüfte offizielle WinCtrl-Companion-Version enthält keinen nativen
Screenshot-Block. Eine passende Aktion bzw. externe Bildquelle muss separat eingerichtet werden. Das Update
enthält dafür einen separaten [TypeScript-Windows-Helfer](tools/winctrl-capture/README.md) mit sichtbarer Bildschirmfreigabe und Tray-Menü. Ohne einen laufenden Helfer oder eine andere Screenshot-Quelle entstehen keine neuen Aufnahmen.

## Changelog

### **WORK IN PROGRESS**

- WinCtrl-Monitor um Neustart, drei benannte Aktionsknöpfe, Bildanzeige und konfigurierbare Screenshot-Abfrage erweitert.
- Laufende WinCtrl-Befehle blockieren weitere Befehle und die automatische Screenshot-Abfrage.
- Separater Windows-Helfer mit Bildschirmfreigabe, lokaler Anfrageverbindung und JPEG-Übertragung an ioBroker.
- Bambu Lab X1C als 3D-Möbel mit Livekarte und Bambulab-Datenpunkten.
- Spaß-Extras: Домовёнок Кузя mit Lauf-, Kletter- und Besenanimation.


<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
### 0.9.0 (2026-11-27)

- (bluefox) Initial release

Older changes are in [CHANGELOG_OLD.md](CHANGELOG_OLD.md).

## License

MIT License. The 3D frontend comes from an MIT-licensed project by Mastershort and was adapted for ioBroker, see
[NOTICE](NOTICE) and [LICENSE](LICENSE).

Copyright (c) 2026 Denis Haev <dogafox@gmail.com>
