import * as THREE from './libs/three.module.js';

/* ---------- أدوات صغيرة ---------- */
const $ = (id) => document.getElementById(id);
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const num = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d]);

const params = new URLSearchParams(location.search);
const TEST = params.has('test'); // للاختبار الآلي فقط

/* ---------- المجسمات (القيم المعتمدة في المشروع) ---------- */
const SOLIDS = {
  sphere:   { fem: true, name: 'الكرة',     word: 'كرة',     color: 0xff8a3d, flat: [],             hint: 'الكرة مستديرة من كل الجهات، مثل البرتقالة.' },
  cube:     { name: 'المكعب',    word: 'مكعب',    color: 0x3d8bff, flat: [0, 1, 2, 3, 4, 5], hint: 'المكعب مثل علبة الهدية.' },
  cone:     { name: 'المخروط',   word: 'مخروط',   color: 0xe94b7d, flat: [2],            hint: 'المخروط مثل قبعة الحفلة، وله رأس مدبب.' },
  cylinder: { fem: true, name: 'الأسطوانة', word: 'أسطوانة', color: 0x2fbf71, flat: [1, 2],         hint: 'الأسطوانة مثل العلبة المعدنية.' },
};

function makeGeometry(key) {
  switch (key) {
    case 'sphere': return new THREE.SphereGeometry(0.85, 48, 32);
    case 'cube': return new THREE.BoxGeometry(1.3, 1.3, 1.3);
    case 'cone': return new THREE.ConeGeometry(0.85, 1.6, 48);
    case 'cylinder': return new THREE.CylinderGeometry(0.75, 0.75, 1.5, 48);
  }
}

/* ---------- المشهد ---------- */
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: TEST });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 5);
scene.add(sun);
const world = new THREE.Group(); // كل المجسمات داخله: أمام الكاميرا عادةً، وفوق العلامة في وضع العلامة
scene.add(world);
let activeCamera = camera;
const ar = { on: false, source: null, context: null, root: null, smooth: null, camera: null, controls: null };

let fitW = 1.9, fitH = 2.2; // نصف العرض والارتفاع المطلوب إظهارهما عند z = 0
function resize() {
  if (ar.on) return arResize();
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(0, 0, Math.max(fitH / t, fitW / (t * camera.aspect)));
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// الموضع على الشاشة (x, y) أو فوق العلامة (x, z) في وضع العلامة
function place(m, x, y) {
  m.userData.homeX = x;
  m.userData.homeY = ar.on ? 0 : y;
  m.userData.homeZ = ar.on ? -y : 0;
  m.position.set(m.userData.homeX, m.userData.homeY, m.userData.homeZ);
}
function makeSolid(key) {
  const s = SOLIDS[key];
  const geo = makeGeometry(key);
  const mk = () => new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.45, metalness: 0.05 });
  // مصفوفة المواد تحتاج مجموعات في الهندسة، والكرة بلا مجموعات فنعطيها مادة واحدة
  // المخروط: القاعدة في المجموعة رقم 2 لأن القمة بلا غطاء، فنجهّز مواد بعدد أكبر رقم مجموعة
  const nMat = geo.groups.reduce((a, g) => Math.max(a, g.materialIndex + 1), 0);
  const mats = nMat ? Array.from({ length: nMat }, mk) : mk();
  const mesh = new THREE.Mesh(geo, mats);
  mesh.userData = { key, baseColor: s.color, caught: new Set() };
  return mesh;
}
function setMat(mat, hex, emissive, intensity) {
  mat.color.setHex(hex);
  mat.emissive.setHex(emissive);
  mat.emissiveIntensity = intensity;
}

/* ---------- الصوت (اختياري، يبدأ بعد لمسة المستخدم) ---------- */
let actx = null;
function beep(freqs, dur = 0.12) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    let t = actx.currentTime;
    for (const f of freqs) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur + 0.02);
      t += dur * 0.8;
    }
  } catch (e) { /* لا شيء */ }
}
const sfx = { good: () => beep([660, 880]), bad: () => beep([220, 180], 0.15), win: () => beep([523, 659, 784, 1046]) };

