/*
 * WaterCare AI - Future ESP32 Firmware Placeholder (Arduino IDE)
 * Hardware targets: ESP32 DevKit + Analog pH Sensor + Turbidity Sensor + TDS Sensor
 *
 * NOTE: Hardware is not required to run the WaterCare AI web application.
 * When physical hardware is assembled:
 *  1. Register the device in the WaterCare AI dashboard under IoT Devices.
 *  2. Copy the generated Device UID and X-Device-API-Key below.
 *  3. Configure Wi-Fi SSID/password and FastAPI server URL.
 *  4. Calibrate pH, turbidity, and TDS voltage curves before deployment.
 */

#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Example: "http://192.168.1.50:8000/api/iot/readings"
const char* API_ENDPOINT = "http://YOUR_BACKEND_HOST:8000/api/iot/readings";
const char* DEVICE_UID = "ESP32-XXXXXX";
const char* DEVICE_API_KEY = "wc_dev_REPLACE_WITH_PROVISIONED_KEY";

const int PH_PIN = 34;
const int TURBIDITY_PIN = 35;
const int TDS_PIN = 32;

unsigned long sequenceCounter = 0;

float readCalibratedPH() {
  int raw = analogRead(PH_PIN);
  float voltage = raw * (3.3f / 4095.0f);
  // Placeholder linear mapping - replace with 2-point buffer calibration (pH 4.0 & 7.0)
  return 7.0f + ((1.65f - voltage) / 0.18f);
}

float readCalibratedTurbidityNTU() {
  int raw = analogRead(TURBIDITY_PIN);
  float voltage = raw * (3.3f / 4095.0f);
  // Placeholder mapping - calibrate against formazin NTU standards
  return max(0.0f, (3.0f - voltage) * 1.8f);
}

float readCalibratedTDSPpm() {
  int raw = analogRead(TDS_PIN);
  float voltage = raw * (3.3f / 4095.0f);
  // Placeholder mapping - calibrate with 342 ppm / 1000 ppm NaCl solution & temp compensation
  return max(0.0f, voltage * 500.0f);
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi connected.");
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(API_ENDPOINT);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-API-Key", DEVICE_API_KEY);

    float ph = readCalibratedPH();
    float turbidity = readCalibratedTurbidityNTU();
    float tds = readCalibratedTDSPpm();
    sequenceCounter++;

    String payload = "{";
    payload += "\"device_uid\":\"" + String(DEVICE_UID) + "\",";
    payload += "\"ph\":" + String(ph, 2) + ",";
    payload += "\"turbidity_ntu\":" + String(turbidity, 2) + ",";
    payload += "\"tds_ppm\":" + String(tds, 1) + ",";
    payload += "\"sample_quantity_liters\":1.0,";
    payload += "\"treatment_quantity_liters\":20.0,";
    payload += "\"is_simulated\":false,";
    payload += "\"reading_sequence\":\"esp32-" + String(sequenceCounter) + "\"";
    payload += "}";

    int httpResponseCode = http.POST(payload);
    Serial.printf("POST %d -> %s\n", httpResponseCode, http.getString().c_str());
    http.end();
  }
  delay(60000); // Send telemetry every 60 seconds
}
