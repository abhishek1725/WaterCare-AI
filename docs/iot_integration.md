# IoT Hardware & Pre-Hardware Simulator Guide

## Target Hardware Pipeline
```
Sensors (pH, Turbidity, TDS) -> ESP32 (Wi-Fi) -> POST /api/iot/readings -> Rule Engine -> ML Adapter -> PostgreSQL -> React Dashboard
```

## Pre-Hardware Testing (No Physical Sensors Required)
1. Register an IoT device in the UI under **IoT Devices** (`/iot/devices`) with **Pre-hardware simulator node** checked.
2. Either:
   - Click **Send Simulated Reading** on **IoT Monitoring** (`/iot/monitoring`), OR
   - Run the Python CLI simulator:
     ```powershell
     cd e:\WaterCare_AI\backend
     .\.venv\Scripts\python.exe ..\iot\simulator\simulate_sensor.py --device-uid <DEVICE_UID> --api-key <API_KEY> --count 5
     ```
3. Simulated readings are permanently tagged `data_source_type = "SIMULATED"` and displayed with a `SIMULATED` badge in dashboards and history tables.

## Security & Reliability Controls Implemented
- **Device Authentication**: Provisioned `X-Device-API-Key` is SHA-256 hashed in PostgreSQL (`api_key_hash`).
- **Timestamp Validation**: Rejects timestamps > 5 minutes in the future or > 30 days stale.
- **Invalid Reading Detection**: Rejects out-of-range frames (`pH` outside `0-14`, negative turbidity/TDS, non-finite values) and alerts the property owner.
- **Duplicate Prevention**: Uses `reading_sequence` + `dedup_hash` so retries do not create duplicate test rows.
- **Disconnect Monitoring**: Devices silent for > 15 minutes transition to `DISCONNECTED` with an owner notification.

## Future ESP32 Arduino Sketch
See `iot/esp32/watercare_esp32_placeholder.ino` for the ready-to-flash Arduino IDE template.

## Device Lifecycle Statuses & Active Toggle
- `PROVISIONED` (**Registered**): Device registered and issued `X-Device-API-Key`, awaiting first telemetry packet.
- `ONLINE` (**Connected / Sending Data**): Actively ingesting telemetry within `disconnect_threshold_minutes`.
- `DISCONNECTED`: Previously online but silent past `disconnect_threshold_minutes`; connectivity warning issued separately from water-quality alerts.
- `ERROR`: Last telemetry packet rejected due to out-of-bounds/invalid readings (`consecutive_error_count` incremented).
- `INACTIVE`: Deactivated by an authorized owner/administrator via `PATCH /api/iot/devices/{device_id}` (`{"is_active": false}`); incoming readings return `403 Forbidden` until reactivated.
