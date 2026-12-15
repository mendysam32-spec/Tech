const { app, BrowserWindow, ipcMain, dialog, nativeImage, screen } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");
const isDev = process.env.NODE_ENV === "development";

// Silent background updates: check quietly, download automatically, and
// install silently when the app quits (or immediately on "Restart & Update").
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.autoRunAppAfterInstall = true;
autoUpdater.allowDowngrade = false;

const UPDATE_CHECK_DELAY_MS = 15 * 1000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

let mainWindow = null;
let isOnline = true;
let updatePhase = "idle"; // idle | checking | downloading | downloaded
let updateInfo = null;

// Small rolling log so silent update failures can be diagnosed on a user's PC.
let updaterLogFile = null;
function logUpdater(level, args) {
  try {
    if (!updaterLogFile) updaterLogFile = path.join(app.getPath("userData"), "updater.log");
    if (fs.existsSync(updaterLogFile) && fs.statSync(updaterLogFile).size > 512 * 1024) {
      fs.writeFileSync(updaterLogFile, "");
    }
    const text = args.map((value) => {
      if (value instanceof Error) return value.stack || value.message;
      return typeof value === "string" ? value : JSON.stringify(value);
    }).join(" ");
    fs.appendFileSync(updaterLogFile, `[${new Date().toISOString()}] [${level}] ${text}\n`);
  } catch (_) {}
}
autoUpdater.logger = {
  info: (...args) => logUpdater("info", args),
  warn: (...args) => logUpdater("warn", args),
  error: (...args) => logUpdater("error", args),
  debug: (...args) => logUpdater("debug", args),
};

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const winWidth = Math.min(1200, width - 100);
  const winHeight = Math.min(800, height - 100);

  mainWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    minWidth: 900,
    minHeight: 650,
    center: true,
    show: false,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  const startUrl = isDev
    ? "http://localhost:5173"
    : `file://${path.join(__dirname, "..", "index.html")}`;

  mainWindow.loadURL(startUrl);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.webContents.on("did-finish-load", refreshOnlineStatus);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  return mainWindow;
}

app.whenReady().then(() => {
  createWindow();
  startSilentUpdater();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// --- Online / offline tracking ---
function setOnline(online) {
  const next = Boolean(online);
  if (next === isOnline) return;
  isOnline = next;
  if (next) scheduleSilentUpdateCheck(5000);
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send("online-status", next);
  }
}

async function refreshOnlineStatus() {
  if (!mainWindow || !mainWindow.webContents) return;
  try {
    const online = await mainWindow.webContents.executeJavaScript("navigator.onLine");
    setOnline(online);
  } catch (_) {}
}

setInterval(refreshOnlineStatus, 10000);

// Expose online status to renderer via IPC sync
ipcMain.handle("get-online-status", () => isOnline);

// --- Silent background updater ---
function scheduleSilentUpdateCheck(delay = UPDATE_CHECK_DELAY_MS) {
  if (isDev) return;
  const timer = setTimeout(silentUpdateCheck, delay);
  if (timer.unref) timer.unref();
}

function startSilentUpdater() {
  if (isDev) return;
  scheduleSilentUpdateCheck(UPDATE_CHECK_DELAY_MS);
  const interval = setInterval(silentUpdateCheck, UPDATE_CHECK_INTERVAL_MS);
  if (interval.unref) interval.unref();
}

function trackDownload(result) {
  if (result && result.downloadPromise) {
    updatePhase = "downloading";
    result.downloadPromise
      .then(() => { if (updatePhase !== "downloaded") updatePhase = "idle"; })
      .catch((err) => {
        updatePhase = "idle";
        logUpdater("warn", ["Silent update download failed: " + (err && err.message ? err.message : err)]);
      });
  } else {
    updatePhase = "idle";
  }
}

function silentUpdateCheck() {
  if (isDev || !isOnline || updatePhase !== "idle") return;
  updatePhase = "checking";
  autoUpdater.checkForUpdates()
    .then(trackDownload)
    .catch((err) => {
      updatePhase = "idle";
      logUpdater("warn", ["Silent update check failed: " + (err && err.message ? err.message : err)]);
    });
}

// --- Auto-updater events ---
autoUpdater.on("checking-for-update", () => {
  if (mainWindow) mainWindow.webContents.send("update-status", "checking");
});
autoUpdater.on("update-available", (info) => {
  updateInfo = info;
  updatePhase = "downloading";
  logUpdater("info", [`Update available: ${info && info.version}`]);
  if (mainWindow) mainWindow.webContents.send("update-available", info);
});
autoUpdater.on("update-not-available", () => {
  if (updatePhase !== "downloaded") updatePhase = "idle";
  if (mainWindow) mainWindow.webContents.send("update-not-available");
});
autoUpdater.on("error", (err) => {
  if (updatePhase !== "downloaded") updatePhase = "idle";
  logUpdater("error", [err && err.message ? err.message : err]);
  if (mainWindow) mainWindow.webContents.send("update-error", err && err.message ? err.message : String(err));
});
autoUpdater.on("download-progress", (progress) => {
  if (mainWindow) mainWindow.webContents.send("update-progress", progress);
});
autoUpdater.on("update-downloaded", (info) => {
  updateInfo = info || updateInfo;
  updatePhase = "downloaded";
  logUpdater("info", [`Update downloaded: ${info && info.version}; will install on quit`]);
  if (mainWindow) mainWindow.webContents.send("update-downloaded", info);
});

// --- IPC: check for updates ---
ipcMain.handle("check-for-updates", async () => {
  try {
    if (updatePhase === "downloaded") {
      if (mainWindow) mainWindow.webContents.send("update-downloaded", updateInfo || {});
      return { success: true, status: "downloaded" };
    }
    if (updatePhase === "checking" || updatePhase === "downloading") {
      return { success: true, status: updatePhase };
    }
    updatePhase = "checking";
    const result = await autoUpdater.checkForUpdates();
    trackDownload(result);
    return { success: true, status: updatePhase };
  } catch (err) {
    updatePhase = "idle";
    return { success: false, error: err.message };
  }
});

// --- IPC: download update (kept for the manual fallback path) ---
ipcMain.handle("download-and-install-update", async () => {
  try {
    if (updatePhase === "downloaded" || updatePhase === "downloading") return { success: true };
    await autoUpdater.downloadUpdate();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// --- IPC: quit and install ---
ipcMain.handle("quit-and-install", () => {
  if (updatePhase !== "downloaded") return { success: false, error: "No update is ready to install." };
  // Silent install (/S) and relaunch once the update has been applied.
  autoUpdater.quitAndInstall(true, true);
  return { success: true };
});

// --- IPC: app version ---
ipcMain.handle("get-app-version", () => app.getVersion());

// --- IPC: choose directory (for export/backup) ---
ipcMain.handle("choose-directory", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory", "createDirectory"],
  });
  return result;
});

// --- IPC: save file ---
ipcMain.handle("save-file", async (event, { defaultPath, data }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath,
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  if (!result.canceled && result.filePath) {
    fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2));
    return { success: true, path: result.filePath };
  }
  return { success: false };
});

// --- IPC: open file ---
ipcMain.handle("open-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  if (!result.canceled && result.filePaths[0]) {
    const data = fs.readFileSync(result.filePaths[0], "utf-8");
    return { success: true, path: result.filePaths[0], data };
  }
  return { success: false };
});

module.exports = { createWindow, isOnline };
