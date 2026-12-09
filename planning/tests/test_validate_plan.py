"""Negative fixtures for planning/validate-plan.py (E44-01). Each test copies the plan into a temporary tree,
breaks one rule, runs the validator there and expects exit code 1 with the offending IDs in the report."""
import json, pathlib, shutil, subprocess, sys, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]


class ValidatorNegativeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp(prefix='kata-plan-'))
        shutil.copytree(ROOT / 'planning', self.tmp / 'planning', ignore=shutil.ignore_patterns('src', 'tests', '__pycache__'))
        (self.tmp / 'docs' / 'architecture').mkdir(parents=True)
        shutil.copy(ROOT / 'docs/architecture/katastudio-design-v0.10.md', self.tmp / 'docs/architecture/')
        # the mapping describes GitHub state, which is not what these tests are about
        (self.tmp / 'planning/github-mapping.json').unlink(missing_ok=True)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def load(self, name):
        return json.loads((self.tmp / 'planning' / name).read_text())

    def save(self, name, data):
        (self.tmp / 'planning' / name).write_text(json.dumps(data, ensure_ascii=False))

    def run_validator(self):
        r = subprocess.run([sys.executable, str(self.tmp / 'planning/validate-plan.py')], capture_output=True, text=True)
        try:
            report = json.loads(r.stdout)
        except json.JSONDecodeError:
            self.fail(f'validator output is not JSON: {r.stdout[:300]} {r.stderr[:300]}')
        return r.returncode, report

    def errors(self):
        code, report = self.run_validator()
        self.assertEqual(code, 1, 'validator must fail')
        return '\n'.join(report['errors'])

    def test_baseline_copy_passes(self):
        code, report = self.run_validator()
        self.assertEqual(code, 0, report.get('errors'))

    def test_cycle_is_rejected_with_ids(self):  # AT01
        issues = self.load('issues.json')
        I = {x['id']: x for x in issues}
        # E03-02 depends (transitively) on E03-01; adding the reverse edge closes a cycle
        I['E03-01']['depends_on'].append('E03-02')
        self.save('issues.json', issues)
        deps = self.load('dependencies.json') + [{'blocking': 'E03-02', 'blocked': 'E03-01'}]
        self.save('dependencies.json', deps)
        err = self.errors()
        self.assertIn('cycle detected among', err)
        self.assertIn('E03-01', err)
        self.assertIn('E03-02', err)

    def test_duplicate_issue_id(self):
        issues = self.load('issues.json')
        issues.append(dict(issues[0]))
        self.save('issues.json', issues)
        self.assertIn(f"duplicate issue id {issues[0]['id']}", self.errors())

    def test_unassigned_requirement(self):
        reqs = self.load('requirements.json')
        reqs.append({'id': 'ZZ-99', 'priority': 'P1', 'title': 't', 'acceptance': 'a', 'issue_ids': [], 'scope': 'active'})
        self.save('requirements.json', reqs)
        tests = self.load('acceptance-tests.json')
        tests.append({'id': 'ZZ-99-AT', 'requirement_id': 'ZZ-99', 'then': 'a', 'issue_ids': [], 'status': 'not_run'})
        self.save('acceptance-tests.json', tests)
        code, report = self.run_validator()
        self.assertEqual(code, 1)
        # only the owner check fires (P1, acceptance test present): it is what rejects the unassigned requirement
        self.assertEqual(report['errors'], ['active requirement owned only by deferred issues ZZ-99'])

    def test_priority_inversion(self):
        issues = self.load('issues.json')
        I = {x['id']: x for x in issues}
        dep = next(d for d in I['E03-02']['depends_on'])
        I[dep]['priority'] = 'P2'
        self.save('issues.json', issues)
        self.assertIn(f'priority inversion {dep} -> E03-02', self.errors())

    def test_milestone_inversion(self):
        issues = self.load('issues.json')
        I = {x['id']: x for x in issues}
        dep = next(d for d in I['E03-02']['depends_on'])
        I[dep]['milestone'] = 'R5'
        self.save('issues.json', issues)
        self.assertIn(f'milestone inversion {dep} -> E03-02', self.errors())


if __name__ == '__main__':
    unittest.main()