/* ---------- الكاميرا ---------- */
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const v = $('cam');
    v.srcObject = stream;
    await v.play();
    v.classList.add('on');
    $('bg').classList.add('off');
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- حالة النشاط ---------- */
const state = {
  phase: 'start',     // start | names | faces | done
  mode: 'idle',       // نوع التفاعل الحالي
  nameOrder: [], nameIdx: 0, nameWrong: 0,
  faceOrder: ['cube', 'cylinder', 'cone', 'sphere'], faceIdx: 0,
  totalWrong: 0,
  hintCount: 0,
};
let nameSolids = [];  // أربعة مجسمات في المرحلة الأولى
let faceSolid = null; // المجسم الحالي في المرحلة الثانية
let btnAction = null;

const msg = $('msg'), btn = $('btn'), card = $('card');
function say(text, kind) {
  msg.textContent = text;
  card.classList.remove('good', 'bad');
  if (kind) card.classList.add(kind);
}
function setBtn(label, fn) {
  if (!label) { btn.classList.add('hidden'); btnAction = null; return; }
  btn.textContent = label; btn.classList.remove('hidden'); btnAction = fn;
}
btn.addEventListener('click', () => { if (btnAction) btnAction(); });

function clearScene() {
  for (const m of [...world.children]) {
    if (m.isMesh) { world.remove(m); m.geometry.dispose(); }
  }
  $('labels').innerHTML = '';
  nameSolids = []; faceSolid = null;
}

function pop(text, x, y, bad) {
  const d = document.createElement('div');
  d.className = 'pop' + (bad ? ' bad' : '');
  d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px';
  $('pops').appendChild(d);
  setTimeout(() => d.remove(), 1000);
}

/* ---------- المرحلة الأولى: اصطد المجسم بحسب اسمه ---------- */
function startNames() {
  state.phase = 'names';
  clearScene();
  $('stage').textContent = 'المرحلة ' + num(1) + ': اصطد المجسمات';
  $('counter').textContent = '';
  fitW = 2.1; fitH = 3.0; resize();
  const spots = [[-1.05, 1.05], [1.05, 1.05], [-1.05, -1.2], [1.05, -1.2]];
  const keys = shuffle(['sphere', 'cube', 'cone', 'cylinder']);
  keys.forEach((k, i) => {
    const m = makeSolid(k);
    m.scale.setScalar(0.75);
    m.position.set(spots[i][0], spots[i][1], 0);
    m.rotation.set(0.4, 0.5 + i, 0);
    m.userData.phase = i * 1.3;
    place(m, spots[i][0], spots[i][1]);
    world.add(m); nameSolids.push(m);
  });
  state.nameOrder = shuffle(['sphere', 'cube', 'cone', 'cylinder']);
  state.nameIdx = 0; state.nameWrong = 0; state.mode = 'name-hunt';
  askName();
}
function askName() {
  const k = state.nameOrder[state.nameIdx];
  state.nameWrong = 0;
  $('counter').textContent = num(state.nameIdx) + ' من ' + num(4);
  say('اصطد ' + SOLIDS[k].name + ' بلمسة من إصبعك.');
  setBtn(null);
}
function onNamePick(mesh, x, y) {
  const target = state.nameOrder[state.nameIdx];
  const key = mesh.userData.key;
  if (mesh.userData.labeled) { pop('اصطدته من قبل', x, y, true); return; }
  if (key === target) {
    sfx.good();
    mesh.userData.labeled = true;
    mesh.userData.pulse = 1;
    addLabel(mesh, SOLIDS[key].name);
    pop('أحسنت!', x, y);
    state.nameIdx++;
    if (state.nameIdx >= 4) {
      $('counter').textContent = num(4) + ' من ' + num(4);
      state.mode = 'name-done';
      say('رائع! اصطدت المجسمات الأربعة كلها: كرة، ومكعب، ومخروط، وأسطوانة. هل أنت جاهز لصيد الأوجه؟', 'good');
      setBtn('هيا إلى الأوجه', startFaces);
    } else {
      askName();
      say('أحسنت! ' + (SOLIDS[key].fem ? 'هذه هي ' : 'هذا هو ') + SOLIDS[key].name + '. الآن اصطد ' + SOLIDS[state.nameOrder[state.nameIdx]].name + '.', 'good');
    }
  } else {
    sfx.bad();
    state.nameWrong++; state.totalWrong++;
    mesh.userData.shake = 1;
    pop('جرّب مرة أخرى', x, y, true);
    let t = (SOLIDS[key].fem ? 'هذه هي ' : 'هذا هو ') + SOLIDS[key].name + '، وليس ' + SOLIDS[target].name + '. جرّب مجسماً آخر.';
    if (state.nameWrong >= 2) {
      t += ' تلميح: ' + SOLIDS[target].hint;
      state.hintCount++;
      const right = nameSolids.find((m) => m.userData.key === target);
      right.userData.pulse = 1;
    }
    say(t, 'bad');
  }
}

