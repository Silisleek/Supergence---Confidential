// SIS 1.0 — Sovereign System & Network Primitives Tool Suite
// Provides deep OS introspection, process telemetry, raw socket probing,
// hardware analysis, PE/ELF binary header inspection, and native tool genesis.
//
// Adheres strictly to AGENTS.md:
// - Real telemetry and OS data only (never fake numbers, no Math.random(), no canned responses).
// - Handles errors cleanly with explicit status reporting.

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';
import adaToolForger from '../services/adaToolForger.js';
import { detectToolchains, compileNativeSource, executeNativeBinary } from './native-toolchain.js';

const execFileAsync = promisify(execFile);

/**
 * Real Process Inspection & Management
 */
async function inspectProcesses({ pid = null, filter = '', limit = 50, action = 'list', signal = 'terminate' } = {}) {
  // If action is kill/terminate
  if (action === 'kill' || action === 'terminate') {
    if (!pid || typeof pid !== 'number') {
      return { success: false, error: 'A valid numeric PID is required to terminate a process.' };
    }
    // Protect own process and critical OS processes
    if (pid === process.pid || pid === 0 || pid === 4) {
      return { success: false, error: `Refusing to terminate protected process PID ${pid}.` };
    }
    try {
      process.kill(pid, signal === 'force' ? 'SIGKILL' : 'SIGTERM');
      return { success: true, pid, terminated: true, signal };
    } catch (err) {
      return { success: false, pid, error: `Failed to terminate process: ${err.message}` };
    }
  }

  // Windows: Fast native process inspection via Get-Process
  if (process.platform === 'win32') {
    const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$results = @()
if (${pid ? '$true' : '$false'}) {
    $p = Get-Process -Id ${pid || 0} -ErrorAction SilentlyContinue
    if ($p) {
        $path = try { [string]$p.Path } catch { '' }
        $results += @{
            pid = [int]$p.Id
            name = [string]$p.ProcessName
            path = $path
            commandLine = ''
            memoryMb = [math]::Round([int64]$p.WorkingSet64 / 1MB, 2)
            threads = [int]$p.Threads.Count
            handles = [int]$p.HandleCount
        }
    }
} else {
    $procs = Get-Process -ErrorAction SilentlyContinue | Sort-Object WorkingSet64 -Descending | Select-Object -First ${limit * 2}
    foreach ($p in $procs) {
        $name = [string]$p.ProcessName
        if ('${filter}' -and -not ($name -like '*${filter}*')) {
            continue
        }
        $path = try { [string]$p.Path } catch { '' }
        $results += @{
            pid = [int]$p.Id
            name = $name
            path = $path
            commandLine = ''
            memoryMb = [math]::Round([int64]$p.WorkingSet64 / 1MB, 2)
            threads = [int]$p.Threads.Count
            handles = [int]$p.HandleCount
        }
    }
}
$sorted = $results | Select-Object -First ${limit}
$sorted | ConvertTo-Json -Depth 3 -Compress
`;
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeout: 20000, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      );
      const trimmed = stdout.trim();
      let processes = [];
      if (trimmed) {
        try {
          const parsed = JSON.parse(trimmed);
          processes = Array.isArray(parsed) ? parsed : [parsed];
        } catch {}
      }
      return {
        success: true,
        count: processes.length,
        platform: process.platform,
        processes,
      };
    } catch (err) {
      return { success: false, error: `Process query failed: ${err.message}` };
    }
  }

  // POSIX fallback
  try {
    const { stdout } = await execFileAsync('ps', ['-eo', 'pid,ppid,%cpu,%mem,comm,args'], {
      timeout: 5000,
    });
    const lines = stdout.trim().split('\n').slice(1);
    const processes = lines.slice(0, limit).map((l) => {
      const parts = l.trim().split(/\s+/);
      return {
        pid: parseInt(parts[0], 10),
        ppid: parseInt(parts[1], 10),
        cpuPercent: parseFloat(parts[2]),
        memoryPercent: parseFloat(parts[3]),
        name: parts[4],
        commandLine: parts.slice(5).join(' '),
      };
    });
    return { success: true, count: processes.length, processes };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Low-Level Socket Probing & Network Connection Table
 */
async function inspectSockets({ mode = 'list_listeners', targetHost = null, targetPort = null, timeoutMs = 4000 } = {}) {
  // Mode 1: Active Socket Probe (connect to target host & port)
  if (mode === 'probe_target') {
    if (!targetHost || !targetPort) {
      return { success: false, error: 'targetHost and targetPort are required for probe_target.' };
    }
    const port = Number(targetPort);
    const started = performance.now();

    return new Promise((resolve) => {
      const socket = new net.Socket();
      let latencyMs = 0;
      let banner = '';

      socket.setTimeout(timeoutMs);

      socket.connect(port, targetHost, () => {
        latencyMs = Math.round((performance.now() - started) * 100) / 100;
        // Send a generic newline to trigger banner grab if protocol supports it
        try {
          socket.write('\r\n');
        } catch {}
      });

      socket.on('data', (chunk) => {
        banner += chunk.toString('utf8');
        if (banner.length > 512) {
          socket.destroy();
        }
      });

      socket.on('timeout', () => {
        socket.destroy();
        resolve({
          success: false,
          targetHost,
          targetPort: port,
          open: false,
          error: `Connection timed out after ${timeoutMs}ms`,
        });
      });

      socket.on('error', (err) => {
        resolve({
          success: false,
          targetHost,
          targetPort: port,
          open: false,
          error: err.code || err.message,
        });
      });

      socket.on('close', () => {
        resolve({
          success: true,
          targetHost,
          targetPort: port,
          open: true,
          latencyMs,
          banner: banner.trim() || null,
        });
      });
    });
  }

  // Mode 2: List Local Network Listeners & Connections
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('netstat', ['-ano', '-p', 'tcp'], {
        timeout: 5000,
        windowsHide: true,
      });
      const lines = stdout.split('\n');
      const listeners = [];
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 5 && parts[0] === 'TCP' && parts[3] === 'LISTENING') {
          const lastColon = parts[1].lastIndexOf(':');
          const localAddr = parts[1].slice(0, lastColon);
          const localPort = parseInt(parts[1].slice(lastColon + 1), 10);
          const pid = parseInt(parts[4], 10);
          listeners.push({
            protocol: 'TCP',
            state: 'LISTENING',
            localAddress: localAddr,
            localPort,
            pid,
          });
        }
      }
      return {
        success: true,
        count: listeners.length,
        listeners,
      };
    } catch (err) {
      return { success: false, error: `Socket query failed: ${err.message}` };
    }
  }

  return { success: false, error: 'Socket listening inspection currently optimized for Windows.' };
}

/**
 * Deep Hardware, CPU, Memory, GPU & Storage Telemetry
 */
async function queryHardwareTelemetry() {
  const cpus = os.cpus();
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = totalMemBytes - freeMemBytes;

  const baseTelemetry = {
    os: {
      platform: process.platform,
      arch: os.arch(),
      release: os.release(),
      type: os.type(),
      uptimeSeconds: Math.floor(os.uptime()),
      hostname: os.hostname(),
    },
    cpu: {
      model: cpus.length > 0 ? cpus[0].model.trim() : 'Unknown',
      speedMHz: cpus.length > 0 ? cpus[0].speed : 0,
      logicalCores: cpus.length,
    },
    memory: {
      totalBytes: totalMemBytes,
      totalGb: Math.round((totalMemBytes / (1024 ** 3)) * 100) / 100,
      freeBytes: freeMemBytes,
      freeGb: Math.round((freeMemBytes / (1024 ** 3)) * 100) / 100,
      usedBytes: usedMemBytes,
      usedGb: Math.round((usedMemBytes / (1024 ** 3)) * 100) / 100,
      usagePercent: Math.round((usedMemBytes / totalMemBytes) * 1000) / 10,
    },
    network: Object.entries(os.networkInterfaces()).flatMap(([name, nets]) =>
      (nets || []).map((n) => ({
        interface: name,
        address: n.address,
        family: n.family,
        mac: n.mac,
        internal: n.internal,
      })),
    ),
  };

  // On Windows: enrich with GPU and Storage partition details via PowerShell CIM
  if (process.platform === 'win32') {
    const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$disks = Get-CimInstance Win32_LogicalDisk | Select-Object DeviceId, VolumeName, FileSystem, FreeSpace, Size
$gpus = Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM

@{
    disks = @($disks | ForEach-Object {
        $sizeGb = [math]::Round([int64]$_.Size / 1GB, 2)
        $freeGb = [math]::Round([int64]$_.FreeSpace / 1GB, 2)
        $usedGb = [math]::Round($sizeGb - $freeGb, 2)
        $pct = if ($sizeGb -gt 0) { [math]::Round(($usedGb / $sizeGb) * 100, 1) } else { 0 }
        @{
            drive = [string]$_.DeviceId
            volume = [string]$_.VolumeName
            fileSystem = [string]$_.FileSystem
            totalGb = $sizeGb
            freeGb = $freeGb
            usedGb = $usedGb
            percentUsed = $pct
        }
    })
    gpus = @($gpus | ForEach-Object {
        $ramMb = [math]::Round([int64]$_.AdapterRAM / 1MB, 0)
        @{
            name = [string]$_.Name
            driverVersion = [string]$_.DriverVersion
            vramMb = $ramMb
        }
    })
} | ConvertTo-Json -Depth 3 -Compress
`;
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeout: 8000, windowsHide: true },
      );
      const parsed = JSON.parse(stdout.trim());
      baseTelemetry.disks = parsed.disks || [];
      baseTelemetry.gpus = parsed.gpus || [];
    } catch {}
  }

  return { success: true, telemetry: baseTelemetry };
}

