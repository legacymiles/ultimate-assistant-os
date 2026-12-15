@echo off
cd /d C:\Users\honey\Projects\uaos-port
set NEXT_DIST_DIR=.next-dev
if not exist logs mkdir logs
"C:\Program Files\nodejs\node.exe" node_modules\next\dist\bin\next dev --turbopack -p 3000 -H 127.0.0.1 >> logs\dev-site.out.log 2>&1
