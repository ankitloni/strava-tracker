const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const http = require('http');

const PORT = parseInt(process.env.PORT || '4000', 10);
let mainWindow = null;

function waitForServer(url, timeoutMs = 10000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error('RUNNALYZE local server failed to start in time.'));
          return;
        }
        setTimeout(check, 200);
      });
    };
    check();
  });
}

function startEmbeddedServer() {
  // Store tokens, workouts & app state safely in the project's .data folder in dev,
  // or Electron's writable userData folder when packaged as an .exe.
  if (app.isPackaged && !process.env.RUNNALYZE_DATA_DIR) {
    process.env.RUNNALYZE_DATA_DIR = path.join(app.getPath('userData'), 'data');
  }
  process.env.SERVE_BUILD_ON_CALLBACK = '1';
  process.env.FRONTEND_URL = `http://localhost:${PORT}`;
  // Load our zero-dependency local API + static build server inside Electron's Node runtime
  require(path.join(__dirname, '..', 'server', 'index.js'));
}

async function createWindow() {
  startEmbeddedServer();
  await waitForServer(`http://localhost:${PORT}/api/health`).catch(() => {});

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 420,
    minHeight: 620,
    backgroundColor: '#090c10',
    title: 'RUNNALYZE',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Open external Strava links in the user's system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://localhost:') || url.startsWith('https://www.strava.com/oauth')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://localhost:${PORT}`);
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
