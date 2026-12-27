import { type ChildProcess, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/**
 * Only a Windows job still knows a program whose own parent has ended, and
 * Node can't make one. Windows ends all that is in it with its last handle,
 * so ending this script is enough.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$job = Add-Type -PassThru -Name Job -Namespace Office -MemberDefinition @'
[DllImport("kernel32.dll")]
public static extern IntPtr CreateJobObject(IntPtr security, IntPtr name);
[DllImport("kernel32.dll")]
public static extern bool SetInformationJobObject(IntPtr job, int kind, byte[] info, int size);
[DllImport("kernel32.dll", SetLastError = true)]
public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
'@
$handle = $job::CreateJobObject([IntPtr]::Zero, [IntPtr]::Zero)
# JOBOBJECT_EXTENDED_LIMIT_INFORMATION, with only KILL_ON_JOB_CLOSE set.
$info = New-Object byte[] 144
[BitConverter]::GetBytes(0x2000).CopyTo($info, 16)
if (-not $job::SetInformationJobObject($handle, 9, $info, 144)) { throw 'No job.' }
function Add-ToJob($id) {
  $process = [Diagnostics.Process]::GetProcessById($id)
  if ($job::AssignProcessToJobObject($handle, $process.Handle)) { return }
  if (-not $process.HasExited) { throw "Could not hold $id." }
}
while ($id = [Console]::In.ReadLine()) {
  try {
    Add-ToJob $id
    # What it starts from now on is in the job too, but not what it had.
    $all = Get-CimInstance Win32_Process -Filter "ProcessId=$id OR ParentProcessId=$id"
    $own = $all | Where-Object ProcessId -eq $id
    foreach ($child in $all) {
      # An older one had another parent, with the same number.
      if ($child.ProcessId -eq $id -or $child.CreationDate -lt $own.CreationDate) { continue }
      try { Add-ToJob $child.ProcessId } catch [ArgumentException] {}
    }
  } catch { [Console]::Error.WriteLine($_) }
  [Console]::Out.WriteLine($id)
}
`;

/** Keeps programs, so that they end with all they started, however it began. */
export const createKeeper = () => {
  let keeper: ReturnType<typeof open> | undefined;

  const open = () => {
    const child = spawn(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
      {
        // The modules of a newer PowerShell do not load in this one.
        env: { ...process.env, PSModulePath: undefined },
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    const waiting = new Map<string, () => void>();
    const over = new Promise<void>((done) => {
      const close = () => {
        if (keeper?.child === child) keeper = undefined;
        for (const tell of waiting.values()) tell();
        done();
      };
      child.once('exit', close);
      child.once('error', (error) => {
        console.error(error);
        close();
      });
    });
    child.stdin.on('error', () => {});
    child.stderr.setEncoding('utf8').on('data', (part) => console.error(part));
    createInterface({ input: child.stdout }).on('line', (id) =>
      waiting.get(id)?.()
    );
    return { child, waiting, over };
  };

  return {
    /** Done once it is kept. It never fails: a terminal also works without. */
    keep: ({ pid }: ChildProcess) => {
      if (!pid) return Promise.resolve();
      keeper ??= open();
      const { child, waiting } = keeper;
      return new Promise<void>((done) => {
        const id = String(pid);
        waiting.set(id, () => {
          waiting.delete(id);
          done();
        });
        child.stdin.write(`${id}\n`);
      });
    },
    endAll: async () => {
      if (!keeper) return;
      const { child, over } = keeper;
      child.kill();
      await over;
    },
  };
};
