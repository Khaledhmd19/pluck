const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');

const BROWSERS = [
  { id: 'firefox', name: 'Firefox', dir: path.join(roaming, 'Mozilla', 'Firefox', 'Profiles'), chromium: false },
  { id: 'chrome', name: 'Chrome', dir: path.join(local, 'Google', 'Chrome', 'User Data'), chromium: true },
  { id: 'edge', name: 'Edge', dir: path.join(local, 'Microsoft', 'Edge', 'User Data'), chromium: true },
  { id: 'brave', name: 'Brave', dir: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'), chromium: true },
  { id: 'opera', name: 'Opera', dir: path.join(roaming, 'Opera Software', 'Opera Stable'), chromium: true },
  { id: 'vivaldi', name: 'Vivaldi', dir: path.join(local, 'Vivaldi', 'User Data'), chromium: true },
  { id: 'chromium', name: 'Chromium', dir: path.join(local, 'Chromium', 'User Data'), chromium: true },
];

const VPN_NAME = /vpn|wireguard|proton|nord|mullvad|surfshark|windscribe|expressvpn|openvpn|tap-windows|wintun|cloudflare warp|zerotier|tailscale/i;

function hasProfile(browser) {
  try {
    if (browser.chromium) return fs.existsSync(path.join(browser.dir, 'Local State'));
    return fs.readdirSync(browser.dir).some((d) => fs.existsSync(path.join(browser.dir, d, 'cookies.sqlite')));
  } catch {
    return false;
  }
}

function detectBrowsers() {
  return BROWSERS.filter(hasProfile).map(({ id, name, chromium }) => ({ id, name, chromium }));
}

function detectVpn() {
  const names = Object.keys(os.networkInterfaces());
  return names.find((n) => VPN_NAME.test(n) && !/virtualbox|vmware|hyper-v|loopback/i.test(n)) || null;
}

module.exports = { detectBrowsers, detectVpn };
