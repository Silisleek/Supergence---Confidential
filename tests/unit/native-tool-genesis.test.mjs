// SIS 1.0 — Unit Tests for Sovereign Native Tool Genesis & System Primitives
// Verifies dynamic C# compilation, Python execution, PowerShell execution,
// real PE header inspection, socket probing, and hardware telemetry.
//
// Adheres strictly to AGENTS.md:
// - Real test execution on the host machine.
// - Real data checks (no fake numbers, no mock assertions).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testData = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-native-genesis-test-'));
process.env.SIS_DATA_DIR = testData;

const { default: adaToolForger } = await import('../../server/services/adaToolForger.js');
const {
  detectToolchains,
  compileNativeSource,
  executeNativeBinary,
  executePythonTool,
  executePowerShellTool,
} = await import('../../server/tools/native-toolchain.js');
const { systemPrimitivesTools } = await import('../../server/tools/system-primitives-tools.js');
const { toolSynthesisTools } = await import('../../server/tools/tool-synthesis.js');

test.after(() => {
  try {
    fs.rmSync(testData, { recursive: true, force: true });
  } catch {}
});

test('Tool Genesis: Compiler & Runtime Discovery reflects real host tools', async () => {
  const toolchains = await detectToolchains(true);
  assert.ok(toolchains, 'Toolchain detection must return a status map');
  assert.equal(toolchains.node.available, true, 'Node.js must be available');
  assert.ok(toolchains.node.path, 'Node.js path must be present');
  assert.ok(toolchains.node.version.startsWith('v'), 'Node.js version must start with v');

  // Verify C# compiler detection on Windows
  if (process.platform === 'win32') {
    assert.equal(toolchains.csc.available, true, 'C# compiler csc.exe must be available on Windows');
    assert.ok(fs.existsSync(toolchains.csc.path), 'csc.exe file must exist');
    assert.ok(toolchains.csc.version.includes('Microsoft'), 'csc.exe version string must be valid');
  }

  // Verify Python detection if installed
  if (toolchains.python.available) {
    assert.ok(fs.existsSync(toolchains.python.path), 'Python executable must exist');
    assert.ok(toolchains.python.version.includes('Python'), 'Python version must identify Python');
  }
});

test('Tool Genesis: Native C# compilation, binary execution, and parameter round-trip', async () => {
  const toolchains = await detectToolchains();
  if (!toolchains.csc.available) return; // Skip if on non-Windows host without csc

  const toolName = 'native_matrix_op_' + Date.now().toString(36);
  const csSource = `
using System;
using System.IO;
using System.Web.Script.Serialization;

class Program {
    static void Main(string[] args) {
        string input = args.Length > 0 ? args[0] : Console.In.ReadToEnd();
        var jss = new JavaScriptSerializer();
        var dict = jss.Deserialize<System.Collections.Generic.Dictionary<string, object>>(input);
        
        int a = Convert.ToInt32(dict["a"]);
        int b = Convert.ToInt32(dict["b"]);
        
        var result = new System.Collections.Generic.Dictionary<string, object>();
        result["success"] = true;
        result["sum"] = a + b;
        result["product"] = a * b;
        result["engine"] = "Native C# Binary (csc.exe)";
        
        Console.WriteLine("__SIS_RESULT__" + jss.Serialize(result));
    }
}
`;

  // 1. Compile source into real native binary
  const compileRes = await compileNativeSource({
    language: 'csharp',
    sourceCode: csSource,
    toolName,
  });

  assert.equal(compileRes.success, true, `C# compilation must succeed: ${compileRes.error}`);
  assert.ok(fs.existsSync(compileRes.binaryPath), 'Compiled .exe binary must exist on disk');
  assert.equal(compileRes.compiler, 'csc');
  assert.ok(compileRes.durationMs > 0, 'Compilation duration must be recorded');

  // 2. Execute compiled binary directly with parameters
  const execRes = await executeNativeBinary({
    binaryPath: compileRes.binaryPath,
    params: { a: 14, b: 3 },
  });

  assert.equal(execRes.success, true, 'Binary execution must return success');
  assert.equal(execRes.sum, 17, 'sum must be computed natively as 17');
  assert.equal(execRes.product, 42, 'product must be computed natively as 42');
  assert.equal(execRes.engine, 'Native C# Binary (csc.exe)');

  // Clean up compiled artifact
  try {
    fs.rmSync(path.dirname(compileRes.binaryPath), { recursive: true, force: true });
  } catch {}
});

