"""Collect local license files for the locked Windows dependencies."""
import json
import importlib.metadata
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
desktop = root / 'apps' / 'desktop'
metadata = json.loads(subprocess.check_output(
    ['cargo', 'metadata', '--locked', '--offline', '--format-version', '1',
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
                content = '\n'.join(line.rstrip() for line in content.splitlines()).rstrip()
                notices.setdefault(content, set()).add(name)
    for content, names in notices.items():
        print('\n---', ', '.join(sorted(names)), '---\n', content, file=out)
    print('\n--- Bundled AI runtime and optional model ---', file=out)
    print('llama.cpp b13868 MIT https://github.com/ggml-org/llama.cpp/tree/b13868', file=out)
    runtime_license = desktop / 'src-tauri' / 'resources' / 'ai' / 'LICENSE-llama.cpp'
    if runtime_license.is_file():
        print(runtime_license.read_text(encoding='utf-8', errors='replace'), file=out)
    print('Qwen3-1.7B-Q4_K_M model (downloaded only with consent) Apache-2.0 https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF', file=out)
    print('\n--- Bundled OpenCV detector ---', file=out)
    for package in ('opencv-python', 'numpy', 'pyinstaller'):
        try:
            dist = importlib.metadata.distribution(package)
        except importlib.metadata.PackageNotFoundError:
            continue
        print(package, dist.version, dist.metadata.get('License-Expression', dist.metadata.get('License', 'see license text')), file=out)
        for item in dist.files or []:
            name = str(item).replace('\\', '/')
            if name.endswith(('LICENSE.txt', 'LICENSE-3RD-PARTY.txt', 'COPYING.txt')) and ('.dist-info/' in name or name.startswith('cv2/')):
                source = dist.locate_file(item)
                if source.is_file():
                    print('\n---', name, '---\n', source.read_text(encoding='utf-8', errors='replace'), file=out)
    python_license = Path(sys.base_prefix) / 'LICENSE.txt'
    if python_license.is_file():
        print('\n--- Python runtime license ---\n', python_license.read_text(encoding='utf-8', errors='replace'), file=out)
notice_path = desktop / 'src-tauri' / 'NOTICES.txt'
notice_path.write_text('\n'.join(line.rstrip() for line in notice_path.read_text(encoding='utf-8').splitlines()).rstrip() + '\n', encoding='utf-8')
