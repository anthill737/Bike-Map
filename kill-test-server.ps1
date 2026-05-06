$port = 5174
$process = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($process) {
    Stop-Process -Id $process.OwningProcess -Force -ErrorAction SilentlyContinue
    Write-Host "Killed process on port $port"
} else {
    Write-Host "No process found on port $port"
}
