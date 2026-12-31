# Firmata protocol notes

Observed with Mind+ 1.8.1 firmware and a separately tested browser client. This is a working subset, not a complete firmware specification. Hardware validation of the TurboWarp integration is pending.

## Transport

USB serial, 57600 baud, 8N1, no flow control. Numeric data in SysEx frames is represented in 7-bit chunks. Standard Firmata commands are enclosed in F0…F7 for SysEx, while F9 is the protocol-version request. DFRobot extensions use F0 0D … F7.

| Command | Bytes (hex) |
| --- | --- |
| Protocol version | F9 |
| Firmware name/version | F0 79 F7 |
| Capability query | F0 6B F7 |
| Analog mapping query | F0 69 F7 |
| Reset | FF |
| Enable micro:bit report | F0 0D 2A F7 |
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
