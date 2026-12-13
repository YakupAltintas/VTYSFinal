# API ve arayüzü iki ayrı pencerede başlatır.
# Şifre bu dosyada tutulmaz: node-postgres, %APPDATA%\postgresql\pgpass.conf dosyasından okur.
$root = $PSScriptRoot
$dbUrl = "postgres://postgres@localhost:5432/restoran"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:DATABASE_URL='$dbUrl'; Set-Location '$root\server'; node index.js"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\client'; npx vite --port 5173"
Start-Sleep 3
Start-Process "http://localhost:5173"
