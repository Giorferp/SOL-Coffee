# Push todo a https://github.com/Giorferp/SOL-Coffee.git
# Ejecutar: powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\giova\coffee-solana\push_sol_coffee.ps1

$repoPath = "\\wsl.localhost\Ubuntu\home\giova\coffee-solana"

# Fix safe.directory
git config --global --add safe.directory '%(prefix)///wsl.localhost/Ubuntu/home/giova/coffee-solana'

Set-Location $repoPath

# Apuntar al nuevo repo
git remote remove origin 2>$null
git remote add origin https://github.com/Giorferp/SOL-Coffee.git

# Stage todo
git add -A

# Commit
git commit -m "feat: complete hackathon submission - SOL-Coffee" --allow-empty

# Push
git push -u origin main --force

Write-Host "`nDone! Check: https://github.com/Giorferp/SOL-Coffee" -ForegroundColor Green
