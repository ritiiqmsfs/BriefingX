// Simulator Bridge Foundation for MSFS 2024 (SimConnect) & X-Plane 12 (UDP)
// Provides clean status & extensibility hooks for future live sim telemetry

const dgram = require('node:dgram');

function getSimBridgeStatus() {
  const isWindows = process.platform === 'win32';
  return {
    platform: process.platform,
    msfs2024: {
      supported: isWindows,
      protocol: 'SimConnect (native Windows)',
      connected: false,
      note: isWindows
        ? 'Ready for SimConnect integration (node-simconnect addon slot configured).'
        : 'SimConnect requires Windows with MSFS 2024 running.',
    },
    xplane12: {
      supported: true,
      protocol: 'X-Plane UDP (Port 49000 / Beacon 49707)',
      connected: false,
      note: 'Ready for X-Plane 12 local UDP dataref listener.',
    },
  };
}

function probeXPlaneBeacon(timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    let settled = false;
    const finish = (detected, details = '') => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        // Ignore
      }
      resolve({ detected, details });
    };

    const timer = setTimeout(() => finish(false, 'No X-Plane multicast beacon detected on LAN.'), timeoutMs);

    socket.on('error', () => {
      clearTimeout(timer);
      finish(false, 'UDP beacon probe unavailable.');
    });

    socket.on('message', (msg, rinfo) => {
      if (msg.slice(0, 4).toString('ascii') === 'BECN') {
        clearTimeout(timer);
        finish(true, `X-Plane instance detected at ${rinfo.address}`);
      }
    });

    try {
      socket.bind(49707, () => {
        try {
          socket.addMembership('239.255.1.1');
        } catch {
          // Multicast unavailable in sandbox
        }
      });
    } catch {
      clearTimeout(timer);
      finish(false, 'Port 49707 busy or multicast unavailable.');
    }
  });
}

module.exports = {
  getSimBridgeStatus,
  probeXPlaneBeacon,
};
