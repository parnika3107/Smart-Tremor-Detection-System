#include <WiFi.h>
#include <WebServer.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_LIS3DH.h>
#include <Adafruit_Sensor.h>
#include "MAX30105.h"
#include "heartRate.h"

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
Adafruit_LIS3DH lis;
MAX30105 particleSensor;

// ================= HEART RATE =================
long irValue = 0;
bool fingerDetected = false;

long lastBeat = 0;
float beatsPerMinute = 0;
int beatAvg = 0;

const byte RATE_SIZE = 4;
byte rates[RATE_SIZE];
byte rateSpot = 0;
byte validReadings = 0;

// ================= ACCELEROMETER =================
float x = 0;
float y = 0;
float z = 0;

float magnitude = 0;
float gravityBaseline = 9.81;
float dynamicMotion = 0;
float filteredMotion = 0;

// ================= FILTER =================
const int FILTER_SIZE = 5;

float filterBuffer[FILTER_SIZE];
int filterIndex = 0;

// ================= RMS =================
const int SAMPLE_COUNT = 20;

float motionSamples[SAMPLE_COUNT];
int sampleIndex = 0;
float rmsValue = 0;

// ================= TREMOR FREQUENCY =================

float previousMotion = 0;
bool rising = false;

int peakCount = 0;
float tremorFrequency = 0;

unsigned long freqStartTime = 0;

const unsigned long FREQ_WINDOW = 1000;   // 1 seconds
const float PEAK_THRESHOLD = 0.20;

// ================= TREMOR CONFIRMATION =================

String instantStatus = "NORMAL";
bool tremorConfirmed = false;
unsigned long tremorStartTime = 0;
const unsigned long TREMOR_CONFIRM_TIME = 3000;   // 3 seconds

// ================= FALL DETECTION =================

bool fallDetected = false;
const float FALL_THRESHOLD = 18.0;   // m/s²

// ================= RISK SCORE =================

int riskScore = 0;

// ================= ALERT LEVEL =================

String alertLevel = "SAFE";

// ================= STATUS =================
String tremorStatus = "NORMAL";

// ================= TIMERS =================
unsigned long lastOLEDUpdate = 0;
unsigned long lastSerialUpdate = 0;

const unsigned long OLED_INTERVAL = 200;
const unsigned long SERIAL_INTERVAL = 1000;

// ================= WIFI =================
const char* ssid = "moto g96 5G_6492";
const char* password = "parnika@0931";

WebServer server(80);


void initOLED();
void initLIS3DH();
void calibrateAccelerometer();
void initMAX30102();

void readHeartRate();
void readAccelerometer();

void calculateRMS();
void classifyTremor();

void updateOLED();
void printSerial();
void calculateFrequency();
void calculateRiskScore();
void generateAlert();
void handleData();

void setup()
{
    Serial.begin(115200);
    Wire.begin(21,22);

    initOLED();
    initLIS3DH();
    calibrateAccelerometer();
    initMAX30102();

    for(int i = 0; i < FILTER_SIZE; i++)
    {
        filterBuffer[i] = 0;
    }

    for(int i = 0; i < SAMPLE_COUNT; i++)
    {
        motionSamples[i] = 0;
    }

    for(int i = 0; i < RATE_SIZE; i++)
    {
        rates[i] = 0;
    }

    freqStartTime = millis();

    // ================= Wi-Fi Connection =================
    Serial.println();
    Serial.println("================================");
    Serial.println("Connecting to WiFi...");

    WiFi.begin(ssid, password);

    while (WiFi.status() != WL_CONNECTED)
    {
        delay(500);
        Serial.print(".");
    }

    Serial.println();
    Serial.println("WiFi Connected!");
    Serial.print("ESP32 IP Address: ");
    Serial.println(WiFi.localIP());

    server.on("/data", handleData);
    server.begin();

    Serial.println("HTTP Server Started");

    Serial.println("================================");
    Serial.println(" SMART TREMOR BAND READY");
    Serial.println("================================");
}