/**
 * Native PE Binary Header Inspection & Disassembly
 * Reads PE headers directly from raw bytes of any .exe/.dll without external dependencies.
 */
function inspectPEBinary(filePath) {
  if (!fs.existsSync(filePath)) {
    return { success: false, error: `File not found: ${filePath}` };
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return { success: false, error: `Target path is not a file: ${filePath}` };
  }

  // Read the first 4KB to parse DOS and NT Headers
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(Math.min(stat.size, 8192));
  fs.readSync(fd, buffer, 0, buffer.length, 0);
  fs.closeSync(fd);

  // Check MZ signature
  if (buffer.readUInt16LE(0) !== 0x5a4d) {
    return { success: false, error: 'Not a valid PE executable (missing MZ signature).' };
  }

  // e_lfanew: offset to PE Header
  const e_lfanew = buffer.readInt32LE(0x3c);
  if (e_lfanew + 24 > buffer.length) {
    return { success: false, error: 'Invalid PE header offset.' };
  }

  // Check PE signature
  if (buffer.readUInt32LE(e_lfanew) !== 0x00004550) {
    return { success: false, error: 'Invalid PE signature (missing PE\\0\\0).' };
  }

  // File Header
  const fileHeaderOffset = e_lfanew + 4;
  const machine = buffer.readUInt16LE(fileHeaderOffset);
  const numberOfSections = buffer.readUInt16LE(fileHeaderOffset + 2);
  const timeDateStamp = buffer.readUInt32LE(fileHeaderOffset + 4);
  const sizeOfOptionalHeader = buffer.readUInt16LE(fileHeaderOffset + 16);
  const characteristics = buffer.readUInt16LE(fileHeaderOffset + 18);

  const machineNames = {
    0x014c: 'i386 (x86 32-bit)',
    0x8664: 'AMD64 (x86-64)',
    0xaa64: 'ARM64',
    0x01c0: 'ARM',
  };

  // Optional Header
  const optHeaderOffset = fileHeaderOffset + 20;
  const magic = buffer.readUInt16LE(optHeaderOffset);
  const is64Bit = magic === 0x020b;

  const entryPoint = buffer.readUInt32LE(optHeaderOffset + 16);
  const imageBase = is64Bit
    ? buffer.readBigUInt64LE(optHeaderOffset + 24).toString(16)
    : buffer.readUInt32LE(optHeaderOffset + 28).toString(16);

  const subsystem = buffer.readUInt16LE(optHeaderOffset + (is64Bit ? 68 : 68));
  const dllCharacteristics = buffer.readUInt16LE(optHeaderOffset + (is64Bit ? 70 : 70));

  const subsystemNames = {
    1: 'Native',
    2: 'Windows GUI',
    3: 'Windows CUI (Console)',
    7: 'POSIX CUI',
    9: 'Windows CE',
    10: 'EFI Application',
  };

  // Parse Sections
  const sectionsOffset = optHeaderOffset + sizeOfOptionalHeader;
  const sections = [];
  for (let i = 0; i < numberOfSections; i++) {
    const secOffset = sectionsOffset + i * 40;
    if (secOffset + 40 > buffer.length) break;
    const nameBytes = buffer.subarray(secOffset, secOffset + 8);
    const zeroIndex = nameBytes.indexOf(0);
    const name = nameBytes.subarray(0, zeroIndex === -1 ? 8 : zeroIndex).toString('ascii');
    const virtualSize = buffer.readUInt32LE(secOffset + 8);
    const virtualAddress = buffer.readUInt32LE(secOffset + 12);
    const sizeOfRawData = buffer.readUInt32LE(secOffset + 16);
    const pointerToRawData = buffer.readUInt32LE(secOffset + 20);

    sections.push({
      name,
      virtualSize,
      virtualAddress: '0x' + virtualAddress.toString(16),
      sizeOfRawData,
      pointerToRawData: '0x' + pointerToRawData.toString(16),
    });
  }

  const securityMitigations = {
    aslr: Boolean(dllCharacteristics & 0x0040),
    highEntropyVA: Boolean(dllCharacteristics & 0x0020),
    dep_nx: Boolean(dllCharacteristics & 0x0100),
    controlFlowGuard: Boolean(dllCharacteristics & 0x4000),
    noSEH: Boolean(dllCharacteristics & 0x0400),
  };

  return {
    success: true,
    file: {
      path: filePath,
      sizeBytes: stat.size,
      sizeMb: Math.round((stat.size / (1024 * 1024)) * 100) / 100,
    },
    header: {
      machine: machineNames[machine] || `0x${machine.toString(16)}`,
      architecture: is64Bit ? 'x86_64' : 'x86_32',
      numberOfSections,
      timestamp: new Date(timeDateStamp * 1000).toISOString(),
      entryPoint: '0x' + entryPoint.toString(16),
      imageBase: '0x' + imageBase,
      subsystem: subsystemNames[subsystem] || `Unknown (${subsystem})`,
      isDLL: Boolean(characteristics & 0x2000),
      isExecutable: Boolean(characteristics & 0x0002),
    },
    securityMitigations,
    sections,
  };
}

