// SIS 1.0 — Sovereign Native Toolchain & Multi-Language Compilation Engine
// Manages dynamic compiler discovery, native binary compilation (C#, C/C++, Rust, Go),
// and isolated execution of native executables, Python, and sovereign scripts.
//
// Adheres strictly to AGENTS.md:
// - Real toolchain discovery only (no mock compilers or fake versions).
// - Real compilation with compiler error propagation for autonomous self-correction.
// - Real isolated execution with timeout and output capture.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const SANDBOX_BASE = path.join(
  process.env.SIS_WORKSPACE_DIR
    ? path.resolve(process.env.SIS_WORKSPACE_DIR)
    : path.join(ROOT_DIR, 'workspace'),
  '.sandbox',
  'native-tools',
);

// Standard C# references bundled with .NET Framework 4.0+
const DEFAULT_CSHARP_REFS = [
  'System.dll',
  'System.Core.dll',
  'System.Data.dll',
  'System.Net.Http.dll',
  'System.Numerics.dll',
  'System.IO.Compression.dll',
  'System.Web.Extensions.dll',
];

// Cache detected toolchains with TTL to avoid spawning processes on every lookup
let cachedToolchains = null;
let lastDetectionTime = 0;
const TOOLCHAIN_CACHE_TTL_MS = 60000;

/**
 * Locate executable file in PATH or candidate paths.
 */
function findExecutable(candidatePaths, commandName) {
  for (const candidate of candidatePaths) {
    if (candidate && fs.existsSync(candidate)) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.isFile()) return candidate;
      } catch {}
    }
  }

  // Check PATH
  const pathDirs = (process.env.PATH || '').split(path.delimiter);
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];

  for (const dir of pathDirs) {
    for (const ext of extensions) {
      const full = path.join(dir, commandName + ext);
      if (fs.existsSync(full)) {
        try {
          const stat = fs.statSync(full);
          if (stat.isFile()) return full;
        } catch {}
      }
    }
  }

  return null;
}

/**
 * Detect all available host compilers and runtimes.
 * Performs real filesystem and execution checks.
 */
export async function detectToolchains(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedToolchains && (now - lastDetectionTime < TOOLCHAIN_CACHE_TTL_MS)) {
    return cachedToolchains;
  }

  const result = {
    csc: { available: false, path: null, version: null },
    csharp: null, // alias
    python: { available: false, path: null, version: null },
    powershell: { available: false, path: null, version: null },
    gcc: { available: false, path: null, version: null },
    clang: { available: false, path: null, version: null },
    rustc: { available: false, path: null, version: null },
    go: { available: false, path: null, version: null },
    node: { available: true, path: process.execPath, version: process.version },
  };

  // 1. Detect C# Compiler (csc.exe)
  const cscCandidates = [
    'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework64\\v3.5\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework\\v3.5\\csc.exe',
  ];
  const cscPath = findExecutable(cscCandidates, 'csc');
  if (cscPath) {
    result.csc.available = true;
    result.csc.path = cscPath;
    try {
      const { stdout } = await execFileAsync(cscPath, ['/?'], { timeout: 3000, windowsHide: true });
      const firstLine = stdout.split('\n')[0].trim();
      result.csc.version = firstLine;
    } catch (e) {
      result.csc.version = 'Microsoft Visual C# Compiler (detected)';
    }
  }

  // 2. Detect Python
  const pythonCandidates = [
    'C:\\Python311\\python.exe',
    'C:\\Python312\\python.exe',
    'C:\\Python310\\python.exe',
    'C:\\Program Files\\Python311\\python.exe',
    'C:\\Program Files\\Python312\\python.exe',
  ];
  const pyPath = findExecutable(pythonCandidates, 'python') || findExecutable([], 'python3');
  if (pyPath) {
    result.python.available = true;
    result.python.path = pyPath;
    try {
      const { stdout } = await execFileAsync(pyPath, ['--version'], { timeout: 3000, windowsHide: true });
      result.python.version = stdout.trim();
    } catch {}
  }

  // 3. Detect PowerShell
  const psCandidates = [
    'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  ];
  const psPath = findExecutable(psCandidates, 'powershell') || findExecutable([], 'pwsh');
  if (psPath) {
    result.powershell.available = true;
    result.powershell.path = psPath;
    try {
      const { stdout } = await execFileAsync(
        psPath,
        ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'],
        { timeout: 3000, windowsHide: true },
      );
      result.powershell.version = 'PowerShell ' + stdout.trim();
    } catch {}
  }

  // 4. Detect GCC
  const gccPath = findExecutable([], 'gcc');
  if (gccPath) {
    result.gcc.available = true;
    result.gcc.path = gccPath;
    try {
      const { stdout } = await execFileAsync(gccPath, ['--version'], { timeout: 3000, windowsHide: true });
      result.gcc.version = stdout.split('\n')[0].trim();
    } catch {}
  }

  // 5. Detect Clang
  const clangPath = findExecutable([], 'clang');
  if (clangPath) {
    result.clang.available = true;
    result.clang.path = clangPath;
    try {
      const { stdout } = await execFileAsync(clangPath, ['--version'], { timeout: 3000, windowsHide: true });
      result.clang.version = stdout.split('\n')[0].trim();
    } catch {}
  }

  // 6. Detect Rust
  const rustcPath = findExecutable([], 'rustc');
  if (rustcPath) {
    result.rustc.available = true;
    result.rustc.path = rustcPath;
    try {
      const { stdout } = await execFileAsync(rustcPath, ['--version'], { timeout: 3000, windowsHide: true });
      result.rustc.version = stdout.split('\n')[0].trim();
    } catch {}
  }

  // 7. Detect Go
  const goPath = findExecutable([], 'go');
  if (goPath) {
    result.go.available = true;
    result.go.path = goPath;
    try {
      const { stdout } = await execFileAsync(goPath, ['version'], { timeout: 3000, windowsHide: true });
      result.go.version = stdout.trim();
    } catch {}
  }

  result.csharp = result.csc;
  cachedToolchains = result;
  lastDetectionTime = now;
  return result;
}