/* ---------- المرحلة الثانية: صائد الأوجه ---------- */
function startFaces() {
  state.phase = 'faces';
  state.faceIdx = 0;
  $('stage').textContent = 'المرحلة ' + num(2) + ': صائد الأوجه';
  nextFaceSolid(true);
}
function nextFaceSolid(first) {
  clearScene();
  const key = state.faceOrder[state.faceIdx];
  fitW = 1.7; fitH = 3.0; resize();
  const m = makeSolid(key);
  m.rotation.set(0.55, 0.6, 0);
  m.userData.spin = true;
  place(m, 0, 0);
  world.add(m); faceSolid = m;
  state.mode = 'face-hunt';
  updateCounter();
  const s = SOLIDS[key];
  if (first) {
    say((s.fem ? 'هذه ' : 'هذا ') + s.word + '. الوجه سطح مستوٍ، مثل سطح الطاولة. المس كل وجه مستوٍ لتصطاده. اسحب المجسم بإصبعك لتدويره.');
  } else {
    const masc = !SOLIDS[key].fem;
    say((masc ? 'هذا ' : 'هذه ') + s.word + '. اصطد كل ' + (masc ? 'أوجهه' : 'أوجهها') + ' المستوية. اسحب لتدويره.');
  }
  setBtn('انتهيت من الصيد', finishFaces);
  card.classList.remove('good', 'bad');
}
function updateCounter() {
  $('counter').textContent = 'الأوجه: ' + num(faceSolid.userData.caught.size);
}
function onFacePick(hit, x, y) {
  const m = faceSolid;
  const key = m.userData.key;
  const idx = hit.face.materialIndex || 0;
  const flat = SOLIDS[key].flat.includes(idx);
  const mat = Array.isArray(m.material) ? m.material[idx] : m.material;
  if (flat) {
    if (m.userData.caught.has(idx)) { pop('اصطدت هذا الوجه من قبل', x, y, true); return; }
    m.userData.caught.add(idx);
    setMat(mat, 0xffd23f, 0xffb300, 0.7);
    sfx.good(); m.userData.pulse = 1;
    pop('وجه!', x, y);
    updateCounter();
    say('وجه مستوٍ! اصطدت ' + num(m.userData.caught.size) + '. تابع البحث.', 'good');
    if (m.userData.caught.size === SOLIDS[key].flat.length) setTimeout(finishFaces, 700);
  } else {
    sfx.bad(); state.totalWrong++;
    pop('سطح منحنٍ', x, y, true);
    const prev = { c: mat.color.getHex(), e: mat.emissive.getHex(), i: mat.emissiveIntensity };
    setMat(mat, 0x8fd3ff, 0x2a7fff, 0.5);
    setTimeout(() => { if (!m.userData.caught.has(idx)) setMat(mat, prev.c, prev.e, prev.i); }, 450);
    say('هذا سطح منحنٍ وليس وجهاً. الوجه يجب أن يكون سطحاً مستوياً. ابحث عن سطح مستوٍ.', 'bad');
  }
}
function finishFaces() {
  if (state.mode !== 'face-hunt') return;
  const m = faceSolid, key = m.userData.key;
  const need = SOLIDS[key].flat.length, got = m.userData.caught.size;
  if (got < need) {
    sfx.bad(); state.totalWrong++;
    say('ما زال هناك أوجه مستوية لم تصطدها. اسحب المجسم لتراه من كل الجهات.', 'bad');
    return;
  }
  sfx.win();
  state.mode = 'face-done';
  m.userData.spin = true;
  const texts = {
    cube: 'رائع! للمكعب ' + num(6) + ' أوجه مستوية.',
    cylinder: 'ممتاز! للأسطوانة وجهان مستويان، واحد من أعلى وآخر من أسفل. أما سطحها الجانبي فمنحنٍ وليس وجهاً.',
    cone: 'أحسنت! للمخروط وجه واحد مستوٍ، هو القاعدة. تذكر: الأسطوانة لها وجهان، والمخروط له وجه واحد فقط.',
    sphere: 'أحسنت! سطح الكرة كله منحنٍ، فلا وجه لها. عدد أوجه الكرة صفر.',
  };
  say(texts[key], 'good');
  const last = state.faceIdx === state.faceOrder.length - 1;
  setBtn(last ? 'أنهِ الصيد' : 'المجسم التالي', () => {
    if (last) return startDone();
    state.faceIdx++; nextFaceSolid(false);
  });
}