void loop()
{
    server.handleClient();
    // Call heart rate every loop (highest priority)
    readHeartRate();

    static unsigned long lastSensor = 0;

    if (millis() - lastSensor >= 10)   // 100 Hz
    {
        lastSensor = millis();

        readAccelerometer();
        calculateRMS();
        calculateFrequency();
        classifyTremor();
        calculateRiskScore();
        generateAlert();
    }

    if (millis() - lastSerialUpdate >= SERIAL_INTERVAL)
    {
        lastSerialUpdate = millis();
        printSerial();
    }

    if (millis() - lastOLEDUpdate >= OLED_INTERVAL)
    {
        lastOLEDUpdate = millis();
        updateOLED();
    }
}

void initOLED()
{
    if(!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR))
    {
        Serial.println("OLED Failed");
        while(1);
    }

    display.clearDisplay();
    display.display();
}

void initLIS3DH()
{
    if(!lis.begin(0x18))
    {
        if(!lis.begin(0x19))
        {
            Serial.println("LIS3DH Failed");
            while(1);
        }
    }

    lis.setRange(LIS3DH_RANGE_2_G);
    lis.setDataRate(LIS3DH_DATARATE_100_HZ);
}

void calibrateAccelerometer()
{
    Serial.println("Keep device still...");
    Serial.println("Calibrating...");

    float sum = 0;

    for(int i=0;i<200;i++)
    {
        sensors_event_t event;

        lis.getEvent(&event);

        float mag = sqrt(
            event.acceleration.x * event.acceleration.x +
            event.acceleration.y * event.acceleration.y +
            event.acceleration.z * event.acceleration.z);

        sum += mag;

        delay(10);
    }

    gravityBaseline = sum / 200;

    Serial.print("Gravity Baseline = ");
    Serial.println(gravityBaseline,4);

    Serial.println("Calibration Complete");
}

void initMAX30102()
{
    if(!particleSensor.begin(Wire, I2C_SPEED_FAST))
    {
        Serial.println("MAX30102 Failed");
        while(1);
    }

    particleSensor.setup(
        60,     // LED Brightness
        4,      // Sample Average
        2,      // Red + IR
        100,    // Sample Rate
        411,    // Pulse Width
        16384    // ADC Range
    );

    particleSensor.setPulseAmplitudeRed(0x0A);
    particleSensor.setPulseAmplitudeIR(0x3F);
}

void readHeartRate()
{
    irValue = particleSensor.getIR();
    fingerDetected = (irValue > 50000);
    if(!fingerDetected)
    {
        beatsPerMinute = 0;
        beatAvg = 0;
        validReadings = 0;
        rateSpot = 0;
        lastBeat = 0;
        return;
    }
    if(checkForBeat(irValue))
    {
        long now = millis();
        if(lastBeat != 0)
        {
            float delta = (now - lastBeat) / 1000.0;
            beatsPerMinute = 60.0 / delta;
            if(beatsPerMinute > 40 && beatsPerMinute < 180)
            {
                rates[rateSpot++] = (byte)beatsPerMinute;
                if(rateSpot >= RATE_SIZE)
                    rateSpot = 0;
                if(validReadings < RATE_SIZE)
                    validReadings++;
                int sum = 0;
                for(byte i = 0; i < validReadings; i++)
                    sum += rates[i];
                beatAvg = sum / validReadings;
            }
        }
        lastBeat = now;
    }
}

void readAccelerometer()
{
    sensors_event_t event;

    lis.getEvent(&event);

    // Ignore invalid sensor readings
    if(event.acceleration.x == 0.0 &&
       event.acceleration.y == 0.0 &&
       event.acceleration.z == 0.0)
    {
        return;
    }

    x = event.acceleration.x;
    y = event.acceleration.y;
    z = event.acceleration.z;

    magnitude = sqrt(x * x + y * y + z * z);

    // Simple fall detection (impact)
    if(magnitude > FALL_THRESHOLD)
    {
        fallDetected = true;
    }
    else
    {
        fallDetected = false;
    }

    dynamicMotion = abs(magnitude - gravityBaseline);

    filterBuffer[filterIndex] = dynamicMotion;

    filterIndex++;

    if(filterIndex >= FILTER_SIZE)
        filterIndex = 0;

    float sum = 0;

    for(int i = 0; i < FILTER_SIZE; i++)
    {
        sum += filterBuffer[i];
    }

    filteredMotion = sum / FILTER_SIZE;
}