/**
 * Compile source code into a native binary.
 *
 * @param {object} options
 * @param {string} options.language - 'csharp' | 'cs' | 'c' | 'cpp' | 'rust' | 'go'
 * @param {string} options.sourceCode - Complete source code of the program
 * @param {string} options.toolName - Name identifier for output binary
 * @param {string} [options.outDir] - Output directory (defaults to .sandbox/native-tools/<toolName>)
 * @param {string[]} [options.references] - Additional assemblies / libraries to link
 * @returns {Promise<{ success: boolean, binaryPath?: string, compiler?: string, durationMs?: number, error?: string, compilerOutput?: string }>}
 */
export async function compileNativeSource({
  language,
  sourceCode,
  toolName = 'native_tool',
  outDir = null,
  references = [],
}) {
  const started = performance.now();
  const toolchains = await detectToolchains();
  const cleanName = String(toolName).replace(/[^a-zA-Z0-9_]/g, '_');
  const targetDir = outDir || path.join(SANDBOX_BASE, cleanName);
  fs.mkdirSync(targetDir, { recursive: true });

  const lang = String(language || '').toLowerCase().trim();

  // ─── C# COMPILATION ──────────────────────────────────────────────────────────
  if (lang === 'csharp' || lang === 'cs') {
    if (!toolchains.csc.available || !toolchains.csc.path) {
      return {
        success: false,
        error: 'C# compiler (csc.exe) is not available on this host.',
      };
    }

    const srcFile = path.join(targetDir, `${cleanName}.cs`);
    const exeFile = path.join(targetDir, `${cleanName}.exe`);
    fs.writeFileSync(srcFile, sourceCode, 'utf8');

    const allRefs = Array.from(new Set([...DEFAULT_CSHARP_REFS, ...references]));
    const refArgs = allRefs.map((r) => `/r:${r}`);

    const compileArgs = [
      '/nologo',
      '/t:exe',
      '/optimize+',
      '/unsafe',
      '/platform:anycpu',
      `/out:${exeFile}`,
      ...refArgs,
      srcFile,
    ];

    try {
      const { stdout, stderr } = await execFileAsync(toolchains.csc.path, compileArgs, {
        cwd: targetDir,
        timeout: 20000,
        windowsHide: true,
      });

      if (!fs.existsSync(exeFile)) {
        return {
          success: false,
          error: `Compilation completed without producing binary: ${stderr || stdout}`,
          compilerOutput: stdout,
        };
      }

      return {
        success: true,
        binaryPath: exeFile,
        sourcePath: srcFile,
        compiler: 'csc',
        compilerVersion: toolchains.csc.version,
        durationMs: performance.now() - started,
      };
    } catch (err) {
      return {
        success: false,
        error: `C# Compilation failed: ${err.stderr || err.stdout || err.message}`,
        compilerOutput: err.stdout || '',
        compilerError: err.stderr || '',
      };
    }
  }

  // ─── C / C++ COMPILATION ──────────────────────────────────────────────────────
  if (lang === 'c' || lang === 'cpp' || lang === 'c++') {
    const isCpp = lang === 'cpp' || lang === 'c++';
    const compiler = isCpp
      ? (toolchains.clang.available ? toolchains.clang.path : toolchains.gcc.path)
      : (toolchains.gcc.available ? toolchains.gcc.path : toolchains.clang.path);

    if (!compiler) {
      return {
        success: false,
        error: `No C/C++ compiler (gcc/clang) is available on this host. Available runtimes: ${Object.keys(toolchains).filter(k => toolchains[k].available).join(', ')}`,
      };
    }

    const ext = isCpp ? '.cpp' : '.c';
    const srcFile = path.join(targetDir, `${cleanName}${ext}`);
    const exeFile = path.join(targetDir, `${cleanName}.exe`);
    fs.writeFileSync(srcFile, sourceCode, 'utf8');

    const args = ['-O2', '-Wall', '-o', exeFile, srcFile];
    try {
      const { stdout, stderr } = await execFileAsync(compiler, args, {
        cwd: targetDir,
        timeout: 20000,
        windowsHide: true,
      });

      return {
        success: true,
        binaryPath: exeFile,
        sourcePath: srcFile,
        compiler: path.basename(compiler),
        durationMs: performance.now() - started,
      };
    } catch (err) {
      return {
        success: false,
        error: `C/C++ Compilation failed: ${err.stderr || err.stdout || err.message}`,
        compilerOutput: err.stdout || '',
      };
    }
  }

  // ─── RUST COMPILATION ────────────────────────────────────────────────────────
  if (lang === 'rust' || lang === 'rs') {
    if (!toolchains.rustc.available || !toolchains.rustc.path) {
      return {
        success: false,
        error: 'Rust compiler (rustc) is not available on this host.',
      };
    }

    const srcFile = path.join(targetDir, `${cleanName}.rs`);
    const exeFile = path.join(targetDir, `${cleanName}.exe`);
    fs.writeFileSync(srcFile, sourceCode, 'utf8');

    try {
      const { stdout, stderr } = await execFileAsync(
        toolchains.rustc.path,
        ['-O', '-o', exeFile, srcFile],
        { cwd: targetDir, timeout: 30000, windowsHide: true },
      );

      return {
        success: true,
        binaryPath: exeFile,
        sourcePath: srcFile,
        compiler: 'rustc',
        durationMs: performance.now() - started,
      };
    } catch (err) {
      return {
        success: false,
        error: `Rust compilation failed: ${err.stderr || err.stdout || err.message}`,
        compilerOutput: err.stdout || '',
      };
    }
  }

  // ─── GO COMPILATION ──────────────────────────────────────────────────────────
  if (lang === 'go') {
    if (!toolchains.go.available || !toolchains.go.path) {
      return {
        success: false,
        error: 'Go compiler (go) is not available on this host.',
      };
    }

    const srcFile = path.join(targetDir, `${cleanName}.go`);
    const exeFile = path.join(targetDir, `${cleanName}.exe`);
    fs.writeFileSync(srcFile, sourceCode, 'utf8');

    try {
      const { stdout, stderr } = await execFileAsync(
        toolchains.go.path,
        ['build', '-o', exeFile, srcFile],
        { cwd: targetDir, timeout: 30000, windowsHide: true },
      );

      return {
        success: true,
        binaryPath: exeFile,
        sourcePath: srcFile,
        compiler: 'go',
        durationMs: performance.now() - started,
      };
    } catch (err) {
      return {
        success: false,
        error: `Go compilation failed: ${err.stderr || err.stdout || err.message}`,
        compilerOutput: err.stdout || '',
      };
    }
  }

  return {
    success: false,
    error: `Unsupported native compilation language: "${language}". Supported: csharp, c, cpp, rust, go.`,
  };
}