/* ---------- النهاية ---------- */
function startDone() {
  state.phase = 'done'; state.mode = 'done';
  const w = state.totalWrong;
  const stars = w <= 2 ? 3 : w <= 6 ? 2 : 1;
  $('stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('doneText').textContent = 'اصطدت أوجه المكعب والأسطوانة والمخروط، وعرفت أن الكرة بلا أوجه. هكذا تعدّ أوجه المجسمات!';
  $('done').classList.remove('hidden');
  $('card').classList.add('hidden');
  $('hud').classList.add('hidden');
  try { window.parent.postMessage({ type: 'webar-path1-done', stars, mistakes: w, hints: state.hintCount }, '*'); } catch (e) { /* لا شيء */ }
}
$('again').addEventListener('click', () => {
  $('done').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('card').classList.remove('hidden');
  state.totalWrong = 0; state.hintCount = 0;
  startNames();
});

/* ---------- تسميات DOM تتبع المجسمات ---------- */
function addLabel(mesh, text) {
  const d = document.createElement('div');
  d.className = 'label'; d.textContent = text;
  $('labels').appendChild(d);
  mesh.userData.labelEl = d;
}
const tmp = new THREE.Vector3();
function updateLabels() {
  for (const m of nameSolids) {
    const el = m.userData.labelEl;
    if (!el) continue;
    m.getWorldPosition(tmp);
    tmp.project(activeCamera);
    const r = canvas.getBoundingClientRect();
    el.style.left = (r.left + (tmp.x + 1) / 2 * r.width) + 'px';
    el.style.top = (r.top + (1 - tmp.y) / 2 * r.height + (ar.on ? 38 : 62)) + 'px';
    el.style.display = ar.on && !ar.smooth.object3d.visible ? 'none' : '';
  }
}

/* ---------- اللمس: نقرة للصيد، سحب للتدوير ---------- */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: 0 };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
  drag.lx = e.clientX; drag.ly = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  if (faceSolid && state.mode === 'face-hunt' && drag.moved > 8) {
    faceSolid.userData.spin = false;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(dy * 0.012, dx * 0.012, 0, 'XYZ'));
    faceSolid.quaternion.premultiply(q);
  }
});
canvas.addEventListener('pointerup', (e) => {
  const d = drag; drag = null;
  if (!d || d.moved > 10) return;
  handleTap(e.clientX, e.clientY);
});
canvas.addEventListener('pointercancel', () => { drag = null; });

function handleTap(x, y) {
  if (ar.on && !ar.smooth.object3d.visible) return; // العلامة غير ظاهرة
  const r = canvas.getBoundingClientRect();
  ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  // نبني الشعاع يدوياً لأن كاميرا AR.js كاميرا عادية وليست PerspectiveCamera
  activeCamera.updateMatrixWorld();
  ray.ray.origin.setFromMatrixPosition(activeCamera.matrixWorld);
  ray.ray.direction.set(ndc.x, ndc.y, 0.5).unproject(activeCamera).sub(ray.ray.origin).normalize();
  if (state.mode === 'name-hunt') {
    const hits = ray.intersectObjects(nameSolids, false);
    if (hits.length) onNamePick(hits[0].object, x, y);
  } else if (state.mode === 'face-hunt' && faceSolid) {
    const hits = ray.intersectObject(faceSolid, false);
    if (hits.length) onFacePick(hits[0], x, y);
  }
}