void calculateRMS()
{
    if(!fingerDetected)
    {
    rmsValue = 0;
    sampleIndex = 0;
    for(int i=0;i<SAMPLE_COUNT;i++)
        motionSamples[i] = 0;
    return;
    }

    motionSamples[sampleIndex] = filteredMotion;

    sampleIndex++;

    if(sampleIndex >= SAMPLE_COUNT)
    {
        float sum = 0;
        for(int i = 0; i < SAMPLE_COUNT; i++)
        {
            sum += motionSamples[i] * motionSamples[i];
        }
        rmsValue = sqrt(sum / SAMPLE_COUNT);
        sampleIndex = 0;
    }
}

void classifyTremor()
{
    if(!fingerDetected)
    {
        tremorConfirmed = false;
        tremorStatus = "NORMAL";
        instantStatus = "NORMAL";
        tremorStartTime = 0;
        return;
    }
    // -------- Instant classification --------
    if(rmsValue < 0.20)
        instantStatus = "NORMAL";

    else if(rmsValue < 0.35)
        instantStatus = "MILD";

    else if(rmsValue < 0.55)
        instantStatus = "MODERATE";

    else
        instantStatus = "SEVERE";


    // -------- Confirmation Logic --------

    if(instantStatus == "NORMAL")
    {
        tremorConfirmed = false;
        tremorStartTime = 0;
        tremorStatus = "NORMAL";
    }
    else
    {
        if(tremorStartTime == 0)
        {
            tremorStartTime = millis();
        }

        if(millis() - tremorStartTime >= TREMOR_CONFIRM_TIME)
        {
            tremorConfirmed = true;
            tremorStatus = instantStatus;
        }
    }
}

void printSerial()
{
    Serial.print("{");

    Serial.print("\"time\":");
    Serial.print(millis());

    Serial.print(",\"hr\":");
    if(!fingerDetected)
        Serial.print(0);
    else if(beatAvg > 0)
        Serial.print(beatAvg);
    else if(beatsPerMinute > 40 && beatsPerMinute < 180)
        Serial.print((int)beatsPerMinute);
    else
        Serial.print(0);

    Serial.print(",\"freq\":");
    Serial.print(tremorFrequency,1);

    Serial.print(",\"rms\":");
    Serial.print(rmsValue,3);

    Serial.print(",\"motion\":");
    Serial.print(filteredMotion,3);

    Serial.print(",\"risk\":");
    Serial.print(riskScore);

    Serial.print(",\"status\":\"");
    Serial.print(tremorStatus);
    Serial.print("\"");

    Serial.print(",\"alert\":\"");
    Serial.print(alertLevel);
    Serial.print("\"");

    Serial.print(",\"fall\":");
    Serial.print(fallDetected ? "true" : "false");

    Serial.print(",\"sensor\":\"");
    Serial.print(fingerDetected ? "CONNECTED" : "NO_FINGER");
    Serial.print("\"");

    Serial.println("}");
}

void handleData()
{
    // Allow browser access from any origin
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.sendHeader("Access-Control-Allow-Methods", "GET");
    server.sendHeader("Access-Control-Allow-Headers", "*");

    String json = "{";

    json += "\"time\":" + String(millis()) + ",";

    if(!fingerDetected)
        json += "\"hr\":0,";
    else if(beatAvg > 0)
        json += "\"hr\":" + String(beatAvg) + ",";
    else
        json += "\"hr\":" + String((int)beatsPerMinute) + ",";

    json += "\"freq\":" + String(tremorFrequency,1) + ",";
    json += "\"rms\":" + String(rmsValue,3) + ",";
    json += "\"motion\":" + String(filteredMotion,3) + ",";
    json += "\"risk\":" + String(riskScore) + ",";
    json += "\"status\":\"" + tremorStatus + "\",";
    json += "\"alert\":\"" + alertLevel + "\",";
    json += "\"fall\":" + String(fallDetected ? "true" : "false") + ",";
    json += "\"sensor\":\"" + String(fingerDetected ? "CONNECTED" : "NO_FINGER") + "\"";

    json += "}";

    server.send(200, "application/json", json);
}