/**
 * Execute a compiled native binary with structured JSON parameter passing and output parsing.
 *
 * @param {object} options
 * @param {string} options.binaryPath - Path to compiled executable
 * @param {object} [options.params] - Parameters object passed to the binary
 * @param {number} [options.timeoutMs=15000] - Execution timeout in ms
 * @param {string} [options.cwd] - Working directory for the process
 * @returns {Promise<object>} The parsed output from the binary or { success: false, error }
 */
export async function executeNativeBinary({
  binaryPath,
  params = {},
  timeoutMs = 15000,
  cwd = null,
}) {
  if (!binaryPath || !fs.existsSync(binaryPath)) {
    return { success: false, error: `Binary file does not exist: ${binaryPath}` };
  }

  const execCwd = cwd || path.dirname(binaryPath);
  const jsonInput = JSON.stringify(params);

  return new Promise((resolve) => {
    let stdoutBuffer = '';
    let stderrBuffer = '';
    let timedOut = false;

    const child = spawn(binaryPath, [jsonInput], {
      cwd: execCwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {}
    }, timeoutMs);

    // Write parameters to stdin in case the binary reads from stdin
    try {
      child.stdin.write(jsonInput);
      child.stdin.end();
    } catch {}

    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      if (stdoutBuffer.length > 5 * 1024 * 1024) {
        child.kill();
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuffer += chunk.toString('utf8');
    });

    child.on('close', (code) => {
      clearTimeout(timer);

      if (timedOut) {
        return resolve({
          success: false,
          error: `Execution timed out after ${timeoutMs}ms`,
        });
      }

      if (code !== 0 && !stdoutBuffer) {
        return resolve({
          success: false,
          exitCode: code,
          error: (stderrBuffer || `Process exited with code ${code}`).trim(),
        });
      }

      // Check for SIS protocol marker: __SIS_RESULT__<json>
      const marker = stdoutBuffer.lastIndexOf('__SIS_RESULT__');
      if (marker !== -1) {
        const rawJson = stdoutBuffer.slice(marker + '__SIS_RESULT__'.length).trim();
        try {
          const parsed = JSON.parse(rawJson);
          return resolve(parsed);
        } catch (e) {
          return resolve({
            success: false,
            error: `Failed to parse __SIS_RESULT__ JSON: ${e.message}`,
            rawOutput: rawJson,
          });
        }
      }

      // If no marker, attempt to parse entire stdout as JSON
      const trimmed = stdoutBuffer.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          const parsed = JSON.parse(trimmed);
          return resolve(parsed);
        } catch {}
      }

      // Return structured stdout
      return resolve({
        success: code === 0,
        output: trimmed,
        stderr: stderrBuffer.trim() || null,
        exitCode: code,
      });
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        success: false,
        error: `Process spawn failed: ${err.message}`,
      });
    });
  });
}

