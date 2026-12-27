"""Require skill updates in the same pull request as the work they describe."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def missing_updates(paths, catalog):
    guides = {s['id']: s['path'] for s in catalog['skills'] if s['path'].startswith('skills/')}
    required = set()
    for service in catalog['services']:
        if service['status'] != 'active':
            continue
        owned = service['sourcePaths'] + service['entrypoints']
        if any(path == root or path.startswith(root + '/') for root in owned for path in paths):
            required.update((guides[service['skillId']], service['continuation']))
    if any(p.startswith('docs/') or p == 'README.md' for p in paths):
        required.add(guides['project-documentation'])
    if not required and paths and not paths.intersection(guides.values()):
        return ['a relevant SKILL.md registered under skills/']
    return sorted(required - paths)


def check(base, head):
    # Include removals in ownership checks, but never count a deleted skill as an update.
    def changed(*filters):
        data = subprocess.check_output([
            'git', 'diff', '--no-renames', '--name-only', '-z', *filters,
            f'{base}...{head}', '--'
        ], cwd=ROOT)
        return set(os.fsdecode(data).split('\0')) - {''}

    paths = changed()
    paths -= {p for p in changed('--diff-filter=D') if p.startswith('skills/')}
    catalog = json.loads((ROOT / 'skills/catalog.json').read_text(encoding='utf-8'))
    missing = missing_updates(paths, catalog)
    if missing:
        raise SystemExit('Update these skills in this PR with behavior and verification details:\n'
                         + '\n'.join(sorted(missing)))
    print('Skill files present. Review their accuracy against the changed behavior.')


if __name__ == '__main__':
    if len(sys.argv) == 3:
        check(*sys.argv[1:])
    elif os.getenv('GITHUB_EVENT_NAME') == 'pull_request':
        pr = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))['pull_request']
        check(pr['base']['sha'], pr['head']['sha'])
    else:
        print('For a local skill check, pass a base and head revision.')
