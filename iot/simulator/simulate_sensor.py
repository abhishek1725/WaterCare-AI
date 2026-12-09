"""Standalone Python IoT Sensor Simulator for pre-hardware testing.

Usage:
    python iot/simulator/simulate_sensor.py --device-uid ESP32-XXXX --api-key wc_dev_...
"""

import argparse
import random
import time
from datetime import datetime, timezone

import httpx


def main() -> None:
    parser = argparse.ArgumentParser(description="WaterCare AI IoT Sensor Telemetry Simulator")
    parser.add_argument("--url", default="http://127.0.0.1:8000/api/iot/readings")
    parser.add_argument("--device-uid", required=True)
    parser.add_argument("--api-key", required=True)
    parser.add_argument("--count", type=int, default=3)
    parser.add_argument("--interval", type=float, default=2.0)
    args = parser.parse_args()

    for i in range(args.count):
        payload = {
            "device_uid": args.device_uid,
            "ph": round(random.uniform(6.6, 8.2), 2),
            "turbidity_ntu": round(random.uniform(0.3, 4.2), 2),
            "tds_ppm": round(random.uniform(220.0, 950.0), 1),
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "recorded_at": datetime.now(timezone.utc).isoformat(),
            "is_simulated": True,
            "reading_sequence": f"sim-{int(time.time())}-{i}",
        }
        resp = httpx.post(
            args.url,
            json=payload,
            headers={"X-Device-API-Key": args.api_key},
            timeout=10.0,
        )
        print(f"[{i+1}/{args.count}] HTTP {resp.status_code}: {resp.text}")
        if i + 1 < args.count:
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