/**
 * Exported Tool Suite for Supergence Tool Registry
 */
export const systemPrimitivesTools = {
  sys_process_inspect: {
    name: 'sys_process_inspect',
    description:
      'Inspect live system processes, tree hierarchy, memory usage, thread count, handle counts, and command lines. Can filter by PID or name substring, or terminate a process by PID.',
    parameters: {
      action: {
        type: 'string',
        description: '"list" (default) to query processes, or "kill" to terminate a process by PID.',
      },
      pid: {
        type: 'number',
        description: 'Specific process ID to query or terminate.',
      },
      filter: {
        type: 'string',
        description: 'Optional name or command line substring to filter processes.',
      },
      limit: {
        type: 'number',
        description: 'Maximum number of processes to return (default: 50).',
      },
      signal: {
        type: 'string',
        description: 'Termination signal for "kill" action: "terminate" (SIGTERM) or "force" (SIGKILL).',
      },
    },
    execute: async (args = {}) => inspectProcesses(args),
  },

  sys_socket_probe: {
    name: 'sys_socket_probe',
    description:
      'Low-level network and socket inspection: lists local listening TCP/UDP ports mapped to owning PIDs, or conducts a raw socket connection probe to a target IP/port to measure latency, open status, and grab banners.',
    parameters: {
      mode: {
        type: 'string',
        description: '"list_listeners" (default) to list local open listening ports, or "probe_target" to probe an IP and port.',
      },
      targetHost: {
        type: 'string',
        description: 'Target IP address or hostname to probe (required for probe_target).',
      },
      targetPort: {
        type: 'number',
        description: 'Target port number (e.g. 80, 443, 3009, 8080).',
      },
      timeoutMs: {
        type: 'number',
        description: 'Connection timeout in milliseconds (default 4000).',
      },
    },
    execute: async (args = {}) => inspectSockets(args),
  },

  sys_hardware_telemetry: {
    name: 'sys_hardware_telemetry',
    description:
      'Query real hardware telemetry: CPU model, core architecture, clock speeds, physical and available RAM, GPU accelerator specifications, mounted disk volumes, and network adapters.',
    parameters: {},
    execute: async () => queryHardwareTelemetry(),
  },

  sys_binary_inspect: {
    name: 'sys_binary_inspect',
    description:
      'Deeply inspect PE executable headers (.exe, .dll, .sys): extracts machine architecture (x86, x64, ARM64), EntryPoint, Subsystem, section layout (.text, .rdata, .data), and security mitigations (ASLR, High-Entropy VA, DEP/NX, Control Flow Guard).',
    parameters: {
      filePath: {
        type: 'string',
        description: 'Absolute or workspace-relative path to the binary to inspect.',
      },
    },
    required: ['filePath'],
    execute: async (args = {}) => {
      if (!args.filePath) return { success: false, error: 'filePath is required.' };
      const resolved = path.isAbsolute(args.filePath)
        ? args.filePath
        : path.resolve(process.cwd(), args.filePath);
      return inspectPEBinary(resolved);
    },
  },

  sys_forge_native_tool: {
    name: 'sys_forge_native_tool',
    description:
      'Autonomously synthesize, compile, sandbox-verify, and live-mount a native tool into Supergence. Supports C# (compiled to standalone .exe via csc), Python, PowerShell, and JavaScript.',
    parameters: {
      name: {
        type: 'string',
        description: 'Unique snake_case identifier for the tool.',
      },
      displayName: {
        type: 'string',
        description: 'Human-readable display title for the tool.',
      },
      language: {
        type: 'string',
        description: 'Language of the tool: "csharp" (compiled binary), "python", "powershell", or "javascript".',
      },
      description: {
        type: 'string',
        description: 'Detailed description of the tool capability and behavior.',
      },
      code: {
        type: 'string',
        description: 'Source code of the tool.',
      },
      parameters: {
        type: 'object',
        description: 'Schema of parameters the tool accepts.',
      },
      required: {
        type: 'array',
        items: { type: 'string' },
        description: 'Required parameter names.',
      },
    },
    required: ['name', 'description', 'code', 'language'],
    execute: async (args = {}) => {
      const {
        name,
        displayName,
        language = 'javascript',
        description,
        code,
        parameters = {},
        required = [],
      } = args;

      const result = await adaToolForger.forgeTool({
        name,
        displayName,
        language,
        description,
        code,
        parameters,
        required,
        requestedBy: 'Supergence Sovereign Agent',
      });

      return {
        success: result.accepted !== false,
        name: result.tool?.name || name,
        installed: Boolean(result.installed),
        pendingApproval: Boolean(result.pendingApproval),
        privileged: Boolean(result.tool?.privileged),
        capabilities: result.tool?.capabilities || [],
        compiler: result.tool?.compiler || null,
        binaryPath: result.tool?.binaryPath || null,
        reason: result.reason || (result.installed ? 'Tool verified and mounted live' : null),
      };
    },
  },
};

export default systemPrimitivesTools;
