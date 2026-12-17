// The form Jira Automation shows when someone adds "Outfall: refresh months to EPA flag" to a rule.
// Automation stores whatever view.submit() last sent; it asks again with AUTOMATION_ACTION_SUBMIT on save.
import { useEffect, useRef, useState } from 'preact/hooks';
import { view, events } from '@forge/bridge';

const DEFAULTS = { issueKey: '{{issue.key}}' };

export function AutomationConfigPage({ context }) {
  const saved = context?.extension?.data?.inputs || {};
  const [inputs, setInputs] = useState({ ...DEFAULTS, ...saved });
  const latest = useRef(inputs);

  useEffect(() => {
    let sub = null;
    view.submit(latest.current).catch(() => null);
    events.on('AUTOMATION_ACTION_SUBMIT', () => view.submit(latest.current)).then((s) => { sub = s; }).catch(() => null);
    return () => { if (sub) sub.unsubscribe(); };
  }, []);

  const set = (issueKey) => {
    latest.current = { ...latest.current, issueKey };
    setInputs(latest.current);
    view.submit(latest.current).catch(() => null);
  };

  return (
    <form class="auto-config" onSubmit={(e) => e.preventDefault()}>
      <label class="field">
        <span class="subtlest">Work item</span>
        <input value={inputs.issueKey} onInput={(e) => set(e.currentTarget.value)} placeholder="{{issue.key}}" />
      </label>
      <p class="subtlest">
        Leave it as <code>{'{{issue.key}}'}</code> to use the work item that started the rule: an outfall, a monthly report or an
        over-the-limit item. Outfall reads its permit and returns months to EPA’s flag and the closest limit.
      </p>
    </form>
  );
}
