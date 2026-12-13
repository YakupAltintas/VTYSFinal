# Sunum için canlı SQL demosu. Kullanım (proje klasöründe):  .\demo.ps1
# 3. adımdaki "no_overlap" hatası BEKLENEN davranıştır (kırmızı görünür).
#
# Neden bu kadar dolambaçlı: Windows'ta psql doğrudan konsola yazınca Türkçe karakterler
# bozuluyor. Çıktıyı PowerShell'e UTF-8 olarak okutup biz yazdırıyoruz. Hata (stderr) ile
# normal çıktı (stdout) cmd içinde birleştiriliyor ki hata, ait olduğu adımın altında görünsün.
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PGCLIENTENCODING = "UTF8"
$env:LC_MESSAGES = "C"
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
$sql = Join-Path $PSScriptRoot "db\demo.sql"
cmd /c "call `"$psql`" -U postgres -h localhost -d restoran -f `"$sql`" 2>&1" | ForEach-Object {
    if ($_ -match '^(psql:.*ERROR|DETAIL|ERROR)') { Write-Host $_ -ForegroundColor Red }
    elseif ($_ -like '===*' -or $_ -like '>>>*') { Write-Host $_ -ForegroundColor Yellow }
    else { Write-Host $_ }
}
