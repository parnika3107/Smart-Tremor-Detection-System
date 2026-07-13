(function () {
  "use strict";

  const MAX_CHART_POINTS = 60;
  const MAX_EVENT_ITEMS = 20;
  const DUMMY_UPDATE_INTERVAL = 500;
  const ESP32_DATA_URL = "http://10.16.121.241/data";
  const ESP32_FETCH_TIMEOUT = 2000;
  const THEME_STORAGE_KEY = "smartTremorTheme";

  const severityColors = {
    normal: "#35f08a",
    mild: "#f7df5e",
    moderate: "#ff9f43",
    severe: "#ff5f82"
  };

  const dashboardState = {
    theme: "dark",
    charts: {
      heartRate: null,
      tremorMotion: null
    },
    latestValues: {
      heartRate: 0,
      tremorFrequency: 0,
      rms: 0,
      risk: 0,
      healthScore: 0
    },
    simulation: {
      heartRate: 78,
      tremorFrequency: 3.4,
      rms: 0.42,
      phase: 0
    },
    recommendationCategory: "",
    precautionCategory: "",
    lastDashboardData: null,
    offlineNotified: false,
    eventTracker: {
      initialized: false,
      previousHeartRate: null,
      lastHeartRateEventValue: null,
      previousRiskCategory: "",
      previousStatus: "",
      previousAlert: "",
      previousConnected: null,
      previousRecommendationCategory: "",
      previousPrecautionCategory: "",
      healthThresholdsBelow: new Set()
    }
  };

  const elements = {};

  document.addEventListener("DOMContentLoaded", initializeDashboard);

  /**
   * Bootstraps all dashboard behavior. The UI can later receive real ESP32 data
   * by calling window.SmartTremorDetectionSystem.updateDashboard(payload).
   */
  function initializeDashboard() {
    cacheElements();
    restoreThemePreference();
    bindEventListeners();
    updateClock();
    initializeCharts();
    seedDashboard();

    setInterval(updateClock, 1000);
    fetchESP32Data();
    setInterval(fetchESP32Data, DUMMY_UPDATE_INTERVAL);
  }

  function cacheElements() {
    elements.liveClock = document.getElementById("live-clock");
    elements.themeToggle = document.getElementById("theme-toggle");

    elements.connectionStatus = document.getElementById("esp32-connection-status");
    elements.connectionText = elements.connectionStatus?.querySelector(".connection-text");
    elements.connectionDot = elements.connectionStatus?.querySelector(".connection-dot");

    elements.heartRate = document.getElementById("heart-rate-value");
    elements.tremorFrequency = document.getElementById("tremor-frequency-value");
    elements.rms = document.getElementById("motion-rms-value");
    elements.risk = document.getElementById("risk-score-value");
    elements.status = document.getElementById("current-status-value");
    elements.alert = document.getElementById("alert-level-value");
    elements.healthScore = document.getElementById("health-score-value");

    elements.recommendations = document.getElementById("recommendations-list");
    elements.precautions = document.getElementById("precautions-list");
    elements.eventLog = document.getElementById("live-event-log");

    elements.heartRateChart = document.getElementById("heart-rate-chart");
    elements.tremorMotionChart = document.getElementById("tremor-motion-chart");
  }

  function bindEventListeners() {
    elements.themeToggle?.addEventListener("click", toggleTheme);
  }

  function updateClock() {
    if (!elements.liveClock) {
      return;
    }

    const now = new Date();
    elements.liveClock.dateTime = now.toISOString();
    elements.liveClock.textContent = new Intl.DateTimeFormat("en-IN", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).format(now).replace(/\b(am|pm)\b/i, (match) => match.toUpperCase());
  }

  function restoreThemePreference() {
    const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    const preferredTheme = storedTheme === "light" || storedTheme === "dark" ? storedTheme : "dark";

    applyTheme(preferredTheme);
  }

  function toggleTheme() {
    applyTheme(dashboardState.theme === "dark" ? "light" : "dark");
  }

  function applyTheme(theme) {
    dashboardState.theme = theme;
    document.body.classList.toggle("light-theme", theme === "light");
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    updateThemeToggleIcon(theme);
  }

  function updateThemeToggleIcon(theme) {
    if (!elements.themeToggle) {
      return;
    }

    const isLightTheme = theme === "light";
    elements.themeToggle.dataset.themeIcon = isLightTheme ? "🌙" : "☀️";
    elements.themeToggle.setAttribute("aria-pressed", String(isLightTheme));
    elements.themeToggle.setAttribute("aria-label", `Switch to ${isLightTheme ? "dark" : "light"} theme`);
    elements.themeToggle.setAttribute("title", `Switch to ${isLightTheme ? "dark" : "light"} theme`);
  }

  function initializeCharts() {
    const labels = createInitialLabels();
    const heartRateData = createInitialSeries(30, 82, 8, 62, 118);
    const tremorMotionData = createInitialSeries(30, 0.48, 0.22, 0.12, 2.7);

    if (!window.Chart) {
      addEvent("Chart", "Chart.js is not loaded. Chart canvases are ready for initialization.", "fa-solid fa-chart-line");
      return;
    }

    dashboardState.charts.heartRate = createLineChart(
      elements.heartRateChart,
      "Heart Rate (BPM)",
      labels,
      heartRateData,
      severityColors.normal
    );

    dashboardState.charts.tremorMotion = createLineChart(
      elements.tremorMotionChart,
      "Tremor Motion (RMS)",
      labels,
      tremorMotionData,
      severityColors.mild
    );
  }

  function createLineChart(canvas, label, labels, data, color) {
    if (!canvas) {
      return null;
    }

    return new Chart(canvas, {
      type: "line",
      data: {
        labels: labels.slice(),
        datasets: [
          {
            label,
            data: data.slice(),
            borderColor: color,
            backgroundColor: hexToRgba(color, 0.12),
            borderWidth: 3,
            pointRadius: 0,
            pointHoverRadius: 5,
            fill: true,
            tension: 0.38
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 450,
          easing: "easeOutQuart"
        },
        interaction: {
          intersect: false,
          mode: "index"
        },
        plugins: {
          legend: {
            labels: {
              color: getComputedStyle(document.body).getPropertyValue("--color-text").trim() || "#f1f8ff"
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: "rgba(168, 187, 210, 0.8)",
              maxTicksLimit: 6
            },
            grid: {
              color: "rgba(155, 211, 255, 0.08)"
            }
          },
          y: {
            beginAtZero: false,
            ticks: {
              color: "rgba(168, 187, 210, 0.8)"
            },
            grid: {
              color: "rgba(155, 211, 255, 0.08)"
            }
          }
        }
      }
    });
  }

  async function fetchESP32Data() {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), ESP32_FETCH_TIMEOUT);

    try {
      const response = await fetch(ESP32_DATA_URL, {
        cache: "no-store",
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`ESP32 request failed with ${response.status}`);
      }

      const payload = await response.json();
      const dashboardData = mapESP32Payload(payload);

      dashboardState.offlineNotified = false;
      updateDashboard(dashboardData);
    } catch (error) {
      handleESP32Offline();
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function mapESP32Payload(payload) {
    const risk = clamp(Math.round(toNumber(payload?.risk, 0)), 0, 100);
    const connected = String(payload?.sensor || "").toUpperCase() === "CONNECTED";
    const heartRate = clamp(Math.round(toNumber(payload?.hr, 0)), 0, 220);
    const tremorFrequency = Number(toNumber(payload?.freq, 0).toFixed(1));
    const rms = Number(toNumber(payload?.rms ?? payload?.motion, 0).toFixed(3));
    const alert = normalizeAlertLabel(payload?.alert, risk);
    const status = normalizeStatusLabel(payload?.status, alert);

    return {
      heartRate,
      tremorFrequency,
      rms,
      risk,
      status,
      alert,
      healthScore: Math.max(1, 100 - risk),
      connected,
      recommendations: getRecommendations(risk),
      precautions: getPrecautions(risk),
      event: ""
    };
  }

  function handleESP32Offline() {
    const fallbackData = dashboardState.lastDashboardData || {
      heartRate: 0,
      tremorFrequency: 0,
      rms: 0,
      risk: 0,
      status: "Device Offline",
      alert: "Offline",
      healthScore: 1,
      connected: false,
      recommendations: getRecommendations(0),
      precautions: getPrecautions(0),
      event: ""
    };

    updateDashboard({
      ...fallbackData,
      status: "Device Offline",
      alert: "Offline",
      connected: false
    });

    dashboardState.offlineNotified = true;
  }

  function normalizeAlertLabel(alert, risk) {
    const normalizedAlert = String(alert || "").trim().toUpperCase();
    const alertMap = {
      SAFE: "Safe",
      LOW: "Low",
      MEDIUM: "Medium",
      HIGH: "High",
      CRITICAL: "Critical",
      EMERGENCY: "Critical"
    };

    return alertMap[normalizedAlert] || getAlertLabel(risk);
  }

  function normalizeStatusLabel(status, alert) {
    const normalizedStatus = String(status || "").trim().toUpperCase();
    const statusMap = {
      NORMAL: "Normal",
      SAFE: "Normal",
      MILD: "Mild Tremor",
      LOW: "Mild Tremor",
      MODERATE: "Moderate Tremor",
      MEDIUM: "Moderate Tremor",
      HIGH: "High Tremor",
      SEVERE: "Severe Tremor",
      CRITICAL: "Severe Tremor",
      OFFLINE: "Device Offline"
    };

    return statusMap[normalizedStatus] || getStatusLabel(alert);
  }

  function seedDashboard() {
    updateDashboard({
      heartRate: 82,
      tremorFrequency: 3.4,
      rms: 0.48,
      risk: 18,
      status: "Stable",
      alert: "Normal",
      healthScore: 92,
      connected: false,
      recommendations: [
        "Keep the monitoring band secured during readings.",
        "Maintain a relaxed seated posture for accurate measurements.",
        "Review sustained abnormal trends with a clinician."
      ],
      precautions: [
        "Do not use dashboard readings as emergency diagnosis.",
        "Reconnect ESP32 before relying on live sensor values.",
        "Keep the device charged before monitoring sessions."
      ],
      event: "Dashboard initialized with simulated monitoring data."
    });
  }

  /**
   * Single public UI update function.
   *
   * @param {Object} data
   * @param {number} data.heartRate
   * @param {number} data.tremorFrequency
   * @param {number} data.rms
   * @param {number} data.risk
   * @param {string} data.status
   * @param {string} data.alert
   * @param {number} data.healthScore
   * @param {boolean} data.connected
   * @param {string[]} data.recommendations
   * @param {string[]} data.precautions
   * @param {string} data.event
   */
  function updateDashboard(data) {
    const normalizedData = normalizeDashboardData(data);

    updateCards(normalizedData);
    updateConnectionStatus(normalizedData.connected);
    const recommendationsChanged = updateRecommendations(normalizedData.risk);
    const precautionsChanged = updatePrecautions(normalizedData.risk);
    updateStatusColors(normalizedData);
    updateCharts(normalizedData);
    processSmartEvents(normalizedData, recommendationsChanged, precautionsChanged);
  }

  function updateCards(data) {
    animateDataValue(elements.heartRate, data.heartRate, 0, "heartRate");
    animateDataValue(elements.tremorFrequency, data.tremorFrequency, 1, "tremorFrequency");
    animateDataValue(elements.rms, data.rms, 2, "rms");
    animateDataValue(elements.risk, data.risk, 0, "risk");
    animateDataValue(elements.healthScore, data.healthScore, 0, "healthScore");

    setText(elements.status, data.status);
    setText(elements.alert, data.alert);
  }

  function updateCharts(data) {
    const label = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(new Date());

    appendChartPoint(dashboardState.charts.heartRate, label, data.heartRate, getSeverityColor(data.alert));
    appendChartPoint(dashboardState.charts.tremorMotion, label, data.rms, getSeverityColor(data.alert));
  }

  function updateRecommendations(risk) {
    const category = getRiskCategory(risk);

    if (dashboardState.recommendationCategory === category) {
      return false;
    }

    dashboardState.recommendationCategory = category;
    renderList(elements.recommendations, getRecommendations(risk), true);
    return true;
  }

  function updatePrecautions(risk) {
    const category = getRiskCategory(risk);

    if (dashboardState.precautionCategory === category) {
      return false;
    }

    dashboardState.precautionCategory = category;
    renderList(elements.precautions, getPrecautions(risk), true);
    return true;
  }

  function addEvent(eventType, description, iconClass) {
    if (!elements.eventLog || !description) {
      return;
    }

    removeInitialEventPlaceholder();

    const item = document.createElement("li");
    const icon = document.createElement("i");
    const content = document.createElement("span");
    const time = document.createElement("time");
    const type = document.createElement("strong");
    const text = document.createElement("span");
    const now = new Date();

    item.className = "event-log-item";
    item.style.opacity = "0";
    item.style.transform = "translateY(-8px)";
    item.style.transition = "opacity 260ms ease, transform 260ms ease";
    icon.className = iconClass || "fa-solid fa-circle-info";
    icon.setAttribute("aria-hidden", "true");
    icon.style.flex = "0 0 auto";
    icon.style.color = "var(--color-cyan)";
    content.style.display = "grid";
    content.style.gap = "2px";
    time.dateTime = now.toISOString();
    time.textContent = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(now);
    type.textContent = eventType;
    text.textContent = description;

    content.append(type, text);
    item.append(time, icon, content);
    elements.eventLog.prepend(item);
    requestAnimationFrame(() => {
      item.style.opacity = "1";
      item.style.transform = "translateY(0)";
    });

    while (elements.eventLog.children.length > MAX_EVENT_ITEMS) {
      elements.eventLog.lastElementChild.remove();
    }
  }

  function processSmartEvents(data, recommendationsChanged, precautionsChanged) {
    const tracker = dashboardState.eventTracker;
    const currentRiskCategory = getRiskCategory(data.risk);

    if (!tracker.initialized) {
      tracker.initialized = true;
      tracker.previousHeartRate = data.heartRate;
      tracker.lastHeartRateEventValue = data.heartRate;
      tracker.previousRiskCategory = currentRiskCategory;
      tracker.previousStatus = data.status;
      tracker.previousAlert = data.alert;
      tracker.previousConnected = data.connected;
      tracker.previousRecommendationCategory = currentRiskCategory;
      tracker.previousPrecautionCategory = currentRiskCategory;
      tracker.healthThresholdsBelow = getHealthThresholdsBelow(data.healthScore);

      addEvent(
        "Connection",
        data.connected ? "ESP32 Connected." : "ESP32 Disconnected.",
        "fa-solid fa-wifi"
      );

      if (recommendationsChanged) {
        addEvent("Recommendation", "Recommendations updated.", "fa-solid fa-lightbulb");
      }

      if (precautionsChanged) {
        addEvent("Precaution", "Precautions updated.", "fa-solid fa-shield-halved");
      }

      return;
    }

    trackHeartRateEvent(data, tracker);
    trackRiskEvent(currentRiskCategory, tracker);
    trackStatusEvent(data.status, tracker);
    trackAlertEvent(data.alert, tracker);
    trackConnectionEvent(data.connected, tracker);
    trackHealthScoreEvents(data.healthScore, tracker);

    if (recommendationsChanged && tracker.previousRecommendationCategory !== currentRiskCategory) {
      addEvent("Recommendation", "Recommendations updated.", "fa-solid fa-lightbulb");
      tracker.previousRecommendationCategory = currentRiskCategory;
    }

    if (precautionsChanged && tracker.previousPrecautionCategory !== currentRiskCategory) {
      addEvent("Precaution", "Precautions updated.", "fa-solid fa-shield-halved");
      tracker.previousPrecautionCategory = currentRiskCategory;
    }

    tracker.previousHeartRate = data.heartRate;
  }

  function trackHeartRateEvent(data, tracker) {
    const normalHeartRateMin = 65;
    const normalHeartRateMax = 100;
    const wasOutsideNormal =
      tracker.previousHeartRate < normalHeartRateMin || tracker.previousHeartRate > normalHeartRateMax;
    const isNormal = data.heartRate >= normalHeartRateMin && data.heartRate <= normalHeartRateMax;

    if (wasOutsideNormal && isNormal) {
      addEvent(
        "Heart Rate",
        `Heart Rate returned to normal (${data.heartRate} BPM)`,
        "fa-solid fa-heart-pulse"
      );
      tracker.lastHeartRateEventValue = data.heartRate;
      return;
    }

    if (Math.abs(data.heartRate - tracker.lastHeartRateEventValue) > 10) {
      const direction = data.heartRate > tracker.lastHeartRateEventValue ? "increased" : "decreased";
      addEvent(
        "Heart Rate",
        `Heart Rate ${direction} to ${data.heartRate} BPM`,
        "fa-solid fa-heart-pulse"
      );
      tracker.lastHeartRateEventValue = data.heartRate;
    }
  }

  function trackRiskEvent(currentRiskCategory, tracker) {
    if (currentRiskCategory === tracker.previousRiskCategory) {
      return;
    }

    addEvent(
      "Risk",
      `Risk Level changed to ${getRiskEventLabel(currentRiskCategory)}`,
      "fa-solid fa-triangle-exclamation"
    );
    tracker.previousRiskCategory = currentRiskCategory;
  }

  function trackStatusEvent(status, tracker) {
    if (status === tracker.previousStatus) {
      return;
    }

    addEvent("Status", `Status changed to ${status.toUpperCase()}`, "fa-solid fa-circle-check");
    tracker.previousStatus = status;
  }

  function trackAlertEvent(alert, tracker) {
    if (alert === tracker.previousAlert) {
      return;
    }

    addEvent("Alert", `Alert Level: ${alert.toUpperCase()}`, "fa-solid fa-bell");
    tracker.previousAlert = alert;
  }

  function trackConnectionEvent(connected, tracker) {
    if (connected === tracker.previousConnected) {
      return;
    }

    addEvent("Connection", connected ? "ESP32 Connected." : "ESP32 Disconnected.", "fa-solid fa-wifi");
    tracker.previousConnected = connected;
  }

  function trackHealthScoreEvents(healthScore, tracker) {
    const nextThresholdsBelow = getHealthThresholdsBelow(healthScore);

    [80, 60, 40, 20].forEach((threshold) => {
      if (nextThresholdsBelow.has(threshold) && !tracker.healthThresholdsBelow.has(threshold)) {
        addEvent(
          "Health Score",
          `Health Score dropped below ${threshold}%.`,
          "fa-solid fa-heart-pulse"
        );
      }
    });

    tracker.healthThresholdsBelow = nextThresholdsBelow;
  }

  function removeInitialEventPlaceholder() {
    const firstItem = elements.eventLog?.firstElementChild;

    if (!firstItem) {
      return;
    }

    const placeholderTime = firstItem.querySelector("time")?.textContent.trim();

    if (placeholderTime === "--:--:--") {
      elements.eventLog.replaceChildren();
    }
  }

  function updateConnectionStatus(connected) {
    if (!elements.connectionStatus) {
      return;
    }

    const label = connected ? "ESP32 Connected" : "ESP32 Disconnected";
    const color = connected ? severityColors.normal : severityColors.severe;

    elements.connectionStatus.dataset.connected = String(connected);
    elements.connectionStatus.classList.toggle("is-connected", connected);
    elements.connectionStatus.classList.toggle("is-disconnected", !connected);
    setText(elements.connectionText, label);

    if (elements.connectionDot) {
      elements.connectionDot.style.backgroundColor = color;
      elements.connectionDot.style.boxShadow = `0 0 0 0 ${hexToRgba(color, 0.5)}`;
    }
  }

  function updateStatusColors(data) {
    const severity = getSeverity(data.alert || data.status);
    const color = getSeverityColor(severity);
    const healthSeverity = getHealthSeverity(data.healthScore);
    const healthColor = getSeverityColor(healthSeverity);

    applySeverity(elements.status, severity, color);
    applySeverity(elements.alert, severity, color);
    applySeverity(elements.risk?.closest(".metric-card"), severity, color);
    applySeverity(elements.healthScore?.closest(".summary-item"), healthSeverity, healthColor);
  }

  function generateDummyData() {
    const connected = true;
    const simulation = dashboardState.simulation;

    simulation.phase += 0.08;

    const tremorLoad =
      0.5 +
      Math.sin(simulation.phase) * 0.26 +
      Math.sin(simulation.phase * 0.37 + 1.8) * 0.16 +
      Math.sin(simulation.phase * 0.13) * 0.1;

    const targetHeartRate = 65 + normalizeRange(tremorLoad, 0, 1) * 55 + Math.sin(simulation.phase * 0.7) * 4;
    const targetTremorFrequency = 2.5 + normalizeRange(tremorLoad, 0, 1) * 7.5 + Math.sin(simulation.phase * 1.2) * 0.28;
    const targetRms = 0.1 + normalizeRange(tremorLoad, 0, 1) * 2.9 + Math.sin(simulation.phase * 0.9 + 0.6) * 0.12;

    simulation.heartRate = smoothValue(simulation.heartRate, targetHeartRate, 0.14, 65, 120);
    simulation.tremorFrequency = smoothValue(simulation.tremorFrequency, targetTremorFrequency, 0.12, 2.5, 10);
    simulation.rms = smoothValue(simulation.rms, targetRms, 0.13, 0.1, 3);

    const heartRate = Math.round(simulation.heartRate);
    const tremorFrequency = Number(simulation.tremorFrequency.toFixed(1));
    const rms = Number(simulation.rms.toFixed(2));
    const risk = calculateRisk(heartRate, tremorFrequency, rms);
    const healthScore = Math.max(1, 100 - risk);
    const alert = getAlertLabel(risk);
    const status = getStatusLabel(alert);

    return {
      heartRate,
      tremorFrequency,
      rms,
      risk,
      status,
      alert,
      healthScore,
      connected,
      recommendations: getRecommendations(risk),
      precautions: getPrecautions(risk),
      event: `Live simulation: HR ${heartRate} BPM, Tremor ${tremorFrequency.toFixed(1)} Hz, RMS ${rms.toFixed(2)}, Risk ${risk}%.`
    };
  }

  function normalizeDashboardData(data) {
    return {
      heartRate: toNumber(data?.heartRate, 0),
      tremorFrequency: toNumber(data?.tremorFrequency, 0),
      rms: toNumber(data?.rms, 0),
      risk: clamp(Math.round(toNumber(data?.risk, 0)), 0, 100),
      status: data?.status || "Monitoring",
      alert: data?.alert || "Normal",
      healthScore: clamp(Math.round(toNumber(data?.healthScore, 0)), 0, 100),
      connected: Boolean(data?.connected),
      recommendations: Array.isArray(data?.recommendations) ? data.recommendations : [],
      precautions: Array.isArray(data?.precautions) ? data.precautions : [],
      event: data?.event || ""
    };
  }

  function animateDataValue(element, nextValue, decimals, stateKey) {
    if (!element) {
      return;
    }

    const startValue = dashboardState.latestValues[stateKey] || 0;
    const endValue = Number(nextValue);
    const duration = 650;
    const startedAt = performance.now();

    dashboardState.latestValues[stateKey] = endValue;

    function renderFrame(now) {
      const progress = clamp((now - startedAt) / duration, 0, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const currentValue = startValue + (endValue - startValue) * easedProgress;

      element.value = Number(currentValue.toFixed(decimals));
      element.textContent = currentValue.toFixed(decimals);

      if (progress < 1) {
        requestAnimationFrame(renderFrame);
      }
    }

    requestAnimationFrame(renderFrame);
  }

  function appendChartPoint(chart, label, value, color) {
    if (!chart) {
      return;
    }

    chart.data.labels.push(label);
    chart.data.datasets[0].data.push(value);
    chart.data.datasets[0].borderColor = color;
    chart.data.datasets[0].backgroundColor = hexToRgba(color, 0.12);

    while (chart.data.labels.length > MAX_CHART_POINTS) {
      chart.data.labels.shift();
      chart.data.datasets[0].data.shift();
    }

    chart.update("none");
  }

  function renderList(listElement, items, shouldFade) {
    if (!listElement) {
      return;
    }

    if (shouldFade) {
      listElement.style.transition = "opacity 220ms ease";
      listElement.style.opacity = "0";
    }

    window.setTimeout(() => {
    listElement.replaceChildren();
    items.forEach((item) => {
      const listItem = document.createElement("li");
      listItem.textContent = item;
      listElement.append(listItem);
    });

      if (shouldFade) {
        requestAnimationFrame(() => {
          listElement.style.opacity = "1";
        });
      }
    }, shouldFade ? 180 : 0);
  }

  function applySeverity(element, severity, color) {
    if (!element) {
      return;
    }

    element.dataset.severity = severity;
    element.style.borderColor = hexToRgba(color, 0.42);
    element.style.color = color;

    if (element.matches("dd")) {
      element.style.backgroundColor = hexToRgba(color, 0.12);
      element.style.boxShadow = `0 0 22px ${hexToRgba(color, 0.12)}`;
    }
  }

  function setText(element, value) {
    if (element) {
      element.textContent = value;
    }
  }

  function createInitialLabels() {
    const labels = [];

    for (let index = MAX_CHART_POINTS - 1; index >= 0; index -= 1) {
      const timestamp = new Date(Date.now() - index * DUMMY_UPDATE_INTERVAL);
      labels.push(new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(timestamp));
    }

    return labels;
  }

  function createInitialSeries(length, baseline, variance, min, max) {
    return Array.from({ length }, () => Number(clamp(baseline + randomBetween(-variance, variance), min, max).toFixed(2)));
  }

  function calculateRisk(heartRate, tremorFrequency, rms) {
    const heartComponent = normalizeRange(heartRate, 65, 120) * 18;
    const tremorComponent = normalizeRange(tremorFrequency, 2.5, 10) * 46;
    const motionComponent = normalizeRange(rms, 0.1, 3) * 36;
    const combinedRisk = heartComponent + tremorComponent + motionComponent;

    return clamp(Math.round(10 + combinedRisk * 0.89), 10, 99);
  }

  function getAlertLabel(risk) {
    if (risk > 85) {
      return "Critical";
    }

    if (risk >= 65) {
      return "High";
    }

    if (risk >= 45) {
      return "Medium";
    }

    if (risk >= 25) {
      return "Low";
    }

    return "Safe";
  }

  function getStatusLabel(alert) {
    const statusMap = {
      Safe: "Normal",
      Low: "Mild Tremor",
      Medium: "Moderate Tremor",
      High: "High Tremor",
      Critical: "Severe Tremor"
    };

    return statusMap[alert] || "Monitoring";
  }

  function getRiskCategory(risk) {
    if (risk >= 85) {
      return "very-high";
    }

    if (risk >= 65) {
      return "high";
    }

    if (risk >= 45) {
      return "moderate";
    }

    if (risk >= 25) {
      return "low";
    }

    return "very-low";
  }

  function getRiskEventLabel(category) {
    const labels = {
      "very-low": "SAFE",
      low: "LOW",
      moderate: "MODERATE",
      high: "HIGH",
      "very-high": "CRITICAL"
    };

    return labels[category] || "SAFE";
  }

  function getHealthThresholdsBelow(healthScore) {
    return new Set([80, 60, 40, 20].filter((threshold) => healthScore < threshold));
  }

  function getRecommendations(risk) {
    const category = getRiskCategory(risk);

    if (category === "very-high") {
      return [
        "Seek immediate medical evaluation.",
        "Continue wearing the device.",
        "Keep emergency contact informed."
      ];
    }

    if (category === "high") {
      return [
        "Contact your physician.",
        "Continue continuous monitoring.",
        "Record symptom progression."
      ];
    }

    if (category === "moderate") {
      return [
        "Limit strenuous activities.",
        "Monitor symptoms closely.",
        "Consider consulting a healthcare professional."
      ];
    }

    if (category === "low") {
      return [
        "Reduce caffeine intake.",
        "Take short rest breaks.",
        "Continue monitoring tremor patterns."
      ];
    }

    return [
      "Continue normal daily activities.",
      "Maintain proper hydration.",
      "Wear the Smart Tremor Band correctly."
    ];
  }

  function getPrecautions(risk) {
    const category = getRiskCategory(risk);

    if (category === "very-high") {
      return [
        "Do not drive.",
        "Stay with someone if symptoms become severe.",
        "Follow medical advice immediately."
      ];
    }

    if (category === "high") {
      return [
        "Avoid operating heavy machinery.",
        "Inform a family member if symptoms worsen."
      ];
    }

    if (category === "moderate") {
      return [
        "Avoid driving if tremors increase.",
        "Stay seated during severe tremor episodes."
      ];
    }

    if (category === "low") {
      return [
        "Avoid excessive stress.",
        "Ensure the band fits securely."
      ];
    }

    return [
      "Continue routine monitoring.",
      "Keep the device charged."
    ];
  }

  function getSeverity(value) {
    const normalizedValue = String(value || "").toLowerCase();

    if (normalizedValue.includes("critical") || normalizedValue.includes("severe")) {
      return "severe";
    }

    if (normalizedValue.includes("high") || normalizedValue.includes("medium") || normalizedValue.includes("moderate")) {
      return "moderate";
    }

    if (normalizedValue.includes("low") || normalizedValue.includes("mild")) {
      return "mild";
    }

    return "normal";
  }

  function getHealthSeverity(score) {
    if (score <= 35) {
      return "severe";
    }

    if (score <= 60) {
      return "moderate";
    }

    if (score <= 80) {
      return "mild";
    }

    return "normal";
  }

  function getSeverityColor(value) {
    const severity = severityColors[value] ? value : getSeverity(value);
    return severityColors[severity] || severityColors.normal;
  }

  function normalizeRange(value, min, max) {
    return clamp((value - min) / (max - min), 0, 1);
  }

  function smoothValue(currentValue, targetValue, smoothingFactor, min, max) {
    return clamp(currentValue + (targetValue - currentValue) * smoothingFactor, min, max);
  }

  function toNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function randomBetween(min, max) {
    return Math.random() * (max - min) + min;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function hexToRgba(hex, alpha) {
    const normalizedHex = hex.replace("#", "");
    const red = parseInt(normalizedHex.slice(0, 2), 16);
    const green = parseInt(normalizedHex.slice(2, 4), 16);
    const blue = parseInt(normalizedHex.slice(4, 6), 16);

    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  window.SmartTremorDetectionSystem = {
    updateDashboard,
    generateDummyData,
    initializeCharts
  };
})();

/* ===========================
   Patient Profile Modal
=========================== */

const profileButton = document.getElementById("profile-button");
const profileModal = document.getElementById("profile-modal");
const closeProfile = document.getElementById("close-profile");

profileButton.addEventListener("click", () => {
    profileModal.classList.add("show");
});

closeProfile.addEventListener("click", () => {
    profileModal.classList.remove("show");
});

window.addEventListener("click", (e) => {
    if (e.target === profileModal) {
        profileModal.classList.remove("show");
    }
});

/* ===========================
   Notification Modal
=========================== */

const notificationButton = document.getElementById("notification-button");
const notificationModal = document.getElementById("notification-modal");
const closeNotification = document.getElementById("close-notification");

notificationButton.addEventListener("click", () => {
    notificationModal.classList.add("show");
});

closeNotification.addEventListener("click", () => {
    notificationModal.classList.remove("show");
});

window.addEventListener("click", (e) => {
    if (e.target === notificationModal) {
        notificationModal.classList.remove("show");
    }
});

// =========================
// Notification Function
// =========================
function addNotification(message, icon = "ℹ️") {
    const list = document.getElementById("notification-list");
    if (!list) return;

    const now = new Date().toLocaleTimeString();

    const item = document.createElement("p");
    item.innerHTML = `<strong>${now}</strong><br>${icon} ${message}`;

    list.prepend(item);

    // Keep only latest 10 notifications
    while (list.children.length > 10) {
        list.removeChild(list.lastChild);
    }
}

addNotification("Dashboard Opened", "📱");
// Demo notifications

setTimeout(() => {
    addNotification("Monitoring Session Started", "▶️");
}, 3000);

setTimeout(() => {
    addNotification("ESP32 Connected to Wi-Fi", "📡");
}, 5000);

setTimeout(() => {
    addNotification("Device Connected", "🟢");
}, 7000);

setTimeout(() => {
    addNotification("Heart Rate Sensor Initialized", "❤️");
}, 9000);



function addNotification(message, icon = "ℹ️") {

    const list = document.getElementById("notification-list");

    if (!list) return;

    const now = new Date();

    const time = now.toLocaleTimeString();

    const item = document.createElement("p");

    item.innerHTML =
        `<strong>${time}</strong><br>${icon} ${message}`;

    list.prepend(item);
}

// =========================
// Session History Modal
// =========================

const sessionHistoryBtn = document.getElementById("session-history-btn");
const sessionHistoryModal = document.getElementById("session-history-modal");
const closeSessionHistory = document.getElementById("close-session-history");

if (sessionHistoryBtn && sessionHistoryModal && closeSessionHistory) {

    sessionHistoryBtn.addEventListener("click", function (e) {
        e.preventDefault();
        sessionHistoryModal.style.display = "flex";
        document.body.style.overflow = "hidden";
    });

    closeSessionHistory.addEventListener("click", function () {
        sessionHistoryModal.style.display = "none";
        document.body.style.overflow = "auto";
    });

    window.addEventListener("click", function (e) {
        if (e.target === sessionHistoryModal) {
            sessionHistoryModal.style.display = "none";
        }
    });

}

// =========================
// Medical Reports Modal
// =========================

const reportsBtn = document.getElementById("reports-btn");
const reportsModal = document.getElementById("reports-modal");
const closeReports = document.getElementById("close-reports");

if (reportsBtn && reportsModal && closeReports) {

    reportsBtn.addEventListener("click", function(e) {
        e.preventDefault();
        reportsModal.style.display = "flex";
        document.body.style.overflow = "hidden";
    });

    closeReports.addEventListener("click", function() {
        reportsModal.style.display = "none";
        document.body.style.overflow = "auto";
    });

    window.addEventListener("click", function(e) {
        if (e.target === reportsModal) {
            reportsModal.style.display = "none";
            document.body.style.overflow = "auto";
        }
    });

}

// =========================
// System Settings Modal
// =========================

const settingsBtn = document.getElementById("settings-btn");
const settingsModal = document.getElementById("settings-modal");
const closeSettings = document.getElementById("close-settings");

if (settingsBtn && settingsModal && closeSettings) {

    settingsBtn.addEventListener("click", function(e) {
        e.preventDefault();
        settingsModal.style.display = "flex";
        document.body.style.overflow = "hidden";
    });

    closeSettings.addEventListener("click", function() {
        settingsModal.style.display = "none";
        document.body.style.overflow = "auto";
    });

    window.addEventListener("click", function(e) {
        if (e.target === settingsModal) {
            settingsModal.style.display = "none";
            document.body.style.overflow = "auto";
        }
    });

}

// =========================
// Logout Modal
// =========================

const logoutBtn = document.getElementById("logout-btn");
const logoutModal = document.getElementById("logout-modal");
const closeLogout = document.getElementById("close-logout");
const cancelLogout = document.getElementById("cancel-logout");
const confirmLogout = document.getElementById("confirm-logout");

if (logoutBtn) {

    logoutBtn.addEventListener("click", function(e){
        e.preventDefault();
        logoutModal.style.display="flex";
        document.body.style.overflow="hidden";
    });

    function closeLogoutModal(){
        logoutModal.style.display="none";
        document.body.style.overflow="auto";
    }

    closeLogout.addEventListener("click", closeLogoutModal);
    cancelLogout.addEventListener("click", closeLogoutModal);

    window.addEventListener("click", function(e){
        if(e.target===logoutModal){
            closeLogoutModal();
        }
    });

    confirmLogout.addEventListener("click", function(){

        alert("Monitoring session ended successfully.");

        closeLogoutModal();

    });

}


const sidebarProfile = document.getElementById("sidebar-profile");

if (sidebarProfile) {
    sidebarProfile.addEventListener("click", function (e) {
        e.preventDefault();

        // Open the same modal as the top profile button
        document.getElementById("profile-modal").style.display = "flex";
        document.body.style.overflow = "hidden";
    });
}