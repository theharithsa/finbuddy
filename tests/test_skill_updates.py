import json
from pathlib import Path
import unittest
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from check_skill_updates import missing_updates

CATALOG = json.loads((ROOT / 'skills/catalog.json').read_text(encoding='utf-8'))


class SkillUpdates(unittest.TestCase):
    def test_continuation_alone_does_not_cover_android_page(self):
        self.assertEqual(missing_updates({'site/android.html', 'skills/service-web/continuation.md'}, CATALOG),
                         ['skills/service-web/SKILL.md'])

    def test_multiple_services_and_dependencies(self):
        paths = {'api/android-source.lock.json', 'functions/package-lock.json', 'skills/service-api/SKILL.md'}
        self.assertEqual(missing_updates(paths, CATALOG), [
            'skills/service-api/continuation.md', 'skills/service-firebase-data/SKILL.md',
            'skills/service-firebase-data/continuation.md', 'skills/service-firebase-functions/SKILL.md',
            'skills/service-firebase-functions/continuation.md', 'skills/service-web/SKILL.md',
            'skills/service-web/continuation.md'])

    def test_docs_and_unmapped_changes(self):
        self.assertEqual(missing_updates({'docs/api.md'}, CATALOG), ['skills/project-documentation/SKILL.md'])
        self.assertTrue(missing_updates({'other.txt', 'skills/catalog.json'}, CATALOG))
        self.assertFalse(missing_updates({'other.txt', 'skills/project-handoff/SKILL.md'}, CATALOG))

    def test_both_foundation_jobs_fetch_history(self):
        for name in ('foundation', 'finbuddy'):
            workflow = (ROOT / '.github/workflows' / (name + '.yml')).read_text(encoding='utf-8')
            checkout = workflow.split('sh scripts/check.sh')[0].rsplit('actions/checkout@', 1)[1]
            self.assertIn('fetch-depth: 0', checkout)

    def test_complete_service_update(self):
        paths = {'package-lock.json', 'skills/service-web/SKILL.md', 'skills/service-web/continuation.md'}
        self.assertFalse(missing_updates(paths, CATALOG))
        self.assertTrue(missing_updates({'firestore.rules'}, CATALOG))
