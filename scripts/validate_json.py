"""仅验证业务 JSON 语法；不能替代 Flow 导入和真实运行验收。"""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
paths = sorted(p for folder in ('config', 'flows', 'samples') for p in (root / folder).rglob('*.json'))
errors = []
for path in paths:
    try:
        json.loads(path.read_text(encoding='utf-8'))
    except (ValueError, OSError) as exc:
        errors.append(f'{path.relative_to(root)}: {exc}')
if errors:
    raise SystemExit('\n'.join(errors))
print(f'JSON syntax OK: {len(paths)} files. No runtime verification implied.')
