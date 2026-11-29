param(
    [Parameter(Mandatory=$true)]
    [string]$IconPath
)

if (-not (Test-Path $IconPath)) {
    Write-Error "IconPath not found: $IconPath"
    exit 1
}

$fullIconPath = [System.IO.Path]::GetFullPath($IconPath)
$shortcutNames = @('TurboDown.lnk', 'YouTube Desktop.lnk')
$desktopDirs = @(
    [System.Environment]::GetFolderPath('Desktop'),
    (Join-Path $env:USERPROFILE "OneDrive\Área de Trabalho"),
    (Join-Path $env:USERPROFILE "OneDrive\Desktop"),
    (Join-Path $env:USERPROFILE "Desktop"),
    [System.Environment]::GetFolderPath('CommonDesktopDirectory'),
    [System.Environment]::GetFolderPath('Programs'),
    (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs")
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

$wsh = New-Object -ComObject WScript.Shell
$updated = 0

foreach ($dir in $desktopDirs) {
    foreach ($name in $shortcutNames) {
        $lnkPath = Join-Path $dir $name
        if (Test-Path $lnkPath) {
            try {
                $sc = $wsh.CreateShortcut($lnkPath)
                $sc.IconLocation = "$fullIconPath,0"
                $sc.Save()
                $updated++
            } catch {
                Write-Warning "Falha ao atualizar $($lnkPath): $_"
            }
        }
    }
}

# Se não encontrou nenhum atalho prévio, cria um na Área de Trabalho do usuário
if ($updated -eq 0 -and $desktopDirs.Count -gt 0) {
    $targetDesktop = $desktopDirs[0]
    $scriptDir = Split-Path -Parent $PSScriptRoot
    $exeCandidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\TurboDown\TurboDown.exe"),
        (Join-Path $scriptDir "dist\win-unpacked\TurboDown.exe"),
        (Join-Path $scriptDir "iniciar.bat")
    )
    $targetExe = $null
    foreach ($c in $exeCandidates) {
        if (Test-Path $c) { $targetExe = $c; break }
    }
    if ($targetExe) {
        try {
            $newLnk = Join-Path $targetDesktop "TurboDown.lnk"
            $sc = $wsh.CreateShortcut($newLnk)
            $sc.TargetPath = $targetExe
            $sc.WorkingDirectory = Split-Path -Parent $targetExe
            $sc.IconLocation = "$fullIconPath,0"
            $sc.Description = "TurboDown - Assistir e baixar vídeos"
            $sc.Save()
            $updated++
        } catch {}
    }
}

# Notifica o Windows Explorer para recarregar o cache de ícones imediatamente
try {
    Add-Type @'
    using System;
    using System.Runtime.InteropServices;
    public static class ShellRefresher
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern void SHChangeNotify(uint eventId, uint flags, IntPtr item1, IntPtr item2);
    }
'@
    [ShellRefresher]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Output $updated
