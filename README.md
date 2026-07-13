# 🩺 Smart Tremor Detection System

An IoT-based Smart Tremor Detection System designed to monitor tremors and heart rate in real time using wearable sensors. The system combines an ESP32-based wearable device with an interactive web dashboard to provide continuous patient monitoring, health insights, and live data visualization.

---

## 📌 Project Overview

The Smart Tremor Detection System is a wearable healthcare solution that detects abnormal hand tremors and monitors heart rate in real time. Motion data from the accelerometer and heart rate data from the pulse sensor are processed by the ESP32 and displayed on both an OLED screen and a responsive web dashboard.

The dashboard provides healthcare professionals and caregivers with live monitoring, session history, medical reports, notifications, and patient information, making it suitable for remote patient monitoring and early detection of tremor-related conditions.

---

## ✨ Features

- ❤️ Real-time Heart Rate Monitoring
- 📈 Tremor Detection and Classification
- 📊 Motion RMS Calculation
- 📟 OLED Display for Instant Patient Feedback
- 🌐 Interactive Web Dashboard
- 📋 Patient Profile Management
- 🕒 Session History
- 📄 Medical Reports
- 🔔 Notification System
- ⚙️ System Settings
- 🚪 Logout Confirmation
- 📡 ESP32 Wi-Fi Connectivity

---

## 🛠️ Hardware Components

- ESP32 Development Board
- MAX30102 Heart Rate Sensor
- LIS3DH 3-Axis Accelerometer
- SSD1306 OLED Display (128×64)
- Breadboard & Jumper Wires
- USB Cable

---

## 💻 Software & Technologies

### Embedded
- Arduino IDE
- C++
- ESP32 Wi-Fi Library

### Web Dashboard
- HTML5
- CSS3
- JavaScript
- Chart.js

---

## 📊 Dashboard Features

The web dashboard includes:

- Live Health Metrics
- Heart Rate Monitoring
- Tremor Frequency Display
- Motion RMS
- Risk Score
- Health Summary
- Interactive Charts
- Notifications
- Patient Profile
- Session History
- Medical Reports
- System Settings

---

## 📟 OLED Display

The OLED provides quick patient feedback by displaying:

- Tremor Status
- Heart Rate
- Motion RMS
- Finger Detection Status
- Fall Detection Alerts

---

## 🚀 How It Works

1. The MAX30102 measures the patient's heart rate.
2. The LIS3DH detects hand movement.
3. The ESP32 processes sensor data.
4. Tremor intensity is calculated using Motion RMS.
5. The ESP32 transmits data over Wi-Fi.
6. The dashboard displays live health metrics.
7. The OLED provides instant feedback to the patient.

---

## 📁 Project Structure

```
Smart-Tremor-Detection-System/
│
├── dashboard/
│   ├── index.html
│   ├── style.css
│   ├── script.js
│
├── wristband/
│   └── wristband.ino
│
├── assets/
│
└── README.md
```

---

## 🎯 Future Enhancements

- Firebase Cloud Database Integration
- User Authentication
- Historical Data Storage
- AI-Based Tremor Classification
- Doctor Portal
- Mobile Application
- SMS & Email Alerts
- PDF Report Generation

---

## 👩‍💻 Author

**Parnika**

B.Tech Electronics & Communication Engineering (Industry 4.0 – Smart Automation & IoT Systems)

Model Institute of Engineering and Technology (MIET)

---

## 📜 License

This project is developed for academic and educational purposes.

---
