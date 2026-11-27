import nativeToolchain from '../server/tools/native-toolchain.js';
import fs from 'node:fs';

async function run() {
  console.log('--- REAL C# NATIVE COMPILATION TEST ---');
  
  // 1. Detect toolchains
  const toolchains = await nativeToolchain.detectToolchains(true);
  console.log('Available C# compiler:', toolchains.csharp?.path || 'NONE');
  console.log('Compiler version:', toolchains.csharp?.version);
  if (!toolchains.csharp?.available) {
    throw new Error('csc.exe not found on host!');
  }

  // 2. C# code that queries real host metrics via .NET Framework
  const csharpCode = `
using System;
using System.Diagnostics;

namespace SupergenceVerification {
    class Program {
        static void Main(string[] args) {
            long tickCount = Environment.TickCount;
            int processorCount = Environment.ProcessorCount;
            string osVersion = Environment.OSVersion.ToString();
            string machineName = Environment.MachineName;
            long workingSet = Process.GetCurrentProcess().WorkingSet64;

            string json = string.Format(
                "{{\\"success\\":true,\\"source\\":\\"Real C# Native Binary\\",\\"machine\\":\\"{0}\\",\\"os\\":\\"{1}\\",\\"cores\\":{2},\\"tickCount\\":{3},\\"workingSetBytes\\":{4}}}",
                machineName, osVersion, processorCount, tickCount, workingSet
            );
            Console.WriteLine(json);
        }
    }
}
`;

  // 3. Compile native source
  console.log('Compiling C# source code with csc.exe...');
  const compResult = await nativeToolchain.compileNativeSource({
    language: 'csharp',
    sourceCode: csharpCode,
    toolName: 'supergence_csharp_verify',
    optimize: true
  });

  console.log('Compilation success:', compResult.success);
  console.log('Binary path:', compResult.binaryPath);
  console.log('Duration:', Math.round(compResult.durationMs), 'ms');
  if (!compResult.success) {
    throw new Error('Compilation failed: ' + compResult.error);
  }

  // 4. Execute the compiled native binary
  console.log('Executing native binary...');
  const execResult = await nativeToolchain.executeNativeBinary({
    binaryPath: compResult.binaryPath,
    timeoutMs: 10000
  });

  console.log('\n--- VERIFIED REAL C# HOST TELEMETRY ---');
  console.log(JSON.stringify(execResult, null, 2));

  // 5. Clean up binary
  try { fs.unlinkSync(compResult.binaryPath); } catch {}

  if (execResult.success && execResult.machine) {
    console.log('\n[PASS] Real C# Compilation and Native Execution 100% verified on host hardware!');
  } else {
    throw new Error('Binary output invalid!');
  }
}

run().catch(err => {
  console.error('[FAIL]', err);
  process.exit(1);
});
