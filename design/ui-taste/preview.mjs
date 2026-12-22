const root = document.documentElement;
const sheets = document.querySelectorAll('link[data-preview]');
const interact = document.getElementById('interact-label');
const skills = document.getElementById('support-actions');

// Only mirror statuses emitted by MatchView.setSupport for an actual box belonging to this player.
// The cooldown, skill name, inventory count and time never imply a deployment or a pickup.
function syncStatus() {
  if (interact.textContent === '救援') interact.parentElement.dataset.uiAction = 'rescue';
  else if (interact.textContent === '取消') interact.parentElement.dataset.uiAction = 'cancel';
  else delete interact.parentElement.dataset.uiAction;
  for (const button of skills.querySelectorAll('.support-action')) {
    const { state } = button.dataset;
    const kind = button.querySelector('.support-icon')?.dataset.supportIcon;
    if (kind !== 'ammo_crate' && kind !== 'supply_crate') continue;
    const status = button.querySelector('.support-status')?.textContent ?? '';
    const deployed = state === 'deployed';
    const full = deployed && status.startsWith('等待券位');
    const box = state === 'claimed' ? 'claimed'
      : deployed && status.startsWith('可领取') ? 'available'
      : full || (deployed && status.startsWith('等待落地')) ? 'waiting'
      : null;
    if (box) button.dataset.boxState = box;
    else delete button.dataset.boxState;
    if (full) button.dataset.waitingReason = 'voucher_capacity';
    else delete button.dataset.waitingReason;
  }
}
const observer = new MutationObserver(syncStatus);
function usePreview(enabled) {
  observer.disconnect();
  if (enabled) {
    root.dataset.ui = 'taste';
    syncStatus();
    observer.observe(interact, { childList: true, subtree: true, characterData: true });
    observer.observe(skills, {
      childList: true, subtree: true, characterData: true,
      attributeFilter: ['data-state', 'data-support-icon'],
    });
  } else {
    delete root.dataset.ui;
    delete interact.parentElement.dataset.uiAction;
    for (const button of skills.querySelectorAll('[data-box-state]')) {
      delete button.dataset.boxState;
      delete button.dataset.waitingReason;
    }
  }
  for (const sheet of sheets) sheet.media = enabled ? 'all' : 'not all';
}
usePreview(root.dataset.ui === 'taste');
window.addEventListener('keydown', event => {
  if (event.key !== 'F8' || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  usePreview(root.dataset.ui !== 'taste');
  root.toggleAttribute('data-compared', root.dataset.ui === 'taste');
});