void updateOLED()
{
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);

    // ===================== NO FINGER =====================
    if (!fingerDetected)
    {
        display.setTextSize(1);
        display.setCursor(18, 0);
        display.println("SMART TREMOR");
        display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

        display.setTextSize(2);
        display.setCursor(10, 22);
        display.println("PLACE");

        display.setCursor(18, 46);
        display.println("FINGER");

        display.display();
        return;
    }

    // ===================== FALL DETECTED =====================
    if (fallDetected)
    {
        display.setTextSize(1);
        display.setCursor(18, 0);
        display.println("SMART TREMOR");
        display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

        display.setTextSize(2);
        display.setCursor(8, 20);
        display.println("FALL!");

        display.setTextSize(1);
        display.setCursor(15, 48);
        display.println("Need Assistance");

        display.display();
        return;
    }

    // ===================== NORMAL MONITORING =====================
    display.setTextSize(1);
    display.setCursor(18, 0);
    display.println("SMART TREMOR");
    display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    // Status Label
    display.setTextSize(1);
    display.setCursor(0, 16);
    display.print("STATUS");

    // Status Value
    display.setTextSize(2);

    if (tremorStatus == "NORMAL")
        display.setCursor(18, 26);
    else if (tremorStatus == "MILD")
        display.setCursor(32, 26);
    else if (tremorStatus == "MODERATE")
        display.setCursor(0, 26);
    else if (tremorStatus == "SEVERE")
        display.setCursor(12, 26);
    else
        display.setCursor(8, 26);

    display.println(tremorStatus);

    // Bottom Bar
    display.setTextSize(1);

    display.setCursor(0, 56);
    display.print("HR:");

    if (fingerDetected && beatAvg > 0)
        display.print((int)beatAvg);
    else
        display.print("--");

    display.print(" BPM");

    display.setCursor(72, 56);
    display.print("R:");
    display.print(rmsValue, 2);

    display.display();
}

void calculateFrequency()
{
    if(!fingerDetected)
    {
        tremorFrequency = 0;
        peakCount = 0;
        previousMotion = filteredMotion;
        rising = false;
        freqStartTime = millis();
        return;
    }

    // Detect rising edge
    if(filteredMotion > previousMotion + 0.02)
    {
        rising = true;
    }

    // Peak detected
    if(rising &&
       filteredMotion < previousMotion &&
       previousMotion > PEAK_THRESHOLD)
    {
        peakCount++;
        rising = false;
    }

    previousMotion = filteredMotion;

    // Every 1 second calculate frequency
    if(millis() - freqStartTime >= FREQ_WINDOW)
    {
        tremorFrequency = peakCount;
        peakCount = 0;
        freqStartTime = millis();
    }
}

void calculateRiskScore()
{
    riskScore = 0;

    if(fallDetected)
    {
        riskScore = 100;
        tremorStatus = "FALL";
        return;
    }

    if(!fingerDetected)
    {
        riskScore = 0;
        return;
    }

    // ---------------- RMS Contribution ----------------

    if(rmsValue >= 0.45)
        riskScore += 40;

    else if(rmsValue >= 0.30)
        riskScore += 30;

    else if(rmsValue >= 0.20)
        riskScore += 20;

    // ---------------- Frequency Contribution ----------------

    if(rmsValue > 0.20)
    {
        if(tremorFrequency >= 4 && tremorFrequency <= 7)
            riskScore += 30;

        else if(tremorFrequency >= 2)
            riskScore += 15;
    }

    // ---------------- Heart Rate Contribution ----------------

    if(beatAvg > 100)
        riskScore += 20;

    else if(beatAvg > 80)
        riskScore += 10;

    // ---------------- Fall Detection ----------------

    if(fallDetected)
        riskScore += 30;

    // ---------------- Tremor Status ----------------

    if(riskScore < 20)
        tremorStatus = "NORMAL";

    else if(riskScore < 40)
        tremorStatus = "MILD";

    else if(riskScore < 70)
        tremorStatus = "MODERATE";

    else
        tremorStatus = "SEVERE";
}

void generateAlert()
{
    if(fallDetected)
    {
        alertLevel = "EMERGENCY";
        return;
    }

    if(!fingerDetected)
    {
        alertLevel = "SAFE";
        return;
    }

    if(riskScore >= 80)
    {
        alertLevel = "EMERGENCY";
    }
    else if(riskScore >= 60)
    {
        alertLevel = "HIGH";
    }
    else if(riskScore >= 40)
    {
        alertLevel = "MEDIUM";
    }
    else if(riskScore >= 20)
    {
        alertLevel = "LOW";
    }
    else
    {
        alertLevel = "SAFE";
    }
}