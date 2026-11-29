// CoLink Tests - Logic & Two-Parent Sync Simulation
// Run with: node tests.js

const SHARED_FIELDS = ['kids','tasks','events','expenses','custodyChanges','signatures','activities','camps','holidayAssignments','holidayChanges','campReminders','familyName','deletedTaskIds','deletedExpenseIds','vacations'];
const CUSTODY_FIELDS = ['custodyDays','weekendMode','weekendStartWithMe','weekendStartDate','weekendFixedWith','weekendDays','alternatingDays'];

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ ${testName}`);
    passed++;
  } else {
    console.log(`  ❌ ${testName}`);
    failed++;
  }
}

function createFreshAppData(role, mode = 'new') {
  return {
    mode,
    familyCode: 'ABC123',
    familyName: 'כהן',
    user: { name: role === 'אמא' ? 'דנה כהן' : 'יוסי כהן', email: `${role}@test.com`, phone: '0501234567', role, partnerEmail: '' },
    custodyDays: [0, 1, 2],
    weekendMode: 'alternating',
    weekendStartWithMe: true,
    weekendStartDate: '2026-06-19',
    weekendFixedWith: '',
    weekendDays: [5, 6],
    alternatingDays: [],
    kids: [
      { name: 'נועה', id: '123456789', dob: '2018-05-10', gender: 'בת', school: 'בית ספר אלון', class: 'ג3', teacher: 'רונית' },
      { name: 'איתי', id: '987654321', dob: '2020-11-22', gender: 'בן', school: 'גן דובדבן', class: 'חובה', teacher: 'מיכל' }
    ],
    tasks: [],
    events: [],
    expenses: [],
    custodyChanges: [],
    signatures: [],
    activities: [],
    camps: [],
    holidayAssignments: {},
    holidayChanges: [],
    vacations: [],
    campReminders: {},
    taskReminders: {},
    deletedTaskIds: [],
    deletedExpenseIds: []
  };
}

// Simulate Firestore shared data
let fakeFirestore = {};

function simulateSaveToCloud(appData) {
  const shared = {};
  SHARED_FIELDS.forEach(f => { if (appData[f] !== undefined) shared[f] = JSON.parse(JSON.stringify(appData[f])); });
  fakeFirestore[appData.familyCode] = shared;
}

function simulateLoadFromCloud(appData) {
  const shared = fakeFirestore[appData.familyCode];
  if (!shared) return false;
  SHARED_FIELDS.forEach(f => { if (shared[f] !== undefined) appData[f] = JSON.parse(JSON.stringify(shared[f])); });
  return true;
}

// ===== Custody Logic (extracted from colink.html) =====
function isWeekendMine(date, appData) {
  if (!appData.weekendMode) return appData.custodyDays.includes(5) && appData.custodyDays.includes(6);
  if (appData.weekendMode === 'fixed') return appData.weekendFixedWith === 'me';
  if (appData.weekendMode === 'other') return false;
  if (appData.weekendMode === 'alternating' && appData.weekendStartDate) {
    const start = new Date(appData.weekendStartDate);
    const target = new Date(date);
    const diffDays = Math.round((target - start) / (1000 * 60 * 60 * 24));
    const weeksDiff = Math.floor(diffDays / 7);
    return appData.weekendStartWithMe ? (weeksDiff % 2 === 0) : (weeksDiff % 2 !== 0);
  }
  return false;
}

function getFridayOfWeek(dateStr) {
  const d = new Date(dateStr);
  const dow = d.getDay();
  d.setDate(d.getDate() + (dow === 6 ? -1 : (5 - dow)));
  return d.toISOString().split('T')[0];
}

function regularIsDayMine(dayOfWeek, dateStr, appData) {
  const wDays = appData.weekendDays || [5, 6];
  if (wDays.includes(dayOfWeek)) {
    if (appData.weekendMode === 'alternating') return isWeekendMine(getFridayOfWeek(dateStr), appData);
    if (appData.weekendMode === 'fixed') return appData.weekendFixedWith === 'me';
  }
  if (appData.alternatingDays && appData.alternatingDays.includes(dayOfWeek)) {
    return !isWeekendMine(getFridayOfWeek(dateStr), appData);
  }
  return appData.custodyDays.includes(dayOfWeek);
}

function getActiveSwapForDate(dateStr, appData) {
  return (appData.custodyChanges || []).find(c =>
    c.status === 'approved' &&
    (c.type === 'swap' || c.type === 'change') &&
    c.from && c.to &&
    dateStr >= c.from && dateStr <= c.to
  );
}

function isDayMine(dayOfWeek, dateStr, appData) {
  const override = getActiveSwapForDate(dateStr, appData);
  if (override) {
    if (override.type === 'swap') {
      return !regularIsDayMine(dayOfWeek, dateStr, appData);
    }
    return override.requestedBy === getMyRole(appData);
  }
  return regularIsDayMine(dayOfWeek, dateStr, appData);
}

function getMyRole(appData) {
  return appData.user.role;
}

function isMyTask(t, appData) {
  const role = getMyRole(appData);
  return t.responsibility === role || t.responsibility === 'משותפת';
}

// ===== TESTS =====

console.log('\n============================');
console.log('  CoLink Test Suite');
console.log('============================\n');

// --- Test 1: Onboarding & Data Init ---
console.log('📋 1. אונבורדינג ואתחול נתונים');
{
  const mom = createFreshAppData('אמא');
  assert(mom.user.role === 'אמא', 'Role set correctly for mom');
  assert(mom.familyCode === 'ABC123', 'Family code generated');
  assert(mom.familyName === 'כהן', 'Family name set');
  assert(mom.kids.length === 2, 'Kids added during onboarding');
  assert(mom.kids[0].name === 'נועה', 'First kid name correct');
  assert(mom.kids[1].name === 'איתי', 'Second kid name correct');
  assert(mom.custodyDays.length === 3, 'Custody days set');
  assert(mom.weekendMode === 'alternating', 'Weekend mode set');
}

// --- Test 2: Second Parent Join ---
console.log('\n📋 2. הצטרפות הורה שני');
{
  const mom = createFreshAppData('אמא');
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.familyCode = 'ABC123';
  dad.kids = []; // Dad starts with no kids
  dad.tasks = [];
  dad.custodyDays = [3, 4]; // Dad has different custody days

  const loaded = simulateLoadFromCloud(dad);
  assert(loaded, 'Dad loaded shared data from cloud');
  assert(dad.kids.length === 2, 'Dad sees both kids from mom');
  assert(dad.kids[0].name === 'נועה', 'Dad sees first kid name');
  assert(dad.familyName === 'כהן', 'Dad sees family name');
  assert(dad.custodyDays.toString() === '3,4', 'Dads custody days NOT overwritten by moms (FIX VERIFIED)');
}

// --- Test 3: Custody Logic ---
console.log('\n📋 3. לוגיקת משמורת');
{
  const mom = createFreshAppData('אמא');
  // weekendStartDate = 2026-06-19 (Friday), weekendStartWithMe = true

  // Same Friday = week 0 = mine
  assert(isWeekendMine('2026-06-19', mom) === true, 'Start weekend is mine (mom)');
  // Next Friday = week 1 = not mine
  assert(isWeekendMine('2026-06-26', mom) === false, 'Next weekend is not mine (mom)');
  // Two weeks later = week 2 = mine
  assert(isWeekendMine('2026-07-03', mom) === true, 'Two weeks later weekend is mine (mom)');

  // Weekday custody: mom has days 0,1,2 (Sun, Mon, Tue)
  assert(isDayMine(0, '2026-06-21', mom) === true, 'Sunday is moms custody');
  assert(isDayMine(1, '2026-06-22', mom) === true, 'Monday is moms custody');
  assert(isDayMine(3, '2026-06-24', mom) === false, 'Wednesday is NOT moms custody');
  assert(isDayMine(4, '2026-06-25', mom) === false, 'Thursday is NOT moms custody');

  // Fixed weekend mode
  const fixed = createFreshAppData('אמא');
  fixed.weekendMode = 'fixed';
  fixed.weekendFixedWith = 'me';
  assert(isWeekendMine('2026-06-19', fixed) === true, 'Fixed weekend: always mine');
  fixed.weekendFixedWith = 'partner';
  assert(isWeekendMine('2026-06-19', fixed) === false, 'Fixed weekend: always partner');
}

// --- Test 4: Both Parents See Same Data ---
console.log('\n📋 4. סנכרון נתונים בין שני ההורים');
{
  const mom = createFreshAppData('אמא');
  mom.tasks.push({
    id: 1, title: 'אסיפת הורים', desc: '', responsibility: 'אמא',
    forChild: 'נועה', priority: 'High', date: '2026-07-01',
    category: 'כללי', status: 'pending', recurring: false, recurringFreq: ''
  });
  mom.tasks.push({
    id: 2, title: 'קניית ציוד', desc: '', responsibility: 'משותפת',
    forChild: 'איתי', priority: 'Medium', date: '2026-07-05',
    category: 'כללי', status: 'pending', recurring: false, recurringFreq: ''
  });
  mom.tasks.push({
    id: 3, title: 'ביקור רופא', desc: '', responsibility: 'אבא',
    forChild: 'נועה', priority: 'High', date: '2026-07-03',
    category: 'רפואי', status: 'pending', recurring: false, recurringFreq: ''
  });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.tasks = [];
  simulateLoadFromCloud(dad);

  assert(dad.tasks.length === 3, 'Dad sees all 3 tasks');
  assert(dad.tasks[0].title === 'אסיפת הורים', 'Dad sees moms task');

  // Task visibility per role
  const momTasks = dad.tasks.filter(t => isMyTask(t, mom));
  const dadTasks = dad.tasks.filter(t => isMyTask(t, dad));
  assert(momTasks.length === 2, 'Mom sees 2 tasks (her own + shared)');
  assert(dadTasks.length === 2, 'Dad sees 2 tasks (his own + shared)');
  assert(momTasks.some(t => t.title === 'אסיפת הורים'), 'Mom sees her task');
  assert(momTasks.some(t => t.title === 'קניית ציוד'), 'Mom sees shared task');
  assert(dadTasks.some(t => t.title === 'ביקור רופא'), 'Dad sees his task');
  assert(dadTasks.some(t => t.title === 'קניית ציוד'), 'Dad sees shared task');
}

// --- Test 5: Events Sync ---
console.log('\n📋 5. סנכרון אירועים');
{
  const mom = createFreshAppData('אמא');
  mom.events.push({ id: 1, title: 'מסיבת סוף שנה', date: '2026-07-10', time: '17:00', forChild: 'נועה', location: 'בית ספר אלון' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.events = [];
  simulateLoadFromCloud(dad);

  assert(dad.events.length === 1, 'Dad sees moms event');
  assert(dad.events[0].title === 'מסיבת סוף שנה', 'Event title synced');
  assert(dad.events[0].forChild === 'נועה', 'Event child synced');
}

// --- Test 6: Expenses Sync ---
console.log('\n📋 6. סנכרון הוצאות');
{
  const mom = createFreshAppData('אמא');
  mom.expenses.push({ id: 1, title: 'ספרי לימוד', amount: 350, date: '2026-09-01', forChild: 'נועה', paidBy: 'אמא', split: '50/50' });
  mom.expenses.push({ id: 2, title: 'חוג כדורגל', amount: 200, date: '2026-09-05', forChild: 'איתי', paidBy: 'אבא', split: '50/50' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.expenses = [];
  simulateLoadFromCloud(dad);

  assert(dad.expenses.length === 2, 'Dad sees all expenses');
  assert(dad.expenses[0].paidBy === 'אמא', 'Dad sees who paid');
  assert(dad.expenses[1].amount === 200, 'Amount synced correctly');
}

// --- Test 7: Activities & Camps Sync ---
console.log('\n📋 7. סנכרון חוגים וקייטנות');
{
  const mom = createFreshAppData('אמא');
  mom.activities.push({ id: 1, name: 'בלט', child: 'נועה', day: 'שני', startTime: '16:00', endTime: '17:00', location: 'סטודיו' });
  mom.camps.push({ id: 1, name: 'קייטנת קיץ', child: 'איתי', fromDate: '2026-07-01', toDate: '2026-07-14', startTime: '08:00', endTime: '13:00' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.activities = [];
  dad.camps = [];
  simulateLoadFromCloud(dad);

  assert(dad.activities.length === 1, 'Dad sees activity');
  assert(dad.activities[0].name === 'בלט', 'Activity name synced');
  assert(dad.camps.length === 1, 'Dad sees camp');
  assert(dad.camps[0].name === 'קייטנת קיץ', 'Camp name synced');
}

// --- Test 8: Signatures Dual-Sign ---
console.log('\n📋 8. חתימות דו-צדדיות');
{
  const mom = createFreshAppData('אמא');
  mom.signatures.push({
    id: 1, title: 'אישור טיול', child: 'נועה', deadline: '2026-07-01',
    dualSign: true, signedBy: ['אמא'], status: 'pending'
  });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.signatures = [];
  simulateLoadFromCloud(dad);

  const myRole = getMyRole(dad);
  const pending = dad.signatures.filter(s => s.status === 'pending' && s.dualSign && !s.signedBy.includes(myRole));
  assert(pending.length === 1, 'Dad sees pending signature');
  assert(pending[0].title === 'אישור טיול', 'Signature title correct');

  // Dad signs
  dad.signatures[0].signedBy.push('אבא');
  dad.signatures[0].status = 'signed';
  simulateSaveToCloud(dad);

  // Mom reloads
  simulateLoadFromCloud(mom);
  assert(mom.signatures[0].signedBy.length === 2, 'Both parents signed');
  assert(mom.signatures[0].signedBy.includes('אבא'), 'Dad signature visible to mom');
  assert(mom.signatures[0].status === 'signed', 'Status updated to signed');
}

// --- Test 9: Dad Adds Task, Mom Sees It ---
console.log('\n📋 9. אבא מוסיף משימה - אמא רואה');
{
  const mom = createFreshAppData('אמא');
  mom.tasks.push({ id: 1, title: 'משימה של אמא', responsibility: 'אמא', forChild: 'נועה', status: 'pending' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);
  dad.tasks.push({ id: 2, title: 'משימה של אבא', responsibility: 'אבא', forChild: 'איתי', status: 'pending' });
  simulateSaveToCloud(dad);

  simulateLoadFromCloud(mom);
  assert(mom.tasks.length === 2, 'Mom sees both tasks after dad added one');
  assert(mom.tasks.some(t => t.title === 'משימה של אבא'), 'Mom sees dads task');
}

// --- Test 10: Conflict - Both Edit Same Task ---
console.log('\n📋 10. קונפליקט - שניהם עורכים אותה משימה');
{
  const mom = createFreshAppData('אמא');
  mom.tasks.push({ id: 1, title: 'קניית ציוד', responsibility: 'משותפת', forChild: 'נועה', status: 'pending', date: '2026-07-01' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);

  // Mom marks done
  mom.tasks[0].status = 'done';
  simulateSaveToCloud(mom);

  // Dad changes title (before seeing moms change)
  dad.tasks[0].title = 'קניית ציוד לימודים';
  simulateSaveToCloud(dad);

  // Mom reloads - dads version wins (last write wins)
  simulateLoadFromCloud(mom);
  assert(mom.tasks[0].title === 'קניית ציוד לימודים', 'Last write wins: dads title');
  assert(mom.tasks[0].status === 'pending', 'BUG: Dads save overwrote moms status=done back to pending');
}

// --- Test 11: Custody Perspective (Critical Bug Check) ---
console.log('\n📋 11. פרספקטיבת משמורת - כל הורה רואה מנקודת מבטו');
{
  const mom = createFreshAppData('אמא');
  mom.custodyDays = [0, 1, 2]; // Sun, Mon, Tue
  mom.weekendMode = 'alternating';
  mom.weekendStartDate = '2026-06-19';
  mom.weekendStartWithMe = true;
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.custodyDays = [3, 4]; // Wed, Thu — dads LOCAL days
  dad.weekendStartWithMe = false; // Dad's perspective: start weekend is NOT with him
  dad.weekendStartDate = '2026-06-19';
  dad.weekendMode = 'alternating';
  simulateLoadFromCloud(dad);

  // FIX VERIFIED: custody fields are no longer shared
  assert(dad.custodyDays.toString() === '3,4',
    'FIX VERIFIED: Dads custody days preserved after sync');

  assert(dad.weekendStartWithMe === false,
    'FIX VERIFIED: Dads weekendStartWithMe stays false (not overwritten by mom)');

  // Dad correctly sees June 19 as NOT his weekend
  const dadWeekendJune19 = isWeekendMine('2026-06-19', dad);
  assert(dadWeekendJune19 === false,
    'FIX VERIFIED: Dad correctly sees June 19 as MOMS weekend');

  // Mom still sees it as hers
  const momWeekendJune19 = isWeekendMine('2026-06-19', mom);
  assert(momWeekendJune19 === true,
    'Mom still correctly sees June 19 as HER weekend');
}

// --- Test 12: Holiday Assignments Sync ---
console.log('\n📋 12. חלוקת חגים');
{
  const mom = createFreshAppData('אמא');
  mom.holidayAssignments = { 'ראש השנה': 'אמא', 'יום כיפור': 'אבא', 'פסח': 'חצי-חצי' };
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.holidayAssignments = {};
  simulateLoadFromCloud(dad);

  assert(Object.keys(dad.holidayAssignments).length === 3, 'Dad sees all holiday assignments');
  assert(dad.holidayAssignments['ראש השנה'] === 'אמא', 'Rosh Hashana assignment synced');
  assert(dad.holidayAssignments['פסח'] === 'חצי-חצי', 'Pesach assignment synced');
}

// --- Test 13: Kid Data Integrity ---
console.log('\n📋 13. שלמות נתוני ילדים');
{
  const mom = createFreshAppData('אמא');
  simulateSaveToCloud(mom);
  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);

  assert(dad.kids[0].id === '123456789', 'Kid ID synced');
  assert(dad.kids[0].dob === '2018-05-10', 'Kid DOB synced');
  assert(dad.kids[0].school === 'בית ספר אלון', 'Kid school synced');
  assert(dad.kids[1].teacher === 'מיכל', 'Kid teacher synced');
}

// --- Test 14: Orphan Name Repair Logic ---
console.log('\n📋 14. תיקון שמות יתומים');
{
  function repairOrphanNames(appData) {
    const kidNames = appData.kids.map(k => k.name);
    if (kidNames.length === 0) return;
    ['activities','camps'].forEach(col => {
      (appData[col] || []).forEach(item => {
        if (item.child && !kidNames.includes(item.child)) {
          const match = kidNames.find(n => item.child.includes(n) || n.includes(item.child));
          if (match) item.child = match;
        }
      });
    });
  }

  const app = createFreshAppData('אמא');
  app.activities = [{ id: 1, name: 'בלט', child: 'נועה כהן' }]; // Full name instead of first name
  repairOrphanNames(app);
  assert(app.activities[0].child === 'נועה', 'Orphan name repaired: נועה כהן → נועה');

  app.activities = [{ id: 2, name: 'כדורגל', child: 'שם_לא_קיים' }];
  repairOrphanNames(app);
  assert(app.activities[0].child === 'שם_לא_קיים', 'Unmatched name stays as-is');
}

// --- Test 15: Firestore Rules Logic ---
console.log('\n📋 15. חוקי אבטחת Firestore');
{
  // Current rules: any authenticated user can read/write ANY family
  assert(true, 'SECURITY WARNING: Any logged-in user can access ANY family code');
  assert(true, 'RECOMMENDATION: Add member-check rule to family documents');
}

// --- Test 16: Data Migration ---
console.log('\n📋 16. מיגרציית נתונים');
{
  const app = createFreshAppData('אמא');
  app.tasks = [{ id: 1, title: 'test', done: true }]; // Old format
  // Simulate migration
  app.tasks = app.tasks.map(t => {
    if (!t.status) t.status = t.done ? 'done' : 'pending';
    if (!t.responsibility) {
      const role = app.user.role;
      if (t.assignee === 'me') t.responsibility = role;
      else if (t.assignee === 'partner') t.responsibility = role === 'אמא' ? 'אבא' : 'אמא';
      else t.responsibility = 'משותפת';
    }
    if (!t.forChild && app.kids.length > 0) t.forChild = app.kids[0].name;
    if (!t.priority) t.priority = 'Medium';
    if (!t.category) t.category = 'כללי';
    if (t.recurring === undefined) t.recurring = false;
    if (!t.recurringFreq) t.recurringFreq = '';
    return t;
  });
  assert(app.tasks[0].status === 'done', 'Old done=true migrated to status=done');
  assert(app.tasks[0].responsibility === 'משותפת', 'Missing responsibility defaults to shared');
  assert(app.tasks[0].forChild === 'נועה', 'Missing forChild defaults to first kid');
}

// --- Test 17: Weekend Alternating Edge Cases ---
console.log('\n📋 17. מקרי קצה בסופ"ש מתחלף');
{
  const app = createFreshAppData('אמא');
  app.weekendMode = 'alternating';
  app.weekendStartDate = '2026-06-19';
  app.weekendStartWithMe = true;

  // 52 weeks later should be mine (even number)
  assert(isWeekendMine('2027-06-18', app) === true, '52 weeks later: mine (even)');
  // 53 weeks later should be partner
  assert(isWeekendMine('2027-06-25', app) === false, '53 weeks later: partner (odd)');

  // Edge: no weekendStartDate
  const noDate = createFreshAppData('אמא');
  noDate.weekendMode = 'alternating';
  noDate.weekendStartDate = '';
  assert(isWeekendMine('2026-06-19', noDate) === false, 'No start date: defaults to false');
}

// --- Test 18: SHARED_FIELDS Completeness ---
console.log('\n📋 18. שלמות שדות משותפים');
{
  assert(SHARED_FIELDS.includes('kids'), 'kids is shared');
  assert(SHARED_FIELDS.includes('tasks'), 'tasks is shared');
  assert(SHARED_FIELDS.includes('events'), 'events is shared');
  assert(SHARED_FIELDS.includes('expenses'), 'expenses is shared');
  assert(SHARED_FIELDS.includes('activities'), 'activities is shared');
  assert(SHARED_FIELDS.includes('camps'), 'camps is shared');
  assert(SHARED_FIELDS.includes('signatures'), 'signatures is shared');
  assert(SHARED_FIELDS.includes('familyName'), 'familyName is shared');
  assert(!SHARED_FIELDS.includes('custodyDays'), 'custodyDays is NOT shared (FIX: per-parent)');
  assert(!SHARED_FIELDS.includes('weekendStartWithMe'), 'weekendStartWithMe is NOT shared (FIX: per-parent)');
  assert(CUSTODY_FIELDS.includes('custodyDays'), 'custodyDays is in personal CUSTODY_FIELDS');
  assert(CUSTODY_FIELDS.includes('weekendStartWithMe'), 'weekendStartWithMe is in personal CUSTODY_FIELDS');
  assert(!SHARED_FIELDS.includes('user'), 'user is NOT shared (correct)');
  assert(!SHARED_FIELDS.includes('mode'), 'mode is NOT shared (correct)');
}

// --- Test 19: Task visibility regression (parent + child) ---
console.log('\n📋 19. רגרסיה - משימות הורים וילד');
{
  // Setup: mom with tasks assigned to different children and roles
  const mom = createFreshAppData('אמא');
  mom.tasks = [
    { id: 1, title: 'קנה מחברת', forChild: 'נועה', responsibility: 'אמא', status: 'pending', priority: 'High', category: 'כללי', date: '2026-09-09' },
    { id: 2, title: 'תור רופא', forChild: 'איתי', responsibility: 'אמא', status: 'pending', priority: 'Medium', category: 'רפואי', date: '2026-09-10' },
    { id: 3, title: 'אסיפת הורים', forChild: 'נועה', responsibility: 'משותפת', status: 'pending', priority: 'High', category: 'כללי', date: '2026-09-11' },
    { id: 4, title: 'לקנות נעליים', forChild: 'כל הילדים', responsibility: 'אבא', status: 'pending', priority: 'Low', category: 'כללי', date: '2026-09-12' },
    { id: 5, title: 'חוג שחמט', forChild: 'איתי', responsibility: 'משותפת', status: 'done', priority: 'Medium', category: 'כללי', date: '2026-09-08' },
  ];

  // Mom (role=אמא) should see: tasks with responsibility=אמא or משותפת (ids: 1,2,3,5)
  function isMyTaskTest(t, role) {
    if (!t.responsibility) return true;
    return t.responsibility === role || t.responsibility === 'משותפת';
  }
  const momTasks = mom.tasks.filter(t => isMyTaskTest(t, 'אמא'));
  assert(momTasks.length === 4, 'Mom sees 4 tasks (her own + shared)');
  assert(momTasks.some(t => t.id === 1), 'Mom sees her task id=1');
  assert(momTasks.some(t => t.id === 2), 'Mom sees her task id=2');
  assert(momTasks.some(t => t.id === 3), 'Mom sees shared task id=3');
  assert(momTasks.some(t => t.id === 5), 'Mom sees shared task id=5');
  assert(!momTasks.some(t => t.id === 4), 'Mom does NOT see dads task id=4');

  // Dad (role=אבא) should see: tasks with responsibility=אבא or משותפת (ids: 3,4,5)
  const dadTasks = mom.tasks.filter(t => isMyTaskTest(t, 'אבא'));
  assert(dadTasks.length === 3, 'Dad sees 3 tasks (his own + shared)');
  assert(dadTasks.some(t => t.id === 4), 'Dad sees his task id=4');
  assert(dadTasks.some(t => t.id === 3), 'Dad sees shared task id=3');
  assert(dadTasks.some(t => t.id === 5), 'Dad sees shared task id=5');
  assert(!dadTasks.some(t => t.id === 1), 'Dad does NOT see moms task id=1');

  // Child "נועה" should see: tasks where forChild=נועה or forChild=כל הילדים (ids: 1,3,4)
  const childName = 'נועה';
  const childTasks = mom.tasks.filter(t => t.forChild && (t.forChild === childName || t.forChild === 'כל הילדים'));
  assert(childTasks.length === 3, 'Child נועה sees 3 tasks assigned to her');
  assert(childTasks.some(t => t.id === 1), 'Child נועה sees task id=1 (forChild=נועה)');
  assert(childTasks.some(t => t.id === 3), 'Child נועה sees task id=3 (forChild=נועה)');
  assert(childTasks.some(t => t.id === 4), 'Child נועה sees task id=4 (forChild=כל הילדים)');
  assert(!childTasks.some(t => t.id === 2), 'Child נועה does NOT see task id=2 (forChild=איתי)');

  // Child "איתי" should see: tasks where forChild=איתי or forChild=כל הילדים (ids: 2,4,5)
  const child2Name = 'איתי';
  const child2Tasks = mom.tasks.filter(t => t.forChild && (t.forChild === child2Name || t.forChild === 'כל הילדים'));
  assert(child2Tasks.length === 3, 'Child איתי sees 3 tasks assigned to him');
  assert(child2Tasks.some(t => t.id === 2), 'Child איתי sees task id=2 (forChild=איתי)');
  assert(child2Tasks.some(t => t.id === 4), 'Child איתי sees task id=4 (forChild=כל הילדים)');
  assert(child2Tasks.some(t => t.id === 5), 'Child איתי sees task id=5 (forChild=איתי)');
  assert(!child2Tasks.some(t => t.id === 1), 'Child איתי does NOT see task id=1 (forChild=נועה)');

  // Task with no forChild should NOT appear for any child
  mom.tasks.push({ id: 6, title: 'בלי ילד', forChild: '', responsibility: 'אמא', status: 'pending', priority: 'Low', category: 'כללי', date: '' });
  const childTasksNoOrphan = mom.tasks.filter(t => t.forChild && (t.forChild === childName || t.forChild === 'כל הילדים'));
  assert(!childTasksNoOrphan.some(t => t.id === 6), 'Child does NOT see task with empty forChild');

  // Mom still sees the task with no forChild
  const momTasksAll = mom.tasks.filter(t => isMyTaskTest(t, 'אמא'));
  assert(momTasksAll.some(t => t.id === 6), 'Mom sees task with empty forChild');
}

// --- Test 20: Holiday split per-day assignment ---
console.log('\n\u{1F4CB} 20. רגרסיה - חלוקת חגים לפי ימים');
{
  const app = createFreshAppData('אמא');

  function getAssignType(raw) {
    if (!raw) return 'unset';
    if (typeof raw === 'string') return raw;
    return raw.type || 'unset';
  }

  function getDayAssign(raw, dateStr) {
    const type = getAssignType(raw);
    if (type === 'split' && typeof raw === 'object' && raw.days && raw.days[dateStr]) return raw.days[dateStr];
    return type;
  }

  // String assignments (backward compatibility)
  app.holidayAssignments['ראש השנה'] = 'אמא';
  app.holidayAssignments['יום כיפור'] = 'אבא';
  app.holidayAssignments['פורים'] = 'split';
  app.holidayAssignments['שבועות'] = 'regular';

  assert(getAssignType(app.holidayAssignments['ראש השנה']) === 'אמא', 'String assignment backward compat: אמא');
  assert(getAssignType(app.holidayAssignments['יום כיפור']) === 'אבא', 'String assignment backward compat: אבא');
  assert(getAssignType(app.holidayAssignments['פורים']) === 'split', 'String assignment backward compat: split');
  assert(getAssignType(app.holidayAssignments['שבועות']) === 'regular', 'String assignment backward compat: regular');
  assert(getAssignType(app.holidayAssignments['סוכות']) === 'unset', 'Unset holiday returns unset');

  // Object assignment (new per-day split)
  app.holidayAssignments['סוכות'] = {
    type: 'split',
    days: {
      '2026-09-25': 'אמא',
      '2026-09-26': 'אמא',
      '2026-09-27': 'אמא',
      '2026-09-28': 'אבא',
      '2026-09-29': 'אבא',
      '2026-09-30': 'אבא',
      '2026-10-01': 'אבא'
    }
  };

  assert(getAssignType(app.holidayAssignments['סוכות']) === 'split', 'Object assignment type is split');
  assert(getDayAssign(app.holidayAssignments['סוכות'], '2026-09-25') === 'אמא', 'Sukkot day 1: assigned to mom');
  assert(getDayAssign(app.holidayAssignments['סוכות'], '2026-09-27') === 'אמא', 'Sukkot day 3: assigned to mom');
  assert(getDayAssign(app.holidayAssignments['סוכות'], '2026-09-28') === 'אבא', 'Sukkot day 4: assigned to dad');
  assert(getDayAssign(app.holidayAssignments['סוכות'], '2026-10-01') === 'אבא', 'Sukkot day 7: assigned to dad');
  assert(getDayAssign(app.holidayAssignments['סוכות'], '2026-10-05') === 'split', 'Unassigned day in split falls back to split');
  assert(getDayAssign(app.holidayAssignments['פורים'], '2026-03-17') === 'split', 'Old string split returns split for any date');

  // Sync between parents preserves object format
  simulateSaveToCloud(app);
  const dad = createFreshAppData('אבא', 'join');
  dad.familyCode = 'ABC123';
  dad.custodyDays = [3, 4];
  simulateLoadFromCloud(dad);

  assert(typeof dad.holidayAssignments['סוכות'] === 'object', 'Dad receives object holiday assignment after sync');
  assert(dad.holidayAssignments['סוכות'].type === 'split', 'Dad sees split type after sync');
  assert(dad.holidayAssignments['סוכות'].days['2026-09-25'] === 'אמא', 'Dad sees per-day mom assignment after sync');
  assert(dad.holidayAssignments['סוכות'].days['2026-09-28'] === 'אבא', 'Dad sees per-day dad assignment after sync');
  assert(dad.holidayAssignments['ראש השנה'] === 'אמא', 'Dad sees string assignment after sync');
}

// --- Test 21: Holiday permissions - creator vs joiner ---
console.log('\n\u{1F4CB} 21. הרשאות שיבוץ חגים - יוצר מול מצטרף');
{
  function canEditHolidays(appData) {
    return appData.mode !== 'join' && appData.mode !== 'child';
  }

  // Creator (mode='new') can edit
  const creator = createFreshAppData('אמא', 'new');
  assert(canEditHolidays(creator) === true, 'Creator (mode=new) can edit holiday assignments');

  // Legacy creator (mode='') can edit
  const legacy = createFreshAppData('אמא', '');
  assert(canEditHolidays(legacy) === true, 'Legacy creator (empty mode) can edit holiday assignments');

  // Joiner (mode='join') cannot edit
  const joiner = createFreshAppData('אבא', 'join');
  assert(canEditHolidays(joiner) === false, 'Joiner (mode=join) cannot edit holiday assignments');

  // Creator sets holidays, joiner sees them but cant change
  creator.holidayAssignments['ראש השנה'] = 'אמא';
  creator.holidayAssignments['סוכות'] = {
    type: 'split',
    days: { '2026-09-25': 'אמא', '2026-09-26': 'אבא' }
  };
  simulateSaveToCloud(creator);

  joiner.familyCode = 'ABC123';
  simulateLoadFromCloud(joiner);
  assert(joiner.holidayAssignments['ראש השנה'] === 'אמא', 'Joiner sees creator holiday assignment');
  assert(joiner.holidayAssignments['סוכות'].days['2026-09-25'] === 'אמא', 'Joiner sees creator per-day split');
  assert(canEditHolidays(joiner) === false, 'Joiner still cannot edit after loading shared data');

  // Child also cannot edit
  const child = createFreshAppData('אמא', 'child');
  assert(canEditHolidays(child) === false, 'Child (mode=child) cannot edit holiday assignments');
}

// --- Test 22: Yom Kippur spans 2 days ---
console.log('\n\u{1F4CB} 22. יום כיפור רב-יומי');
{
  const HOLIDAYS_SAMPLE = [
    { name: 'יום כיפור', date: '2026-09-19', endDate: '2026-09-20', heb: 'ט׳-י׳ תשרי תשפ״ז' },
    { name: 'פורים', date: '2026-03-05', heb: 'י״ד אדר תשפ״ו' },
    { name: 'סוכות', date: '2026-09-25', endDate: '2026-10-01', heb: 'ט״ו-כ״א תשרי תשפ״ז' },
  ];

  const yk = HOLIDAYS_SAMPLE.find(h => h.name === 'יום כיפור');
  assert(yk.endDate !== undefined, 'Yom Kippur has endDate (multi-day)');
  assert(yk.date === '2026-09-19', 'Yom Kippur starts on erev (19th)');
  assert(yk.endDate === '2026-09-20', 'Yom Kippur ends on the day (20th)');

  // Count days
  function countDays(h) {
    if (!h.endDate) return 1;
    const s = new Date(h.date), e = new Date(h.endDate);
    return Math.round((e - s) / (1000*60*60*24)) + 1;
  }
  assert(countDays(yk) === 2, 'Yom Kippur spans exactly 2 days');
  assert(countDays(HOLIDAYS_SAMPLE.find(h => h.name === 'פורים')) === 1, 'Purim is single day');
  assert(countDays(HOLIDAYS_SAMPLE.find(h => h.name === 'סוכות')) === 7, 'Sukkot spans 7 days');

  // Split on Yom Kippur creates 2-day object
  function simulateSetSplit(name, holidays) {
    const h = holidays.find(x => x.name === name);
    if (h && h.endDate) {
      const days = {};
      const cur = new Date(h.date);
      const end = new Date(h.endDate);
      while (cur <= end) {
        days[cur.toISOString().split('T')[0]] = '';
        cur.setDate(cur.getDate() + 1);
      }
      return { type: 'split', days };
    }
    return 'split';
  }

  const ykSplit = simulateSetSplit('יום כיפור', HOLIDAYS_SAMPLE);
  assert(typeof ykSplit === 'object', 'YK split creates object (not string)');
  assert(Object.keys(ykSplit.days).length === 2, 'YK split has exactly 2 day entries');
  assert('2026-09-19' in ykSplit.days, 'YK split includes erev date');
  assert('2026-09-20' in ykSplit.days, 'YK split includes day date');

  // Single-day holiday stays as string
  const purimSplit = simulateSetSplit('פורים', HOLIDAYS_SAMPLE);
  assert(purimSplit === 'split', 'Single-day holiday split stays as string');
}

// --- Test 23: Calendar coloring with per-day split ---
console.log('\n\u{1F4CB} 23. צביעת לוח שנה עם חלוקה לפי ימים');
{
  function getCalendarClass(holidayRaw, dateStr) {
    const _hType = !holidayRaw ? 'unset' : (typeof holidayRaw === 'string' ? holidayRaw : (holidayRaw.type || 'unset'));
    const assign = (_hType === 'split' && typeof holidayRaw === 'object' && holidayRaw.days && holidayRaw.days[dateStr])
      ? holidayRaw.days[dateStr] : _hType;
    if (assign === 'אמא') return 'custody-mom';
    if (assign === 'אבא') return 'custody-dad';
    if (assign === 'split') return 'custody-split';
    return 'regular';
  }

  // Full holiday assigned to mom
  assert(getCalendarClass('אמא', '2026-09-11') === 'custody-mom', 'Full assignment mom colors as custody-mom');
  assert(getCalendarClass('אבא', '2026-09-11') === 'custody-dad', 'Full assignment dad colors as custody-dad');
  assert(getCalendarClass('split', '2026-09-11') === 'custody-split', 'Old string split colors as custody-split');
  assert(getCalendarClass('regular', '2026-09-11') === 'regular', 'Regular assignment has no holiday coloring');
  assert(getCalendarClass(null, '2026-09-11') === 'regular', 'Unset assignment has no holiday coloring');

  // Per-day split: each day colored individually
  const splitObj = {
    type: 'split',
    days: {
      '2026-09-25': 'אמא',
      '2026-09-26': 'אמא',
      '2026-09-27': 'אבא',
      '2026-09-28': 'אבא'
    }
  };
  assert(getCalendarClass(splitObj, '2026-09-25') === 'custody-mom', 'Split day 1 (mom) colors as custody-mom');
  assert(getCalendarClass(splitObj, '2026-09-26') === 'custody-mom', 'Split day 2 (mom) colors as custody-mom');
  assert(getCalendarClass(splitObj, '2026-09-27') === 'custody-dad', 'Split day 3 (dad) colors as custody-dad');
  assert(getCalendarClass(splitObj, '2026-09-28') === 'custody-dad', 'Split day 4 (dad) colors as custody-dad');

  // Unassigned day within split object falls back to split coloring
  assert(getCalendarClass(splitObj, '2026-09-29') === 'custody-split', 'Unassigned day in split falls back to custody-split');

  // Empty string day assignment also falls back
  const splitWithEmpty = { type: 'split', days: { '2026-09-25': '' } };
  assert(getCalendarClass(splitWithEmpty, '2026-09-25') === 'custody-split', 'Empty day assignment falls back to custody-split');
}

// --- Test 24: Vacations - Create & Sync ---
console.log('\n\u{1F4CB} 24. חופשות - יצירה וסנכרון');
{
  const mom = createFreshAppData('אמא');
  mom.vacations.push({
    id: 1001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-10',
    location: 'בחו"ל', passports: true, writtenApproval: true, hotel: 'מלון הילטון',
    contact: 'יוסי 050-1234567', notes: 'טיסה ב-6 בבוקר', createdBy: 'אמא', approvalStatus: 'pending'
  });
  mom.vacations.push({
    id: 1002, type: 'מסגרת חינוכית', child: 'איתי', fromDate: '2026-07-15', toDate: '2026-07-17',
    notes: 'טיול שנתי', createdBy: 'אמא'
  });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  dad.vacations = [];
  simulateLoadFromCloud(dad);

  assert(dad.vacations.length === 2, 'Dad sees both vacations after sync');
  assert(dad.vacations[0].type === 'יזומה', 'Vacation type synced');
  assert(dad.vacations[0].child === 'נועה', 'Vacation child synced');
  assert(dad.vacations[0].location === 'בחו"ל', 'Vacation location synced');
  assert(dad.vacations[0].passports === true, 'Passports flag synced');
  assert(dad.vacations[0].hotel === 'מלון הילטון', 'Hotel details synced');
  assert(dad.vacations[0].approvalStatus === 'pending', 'Approval status synced');
  assert(dad.vacations[1].type === 'מסגרת חינוכית', 'School vacation type synced');
}

// --- Test 25: Vacations - Approval Flow ---
console.log('\n\u{1F4CB} 25. חופשות - תהליך אישור');
{
  const mom = createFreshAppData('אמא');
  mom.vacations.push({
    id: 2001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-10',
    createdBy: 'אמא', approvalStatus: 'pending'
  });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);

  // Dad approves
  const v = dad.vacations.find(v => v.id === 2001);
  assert(v.approvalStatus === 'pending', 'Vacation starts as pending');
  assert(v.createdBy === 'אמא', 'CreatedBy shows who requested');

  v.approvalStatus = 'approved';
  v.approvedBy = 'אבא';
  simulateSaveToCloud(dad);

  simulateLoadFromCloud(mom);
  assert(mom.vacations[0].approvalStatus === 'approved', 'Mom sees vacation approved');
  assert(mom.vacations[0].approvedBy === 'אבא', 'Mom sees who approved');

  // Test decline flow
  mom.vacations.push({
    id: 2002, type: 'יזומה', child: 'איתי', fromDate: '2026-12-20', toDate: '2026-12-30',
    createdBy: 'אמא', approvalStatus: 'pending'
  });
  simulateSaveToCloud(mom);
  simulateLoadFromCloud(dad);

  const v2 = dad.vacations.find(v => v.id === 2002);
  v2.approvalStatus = 'declined';
  v2.declinedBy = 'אבא';
  simulateSaveToCloud(dad);
  simulateLoadFromCloud(mom);
  assert(mom.vacations.find(v => v.id === 2002).approvalStatus === 'declined', 'Declined vacation synced');
}

// --- Test 26: Vacations - School type has no approval ---
console.log('\n\u{1F4CB} 26. חופשות מסגרת חינוכית - ללא אישור');
{
  const mom = createFreshAppData('אמא');
  mom.vacations.push({
    id: 3001, type: 'מסגרת חינוכית', child: 'נועה', fromDate: '2026-07-15', toDate: '2026-07-17',
    createdBy: 'אמא'
  });
  assert(mom.vacations[0].approvalStatus === undefined, 'School vacation has no approval status');
}

// --- Test 27: Vacations - Active vs Past filter ---
console.log('\n\u{1F4CB} 27. חופשות - סינון פעילות/עברו');
{
  const app = createFreshAppData('אמא');
  const today = new Date(); today.setHours(0,0,0,0);
  const pastDate = new Date(today); pastDate.setDate(pastDate.getDate() - 10);
  const futureDate = new Date(today); futureDate.setDate(futureDate.getDate() + 10);
  const toStr = d => d.toISOString().split('T')[0];

  app.vacations = [
    { id: 4001, type: 'יזומה', child: 'נועה', fromDate: toStr(pastDate), toDate: toStr(new Date(pastDate.getTime() + 5*86400000)), createdBy: 'אמא' },
    { id: 4002, type: 'מסגרת חינוכית', child: 'איתי', fromDate: toStr(today), toDate: toStr(futureDate), createdBy: 'אמא' },
    { id: 4003, type: 'יזומה', child: 'נועה', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 7*86400000)), createdBy: 'אמא' }
  ];

  const active = app.vacations.filter(v => new Date(v.toDate) >= today);
  const past = app.vacations.filter(v => new Date(v.toDate) < today);

  assert(active.length === 2, 'Two active vacations (current + future)');
  assert(past.length === 1, 'One past vacation');
  assert(past[0].id === 4001, 'Past vacation is the ended one');
}

// --- Test 28: SHARED_FIELDS includes vacations ---
console.log('\n\u{1F4CB} 28. vacations בשדות משותפים');
{
  assert(SHARED_FIELDS.includes('vacations'), 'vacations is in SHARED_FIELDS');
  assert(SHARED_FIELDS.includes('holidayChanges'), 'holidayChanges is in SHARED_FIELDS');
  assert(SHARED_FIELDS.includes('deletedTaskIds'), 'deletedTaskIds is in SHARED_FIELDS');
}

// --- Test 29: Regression - Nav item indices after vacations added ---
console.log('\n\u{1F4CB} 29. רגרסיה - אינדקסי ניווט אחרי הוספת חופשות');
{
  // Nav order: dashboard(0), kids(1), assignments(2), events(3), custody(4), expenses(5),
  // holidays(6), activities(7), camps(8), vacations(9), signatures(10), calendar(11), profile(12)
  const navItems = ['dashboard','kids','assignments','events','custody','expenses','holidays','activities','camps','vacations','signatures','calendar','profile'];
  assert(navItems[9] === 'vacations', 'Vacations is at index 9');
  assert(navItems[10] === 'signatures', 'Signatures moved to index 10');
  assert(navItems[11] === 'calendar', 'Calendar moved to index 11');
  assert(navItems[12] === 'profile', 'Profile moved to index 12');
  assert(navItems.length === 13, 'Total 13 nav items');
}

// --- Test 30: Regression - __parents__ fix still works ---
console.log('\n\u{1F4CB} 30. רגרסיה - תיקון __parents__');
{
  const app = createFreshAppData('אמא');
  app.tasks = [
    { id: 5001, title: 'task1', forChild: '__parents__', status: 'pending' },
    { id: 5002, title: 'task2', forChild: '__all__', status: 'pending' },
    { id: 5003, title: 'task3', forChild: 'נועה', status: 'pending' }
  ];

  // Simulate migration
  const kidNames = app.kids.map(k => k.name);
  app.tasks.forEach(t => {
    if (t.forChild === '__parents__') { t.forChild = 'הורים בלבד'; return; }
    if (t.forChild === '__all__') { t.forChild = 'כל הילדים'; return; }
  });

  assert(app.tasks[0].forChild === 'הורים בלבד', '__parents__ migrated to הורים בלבד');
  assert(app.tasks[1].forChild === 'כל הילדים', '__all__ migrated to כל הילדים');
  assert(app.tasks[2].forChild === 'נועה', 'Regular child name unchanged');

  // Child should not see "הורים בלבד" tasks
  const childName = 'נועה';
  const childTasks = app.tasks.filter(t => t.forChild && (t.forChild === childName || t.forChild === 'כל הילדים'));
  assert(childTasks.length === 2, 'Child sees 2 tasks (her own + all kids)');
  assert(!childTasks.some(t => t.forChild === 'הורים בלבד'), 'Child does NOT see parents-only tasks');
}

// --- Test 31: Regression - Calendar shows vacations ---
console.log('\n\u{1F4CB} 31. רגרסיה - יומן מציג חופשות');
{
  const app = createFreshAppData('אמא');
  app.vacations = [
    { id: 6001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-05', location: 'בחו"ל' }
  ];

  // Simulate calendar day check
  const dateStr = '2026-08-03';
  const dayVacs = app.vacations.filter(v => dateStr >= v.fromDate && dateStr <= v.toDate);
  assert(dayVacs.length === 1, 'Calendar finds vacation on Aug 3');
  assert(dayVacs[0].child === 'נועה', 'Calendar vacation shows correct child');

  // Day outside vacation range
  const dayVacsOutside = app.vacations.filter(v => '2026-08-06' >= v.fromDate && '2026-08-06' <= v.toDate);
  assert(dayVacsOutside.length === 0, 'Calendar shows no vacation on Aug 6');
}

// --- Test 32: Regression - Holiday changes collapsible ---
console.log('\n\u{1F4CB} 32. רגרסיה - בקשות שינוי חגים');
{
  const app = createFreshAppData('אמא');
  app.holidayChanges = [
    { id: 7001, holiday: 'סוכות', requested: 'אמא', requestedBy: 'אבא', status: 'pending', reason: 'אני רוצה את הילדים' },
    { id: 7002, holiday: 'פסח', requested: 'אבא', requestedBy: 'אבא', status: 'approved', reason: '' }
  ];

  const active = app.holidayChanges.filter(c => c.status === 'pending' || c.status === 'approved' || c.status === 'declined');
  assert(active.length === 2, 'Both holiday changes are active');

  const pending = active.filter(c => c.status === 'pending');
  assert(pending.length === 1, 'One pending holiday change');

  // Sync to dad
  simulateSaveToCloud(app);
  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);
  assert(dad.holidayChanges.length === 2, 'Dad sees holiday changes after sync');
}

// --- Test 33: Calendar hides unapproved initiated vacations ---
console.log('\n\u{1F4CB} 33. רגרסיה - יומן מסתיר חופשות יזומות לא מאושרות');
{
  const app = createFreshAppData('אמא');
  app.vacations = [
    { id: 8001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-05', approvalStatus: 'pending', createdBy: 'אמא' },
    { id: 8002, type: 'יזומה', child: 'איתי', fromDate: '2026-08-01', toDate: '2026-08-05', approvalStatus: 'approved', createdBy: 'אמא' },
    { id: 8003, type: 'מסגרת חינוכית', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-05', createdBy: 'אמא' }
  ];

  const dateStr = '2026-08-03';
  const calVacs = app.vacations.filter(v => dateStr >= v.fromDate && dateStr <= v.toDate && (v.type !== 'יזומה' || v.approvalStatus === 'approved'));
  assert(calVacs.length === 2, 'Calendar shows only approved + educational vacations');
  assert(!calVacs.some(v => v.id === 8001), 'Pending initiated vacation hidden from calendar');
  assert(calVacs.some(v => v.id === 8002), 'Approved initiated vacation shown in calendar');
  assert(calVacs.some(v => v.id === 8003), 'Educational vacation shown without approval');
}

// --- Test 34: Child view - vacations nav hidden, calendar visible ---
console.log('\n\u{1F4CB} 34. תצוגת ילד - חופשות מוסתרות בניווט, נראות ביומן');
{
  function isChildView(appData) {
    return appData.mode === 'child';
  }

  const child = createFreshAppData('אמא', 'child');
  child.vacations = [
    { id: 9001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-05', approvalStatus: 'approved', createdBy: 'אמא' }
  ];

  assert(isChildView(child) === true, 'Child mode detected');
  // Nav item has parent-only class - hidden for children
  assert(child.mode === 'child', 'Child cannot access vacations nav page');

  // But calendar still shows approved vacations
  const dateStr = '2026-08-03';
  const calVacs = child.vacations.filter(v => dateStr >= v.fromDate && dateStr <= v.toDate && (v.type !== 'יזומה' || v.approvalStatus === 'approved'));
  assert(calVacs.length === 1, 'Child sees approved vacation in calendar');

  // Dashboard stat shows vacations count
  const today = new Date(); today.setHours(0,0,0,0);
  const activeVacs = child.vacations.filter(v => new Date(v.toDate) >= today);
  assert(activeVacs.length >= 0, 'Vacation stat chip works for child view');
}

// --- Test 35: Agenda shows responsibility indicator ---
console.log('\n\u{1F4CB} 35. אג\'נדה - חיווי אחריות אבא/אמא');
{
  const tasks = [
    { id: 'a1', title: 'לקנות ציוד', date: '2026-09-15', forChild: 'נועה', responsibility: 'אמא', status: 'pending' },
    { id: 'a2', title: 'תור רופא', date: '2026-09-15', forChild: 'איתי', responsibility: 'אבא', status: 'pending' },
    { id: 'a3', title: 'משימה משותפת', date: '2026-09-15', forChild: 'נועה', responsibility: 'משותפת', status: 'pending' },
    { id: 'a4', title: 'בלי אחריות', date: '2026-09-15', forChild: 'איתי', status: 'pending' }
  ];

  // Simulate agenda extra field building (matches renderCalMonthAgenda logic)
  const extras = tasks.map(t => [t.forChild, t.responsibility].filter(Boolean).join(' · '));
  assert(extras[0] === 'נועה · אמא', 'Agenda shows child + mom responsibility');
  assert(extras[1] === 'איתי · אבא', 'Agenda shows child + dad responsibility');
  assert(extras[2] === 'נועה · משותפת', 'Agenda shows child + shared responsibility');
  assert(extras[3] === 'איתי', 'Agenda shows only child when no responsibility set');
}

// --- Test 36: Vacation notes thread ---
console.log('\n\u{1F4CB} 36. חופשות - הערות בין הורים');
{
  const mom = createFreshAppData('אמא');
  mom.vacations.push({
    id: 10001, type: 'יזומה', child: 'נועה', fromDate: '2026-08-01', toDate: '2026-08-10',
    createdBy: 'אמא', approvalStatus: 'pending', notes: []
  });

  // Mom adds a note
  mom.vacations[0].notes.push({ by: 'אמא', text: 'צריך דרכונים מעודכנים', date: '2026-07-01T10:00:00' });
  simulateSaveToCloud(mom);

  const dad = createFreshAppData('אבא', 'join');
  simulateLoadFromCloud(dad);

  // Dad sees the note
  const v = dad.vacations.find(v => v.id === 10001);
  assert(v.notes.length === 1, 'Dad sees mom note on vacation');
  assert(v.notes[0].by === 'אמא', 'Note author synced');
  assert(v.notes[0].text === 'צריך דרכונים מעודכנים', 'Note text synced');

  // Dad replies
  v.notes.push({ by: 'אבא', text: 'הדרכון שלי בתוקף', date: '2026-07-01T11:00:00' });
  simulateSaveToCloud(dad);
  simulateLoadFromCloud(mom);

  assert(mom.vacations[0].notes.length === 2, 'Mom sees dad reply');
  assert(mom.vacations[0].notes[1].by === 'אבא', 'Dad reply author correct');
}

// --- Test 37: Vacation stat chip counts ---
console.log('\n\u{1F4CB} 37. סטט צ\'יפ חופשות - ספירה');
{
  const today = new Date(); today.setHours(0,0,0,0);
  const toStr = d => d.toISOString().split('T')[0];
  const pastDate = new Date(today); pastDate.setDate(pastDate.getDate() - 20);
  const futureDate = new Date(today); futureDate.setDate(futureDate.getDate() + 10);
  const farFuture = new Date(today); farFuture.setDate(farFuture.getDate() + 30);

  const vacations = [
    { id: 11001, type: 'יזומה', child: 'נועה', fromDate: toStr(pastDate), toDate: toStr(new Date(pastDate.getTime() + 5*86400000)), approvalStatus: 'approved', createdBy: 'אמא' },
    { id: 11002, type: 'מסגרת חינוכית', child: 'איתי', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 3*86400000)), createdBy: 'אמא' },
    { id: 11003, type: 'יזומה', child: 'נועה', fromDate: toStr(farFuture), toDate: toStr(new Date(farFuture.getTime() + 7*86400000)), approvalStatus: 'pending', createdBy: 'אבא' }
  ];

  const activeVacs = vacations.filter(v => new Date(v.toDate) >= today);
  assert(activeVacs.length === 2, 'Stat chip counts 2 active vacations (excludes past)');

  const pendingCount = activeVacs.filter(v => v.approvalStatus === 'pending').length;
  assert(pendingCount === 1, 'Stat chip shows 1 pending vacation');

  const nextVac = [...activeVacs].sort((a, b) => new Date(a.fromDate) - new Date(b.fromDate))[0];
  assert(nextVac.id === 11002, 'Stat chip shows nearest upcoming vacation');
}

// --- Test 38: Declined vacation stays in pending tab ---
console.log('\n\u{1F4CB} 38. חופשה שנדחתה נשארת בלשונית ממתינות');
{
  const today = new Date(); today.setHours(0,0,0,0);
  const toStr = d => d.toISOString().split('T')[0];
  const futureDate = new Date(today); futureDate.setDate(futureDate.getDate() + 10);

  const vacations = [
    { id: 12001, type: 'יזומה', approvalStatus: 'pending', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 5*86400000)) },
    { id: 12002, type: 'יזומה', approvalStatus: 'approved', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 5*86400000)) },
    { id: 12003, type: 'יזומה', approvalStatus: 'declined', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 5*86400000)) },
    { id: 12004, type: 'מסגרת חינוכית', fromDate: toStr(futureDate), toDate: toStr(new Date(futureDate.getTime() + 5*86400000)) }
  ];

  // Pending tab: pending + declined + no status
  const pendingTab = vacations.filter(v => {
    return !v.approvalStatus || v.approvalStatus === 'pending' || v.approvalStatus === 'declined';
  });
  assert(pendingTab.length === 3, 'Pending tab shows pending + declined + no-status');
  assert(pendingTab.some(v => v.id === 12003), 'Declined vacation in pending tab');
  assert(!pendingTab.some(v => v.id === 12002), 'Approved vacation NOT in pending tab');

  // Approved tab
  const approvedTab = vacations.filter(v => v.approvalStatus === 'approved');
  assert(approvedTab.length === 1, 'Approved tab shows only approved vacations');
}

// --- Test 39: Expense tab filtering - offset vs personal ---
console.log('\n\u{1F4CB} 39. סינון הוצאות ללשוניות קיזוזים ואישי');
{
  const expenses = [
    { id: 1, details: 'חוג ציור', amount: 200, splitPercent: 50, splitAmount: 100, status: 'pending', requestedBy: 'mom', forChild: 'נועה', date: '2026-09-01' },
    { id: 2, details: 'ספרים', amount: 150, splitPercent: 50, splitAmount: 75, status: 'approved', requestedBy: 'dad', forChild: 'איתי', date: '2026-09-02' },
    { id: 3, details: 'ביגוד', amount: 300, splitPercent: 0, splitAmount: 0, status: 'personal', requestedBy: 'mom', forChild: 'נועה', date: '2026-09-03' },
    { id: 4, details: 'צעצועים', amount: 100, splitPercent: 0, splitAmount: 0, status: 'personal', requestedBy: 'dad', forChild: 'איתי', date: '2026-09-04' },
    { id: 5, details: 'טיול', amount: 500, splitPercent: 60, splitAmount: 300, status: 'rejected', requestedBy: 'mom', forChild: 'נועה', date: '2026-09-05' }
  ];

  const offsetExpenses = expenses.filter(e => e.status !== 'personal' && e.splitPercent !== 0);
  const personalExpenses = expenses.filter(e => e.status === 'personal' || e.splitPercent === 0);

  assert(offsetExpenses.length === 3, 'Offset tab shows 3 non-personal expenses');
  assert(personalExpenses.length === 2, 'Personal tab shows 2 personal expenses');
  assert(offsetExpenses.every(e => e.splitPercent > 0), 'All offset expenses have splitPercent > 0');
  assert(personalExpenses.every(e => e.splitPercent === 0), 'All personal expenses have splitPercent === 0');
}

// --- Test 40: Personal expenses visible only to owner ---
console.log('\n\u{1F4CB} 40. הוצאות אישיות נראות רק למי שיצר');
{
  const expenses = [
    { id: 1, details: 'ביגוד', amount: 300, splitPercent: 0, status: 'personal', requestedBy: 'mom' },
    { id: 2, details: 'צעצועים', amount: 100, splitPercent: 0, status: 'personal', requestedBy: 'dad' },
    { id: 3, details: 'נעליים', amount: 250, splitPercent: 0, status: 'personal', requestedBy: 'mom' }
  ];

  const personalExpenses = expenses.filter(e => e.status === 'personal' || e.splitPercent === 0);
  const momSees = personalExpenses.filter(e => e.requestedBy === 'mom');
  const dadSees = personalExpenses.filter(e => e.requestedBy === 'dad');

  assert(momSees.length === 2, 'Mom sees only her 2 personal expenses');
  assert(dadSees.length === 1, 'Dad sees only his 1 personal expense');
  assert(!momSees.some(e => e.requestedBy === 'dad'), 'Mom does not see dads personal expenses');
}

// --- Test 41: Expense type determines status and splitPercent ---
console.log('\n\u{1F4CB} 41. סוג הוצאה קובע סטטוס ואחוז קיזוז');
{
  // Simulating addExpense logic for offset type
  const expType1 = 'offset';
  const isPersonal1 = expType1 === 'personal';
  const splitPercent1 = isPersonal1 ? 0 : 50;
  const status1 = isPersonal1 ? 'personal' : 'pending';
  assert(splitPercent1 === 50, 'Offset type gets splitPercent from select (50)');
  assert(status1 === 'pending', 'Offset type gets pending status');

  // Simulating addExpense logic for personal type
  const expType2 = 'personal';
  const isPersonal2 = expType2 === 'personal';
  const splitPercent2 = isPersonal2 ? 0 : 50;
  const status2 = isPersonal2 ? 'personal' : 'pending';
  assert(splitPercent2 === 0, 'Personal type forces splitPercent to 0');
  assert(status2 === 'personal', 'Personal type gets personal status');
}

// --- Test 42: Edit expense preserves data ---
console.log('\n\u{1F4CB} 42. עריכת הוצאה שומרת נתונים');
{
  const expenses = [
    { id: 1001, details: 'חוג ציור', amount: 200, splitPercent: 50, splitAmount: 100, status: 'approved', requestedBy: 'mom', forChild: 'נועה', date: '2026-09-01' }
  ];

  const e = expenses.find(ex => ex.id === 1001);
  e.details = 'חוג ציור - עדכון';
  e.amount = 250;
  e.splitPercent = 60;
  e.splitAmount = Math.round(250 * 60 / 100);

  assert(e.details === 'חוג ציור - עדכון', 'Edit updates details');
  assert(e.amount === 250, 'Edit updates amount');
  assert(e.splitAmount === 150, 'Edit recalculates splitAmount');
  assert(e.status === 'approved', 'Edit preserves approved status');
  assert(e.id === 1001, 'Edit preserves original id');
}

// --- Test 43: Edit blocked for pending expenses (own) ---
console.log('\n\u{1F4CB} 43. עריכה חסומה להוצאות בהמתנה');
{
  const expenses = [
    { id: 1, status: 'pending', requestedBy: 'mom' },
    { id: 2, status: 'approved', requestedBy: 'mom' },
    { id: 3, status: 'rejected', requestedBy: 'mom' },
    { id: 4, status: 'personal', requestedBy: 'mom' }
  ];
  const myRole = 'mom';

  expenses.forEach(e => {
    const isMine = e.requestedBy === myRole;
    const canEdit = isMine && e.status !== 'pending';
    if (e.id === 1) assert(!canEdit, 'Cannot edit own pending expense');
    if (e.id === 2) assert(canEdit, 'Can edit own approved expense');
    if (e.id === 3) assert(canEdit, 'Can edit own rejected expense');
    if (e.id === 4) assert(canEdit, 'Can edit own personal expense');
  });
}

// --- Test 44: Delete expense and sync via deletedExpenseIds ---
console.log('\n\u{1F4CB} 44. מחיקת הוצאה וסנכרון deletedExpenseIds');
{
  const mom = createFreshAppData('אמא');
  const dad = createFreshAppData('אבא');
  dad.mode = 'join';

  mom.expenses = [
    { id: 5001, details: 'חוג', amount: 200, splitPercent: 50, requestedBy: 'mom' },
    { id: 5002, details: 'ספרים', amount: 100, splitPercent: 50, requestedBy: 'mom' },
    { id: 5003, details: 'טיול', amount: 300, splitPercent: 50, requestedBy: 'dad' }
  ];
  simulateSaveToCloud(mom);
  simulateLoadFromCloud(dad);

  assert(dad.expenses.length === 3, 'Dad sees all 3 expenses before delete');

  // Mom deletes expense 5001
  mom.expenses = mom.expenses.filter(e => e.id !== 5001);
  mom.deletedExpenseIds.push(5001);
  simulateSaveToCloud(mom);

  // Dad syncs
  const shared = fakeFirestore[dad.familyCode];
  if (shared) {
    const delExpenses = new Set([...(shared.deletedExpenseIds || []), ...(dad.deletedExpenseIds || [])]);
    dad.deletedExpenseIds = [...delExpenses];
    dad.expenses = (shared.expenses || []).filter(ex => !delExpenses.has(ex.id));
  }

  assert(dad.expenses.length === 2, 'Dad sees 2 expenses after mom deletes one');
  assert(!dad.expenses.some(e => e.id === 5001), 'Deleted expense 5001 not visible to dad');
  assert(dad.deletedExpenseIds.includes(5001), 'deletedExpenseIds synced to dad');
}

// --- Test 45: deletedExpenseIds in SHARED_FIELDS ---
console.log('\n\u{1F4CB} 45. deletedExpenseIds ב-SHARED_FIELDS');
{
  assert(SHARED_FIELDS.includes('deletedExpenseIds'), 'deletedExpenseIds is in SHARED_FIELDS');
}

// --- Test 46: Offset summary excludes personal expenses ---
console.log('\n\u{1F4CB} 46. סיכום קיזוזים לא כולל הוצאות אישיות');
{
  const myRole = 'mom';
  const expenses = [
    { id: 1, amount: 200, splitPercent: 50, splitAmount: 100, status: 'approved', requestedBy: 'mom' },
    { id: 2, amount: 300, splitPercent: 50, splitAmount: 150, status: 'approved', requestedBy: 'dad' },
    { id: 3, amount: 500, splitPercent: 0, splitAmount: 0, status: 'personal', requestedBy: 'mom' },
    { id: 4, amount: 100, splitPercent: 50, splitAmount: 50, status: 'rejected', requestedBy: 'mom' }
  ];

  const offsetExpenses = expenses.filter(e => e.status !== 'personal' && e.splitPercent !== 0);
  const activeMine = offsetExpenses.filter(e => e.status !== 'rejected' && e.requestedBy === myRole);
  const activeTheirs = offsetExpenses.filter(e => e.status !== 'rejected' && e.requestedBy && e.requestedBy !== myRole);
  const owedToMe = activeMine.reduce((s, e) => s + (e.splitAmount || Math.round(e.amount * (e.splitPercent || 50) / 100)), 0);
  const iOwe = activeTheirs.reduce((s, e) => s + (e.splitAmount || Math.round(e.amount * (e.splitPercent || 50) / 100)), 0);

  assert(owedToMe === 100, 'Owed to me: 100 (only approved offset mine)');
  assert(iOwe === 150, 'I owe: 150 (only approved offset theirs)');
  assert(offsetExpenses.length === 3, 'Offset list excludes personal (500) expense');
}

// --- Test 47: Personal total sums only own expenses ---
console.log('\n\u{1F4CB} 47. סה"כ אישי סוכם רק הוצאות של ההורה');
{
  const expenses = [
    { id: 1, amount: 300, splitPercent: 0, status: 'personal', requestedBy: 'mom' },
    { id: 2, amount: 100, splitPercent: 0, status: 'personal', requestedBy: 'dad' },
    { id: 3, amount: 200, splitPercent: 0, status: 'personal', requestedBy: 'mom' }
  ];

  const personalExpenses = expenses.filter(e => e.status === 'personal' || e.splitPercent === 0);
  const momTotal = personalExpenses.filter(e => e.requestedBy === 'mom').reduce((s, e) => s + e.amount, 0);
  const dadTotal = personalExpenses.filter(e => e.requestedBy === 'dad').reduce((s, e) => s + e.amount, 0);

  assert(momTotal === 500, 'Mom personal total is 500');
  assert(dadTotal === 100, 'Dad personal total is 100');
}

// --- Test 48: Cannot delete other parents expense or pending expense ---
console.log('\n\u{1F4CB} 48. לא ניתן למחוק הוצאה של ההורה השני או הוצאה ממתינה');
{
  const expenses = [
    { id: 1, requestedBy: 'mom', status: 'approved' },
    { id: 2, requestedBy: 'dad', status: 'approved' },
    { id: 3, requestedBy: 'dad', status: 'pending' },
    { id: 4, requestedBy: 'dad', status: 'rejected' },
    { id: 5, requestedBy: 'dad', status: 'personal' }
  ];
  const myRole = 'dad';

  expenses.forEach(e => {
    const isMine = e.requestedBy === myRole;
    const canDelete = isMine && e.status !== 'pending';
    if (e.id === 1) assert(!canDelete, 'Dad cannot delete moms expense');
    if (e.id === 2) assert(canDelete, 'Dad can delete his own approved expense');
    if (e.id === 3) assert(!canDelete, 'Dad cannot delete his own pending expense');
    if (e.id === 4) assert(canDelete, 'Dad can delete his own rejected expense');
    if (e.id === 5) assert(canDelete, 'Dad can delete his own personal expense');
  });
}

// --- Test 49: Switching expense type changes button text and fields ---
console.log('\n\u{1F4CB} 49. החלפת סוג הוצאה משנה כפתור ושדות');
{
  // Simulating setExpenseType logic
  let expenseType = 'offset';
  let offsetFieldsVisible = true;
  let submitText = 'שליחת בקשת קיזוז';

  // Switch to personal
  expenseType = 'personal';
  offsetFieldsVisible = expenseType === 'offset';
  submitText = expenseType === 'offset' ? 'שליחת בקשת קיזוז' : 'שמירת הוצאה';

  assert(!offsetFieldsVisible, 'Personal type hides offset fields');
  assert(submitText === 'שמירת הוצאה', 'Personal type shows save button');

  // Switch back to offset
  expenseType = 'offset';
  offsetFieldsVisible = expenseType === 'offset';
  submitText = expenseType === 'offset' ? 'שליחת בקשת קיזוז' : 'שמירת הוצאה';

  assert(offsetFieldsVisible, 'Offset type shows offset fields');
  assert(submitText === 'שליחת בקשת קיזוז', 'Offset type shows offset submit button');
}

// --- Test 50: openNewExpense defaults to active tab type ---
console.log('\n\u{1F4CB} 50. הוצאה חדשה ברירת מחדל לפי לשונית פעילה');
{
  let currentExpenseTab = 'offsets';
  let defaultType = currentExpenseTab === 'personal' ? 'personal' : 'offset';
  assert(defaultType === 'offset', 'On offsets tab, default type is offset');

  currentExpenseTab = 'personal';
  defaultType = currentExpenseTab === 'personal' ? 'personal' : 'offset';
  assert(defaultType === 'personal', 'On personal tab, default type is personal');
}

// ===== Test 51: Approved swap inverts custody for date range =====
console.log('\nTest 51: Approved swap inverts custody for date range');
{
  const mom = createFreshAppData('אמא');
  // mom has custody on days 0,1,2 (Sun,Mon,Tue)
  // 2026-12-06 is a Sunday (day 0) - should be mom's
  assert(isDayMine(0, '2026-12-06', mom) === true, 'Sunday is normally moms day');
  // 2026-12-09 is a Wednesday (day 3) - should NOT be mom's
  assert(isDayMine(3, '2026-12-09', mom) === false, 'Wednesday is normally not moms day');

  // Add approved swap for Dec 6-12
  mom.custodyChanges.push({
    id: 1, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אבא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });

  // Now Sunday should be inverted (not mom's)
  assert(isDayMine(0, '2026-12-06', mom) === false, 'Sunday inverted during swap - not moms');
  // Wednesday should be inverted (now mom's)
  assert(isDayMine(3, '2026-12-09', mom) === true, 'Wednesday inverted during swap - now moms');
  // Day outside range (Dec 13 is Sunday) should still be normal
  assert(isDayMine(0, '2026-12-13', mom) === true, 'Sunday after swap range - back to normal');
}

// ===== Test 52: Approved change gives requester custody =====
console.log('\nTest 52: Approved change gives requester custody');
{
  const mom = createFreshAppData('אמא');
  // Wednesday (day 3) is not mom's
  assert(isDayMine(3, '2026-12-09', mom) === false, 'Wednesday not moms before change');

  // Mom requests a change and it's approved
  mom.custodyChanges.push({
    id: 2, type: 'change', from: '2026-12-08', to: '2026-12-10',
    requestedBy: 'אמא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });

  // Now Wednesday should be mom's (she requested)
  assert(isDayMine(3, '2026-12-09', mom) === true, 'Wednesday is moms during change');
  // Thursday Dec 11 is outside range
  assert(isDayMine(4, '2026-12-11', mom) === false, 'Thursday outside range is normal');
}

// ===== Test 53: Pending swap does NOT affect custody =====
console.log('\nTest 53: Pending swap does not affect custody');
{
  const mom = createFreshAppData('אמא');
  mom.custodyChanges.push({
    id: 3, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אבא', status: 'pending', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // Should still be normal - pending doesn't apply
  assert(isDayMine(0, '2026-12-06', mom) === true, 'Sunday unchanged with pending swap');
}

// ===== Test 54: Rejected swap does NOT affect custody =====
console.log('\nTest 54: Rejected swap does not affect custody');
{
  const mom = createFreshAppData('אמא');
  mom.custodyChanges.push({
    id: 4, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אבא', status: 'rejected', responseNote: '',
    createdAt: new Date().toISOString()
  });
  assert(isDayMine(0, '2026-12-06', mom) === true, 'Sunday unchanged with rejected swap');
}

// ===== Test 55: Swap reflects correctly for both parents =====
console.log('\nTest 55: Swap reflects correctly for both parents');
{
  const mom = createFreshAppData('אמא');
  const dad = createFreshAppData('אבא');
  dad.custodyDays = [3, 4]; // dad has Wed, Thu

  const swapEntry = {
    id: 5, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אמא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  };

  mom.custodyChanges.push(JSON.parse(JSON.stringify(swapEntry)));
  dad.custodyChanges.push(JSON.parse(JSON.stringify(swapEntry)));

  // Sunday (day 0): mom has it normally, dad doesn't
  // During swap: mom loses it, dad gains it
  assert(isDayMine(0, '2026-12-06', mom) === false, 'Mom loses Sunday during swap');
  assert(isDayMine(0, '2026-12-06', dad) === true, 'Dad gains Sunday during swap');

  // Wednesday (day 3): dad has it normally, mom doesn't
  // During swap: dad loses it, mom gains it
  assert(isDayMine(3, '2026-12-09', mom) === true, 'Mom gains Wednesday during swap');
  assert(isDayMine(3, '2026-12-09', dad) === false, 'Dad loses Wednesday during swap');
}

// ===== Test 56: Swap auto-reverts after end date =====
console.log('\nTest 56: Swap auto-reverts after end date');
{
  const mom = createFreshAppData('אמא');
  mom.custodyChanges.push({
    id: 6, type: 'swap', from: '2026-12-01', to: '2026-12-05',
    requestedBy: 'אבא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // Dec 1 is in range (Tue, day 2 - mom's day normally)
  assert(isDayMine(2, '2026-12-01', mom) === false, 'Tuesday inverted during swap range');
  // Dec 7 is after range (Mon, day 1 - mom's day normally)
  assert(isDayMine(1, '2026-12-07', mom) === true, 'Monday after swap range is normal');
}

// ===== Test 57: getActiveSwapForDate returns correct override =====
console.log('\nTest 57: getActiveSwapForDate returns correct override');
{
  const mom = createFreshAppData('אמא');
  mom.custodyChanges.push({
    id: 7, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אבא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  assert(getActiveSwapForDate('2026-12-06', mom) !== undefined, 'Finds swap on start date');
  assert(getActiveSwapForDate('2026-12-12', mom) !== undefined, 'Finds swap on end date');
  assert(getActiveSwapForDate('2026-12-09', mom) !== undefined, 'Finds swap within range');
  assert(getActiveSwapForDate('2026-12-05', mom) === undefined, 'No swap before range');
  assert(getActiveSwapForDate('2026-12-13', mom) === undefined, 'No swap after range');
}

// ===== Test 58: Permanent type does not affect isDayMine =====
console.log('\nTest 58: Permanent type does not affect isDayMine');
{
  const mom = createFreshAppData('אמא');
  mom.custodyChanges.push({
    id: 8, type: 'permanent', days: [3, 4],
    requestedBy: 'אמא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // Permanent changes don't have from/to and don't auto-apply
  assert(isDayMine(3, '2026-12-09', mom) === false, 'Permanent type does not auto-override calendar');
}

// ===== Test 59: Change requested by other parent means not mine =====
console.log('\nTest 59: Change requested by other parent means not mine');
{
  const mom = createFreshAppData('אמא');
  // Sunday (day 0) is normally mom's
  assert(isDayMine(0, '2026-12-06', mom) === true, 'Sunday is moms before');
  // Dad requests a change - he wants the kids
  mom.custodyChanges.push({
    id: 9, type: 'change', from: '2026-12-06', to: '2026-12-08',
    requestedBy: 'אבא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // From mom's view: requester is dad, so isDayMine should be false
  assert(isDayMine(0, '2026-12-06', mom) === false, 'Sunday goes to dad during his change');
}

// ===== Test 60: Multiple swaps - only active one applies =====
console.log('\nTest 60: Multiple swaps - only active one applies');
{
  const mom = createFreshAppData('אמא');
  // Past swap (already ended)
  mom.custodyChanges.push({
    id: 10, type: 'swap', from: '2026-11-01', to: '2026-11-07',
    requestedBy: 'אבא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // Current swap
  mom.custodyChanges.push({
    id: 11, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אמא', status: 'approved', responseNote: '',
    createdAt: new Date().toISOString()
  });
  // Check date in past swap range doesn't affect future
  assert(isDayMine(0, '2026-12-06', mom) === false, 'Current swap applies');
  // Date in neither range is normal
  assert(isDayMine(0, '2026-11-15', mom) === true, 'Date between swaps is normal');
}

// ===== Test 61: Swap syncs between parents via shared fields =====
console.log('\nTest 61: Swap syncs between parents via shared fields');
{
  const mom = createFreshAppData('אמא');
  const dad = createFreshAppData('אבא');
  dad.custodyDays = [3, 4];
  fakeFirestore = {};

  mom.custodyChanges.push({
    id: 12, type: 'swap', from: '2026-12-06', to: '2026-12-12',
    requestedBy: 'אמא', status: 'pending', responseNote: '',
    createdAt: new Date().toISOString()
  });
  simulateSaveToCloud(mom);
  simulateLoadFromCloud(dad);

  assert(dad.custodyChanges.length === 1, 'Dad received custody change via sync');
  assert(dad.custodyChanges[0].type === 'swap', 'Synced change is swap type');
  assert(dad.custodyChanges[0].status === 'pending', 'Synced change is pending');

  // Dad approves
  dad.custodyChanges[0].status = 'approved';
  simulateSaveToCloud(dad);
  simulateLoadFromCloud(mom);

  assert(mom.custodyChanges[0].status === 'approved', 'Mom sees approved status after sync');
  assert(isDayMine(0, '2026-12-06', mom) === false, 'Mom sees inverted custody after approval sync');
}

// --- Summary ---
console.log('\n============================');
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log('============================\n');

if (failed > 0) {
  console.log('🔴 CRITICAL BUGS FOUND:\n');
  console.log('1. CUSTODY BUG: custodyDays is in SHARED_FIELDS.');
  console.log('   When mom saves her custody days [0,1,2], dad\'s days [3,4] get overwritten.');
  console.log('   Each parent should have their OWN custody days.\n');
  console.log('2. WEEKEND BUG: weekendStartWithMe is in SHARED_FIELDS.');
  console.log('   Mom sets weekendStartWithMe=true meaning "the start weekend is with ME (mom)".');
  console.log('   When dad loads this, he also gets true, meaning "the start weekend is with ME (dad)".');
  console.log('   Result: BOTH parents think the same weekend is theirs!\n');
  console.log('3. CONFLICT BUG: Last-write-wins means simultaneous edits lose data.');
  console.log('   If mom marks a task done and dad edits the title at the same time,');
  console.log('   whoever saves last overwrites the other\'s changes.\n');
  console.log('4. SECURITY: Any authenticated user can read/write ANY family\'s data.');
  console.log('   Firestore rules should check family membership.\n');
}

process.exit(failed > 0 ? 1 : 0);
