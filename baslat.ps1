# API ve arayüzü iki ayrı pencerede başlatır, ardından tarayıcıyı açar.
# Şifre bu dosyada tutulmaz: node-postgres, %APPDATA%\postgresql\pgpass.conf dosyasından okur
# (ya da server\.env içindeki DATABASE_URL kullanılır).
$root = $PSScriptRoot
foreach ($dir in "server", "client") {
    if (-not (Test-Path "$root\$dir\node_modules")) {
        Write-Host "$dir bağımlılıkları kuruluyor..." -ForegroundColor Yellow
        Push-Location "$root\$dir"; npm install --no-audit --no-fund; Pop-Location
    }
}
$dbUrl = "postgres://postgres@localhost:5432/restoran_db"
$apiCmd = "`$env:NODE_NO_WARNINGS='1'; if (-not `$env:DATABASE_URL) { `$env:DATABASE_URL='$dbUrl' }; Set-Location '$root\server'; node src/index.js"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $apiCmd
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\client'; npx vite --port 5173"
Start-Sleep 4
Start-Process "http://localhost:5173"
