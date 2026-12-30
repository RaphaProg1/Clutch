"""Collect local license files for the locked Windows dependencies."""
import json
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
desktop = root / 'apps' / 'desktop'
metadata = json.loads(subprocess.check_output(
    ['cargo', 'metadata', '--locked', '--format-version', '1',
     '--filter-platform', 'x86_64-pc-windows-msvc'], cwd=root))
packages = []
for item in metadata['packages']:
    if item['source']:
        packages.append((item['name'], item['version'], item['license'],
                         Path(item['manifest_path']).parent))
lock = json.loads((desktop / 'package-lock.json').read_text())
for name, item in lock['packages'].items():
    if name and not item.get('dev'):
        packages.append((name.removeprefix('node_modules/'), item['version'],
                         item.get('license'), desktop / name))

notices = {}
with (desktop / 'src-tauri' / 'NOTICES.txt').open('w', encoding='utf-8') as out:
    print('CLUTCH | Third-party notices (including build dependencies)', file=out)
    for name, version, license_id, folder in sorted(packages):
        source = (f'https://crates.io/crates/{name}/{version}' if 'node_modules' not in folder.parts
                  else f'https://www.npmjs.com/package/{name}/v/{version}')
        print(name, version, license_id, source, file=out)
        for file in folder.glob('*'):
            if file.is_file() and file.name.upper().startswith(('LICENSE', 'LICENCE', 'COPYING', 'NOTICE', 'OFL.')):
                content = file.read_text(encoding='utf-8', errors='replace')
                content = '\n'.join('' if not line.strip() else line for line in content.splitlines())
                notices.setdefault(content, set()).add(name)
    for content, names in notices.items():
        print('\n---', ', '.join(sorted(names)), '---\n', content, file=out)
