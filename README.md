# TurboWarp-Firmata

Erweiterung für TurboWarp zur direkten Interaktion mit Calliope/Microbit.

Experimentelle, eigenständige TurboWarp-Erweiterung zur bidirektionalen USB-Kommunikation mit micro:bit und Calliope mini. Ziel ist eine einheitliche Scratch-kompatible Programmierumgebung für den Informatikunterricht, unabhängig von Scratch Link und Bluetooth.

**Status:** Prototyp 0.2.1. Die Version 0.1.0 wurde im TurboWarp-Webeditor mit Calliope mini 2 erfolgreich verbunden; Sensorwerte werden übertragen. Die Pin-, Funk- und Tonfunktionen wurden mit simulierten seriellen Schnittstellen geprüft. Beim Hardwaretest am Calliope mini 2 wurde die Tonausgabe am externen P1 bestätigt; die Version 0.2.1 bietet nun den integrierten Lautsprecher als Standardausgabe an. Beim mini 3 wurde die Sensorfreischaltung korrigiert. Diese beiden Korrekturen müssen am realen Gerät noch bestätigt werden.

## Schnellstart

1. Passende Firmata-Firmware (Mind+ 1.8.1) auf das Gerät übertragen. Die Firmware ist aus Lizenzgründen nicht Teil dieses Repositories; es werden nur bereits rechtmäßig bezogene Firmware-Dateien verwendet.
2. Mind+, MakeCode-Seriellmonitor oder andere Anwendungen schließen, die den COM-Port belegen.
3. [TurboWarp-Webeditor](https://turbowarp.org/editor) in Chrome oder Edge öffnen.
4. Über **Erweiterung hinzufügen → Benutzerdefinierte Erweiterung → Datei** die Datei `firmata.js` auswählen. Die Option **Erweiterung ohne Sandbox ausführen** aktivieren. Nur vertrauenswürdigen Code ohne Sandbox laden.
5. In der Kategorie **Mikrocontroller** auf **USB verbinden** klicken und den COM-Port des Controllers auswählen. Die automatische Erkennung nutzt die Firmware-Kennung.
6. Den Reporter **Verbindungsstatus** anklicken, um die Verbindung zu prüfen. Der Block **Sensorwerte verfügbar?** bestätigt laufende Sensorberichte.
7. Zum Beenden **USB trennen** wählen.

Chrome/Edge müssen direkten Zugriff auf Web Serial erlauben. Die Desktop-Version stellt derzeit in der getesteten Windows-Konfiguration keinen Port-Auswahldialog bereit; dies ist eine gesonderte Integrationsaufgabe. Der Prototyp ist zunächst für den Webeditor bestimmt. Eine eigene Hardwareverbindung bleibt bei Projektdateien nicht gespeichert und muss nach dem Öffnen erneut aufgebaut werden.

## Geräte

| Hardware | Erwarteter Firmware-Name | Anmerkung |
| --- | --- | --- |
| micro:bit V1 / V2 | `microbit` | Firmware-Version 0.7; Hardwareversion wird nicht aus dem Namen bestimmt |
| Calliope mini 1/2 | `calliope` | Eine Farb-LED, RGBW-Byte-Reihenfolge |
| Calliope mini 3 | `calliopemini3` | Drei einzeln steuerbare RGB-LEDs |

## Blöcke in Version 0.2.1

- Verbindung: USB verbinden/trennen, Verbindungsstatus, Controllername, verbunden?, Sensorwerte verfügbar?
- Ereignisse: Taste A/B/A+B gedrückt, Geste erkannt, Touch berührt.
- Sensoren: Tasten, Gesten und Touch als Wahrheitswert; Beschleunigung (x, y, z, gesamt), Roll/Pitch, Temperatur, Helligkeit, Lautstärke, Kompass, Magnetfeld. Nicht verfügbare Zahlenwerte ergeben eine leere Zeichenkette, Zustände ergeben false. Die Auswahl der hardwareabhängigen Touch-Eingänge ist noch zu überprüfen.
- LED-Matrix: einzelnes Pixel (Koordinaten 0–4), vollständiges Muster (25 Zeichen 0/1, zeilenweise), Löschen, Helligkeit (0–255), ASCII-Text und Stopp.
- Farb-LED: beim Calliope mini 1/2 ein Kanal, beim mini 3 LEDs 1–3 bzw. alle.
- Pins: digital lesen (Wahrheitswert) und schreiben (HIGH/LOW), analog lesen und PWM ausgeben (0–1023). Nur die gemeinsamen äußeren Anschlüsse P0–P2 (micro:bit) bzw. P0–P3 (Calliope) werden angeboten, soweit die Firmware die jeweilige Funktion meldet. Bei Calliope mini 1/2 sind P0 und P3 keine analogen Eingänge. PWM ist keine echte analoge Spannung. Ein Pin sollte nicht gleichzeitig als Touchsensor, Ein- und Ausgang bzw. Tonausgang genutzt werden. Schaltungen nur gemäß den Anschlussgrenzen des jeweiligen Geräts betreiben.
- Ton: Frequenz in Hz, Dauer in ms (angenähert über Tempo und Schlaglänge), Notenauswahl C3–H5, Schlaglängen und Tempo. Standardausgabe beim Calliope mini 1/2 und 3: integrierter Lautsprecher (firmwareabhängige Auswahl). Alternativ kann ein PWM-fähiger äußerer Pin gewählt werden. Bereits gespeicherte Pin-Auswahlen bleiben unverändert. Beim micro:bit ist derzeit P0 die Standardausgabe; ein geeigneter externer Schallwandler ist insbesondere beim V1 erforderlich.
- Funk: ein-/ausschalten, Kanal 0–83, Text senden (höchstens 19 UTF-8-Bytes), Ereignis beim Empfang und letzte empfangene Nachricht. Die Grenzen sind konservative Vorgaben für die Erprobung; die tatsächliche Firmware-Unterstützung muss noch geprüft werden. Zwei Geräte müssen auf demselben Kanal funken.
- Geräteabhängige Auswahl: Nach der Firmware-Erkennung werden die Pin-Menüs angepasst; nicht verfügbare Farb-LED-Blöcke und Magnetfeld-Reporter des micro:bit werden ausgeblendet. Die bisherigen Block-IDs bleiben erhalten. Die Firmware-Kennung unterscheidet micro:bit V1/V2 nicht, deshalb bleiben Logo und Lautstärke vorläufig im Menü.
- Roll/Pitch werden aus der Beschleunigung berechnet; bei starken Bewegungen oder freiem Fall sind daraus abgeleitete Neigungen unzuverlässig.

Beispiel für ein Fangspiel: innerhalb einer Endlosschleife die x-Position der Spielfigur proportional zur Beschleunigung x ändern oder bei der Geste „nach links neigen“/„nach rechts neigen“ reagieren. Vor der Abfrage prüfen, ob Sensorwerte verfügbar sind. Der Block „Wenn Taste A gedrückt“ reagiert auf die steigende Flanke, nicht auf jedes empfangene Paket.

Das Muster `0101001010000001000101110` zeigt ein Testbild an. **LED-Muster entwerfen** öffnet einen 5×5-Dialog. LEDs anklicken, Muster am angeschlossenen Gerät ausprobieren oder den 25-stelligen Code kopieren und in **Zeige LED-Muster** einfügen. So bleibt das Muster in der Projektdatei gespeichert. Die Dialogeingabe ist noch kein eingebettetes Block-Eingabefeld.

## Tests

Node.js 18 oder höher:

```sh
node test/firmata.test.js
```

Der Test simuliert die seriellen Schnittstellen, Firmware-Erkennung, fragmentierte Nachrichten, Sensorpakete, Ereignisflanken, LED-Matrix, RGB-Kommandos, Pin-Modi, Pin-Werte, Funk, Tonkommandos einschließlich unterschiedlicher Lautsprecherkennungen und Palettenwechsel für die drei Firmware-Familien. Das Modell des Calliope mini 3 sendet seine erste Sensorprobe erst nach Freischaltung per 0x2A, inklusive einer erneuten Freischaltanforderung. Es simuliert außerdem die fehlende Tonbestätigung. Der Test ersetzt keine Hardware- oder TurboWarp-Integrationstests.

## Geplante nächste Schritte

- Reale Integrationstests im Browser für alle vier Hardwareversionen
- Hardwareprüfung der neuen Blöcke und der Lautsprecherzuordnung, zusätzliche Pins und Motoren
- Beispielprojekte und ggf. eingebettete grafische LED-Matrix-Eingabe
- Desktop-Unterstützung durch TurboWarp / Web Serial
- Englische Lokalisierung, Klärung der Firmware-Lizenz
- Abklärung einer Aufnahme in die TurboWarp Extension Gallery

## Danksagung / Lizenz

Implementierung des Clients anhand des öffentlich dokumentierten StandardFirmata-Protokolls und der beobachteten DFRobot-Erweiterungen aus Mind+ 1.8.1. Keine Mind+-JavaScript-Dateien oder Firmware-Binärdateien werden verbreitet. TurboWarp ist ein unabhängiges Open-Source-Projekt; diese Erweiterung ist derzeit weder offiziell noch Teil der Extension Gallery.

Die Lizenz für diesen Projektcode soll vor einer Veröffentlichung in der Extension Gallery festgelegt werden (Vorschlag: MPL-2.0).