test('Tool Genesis: Python tool synthesis, sandbox verification, and execution', async () => {
  const toolchains = await detectToolchains();
  if (!toolchains.python.available) return;

  const toolName = 'py_stat_tool_' + Date.now().toString(36);
  const pyCode = `
raw_numbers = params.get('numbers', [10, 20, 30])
numbers = [float(x) for x in raw_numbers]
total = sum(numbers)
mean = total / len(numbers) if numbers else 0
variance = sum((x - mean) ** 2 for x in numbers) / len(numbers) if numbers else 0
result = {
    'count': len(numbers),
    'sum': total,
    'mean': mean,
    'variance': round(variance, 4),
    'runtime': 'Python'
}
`;

  const forgeRes = await adaToolForger.forgeTool({
    name: toolName,
    displayName: 'Python Statistical Calculator',
    description: 'Computes sum, mean, and variance using Python',
    language: 'python',
    autoApprove: true,
    parameters: {
      numbers: {
        type: 'array',
        items: { type: 'number' },
        description: 'Array of numbers to analyze',
      },
    },
    required: ['numbers'],
    code: pyCode,
    requestedBy: 'Supergence Sovereign Agent',
  });

  assert.equal(forgeRes.accepted, true, `Forge must accept Python tool: ${forgeRes.reason}`);
  assert.equal(forgeRes.installed, true, 'Auto-approved tool must be installed');

  // Verify execution via AdaToolForger
  const execRes = await adaToolForger.executeInstalledTool(toolName, {
    numbers: [2, 4, 4, 4, 5, 5, 7, 9],
  });

  assert.equal(execRes.success, true);
  assert.equal(execRes.result.count, 8);
  assert.equal(execRes.result.sum, 40);
  assert.equal(execRes.result.mean, 5);
  assert.equal(execRes.result.variance, 4);
  assert.equal(execRes.result.runtime, 'Python');

  adaToolForger.installedTools.delete('ada-tool-' + toolName);
});

test('Tool Genesis: PowerShell tool execution with structured JSON round-trip', async () => {
  const toolchains = await detectToolchains();
  if (!toolchains.powershell.available) return;

  const psCode = `
$items = @($params.items)
$upper = $items | ForEach-Object { [string]$_.ToUpper() }
@{
    count = $items.Count
    uppercased = @($upper)
    environment = 'PowerShell'
}
`;

  const res = await executePowerShellTool({
    scriptCode: psCode,
    params: { items: ['apple', 'supergence', 'sovereign'] },
  });

  assert.equal(res.count, 3);
  assert.deepEqual(res.uppercased, ['APPLE', 'SUPERGENCE', 'SOVEREIGN']);
  assert.equal(res.environment, 'PowerShell');
});

test('Sovereign System Primitives: Hardware telemetry returns real host data', async () => {
  const result = await systemPrimitivesTools.sys_hardware_telemetry.execute();
  assert.equal(result.success, true, 'Hardware telemetry query must succeed');
  assert.ok(result.telemetry, 'Telemetry payload must be present');

  const { cpu, memory, os: osInfo } = result.telemetry;
  assert.ok(cpu.logicalCores >= 1, 'Must report at least 1 logical core');
  assert.ok(cpu.model.length > 0, 'CPU model must not be empty');
  assert.ok(memory.totalGb > 0, 'Total RAM must be greater than 0');
  assert.ok(memory.freeGb >= 0, 'Free RAM must be non-negative');
  assert.ok(memory.usagePercent > 0 && memory.usagePercent <= 100, 'Memory usage must be between 0% and 100%');
  assert.ok(osInfo.uptimeSeconds >= 0, 'System uptime must be non-negative');

  if (process.platform === 'win32' && result.telemetry.disks) {
    assert.ok(Array.isArray(result.telemetry.disks), 'Disks must be an array');
    assert.ok(result.telemetry.disks.length > 0, 'Must detect at least one disk on Windows');
    const cDrive = result.telemetry.disks.find((d) => d.drive.startsWith('C:'));
    assert.ok(cDrive, 'C: drive must be detected');
    assert.ok(cDrive.totalGb > 0, 'C: drive size must be > 0 GB');
  }
});

test('Sovereign System Primitives: Process inspection lists real processes', async () => {
  const result = await systemPrimitivesTools.sys_process_inspect.execute({
    limit: 15,
  });

  assert.equal(result.success, true, 'Process inspection must succeed');
  assert.ok(result.processes.length > 0, 'Must return at least one running process');

  // Verify structure of returned processes
  const first = result.processes[0];
  assert.ok(typeof first.pid === 'number', 'PID must be a number');
  assert.ok(typeof first.name === 'string', 'Process name must be a string');
  assert.ok(first.memoryMb >= 0, 'Memory in MB must be non-negative');

  // Query specific PID (own process)
  const ownResult = await systemPrimitivesTools.sys_process_inspect.execute({
    pid: process.pid,
  });
  assert.equal(ownResult.success, true);
  assert.ok(ownResult.processes.length >= 1, 'Must find own process by PID');
  assert.equal(ownResult.processes[0].pid, process.pid);
});