/* ---------- حلقة الرسم ---------- */
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  for (const m of nameSolids) {
    m.rotation.y += dt * 0.5;
    m.position.y = m.userData.homeY + Math.sin(t * 1.4 + m.userData.phase) * 0.08;
    m.position.z = m.userData.homeZ;
    let s = 0.75;
    if (m.userData.pulse > 0) { s += Math.sin(m.userData.pulse * Math.PI * 4) * 0.08 * m.userData.pulse; m.userData.pulse = Math.max(0, m.userData.pulse - dt * 0.7); }
    m.scale.setScalar(s);
    m.position.x = m.userData.homeX;
    if (m.userData.shake > 0) { m.position.x += Math.sin(t * 60) * 0.06 * m.userData.shake; m.userData.shake = Math.max(0, m.userData.shake - dt * 3); }
  }
  if (faceSolid) {
    if (faceSolid.userData.spin) faceSolid.rotation.y += dt * 0.4;
    let s = 1;
    if (faceSolid.userData.pulse > 0) { s += Math.sin(faceSolid.userData.pulse * Math.PI * 3) * 0.06 * faceSolid.userData.pulse; faceSolid.userData.pulse = Math.max(0, faceSolid.userData.pulse - dt * 1.2); }
    faceSolid.scale.setScalar(s);
    faceSolid.position.y = Math.sin(t * 1.2) * 0.05;
  }
  updateLabels();
  if (ar.on) {
    if (ar.source && ar.source.ready) ar.context.update(ar.source.domElement);
    ar.smooth.update(ar.root);
    lostEl.classList.toggle('hidden', ar.smooth.object3d.visible);
  }
  renderer.render(scene, activeCamera);
  requestAnimationFrame(frame);
}

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- الانطلاق ---------- */
function begin() {
  $('start').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('card').classList.remove('hidden');
  resize();
  startNames();
}
$('startCam').addEventListener('click', async () => {
  const ok = await startCamera();
  begin();
  if (!ok) say('تعذّر تشغيل الكاميرا، فسنلعب على خلفية زرقاء. ' + msg.textContent);
});
$('startNoCam').addEventListener('click', begin);
$('startMarker').addEventListener('click', async () => {
  const ok = await startMarker();
  begin();
  if (!ok) say('تعذّر تشغيل وضع العلامة، فسنلعب بدونها. ' + msg.textContent);
});

/* ---------- وضع العلامة (AR.js): المجسمات تقف فوق ورقة العلامة ---------- */
const lostEl = $('lost');
function arResize() {
  if (!ar.source || !ar.source.ready) return;
  ar.source.onResizeElement();
  canvas.classList.add('ar');
  ar.source.copyElementSizeTo(canvas);
  if (ar.context.arController) ar.source.copyElementSizeTo(ar.context.arController.canvas);
  // نجعل دقة اللوحة بنسبة الفيديو نفسها حتى لا تتشوه المجسمات
  const w = parseInt(canvas.style.width) || innerWidth, h = parseInt(canvas.style.height) || innerHeight;
  renderer.setSize(w, h, false);
}
async function startMarker() {
  try {
    const AR = await import('./libs/ar-threex.mjs');
    const source = new AR.ArToolkitSource({ sourceType: 'webcam' });
    await new Promise((res, rej) => { source.init(res, rej); setTimeout(() => rej(new Error('timeout')), 15000); });
    const context = new AR.ArToolkitContext({ cameraParametersUrl: 'data/camera_para.dat', detectionMode: 'mono' });
    const arCam = new THREE.Camera();
    await new Promise((res) => context.init(() => { arCam.projectionMatrix.copy(context.getProjectionMatrix());
      arCam.projectionMatrixInverse.copy(arCam.projectionMatrix).invert(); res(); }));
    const root = new THREE.Group();
    scene.add(root);
    new AR.ArMarkerControls(context, root, { type: 'pattern', patternUrl: 'data/patt.hiro' });
    const smooth = new THREE.Group();
    scene.add(smooth);
    const smoothCtl = new AR.ArSmoothedControls(smooth, { lerpPosition: 0.4, lerpQuaternion: 0.3, lerpScale: 1 });
    smoothCtl.update = smoothCtl.update.bind(smoothCtl);
    Object.assign(ar, { on: true, source, context, root, camera: arCam, smooth: { object3d: smooth, update: (r) => smoothCtl.update(r) } });
    activeCamera = arCam;
    $('bg').classList.add('off');
    smooth.add(world);
    world.scale.setScalar(0.27);
    world.position.set(0, 0.24, 0);
    window.addEventListener('resize', () => setTimeout(arResize, 300));
    setTimeout(arResize, 500); setTimeout(arResize, 2000);
    return true;
  } catch (e) {
    console.warn('marker mode failed', e);
    ar.on = false; activeCamera = camera;
    return startCamera();
  }
}

resize();
requestAnimationFrame(frame);

// واجهة للاختبار الآلي فقط (?test)
if (TEST) {
  window.__THREE = THREE;
  window.__t = { state, get nameSolids() { return nameSolids; }, get faceSolid() { return faceSolid; }, get camera() { return activeCamera; }, SOLIDS, begin, ar, startMarker,
    project(obj) { const v = obj.getWorldPosition(new THREE.Vector3()).project(activeCamera); const r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; } };
}
