import pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from sync_status import compute


def issue(k, typ='feature', deps=(), status='planned', pre=(), outcome=None):
    x = {'id': k, 'type': typ, 'depends_on': list(deps), 'status': status, 'pre_start_decisions': list(pre)}
    if outcome:
        x['outcome_final'] = outcome
    return x


class ComputeTest(unittest.TestCase):
    def test_ready_when_all_blockers_closed(self):  # AT02
        plan = [issue('A'), issue('B'), issue('C', deps=['A', 'B'])]
        live = {'A': {'state': 'closed', 'labels': []}, 'B': {'state': 'closed', 'labels': []}, 'C': {'state': 'open', 'labels': ['status:blocked']}}
        self.assertEqual(compute(plan, live)['C'], 'status:ready')

    def test_partial_closure_stays_blocked(self):  # edge
        plan = [issue('A'), issue('B'), issue('C', deps=['A', 'B'])]
        live = {'A': {'state': 'closed', 'labels': []}, 'B': {'state': 'open', 'labels': []}, 'C': {'state': 'open', 'labels': []}}
        self.assertEqual(compute(plan, live)['C'], 'status:blocked')

    def test_needs_decision_when_start_time_decision_remains(self):
        plan = [issue('A'), issue('C', deps=['A'], pre=['人間の承認']), issue('D', deps=['A'], pre=['完了時に人間が確認する'])]
        live = {'A': {'state': 'closed', 'labels': []}, 'C': {'state': 'open', 'labels': []}, 'D': {'state': 'open', 'labels': []}}
        out = compute(plan, live)
        self.assertEqual(out['C'], 'status:needs-decision')
        self.assertEqual(out['D'], 'status:ready')

    def test_no_go_spike_keeps_implementation_blocked(self):  # AT04
        plan = [issue('S', typ='spike'), issue('F', deps=['S']), issue('Doc', typ='documentation', deps=['S'])]
        live = {'S': {'state': 'closed', 'labels': ['outcome:no-go']}, 'F': {'state': 'open', 'labels': []}, 'Doc': {'state': 'open', 'labels': []}}
        out = compute(plan, live)
        self.assertEqual(out['F'], 'status:blocked')
        self.assertEqual(out['Doc'], 'status:ready')

    def test_spike_without_outcome_label_does_not_unblock(self):
        plan = [issue('S', typ='spike'), issue('F', deps=['S'])]
        live = {'S': {'state': 'closed', 'labels': []}, 'F': {'state': 'open', 'labels': []}}
        self.assertEqual(compute(plan, live)['F'], 'status:blocked')

    def test_go_and_conditional_unblock(self):
        for oc in ('outcome:go', 'outcome:conditional'):
            plan = [issue('S', typ='adr'), issue('F', typ='security', deps=['S'])]
            live = {'S': {'state': 'closed', 'labels': [oc]}, 'F': {'state': 'open', 'labels': []}}
            self.assertEqual(compute(plan, live)['F'], 'status:ready')

    def test_deferred_blocker_is_satisfied_and_deferred_issue_untouched(self):
        plan = [issue('X', status='deferred'), issue('F', deps=['X']), issue('Y', status='deferred')]
        live = {'X': {'state': 'closed', 'labels': []}, 'F': {'state': 'open', 'labels': []}, 'Y': {'state': 'closed', 'labels': ['status:deferred']}}
        out = compute(plan, live)
        self.assertEqual(out, {'F': 'status:ready'})

    def test_plan_outcome_is_used_until_the_label_arrives(self):
        plan = [issue('S', typ='spike', status='done', outcome='go'), issue('F', deps=['S'])]
        live = {'S': {'state': 'closed', 'labels': []}, 'F': {'state': 'open', 'labels': []}}
        self.assertEqual(compute(plan, live)['F'], 'status:ready')
        live['S']['labels'] = ['outcome:no-go']  # the label on GitHub wins
        self.assertEqual(compute(plan, live)['F'], 'status:blocked')

    def test_done_in_plan_but_still_open_is_not_touched(self):
        plan = [issue('A', status='done')]
        self.assertEqual(compute(plan, {'A': {'state': 'open', 'labels': ['status:ready']}}), {})

    def test_closed_and_unregistered_issues_are_not_touched(self):
        plan = [issue('A'), issue('B', deps=['A'])]
        live = {'A': {'state': 'closed', 'labels': []}}
        self.assertEqual(compute(plan, live), {})

    def test_reopened_blocker_blocks_again(self):
        plan = [issue('A'), issue('C', deps=['A'])]
        live = {'A': {'state': 'open', 'labels': []}, 'C': {'state': 'open', 'labels': ['status:ready']}}
        self.assertEqual(compute(plan, live)['C'], 'status:blocked')


if __name__ == '__main__':
    unittest.main()
