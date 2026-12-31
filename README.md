# TurboWarp-Firmata

Erweiterung für TurboWarp zur direkten Interaktion mit Calliope/Microbit.

Experimentelle, eigenständige TurboWarp-Erweiterung zur bidirektionalen USB-Kommunikation mit micro:bit und Calliope mini. Ziel ist eine einheitliche Scratch-kompatible Programmierumgebung für den Informatikunterricht, unabhängig von Scratch Link und Bluetooth.

**Status:** Prototyp 0.1.0. Der eigenständige Firmata-Tester wurde mit realer Hardware erprobt. Diese Erweiterung ist mit einer simulierten seriellen Schnittstelle getestet; die Erprobung im echten TurboWarp-Editor und mit angeschlossenen Geräten steht noch aus.

## Schnellstart

1. Passende Firmata-Firmware (Mind+ 1.8.1) auf das Gerät übertragen. Die Firmware ist aus Lizenzgründen nicht Teil dieses Repositories; es werden nur bereits rechtmäßig bezogene Firmware-Dateien verwendet.
2. Mind+, MakeCode-Seriellmonitor oder andere Anwendungen schließen, die den COM-Port belegen.
3. [TurboWarp-Webeditor](https://turbowarp.org/editor) in Chrome oder Edge öffnen.
4. Über **Erweiterung hinzufügen → Benutzerdefinierte Erweiterung → Datei** die Datei `firmata.js` auswählen. Die Option **Erweiterung ohne Sandbox ausführen** aktivieren. Nur vertrauenswürdigen Code ohne Sandbox laden.
5. In der Kategorie **Mikrocontroller** auf **USB verbinden** klicken und den COM-Port des Controllers auswählen. Die automatische Erkennung nutzt die Firmware-Kennung.
6. Den Reporter **Verbindungsstatus** anklicken, um die Verbindung zu prüfen. Der Block **Sensorwerte verfügbar?** bestätigt laufende Sensorberichte.
7. Zum Beenden **USB trennen** wählen.

Chrome/Edge müssen direkten Zugriff auf Web Serial erlauben. Die Desktop-Version von TurboWarp kann zusätzliche Unterstützung für den seriellen Port benötigen. Der Prototyp ist zunächst für den Webeditor bestimmt. Eine eigene Hardwareverbindung bleibt bei Projektdateien nicht gespeichert und muss nach dem Öffnen erneut aufgebaut werden.

## Geräte

| Hardware | Erwarteter Firmware-Name | Anmerkung |
| --- | --- | --- |
| micro:bit V1 / V2 | `microbit` | Firmware-Version 0.7; Hardwareversion wird nicht aus dem Namen bestimmt |
| Calliope mini 1/2 | `calliope` | Eine Farb-LED, RGBW-Byte-Reihenfolge |
| Calliope mini 3 | `calliopemini3` | Drei einzeln steuerbare RGB-LEDs |

## Blöcke im Prototyp

- Verbindung: USB verbinden/trennen, Verbindungsstatus, Controllername, verbunden?, Sensorwerte verfügbar?
- Ereignisse: Taste A/B/A+B gedrückt, Geste erkannt, Touch berührt.
- Sensoren: Tasten, Gesten und Touch als Wahrheitswert; Beschleunigung (x, y, z, gesamt), Roll/Pitch, Temperatur, Helligkeit, Lautstärke, Kompass, Magnetfeld. Nicht verfügbare Zahlenwerte ergeben eine leere Zeichenkette, Zustände ergeben false. Die Auswahl der hardwareabhängigen Touch-Eingänge ist noch zu überprüfen.
- LED-Matrix: einzelnes Pixel (Koordinaten 0–4), vollständiges Muster (25 Zeichen 0/1, zeilenweise), Löschen, Helligkeit (0–255), ASCII-Text und Stopp.
- Farb-LED: beim Calliope mini 1/2 ein Kanal, beim mini 3 LEDs 1–3 bzw. alle.
- Roll/Pitch werden aus der Beschleunigung berechnet; bei starken Bewegungen oder freiem Fall sind daraus abgeleitete Neigungen unzuverlässig.

Beispiel für ein Fangspiel: innerhalb einer Endlosschleife die x-Position der Spielfigur proportional zur Beschleunigung x ändern oder bei der Geste „nach links neigen“/„nach rechts neigen“ reagieren. Vor der Abfrage prüfen, ob Sensorwerte verfügbar sind. Der Block „Wenn Taste A gedrückt“ reagiert auf die steigende Flanke, nicht auf jedes empfangene Paket.

Das Muster `0101001010000001000101110` zeigt ein Testbild an. Die grafische 5×5-Eingabe wie bei MakeCode ist für eine spätere Version geplant.

## Tests

Node.js 18 oder höher:

```sh
node test/firmata.test.js
```

Der Test simuliert die seriellen Schnittstellen, Firmware-Erkennung, fragmentierte Nachrichten, Sensorpakete, Ereignisflanken, LED-Matrix und RGB-Kommandos für die drei Firmware-Familien. Er ersetzt keine Hardware- oder TurboWarp-Integrationstests.

## Geplante nächste Schritte

- Reale Integrationstests im Browser für alle vier Hardwareversionen
- Hardwareabhängige Blockauswahl und verständlichere Verbindungsanzeige
- Pins, Funk, einzelne Testtöne und Motoren
- Grafische LED-Matrix-Eingabe und Beispielprojekte
- Englische Lokalisierung, Klärung der Firmware-Lizenz
- Abklärung einer Aufnahme in die TurboWarp Extension Gallery

## Danksagung / Lizenz

Implementierung des Clients anhand des öffentlich dokumentierten StandardFirmata-Protokolls und der beobachteten DFRobot-Erweiterungen aus Mind+ 1.8.1. Keine Mind+-JavaScript-Dateien oder Firmware-Binärdateien werden verbreitet. TurboWarp ist ein unabhängiges Open-Source-Projekt; diese Erweiterung ist derzeit weder offiziell noch Teil der Extension Gallery.

Die Lizenz für diesen Projektcode soll vor einer Veröffentlichung in der Extension Gallery festgelegt werden (Vorschlag: MPL-2.0).
