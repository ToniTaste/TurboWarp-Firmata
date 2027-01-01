# Firmata protocol notes

Observed with Mind+ 1.8.1 firmware and a separately tested browser client. This is a working subset, not a complete firmware specification. USB sensor reception in the TurboWarp web editor was confirmed by the user with Calliope mini 2 on version 0.1.0. New commands in version 0.2.x are provisional until hardware testing. User confirmed external tone output on P1 and reported missing sensor packets on Calliope mini 3; 0.2.1 addresses both observations.

## Transport

USB serial, 57600 baud, 8N1, no flow control. Numeric data in SysEx frames is represented in 7-bit chunks. Standard Firmata commands are enclosed in F0…F7 for SysEx, while F9 is the protocol-version request. DFRobot extensions use F0 0D … F7.

| Command | Bytes (hex) |
| --- | --- |
| Protocol version | F9 |
| Firmware name/version | F0 79 F7 |
| Capability query | F0 6B F7 |
| Analog mapping query | F0 69 F7 |
| Reset | FF |
| Enable sensor report (micro:bit and Calliope mini 3; also answer firmware requests) | F0 0D 2A F7 |
| Enable lightness reporting | F0 0D 20 02 01 F7 |
| Sensor packet | F0 0D 0A [payload] F7 |
| Draw a pixel | F0 0D 05 00 x y state F7 |
| Display bitmap | F0 0D 05 03 row0 row1 row2 row3 row4 F7 |
| Clear display | F0 0D 05 02 F7 |
| Brightness | F0 0D 05 06 low7 high7 F7 |
| Display ASCII | F0 0D 05 04 [7-bit pairs of zero-terminated ASCII] F7 |
| Stop animation | F0 0D 05 01 F7 |
| RGBW old Calliope | F0 0D 32 01 [R,G,B,W each as 7-bit pair] F7 |
| RGB Calliope 3 | F0 0D 33 01 [4 little-endian 7-bit chunks per 24-bit RGB color, 3 colors] F7 |

A row of the LED matrix is encoded with bit 4 for the leftmost LED and bit 0 for the rightmost LED. For the older Calliope, physical tests established the order of the three active color channels. The W component is left at zero.

## Additional commands (0.2.0, hardware verification pending)

| Function | Bytes (hex) |
| --- | --- |
| Capability reply | F0 6C [mode,resolution pairs, 7F per pin] F7 |
| Analog mapping reply | F0 6A [analog channel per pin; 7F = none] F7 |
| Set pin mode | F4 pin mode (00 input, 01 output, 02 analog, 03 PWM) |
| Enable analog report | C0+channel 01 (00 disables) |
| Analog value | E0+channel low7 high7 |
| Enable digital report | D0+port 01 |
| Digital port read/write | 90+port low7 high7 |
| PWM write (pin 0–15) | E0+pin low7 high7 |
| Tempo | F0 0D 09 03 low7 high7 F7 |
| Note / tone frequency | F0 0D 09 01 pin low7 high7 beatCode F7 |
| Radio enable/disable | F0 0D 10 00 state F7 (provisional: 01 on, 00 off) |
| Radio channel | F0 0D 10 01 channel F7 |
| Radio send | F0 0D 10 02 [UTF-8 bytes encoded as 7-bit pairs] F7 |
| Radio receive | F0 0D 10 [7-bit pairs] F7 |

Beat codes: 01 = 1 beat, 02 = 1/2, 04 = 1/4, 08 = 1/8, 10 = 1/16, 20 = 2, 40 = 4 (hex). The client approximates requested milliseconds by choosing a beat and BPM, then restores its configured tempo. A sound acknowledgment or bounded timeout completes a command. Firmware analysis of the supplied binaries identifies the selector 04 for the Calliope mini 1/2 onboard speaker and 64 (100 decimal) for the Calliope mini 3 onboard speaker. These are sound-command selectors, not physical GPIO numbers. Mini 3 does not transmit the usual note-completion acknowledgment in the inspected handler; a duration-based timeout is used. Physical verification is pending.

Pin modes and analog channels are derived from the capability and mapping responses. The initial scope is the exposed P0–P2/P3 connectors. The diagnostic captures show analog channels 1 and 2, but not 0 or 3, on Calliope mini 1/2. For digital output the client preserves the other output bits within the same port. Each serial session has independent pin-mode, output and sample caches.

## Report startup (0.2.1)

The stored diagnostic capture shows repeated F0 0D 2A F7 messages from Calliope mini 3 while the host had not enabled reporting. The client now explicitly sends the enable frame for both micro:bit and mini 3, responds to repeated requests, and accepts sensor packets immediately after the reset/settling phase, even before the initial report commands have finished. The older Calliope initialization remains compatible.

## Sensor payload offsets (zero-based)

The prefix F0 0D 0A and final F7 are excluded.

| Offset | Meaning | Format |
| --- | --- | --- |
| 0,1 | Button A,B | 0/1 |
| 2,3,4 | Touch P0,P1,P2 | 0/1 |
| 5 | Gesture | code |
| 6,7 | Light | unsigned 14-bit |
| 8,9 | Heading | unsigned 14-bit |
| 10–12 | Temperature | sign + 2 chunks |
| 13–15 | Acceleration X | sign + 2 chunks |
| 16–18 | Acceleration Y | sign + 2 chunks |
| 19–21 | Acceleration Z | sign + 2 chunks |
| 27 (micro:bit) | Logo touch (hardware-dependent) | 0/1 |
| 28–29 (micro:bit) | Sound (hardware-dependent) | unsigned 14-bit |
| 27 (Calliope) | Touch P3 | 0/1 |
| 28–30,31–33,34–36 (Calliope) | Magnetic field X,Y,Z | sign + 2 chunks |
| 37 (Calliope) | Loudness | byte |

Unsigned value = low + 128 × high. A nonzero sign byte denotes a negative value. The accelerometer is expected to report approximately (0,0,-1024) with display up on a horizontal surface. Derived roll/pitch use this convention. The firmware-specific angle fields are not used in the extension.

## References

- Standard Firmata: https://github.com/firmata/protocol
- TurboWarp extension development: https://docs.turbowarp.org/development/extensions/introduction
- DFRobot extensions: protocol observed in supplied local Mind+ 1.8.1 installation and related firmware. Redistribution status of the firmware not established.

## Additional observations (0.2.2)

Mind+ 2 device modules confirm mini 3 sensor payload offsets 44 (logo, 1 = touched) and 45–46 (sound level, unsigned 14-bit little-endian 7-bit encoding). Legacy Calliope still uses offset 37 for sound. micro:bit V2 integrated speaker is selected by the firmware sound command pin selector 100; it is deliberately opt-in because the firmware name does not distinguish V1 from V2. These changes have not yet been hardware-tested. Directional tilt blocks use existing acceleration reports and do not send new protocol commands.
