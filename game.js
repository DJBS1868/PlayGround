const HUSTLES = [
  { id: 'delivery', name: 'Neighborhood delivery', short: 'Run a delivery', description: 'Bring a warm bag of groceries to a neighbor.', reward: 12, energy: 1, icon: '🛍️', tone: 'green', detail: 'Quick walk, quick cash' },
  { id: 'dogwalk', name: 'Dog walking', short: 'Walk a happy dog', description: 'A loop around the park with Maplewood’s very good dogs.', reward: 28, energy: 2, icon: '🐕', tone: 'orange', detail: 'A little more effort' },
  { id: 'freelance', name: 'Freelance gig', short: 'Finish a design gig', description: 'Make a logo for the bakery down the street.', reward: 70, energy: 4, icon: '✏️', tone: 'blue', detail: 'Put your skills to work' },
  { id: 'yardwork', name: 'Yard work', short: 'Tidy up a garden', description: 'Prune, rake, and make somebody’s yard shine.', reward: 45, energy: 3, icon: '🌱', tone: 'green', detail: 'Fresh air included' }
];
const BUSINESSES = [
  { id: 'coffee', name: 'Corner Coffee Cart', description: 'Good coffee, familiar faces, one little corner.', cost: 100, income: 0.8, icon: '☕', color: '', tier: 'THE FIRST STEP' },
  { id: 'plants', name: 'Fern & Found', description: 'A tiny plant shop with room to grow.', cost: 300, income: 2.5, icon: '🪴', color: 'lime', tier: 'GROWING ROOTS' },
  { id: 'laundry', name: 'Spin Cycle Laundry', description: 'A neighborhood essential that runs all day.', cost: 850, income: 7, icon: '🧺', color: 'blue', tier: 'STEADY BUSINESS' },
  { id: 'books', name: 'Paperback Place', description: 'A cozy bookshop for readers and daydreamers.', cost: 2200, income: 19, icon: '📚', color: 'orange', tier: 'LOCAL FAVORITE' },
  { id: 'studio', name: 'Brightside Studio', description: 'A shared creative space buzzing with ideas.', cost: 6000, income: 55, icon: '🎨', color: 'pink', tier: 'BIG IDEAS' },
  { id: 'market', name: 'Maplewood Market', description: 'A bustling little market bringing it all together.', cost: 16000, income: 165, icon: '🏪', color: 'purple', tier: 'TOWN LANDMARK' }
];
const SAVE_KEY = 'little-big-biz-save-v1';
const freshState = () => ({ cash: 25, energy: 10, energyMax: 10, businesses: {}, totalEarned: 0, startedAt: Date.now(), lastSaved: Date.now(), lastEnergy: Date.now(), firstBusiness: false, milestone: 0 });
let state;
try { state = { ...freshState(), ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch { state = freshState(); }
state.businesses ||= {};
state.energy = Math.min(state.energyMax || 10, state.energy ?? 10);
let toastTimer;
let lastPassiveAt = Date.now();
let lastEnergyAt = Date.now();
const $ = (selector) => document.querySelector(selector);
const money = (amount) => {
  const n = Math.max(0, Number(amount) || 0);
  if (n >= 1000000) return '$' + (n / 1000000).toFixed(n >= 10000000 ? 1 : 2).replace(/0+$/, '').replace(/\.$/, '') + 'm';
  if (n >= 10000) return '$' + (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'k';
  if (n < 10 && n % 1) return '$' + n.toFixed(2);
  return '$' + Math.floor(n).toLocaleString('en-US');
};
const ownedCount = () => Object.values(state.businesses).reduce((sum, item) => sum + (item?.count || 0), 0);
const incomeRate = () => BUSINESSES.reduce((sum, biz) => {
  const owned = state.businesses[biz.id];
  return sum + (owned ? owned.count * biz.income * (1 + owned.level * 0.65) : 0);
}, 0);
function save() {
  state.lastSaved = Date.now();
  state.lastEnergy = lastEnergyAt || Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
}
function showToast(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
function openModal(title, copy, icon = '✳', action = 'Let’s go') {
  $('#modal-title').textContent = title; $('#modal-copy').textContent = copy; $('#modal-art').textContent = icon; $('#modal-action').innerHTML = `${action} <span>→</span>`; $('#modal-backdrop').classList.add('open');
}
function closeModal() { $('#modal-backdrop').classList.remove('open'); }
function navigate(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `${view}-view`));
  document.querySelectorAll('.nav-link').forEach(el => el.classList.toggle('active', el.dataset.view === view));
  const contexts = { overview: 'OVERVIEW', hustles: 'SIDE HUSTLES', businesses: 'BUSINESSES' };
  $('#top-context').textContent = contexts[view] || 'OVERVIEW';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}
function act(id) {
  const hustle = HUSTLES.find(item => item.id === id);
  if (!hustle) return;
  if (state.energy < hustle.energy) { showToast('You’re out of energy. Take a little breather!'); return; }
  state.energy -= hustle.energy;
  state.cash += hustle.reward;
  state.totalEarned += hustle.reward;
  checkMilestones(); save(); render();
  showToast(`Nice work! ${money(hustle.reward)} added to your pocket.`);
}
function buy(id) {
  const biz = BUSINESSES.find(item => item.id === id);
  if (!biz) return;
  if (state.cash < biz.cost) { showToast(`You need ${money(biz.cost - state.cash)} more to get started.`); return; }
  state.cash -= biz.cost;
  const first = ownedCount() === 0;
  state.businesses[id] ||= { count: 0, level: 0 };
  state.businesses[id].count++;
  render(); save();
  if (first && !state.firstBusiness) {
    state.firstBusiness = true; save();
    openModal('Your first business!', `${biz.name} is officially open. It’ll bring in ${money(biz.income)} every second, so you can keep dreaming bigger.`, biz.icon, 'Build on');
  } else showToast(`${biz.name} is yours! ${money(biz.income)} / sec is on its way.`);
}
function upgrade(id) {
  const biz = BUSINESSES.find(item => item.id === id);
  const owned = state.businesses[id];
  if (!biz || !owned) return;
  const cost = Math.ceil(biz.cost * (1.1 + owned.level * 0.7));
  if (state.cash < cost) { showToast(`You need ${money(cost - state.cash)} more for that upgrade.`); return; }
  state.cash -= cost; owned.level++;
  render(); save(); showToast(`${biz.name} leveled up! Income increased by 65%.`);
}
function checkMilestones() {
  const thresholds = [100, 1000, 10000, 100000, 1000000];
  const index = thresholds.findIndex((value, i) => state.totalEarned < value && (i === 0 || state.totalEarned >= thresholds[i - 1]));
  const reached = thresholds.findIndex(value => state.totalEarned < value);
  const nextIndex = reached === -1 ? thresholds.length - 1 : reached;
  if (state.totalEarned >= thresholds[state.milestone] && state.milestone < thresholds.length) {
    const value = thresholds[state.milestone];
    state.milestone++;
    if (value === 100) setTimeout(() => openModal('Your first $100!', 'That’s real money, earned by you. Now you can turn a few small jobs into something that keeps earning.', '💵', 'Keep going'), 250);
    else showToast(`Milestone reached: ${money(value)} earned. Look at you go!`);
  }
  void index; void nextIndex;
}
function renderHustles() {
  const starter = HUSTLES.slice(0, 3);
  $('#starter-grid').innerHTML = starter.map(h => `<article class="starter-card"><div class="starter-top"><span class="hustle-art ${h.tone}">${h.icon}</span><span class="payout">+${money(h.reward)}</span></div><h3>${h.short}</h3><p>${h.detail}</p><div class="starter-bottom"><span class="energy-cost">ϟ ${h.energy} energy</span><button class="do-button" data-act="${h.id}" ${state.energy < h.energy ? 'disabled' : ''}>Do it <span>↗</span></button></div></article>`).join('');
  $('#hustle-list').innerHTML = HUSTLES.map(h => `<article class="hustle-row"><span class="hustle-art ${h.tone}">${h.icon}</span><div class="hustle-info"><h3>${h.name}</h3><p>${h.description}</p></div><div class="hustle-reward">+${money(h.reward)}<small>ϟ ${h.energy} energy</small></div><button class="do-button" data-act="${h.id}" ${state.energy < h.energy ? 'disabled' : ''}>Do this <span>↗</span></button></article>`).join('');
}
function renderBusinesses() {
  $('#business-grid').innerHTML = BUSINESSES.map(b => `<article class="business-card"><div class="business-visual ${b.color}"><span class="biz-tier">${b.tier}</span><span class="biz-emoji">${b.icon}</span></div><div class="business-body"><h3>${b.name}</h3><p>${b.description}</p><div class="biz-economics"><span>+${money(b.income)}<small>per second</small></span><button class="buy-button" data-buy="${b.id}" ${state.cash < b.cost ? 'disabled' : ''}>Start · ${money(b.cost)}</button></div></div></article>`).join('');
  const owned = BUSINESSES.filter(b => state.businesses[b.id]?.count);
  $('#owned-summary').textContent = `${ownedCount()} business${ownedCount() === 1 ? '' : 'es'} · all yours`;
  $('#owned-grid').innerHTML = owned.length ? owned.map(b => {
    const item = state.businesses[b.id]; const rate = b.income * (1 + item.level * .65);
    const cost = Math.ceil(b.cost * (1.1 + item.level * .7));
    return `<article class="owned-card"><span class="owned-icon">${b.icon}</span><div class="owned-info"><strong>${b.name}${item.count > 1 ? ` ×${item.count}` : ''}</strong><span>Level ${item.level + 1} · ${money(rate * item.count)}/sec</span></div><div class="owned-income">+${money(rate * item.count)}<small>PER SECOND</small></div><button class="upgrade-button" data-upgrade="${b.id}" ${state.cash < cost ? 'disabled' : ''}>↑ ${money(cost)}</button></article>`;
  }).join('') : '<div class="earn-note"><span>✳</span><div><strong>Nothing here. Yet.</strong><p>Earn a little money, then come back and start something of your own.</p></div></div>';
  $('#business-count').textContent = ownedCount();
}
function renderEnergy() {
  const energy = Math.floor(state.energy + 0.0001);
  $('#energy-label').textContent = `${energy} / ${state.energyMax}`;
  $('#energy-track').innerHTML = Array.from({ length: state.energyMax }, (_, i) => `<span class="energy-unit ${i < energy ? 'full' : ''}"></span>`).join('');
}
function render() {
  const rate = incomeRate();
  $('#cash-value').textContent = money(state.cash);
  $('#income-value').innerHTML = `${money(rate)}<span class="value-unit">/sec</span>`;
  $('#income-foot').textContent = rate ? `${money(rate * 60)} an imaginary minute` : 'Your money is waiting to work';
  $('#business-value').textContent = ownedCount();
  $('#business-foot').textContent = ownedCount() ? 'Little by little, it adds up' : 'The first one is yours to start';
  $('#biz-income-total').innerHTML = `${money(rate)}<span>/sec</span>`;
  const nextGoal = [100, 1000, 10000, 100000, 1000000].find(n => state.totalEarned < n) || 1000000;
  const prevGoal = nextGoal === 100 ? 0 : nextGoal / 10;
  const progress = Math.min(100, Math.max(0, ((state.totalEarned - prevGoal) / (nextGoal - prevGoal)) * 100));
  $('#goal-title').textContent = state.totalEarned < 100 ? 'Your first $100' : `Your next ${money(nextGoal)}`;
  $('#goal-fill').style.width = `${progress}%`;
  $('#goal-progress').textContent = `${money(state.totalEarned)} of ${money(nextGoal)}`;
  $('#goal-percent').textContent = `${Math.floor(progress)}%`;
  $('#goal-hint').textContent = state.totalEarned < 100 ? 'Every delivery counts. Keep at it!' : 'Look how far you’ve come. Keep building!';
  $('#day-count').textContent = String(1 + Math.floor((Date.now() - state.startedAt) / 60000)).padStart(2, '0');
  renderEnergy(); renderHustles(); renderBusinesses();
}
function tick() {
  const now = Date.now();
  const elapsed = Math.min(60, Math.max(0, (now - lastPassiveAt) / 1000));
  const passive = incomeRate() * elapsed;
  if (passive > 0) { state.cash += passive; state.totalEarned += passive; checkMilestones(); }
  lastPassiveAt = now;
  const recharge = Math.floor((now - lastEnergyAt) / 5000);
  if (recharge > 0) {
    state.energy = Math.min(state.energyMax, state.energy + recharge);
    lastEnergyAt += recharge * 5000;
  }
  render();
  if (now - (state.lastSaved || 0) > 4000) save();
}
function loadOfflineProgress() {
  const then = Number(state.lastSaved) || Date.now();
  const seconds = Math.min(8 * 60 * 60, Math.max(0, (Date.now() - then) / 1000));
  const earned = incomeRate() * seconds;
  if (earned > 1) {
    state.cash += earned; state.totalEarned += earned;
    showToast(`While you were away, your businesses made ${money(earned)}.`);
  }
  const energyBack = Math.floor((Date.now() - (Number(state.lastEnergy) || Date.now())) / 5000);
  state.energy = Math.min(state.energyMax, state.energy + Math.max(0, energyBack));
  lastEnergyAt = Date.now() - ((Date.now() - (Number(state.lastEnergy) || Date.now())) % 5000);
  lastPassiveAt = Date.now();
  checkMilestones();
}
document.addEventListener('click', event => {
  const nav = event.target.closest('[data-view]'); if (nav) { navigate(nav.dataset.view); return; }
  const goto = event.target.closest('[data-goto]'); if (goto) { navigate(goto.dataset.goto); return; }
  const action = event.target.closest('[data-act]'); if (action) { act(action.dataset.act); return; }
  const purchase = event.target.closest('[data-buy]'); if (purchase) { buy(purchase.dataset.buy); return; }
  const upgradeButton = event.target.closest('[data-upgrade]'); if (upgradeButton) { upgrade(upgradeButton.dataset.upgrade); return; }
});
$('#modal-close').addEventListener('click', closeModal);
$('#modal-action').addEventListener('click', closeModal);
$('#modal-backdrop').addEventListener('click', event => { if (event.target.id === 'modal-backdrop') closeModal(); });
$('#reset-button').addEventListener('click', () => {
  if (!window.confirm('Start fresh? This will erase your Maplewood save.')) return;
  state = freshState(); lastPassiveAt = Date.now(); lastEnergyAt = Date.now(); save(); render(); navigate('overview'); showToast('A fresh start. You’ve got this!');
});
loadOfflineProgress(); render(); setInterval(tick, 1000); save();