test('Sovereign System Primitives: Socket probing inspects local listeners', async () => {
  if (process.platform !== 'win32') return;

  const result = await systemPrimitivesTools.sys_socket_probe.execute({
    mode: 'list_listeners',
  });

  assert.equal(result.success, true, 'Socket probe must succeed');
  assert.ok(Array.isArray(result.listeners), 'Listeners must be an array');
  assert.ok(result.listeners.length > 0, 'Host must have at least one listening TCP port');

  const first = result.listeners[0];
  assert.equal(first.protocol, 'TCP');
  assert.equal(first.state, 'LISTENING');
  assert.ok(typeof first.localPort === 'number');
});

test('Sovereign System Primitives: PE binary inspection parses real headers of node.exe', async () => {
  const nodeBinaryPath = process.execPath;
  const result = await systemPrimitivesTools.sys_binary_inspect.execute({
    filePath: nodeBinaryPath,
  });

  assert.equal(result.success, true, `PE inspection of node.exe must succeed: ${result.error}`);
  assert.ok(result.header, 'Header metadata must be present');
  assert.equal(result.header.isExecutable, true, 'node.exe must be flagged as executable');
  assert.ok(['x86_64', 'ARM64'].includes(result.header.architecture), 'Must detect modern 64-bit architecture');
  assert.ok(result.header.numberOfSections > 0, 'Must have at least one PE section');

  // Verify sections include .text
  const hasTextSection = result.sections.some((s) => s.name.startsWith('.text'));
  assert.ok(hasTextSection, 'node.exe must contain a .text section');

  // Verify security mitigations
  assert.ok(result.securityMitigations.dep_nx, 'DEP/NX must be enabled on node.exe');
  assert.ok(result.securityMitigations.aslr, 'ASLR must be enabled on node.exe');
});

test('Sovereign System Primitives: End-to-end sys_forge_native_tool with C# tool', async () => {
  const toolchains = await detectToolchains();
  if (!toolchains.csc.available) return;

  const toolName = 'sovereign_xor_cipher_' + Date.now().toString(36);
  const csCode = `
using System;
using System.IO;
using System.Web.Script.Serialization;

class Program {
    static void Main(string[] args) {
        string input = args.Length > 0 ? args[0] : Console.In.ReadToEnd();
        var jss = new JavaScriptSerializer();
        var dict = jss.Deserialize<System.Collections.Generic.Dictionary<string, object>>(input);
        
        string text = dict.ContainsKey("text") ? dict["text"].ToString() : "";
        int key = dict.ContainsKey("key") ? Convert.ToInt32(dict["key"]) : 42;
        
        char[] chars = text.ToCharArray();
        for (int i = 0; i < chars.Length; i++) {
            chars[i] = (char)(chars[i] ^ key);
        }
        
        var res = new System.Collections.Generic.Dictionary<string, object>();
        res["success"] = true;
        res["cipherText"] = new string(chars);
        res["keyUsed"] = key;
        res["length"] = text.Length;
        
        Console.WriteLine("__SIS_RESULT__" + jss.Serialize(res));
    }
}
`;

  const forgeRes = await systemPrimitivesTools.sys_forge_native_tool.execute({
    name: toolName,
    displayName: 'Native XOR Cipher',
    description: 'High-speed native stream XOR cipher in C#',
    language: 'csharp',
    parameters: {
      text: { type: 'string', description: 'Input text' },
      key: { type: 'number', description: 'Numeric XOR key' },
    },
    required: ['text', 'key'],
    code: csCode,
  });

  assert.equal(forgeRes.success, true, `sys_forge_native_tool must succeed: ${forgeRes.reason}`);
  assert.equal(forgeRes.compiler, 'csc');
  assert.ok(forgeRes.binaryPath, 'Must report compiled binary path');
  assert.ok(fs.existsSync(forgeRes.binaryPath), 'Binary path must exist on disk');

  // Verify running the forged native tool
  const runRes = await adaToolForger.executeInstalledTool(toolName, {
    text: 'SUPERGENCE_SOVEREIGN',
    key: 77,
  });

  assert.equal(runRes.success, true);
  assert.ok(runRes.result.cipherText);
  assert.equal(runRes.result.length, 20);
  assert.equal(runRes.result.keyUsed, 77);

  // Clean up
  adaToolForger.installedTools.delete('ada-tool-' + toolName);
  try {
    fs.rmSync(path.dirname(forgeRes.binaryPath), { recursive: true, force: true });
  } catch {}
});