/**
 * Execute a Python script with structured JSON input/output.
 *
 * @param {object} options
 * @param {string} options.scriptCode - Python script source
 * @param {object} [options.params] - Parameters passed to the script
 * @param {number} [options.timeoutMs=15000] - Timeout in ms
 * @param {string} [options.cwd] - Working directory
 */
export async function executePythonTool({
  scriptCode,
  params = {},
  timeoutMs = 15000,
  cwd = null,
}) {
  const toolchains = await detectToolchains();
  if (!toolchains.python.available || !toolchains.python.path) {
    return {
      success: false,
      error: 'Python runtime is not installed or available on this host.',
    };
  }

  const runId = `py_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const runDir = path.join(SANDBOX_BASE, runId);
  fs.mkdirSync(runDir, { recursive: true });

  const scriptFile = path.join(runDir, 'tool.py');
  const runnerFile = path.join(runDir, 'runner.py');
  const payloadFile = path.join(runDir, 'payload.json');

  fs.writeFileSync(payloadFile, JSON.stringify(params), 'utf8');
  fs.writeFileSync(scriptFile, scriptCode, 'utf8');

  // Runner wraps the script, injects params as dict, and captures the result
  const runnerSource = `
import sys, json, os

def run():
    payload_path = os.path.join(os.path.dirname(__file__), 'payload.json')
    with open(payload_path, 'r', encoding='utf-8') as f:
        params = json.load(f)
    
    # Expose params globally
    sys.modules['__main__'].params = params
    
    # Execute user code
    local_scope = {'params': params}
    with open(os.path.join(os.path.dirname(__file__), 'tool.py'), 'r', encoding='utf-8') as f:
        code = f.read()
    
    exec(code, local_scope)
    
    # If the user script defined 'result' or 'output', use it; else look for a main() function
    result = None
    if 'main' in local_scope and callable(local_scope['main']):
        result = local_scope['main'](params)
    elif 'result' in local_scope:
        result = local_scope['result']
    elif 'output' in local_scope:
        result = local_scope['output']
    else:
        # Return all non-builtins computed
        result = {k: v for k, v in local_scope.items() if not k.startswith('_') and k != 'params'}
    
    print('__SIS_RESULT__' + json.dumps(result, default=str))

if __name__ == '__main__':
    try:
        run()
    except Exception as e:
        print('__SIS_RESULT__' + json.dumps({'success': False, 'error': str(e)}))
`;

  fs.writeFileSync(runnerFile, runnerSource, 'utf8');

  try {
    const { stdout, stderr } = await execFileAsync(toolchains.python.path, [runnerFile], {
      cwd: cwd || runDir,
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 5 * 1024 * 1024,
    });

    const marker = stdout.lastIndexOf('__SIS_RESULT__');
    if (marker !== -1) {
      try {
        const parsed = JSON.parse(stdout.slice(marker + '__SIS_RESULT__'.length).trim());
        return parsed;
      } catch (err) {
        return { success: false, error: 'Malformed Python JSON result: ' + err.message, raw: stdout };
      }
    }

    return {
      success: true,
      stdout: stdout.trim(),
      stderr: stderr.trim() || null,
    };
  } catch (err) {
    return {
      success: false,
      error: `Python execution failed: ${err.stderr || err.stdout || err.message}`,
    };
  } finally {
    try {
      fs.rmSync(runDir, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * Execute a PowerShell script block with structured JSON input/output.
 *
 * @param {object} options
 * @param {string} options.scriptCode - PowerShell script code
 * @param {object} [options.params] - Parameters object passed to the script
 * @param {number} [options.timeoutMs=15000] - Timeout in ms
 * @param {string} [options.cwd] - Working directory
 */
export async function executePowerShellTool({
  scriptCode,
  params = {},
  timeoutMs = 15000,
  cwd = null,
}) {
  const toolchains = await detectToolchains();
  if (!toolchains.powershell.available || !toolchains.powershell.path) {
    return {
      success: false,
      error: 'PowerShell runtime is not available on this host.',
    };
  }

  const runId = `ps_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const runDir = path.join(SANDBOX_BASE, runId);
  fs.mkdirSync(runDir, { recursive: true });

  const scriptFile = path.join(runDir, 'tool.ps1');
  const payloadFile = path.join(runDir, 'payload.json');

  fs.writeFileSync(payloadFile, JSON.stringify(params), 'utf8');

  const wrapper = `
$ErrorActionPreference = 'Stop'
$payloadPath = Join-Path $PSScriptRoot 'payload.json'
$params = Get-Content $payloadPath -Raw | ConvertFrom-Json

function Execute-Tool {
    param($params)
    ${scriptCode}
}

try {
    $out = Execute-Tool -params $params
    $json = $out | ConvertTo-Json -Depth 10 -Compress
    Write-Output ("__SIS_RESULT__" + $json)
} catch {
    $errObj = @{ success = $false; error = $_.Exception.Message }
    Write-Output ("__SIS_RESULT__" + ($errObj | ConvertTo-Json -Compress))
}
`;

  fs.writeFileSync(scriptFile, wrapper, 'utf8');

  try {
    const { stdout, stderr } = await execFileAsync(
      toolchains.powershell.path,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile],
      {
        cwd: cwd || runDir,
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 5 * 1024 * 1024,
      },
    );

    const marker = stdout.lastIndexOf('__SIS_RESULT__');
    if (marker !== -1) {
      try {
        const parsed = JSON.parse(stdout.slice(marker + '__SIS_RESULT__'.length).trim());
        return parsed;
      } catch (err) {
        return { success: false, error: 'Malformed PowerShell JSON result: ' + err.message, raw: stdout };
      }
    }

    return {
      success: true,
      stdout: stdout.trim(),
      stderr: stderr.trim() || null,
    };
  } catch (err) {
    return {
      success: false,
      error: `PowerShell execution failed: ${err.stderr || err.stdout || err.message}`,
    };
  } finally {
    try {
      fs.rmSync(runDir, { recursive: true, force: true });
    } catch {}
  }
}

export default {
  detectToolchains,
  compileNativeSource,
  executeNativeBinary,
  executePythonTool,
  executePowerShellTool,
};
