import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

type PlaneDef = {
  name: string;
  url: string;
  scale: number;
  yawOffset: number;
  cameraDistance: number;
  cameraHeight: number;
};

const PLANE_DEFS: PlaneDef[] = [
  { name: 'F-22 Raptor', url: '/models/f22.glb', scale: 1.0, yawOffset: 0, cameraDistance: 38, cameraHeight: 10 },
  { name: 'F-35-style Stealth Jet', url: '/models/f35.glb', scale: 9.5, yawOffset: Math.PI / 2, cameraDistance: 34, cameraHeight: 9 },
];

const canvas = document.getElementById('c') as HTMLCanvasElement;
const hudSpeed = document.getElementById('hud-speed')!;
const hudAlt = document.getElementById('hud-alt')!;
const hudThrottle = document.getElementById('hud-throttle-fill') as HTMLElement;
const hudAircraft = document.getElementById('hud-aircraft')!;
const hudTargets = document.getElementById('hud-targets')!;
const hudScore = document.getElementById('hud-score')!;
const hitmarker = document.getElementById('hitmarker')!;
const messageEl = document.getElementById('message')!;
const helpEl = document.getElementById('help')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbfd6ea, 0.00018);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 30000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0xd7ecff, 0x6f8fa8, 0.55);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xfff6e6, 1.1);
scene.add(sunLight);

const sky = new Sky();
sky.scale.setScalar(30000);
scene.add(sky);
const skyUniforms = sky.material.uniforms;
skyUniforms['turbidity'].value = 4;
skyUniforms['rayleigh'].value = 2.2;
skyUniforms['mieCoefficient'].value = 0.0015;
skyUniforms['mieDirectionalG'].value = 0.7;
const sun = new THREE.Vector3();
const phi = THREE.MathUtils.degToRad(88 - 20);
const theta = THREE.MathUtils.degToRad(135);
sun.setFromSphericalCoords(1, phi, theta);
skyUniforms['sunPosition'].value.copy(sun);
sunLight.position.copy(sun).multiplyScalar(2000);

const water = new Water(new THREE.PlaneGeometry(80000, 80000), {
  textureWidth: 256,
  textureHeight: 256,
  waterNormals: new THREE.TextureLoader().load('/waternormals.jpg', (tex) => { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }),
  sunDirection: sun.clone().normalize(),
  sunColor: 0xddeeff,
  waterColor: 0x1b5678,
  distortionScale: 1.2,
  fog: true,
});
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
scene.add(water);

const keys: Record<string, boolean> = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyH') helpEl.style.display = helpEl.style.display === 'none' ? 'block' : 'none';
  if (e.code === 'KeyV') toggleCamera();
  if (e.code === 'Digit1') switchPlane(0);
  if (e.code === 'Digit2') switchPlane(1);
  if (e.code === 'KeyR') resetPlayer();
  if (e.code === 'KeyF') flipCurrentPlane();
  if (e.code === 'KeyG') toggleGear();
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

let pointerLocked = false;
let mouseDX = 0, mouseDY = 0;
canvas.addEventListener('click', () => { if (!pointerLocked) canvas.requestPointerLock(); if (!player.dead) fireGun(); });
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!player.dead) showMessage(pointerLocked ? '' : 'CLICK TO FLY<br><small>Mouse aims turret • Click/Space fires</small>', pointerLocked ? 0 : 999999);
});
document.addEventListener('mousemove', (e) => { if (!pointerLocked) return; mouseDX += e.movementX; mouseDY += e.movementY; });
function consumeMouseDelta() { const d = { x: mouseDX, y: mouseDY }; mouseDX = 0; mouseDY = 0; return d; }
function clamp(v:number,a:number,b:number){return Math.max(a,Math.min(b,v));}
function lerp(a:number,b:number,t:number){return a+(b-a)*t;}
function damp(a:number,b:number,lambda:number,dt:number){return lerp(a,b,1-Math.exp(-lambda*dt));}
let messageTimer: number | null = null;
function showMessage(html:string, ms=1800){ if(messageTimer){window.clearTimeout(messageTimer);messageTimer=null;} if(!html){messageEl.classList.remove('show');messageEl.innerHTML='';return;} messageEl.innerHTML=html; messageEl.classList.add('show'); if(ms>0&&ms<999999){messageTimer=window.setTimeout(()=>{messageEl.classList.remove('show');},ms);} }

type PlayerState = {
  group: THREE.Group; model: THREE.Object3D | null; def: PlaneDef;
  velocity: THREE.Vector3; speed: number; throttle: number;
  turretYaw: number; turretPitch: number; cameraMode: 'chase'|'cockpit';
  dead: boolean; gearDown: boolean;
};
const player: PlayerState = {
  group: new THREE.Group(), model: null, def: PLANE_DEFS[0],
  velocity: new THREE.Vector3(0,0,-200), speed: 200, throttle: 0.6,
  turretYaw: 0, turretPitch: 0, cameraMode: 'chase', dead: false, gearDown: true,
};
player.group.position.set(0, 450, 800);
scene.add(player.group);

const loader = new GLTFLoader();
const rawModelCache = new Map<string, THREE.Object3D>();
function prepareModel(root: THREE.Object3D, def: PlaneDef) {
  const wrap = new THREE.Group();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false; mesh.receiveShadow = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) { const mat = m as any; if ('metalness' in mat) { mat.metalness = Math.min(0.8, mat.metalness ?? 0.4); mat.roughness = Math.max(0.25, mat.roughness ?? 0.5); mat.needsUpdate = true; } }
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(); const center = new THREE.Vector3();
  box.getSize(size); box.getCenter(center);
  root.position.sub(center);
  wrap.add(root);
  const autoYaw = size.x > size.z ? Math.PI / 2 : 0;
  wrap.rotation.y = autoYaw + def.yawOffset;
  wrap.scale.setScalar(def.scale);
  const box2 = new THREE.Box3().setFromObject(wrap);
  const c2 = new THREE.Vector3(); box2.getCenter(c2); wrap.position.sub(c2);
  return wrap;
}
async function loadPlaneDef(def: PlaneDef): Promise<THREE.Object3D> {
  let raw = rawModelCache.get(def.url);
  if (!raw) { const gltf = await loader.loadAsync(def.url); raw = gltf.scene; rawModelCache.set(def.url, raw); }
  return prepareModel(raw.clone(true), def);
}
function clearPlayerModel(){ if(player.model){ player.group.remove(player.model); player.model=null; } }

const turretPivot = new THREE.Group();
turretPivot.position.set(0, 1.2, -4.5);
player.group.add(turretPivot);
const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.7,0.5,10), new THREE.MeshStandardMaterial({color:0x55606a, metalness:0.8, roughness:0.35}));
turretBase.visible = false;
turretPivot.add(turretBase);
const turretGun = new THREE.Mesh(new THREE.BoxGeometry(0.22,0.22,2.8), new THREE.MeshStandardMaterial({color:0x2f3a42, metalness:0.9, roughness:0.25}));
turretGun.position.set(0,0.25,-1.2); turretGun.visible = false; turretPivot.add(turretGun);
const muzzlePoint = new THREE.Object3D(); muzzlePoint.position.set(0,0.25,-2.7); turretPivot.add(muzzlePoint);
const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.35,8,8), new THREE.MeshBasicMaterial({color:0xfff2b0, transparent:true, opacity:0}));
muzzleFlash.position.copy(muzzlePoint.position); turretPivot.add(muzzleFlash);

type Exhaust = { group: THREE.Group; particles: { mesh: THREE.Mesh; life: number; maxLife: number; vel: THREE.Vector3 }[]; spawnAcc: number; baseScale: number };
function makeExhaust(): Exhaust {
  const group = new THREE.Group();
  const particles: Exhaust['particles'] = [];
  const geo = new THREE.CircleGeometry(0.5, 10);
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    group.add(mesh);
    particles.push({ mesh, life: 0, maxLife: 1, vel: new THREE.Vector3() });
  }
  return { group, particles, spawnAcc: 0, baseScale: 1 };
}
function updateExhaust(ex: Exhaust, dt: number, power: number, worldPos: THREE.Vector3, quat: THREE.Quaternion) {
  // power 0..1
  ex.group.position.set(0,0,0); // particles are in world space
  const back = new THREE.Vector3(0,0,1).applyQuaternion(quat).normalize();
  const up = new THREE.Vector3(0,1,0).applyQuaternion(quat);
  const right = new THREE.Vector3(1,0,0).applyQuaternion(quat);
  const spawnRate = 10 + power * 35;
  ex.spawnAcc += dt * spawnRate;
  while (ex.spawnAcc > 1) {
    ex.spawnAcc -= 1;
    const p = ex.particles.find(pp => pp.life <= 0);
    if (p) {
      p.life = 0.35 + Math.random()*0.25;
      p.maxLife = p.life;
      p.mesh.visible = true;
      p.mesh.position.copy(worldPos)
        .add(back.clone().multiplyScalar(0.5 + Math.random()*0.5))
        .add(right.clone().multiplyScalar((Math.random()-0.5)*0.25*ex.baseScale))
        .add(up.clone().multiplyScalar((Math.random()-0.5)*0.25*ex.baseScale));
      p.vel.copy(back).multiplyScalar(6 + power*18).add(new THREE.Vector3((Math.random()-0.5)*0.8,(Math.random()-0.5)*0.8,(Math.random()-0.5)*0.8));
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(Math.random() > 0.5 ? 0xff6a1f : 0xffb04a);
      mat.opacity = 0.8;
      p.mesh.scale.setScalar((0.25 + power*0.7) * ex.baseScale);
    }
  }
  for (const p of ex.particles) {
    if (p.life <= 0) { p.mesh.visible = false; continue; }
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(0.96);
    const t = clamp(p.life / p.maxLife, 0, 1);
    const mat = p.mesh.material as THREE.MeshBasicMaterial;
    mat.opacity = t * (0.35 + power*0.55);
    // shift orange -> red as it fades
    mat.color.lerp(new THREE.Color(0xff2a12), 0.04);
    const s = (0.3 + power*0.9) * ex.baseScale * (1 + (1-t)*1.2);
    p.mesh.scale.setScalar(s);
    // billboard to camera
    p.mesh.quaternion.copy(camera.quaternion);
  }
}
const playerExhaust = makeExhaust();
playerExhaust.group.visible = false;
scene.add(playerExhaust.group);

function updateTurretPosition() {
  if (!player.model) { turretPivot.position.set(0,1.2,-4.5); playerExhaust.visible=false; return; }
  player.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(player.model);
  const inv = new THREE.Matrix4().copy(player.group.matrixWorld).invert();
  box.applyMatrix4(inv);
  const size = new THREE.Vector3(); box.getSize(size);
  turretPivot.position.set(0, box.max.y + 0.15, box.min.z + size.z * 0.28);
  // exhaust origin at tail
  playerExhaust.group.visible = true;
  playerExhaust.baseScale = Math.max(0.8, size.y*0.18);
  playerExhaust.group.userData.tailOffset = new THREE.Vector3(0, box.min.y + size.y*0.45, box.max.z + 0.8);
}

async function switchPlane(index:number){
  const def = PLANE_DEFS[index]; if(!def) return;
  const same = player.def === def; player.def = def; hudAircraft.textContent = def.name; showMessage(def.name, 1200);
  if (same && player.model) return;
  const model = await loadPlaneDef(def);
  clearPlayerModel(); player.model = model; player.group.add(model); updateTurretPosition();
}
function toggleCamera(){ player.cameraMode = player.cameraMode==='chase'?'cockpit':'chase'; showMessage(player.cameraMode==='chase'?'CHASE CAM':'COCKPIT CAM',800); }
async function flipCurrentPlane(){ player.def.yawOffset += Math.PI/2; if(player.model){ const model=await loadPlaneDef(player.def); clearPlayerModel(); player.model=model; player.group.add(model); updateTurretPosition(); } showMessage('MODEL ROTATED 90°',700); }
function toggleGear(){ player.gearDown=!player.gearDown; const el=document.getElementById('hud-gear'); if(el){el.textContent=player.gearDown?'DOWN':'UP'; el.className='hud-value '+(player.gearDown?'gear-down':'gear-up');} showMessage(player.gearDown?'GEAR DOWN':'GEAR UP',800); }
function resetPlayer(){
  player.group.position.set(0,450,800); player.group.quaternion.identity();
  player.speed=200; player.throttle=0.6; player.velocity.set(0,0,-200);
  player.turretYaw=0; player.turretPitch=0; player.dead=false; player.gearDown=true;
  if(player.model) player.model.visible=true; turretPivot.visible=true; turretBase.visible=false; turretGun.visible=false;
  const gearEl=document.getElementById('hud-gear'); if(gearEl){gearEl.textContent='DOWN'; gearEl.className='hud-value gear-down';}
  showMessage('RESET',900);
}

type Tracer = { line: THREE.Line; life: number; maxLife: number };
const tracers: Tracer[] = [];
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff6a8, transparent: true, opacity: 0.9 });
let lastShotTime = 0; let muzzleFlashTimer = 0; let score = 0;

function getTurretMuzzleWorld(){ const pos=new THREE.Vector3(); const quat=new THREE.Quaternion(); muzzlePoint.getWorldPosition(pos); muzzlePoint.getWorldQuaternion(quat); const dir=new THREE.Vector3(0,0,-1).applyQuaternion(quat).normalize(); return {pos,dir}; }
function fireGun(){
  if(player.dead) return;
  const now = performance.now()/1000; if(now-lastShotTime < 0.08) return; lastShotTime=now; muzzleFlashTimer=0.04;
  const {pos,dir}=getTurretMuzzleWorld(); const range=3000; const end=pos.clone().addScaledVector(dir,range);
  const ray = new THREE.Raycaster(pos,dir,0,range);
  const enemyMeshes: THREE.Object3D[] = [];
  for(const e of enemies){ if(e.dead) continue; e.group.traverse((obj)=>{ if((obj as THREE.Mesh).isMesh) enemyMeshes.push(obj); }); }
  const hits = ray.intersectObjects(enemyMeshes,false);
  let hitPoint=end; let hitEnemy: Enemy|null=null;
  if(hits.length>0){ hitPoint=hits[0].point.clone(); const hitObj=hits[0].object; hitEnemy = enemies.find(en=>!en.dead && (en.group===hitObj || isDescendant(en.group,hitObj))) || null; }
  if(!hitEnemy){
    let best=45;
    for(const e of enemies){ if(e.dead) continue; const toE=e.group.position.clone().sub(pos); const t=toE.dot(dir); if(t<0||t>range) continue; const closest=pos.clone().addScaledVector(dir,t); const d=closest.distanceTo(e.group.position); if(d<best){best=d; hitEnemy=e; hitPoint=e.group.position.clone();} }
  }
  if(hitEnemy){ damageEnemy(hitEnemy,34); showHitmarker(); spawnExplosion(hitPoint.clone(), 0.6); }
  const g=new THREE.BufferGeometry().setFromPoints([pos,hitPoint]); const m=tracerMat.clone(); m.opacity=0.9; const line=new THREE.Line(g,m); line.frustumCulled=false; scene.add(line); tracers.push({line,life:0.18,maxLife:0.18});
}
function isDescendant(parent:THREE.Object3D,obj:THREE.Object3D){ let cur:THREE.Object3D|null=obj; while(cur){ if(cur===parent) return true; cur=cur.parent; } return false; }
function showHitmarker(){ hitmarker.classList.add('show'); window.setTimeout(()=>hitmarker.classList.remove('show'),70); }
function updateTracers(dt:number){ for(let i=tracers.length-1;i>=0;i--){ const t=tracers[i]; t.life-=dt; (t.line.material as THREE.LineBasicMaterial).opacity=Math.max(0,t.life/t.maxLife); if(t.life<=0){ scene.remove(t.line); t.line.geometry.dispose(); (t.line.material as THREE.Material).dispose(); tracers.splice(i,1);} } }

type Enemy = { group:THREE.Group; health:number; dead:boolean; speed:number; radius:number; target:THREE.Vector3; nextThink:number; hitFlash:number; };
const enemies: Enemy[] = [];

function randomTarget(){ return new THREE.Vector3((Math.random()-0.5)*8000, 250+Math.random()*1200, (Math.random()-0.5)*8000); }
function enemySpawnPoint(){
  const forward = new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion);
  const right = new THREE.Vector3(1,0,0).applyQuaternion(player.group.quaternion);
  const base = player.group.position.clone()
    .add(forward.multiplyScalar(800 + Math.random()*1200))
    .add(right.multiplyScalar((Math.random()-0.5)*1200));
  base.y = 300 + Math.random()*800;
  return base;
}

async function spawnEnemy(def: PlaneDef, pos?: THREE.Vector3){
  const group = new THREE.Group();
  group.position.copy(pos || enemySpawnPoint());
  group.quaternion.setFromEuler(new THREE.Euler(0, Math.random()*Math.PI*2, 0));
  scene.add(group);

  // red dot marker (visible at distance) + actual plane model
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.95, depthTest: false })
  );
  marker.renderOrder = 5;
  marker.position.set(0, 10, 0);
  group.add(marker);

  const enemy: Enemy = { group, health:100, dead:false, speed:140+Math.random()*70, radius:18, target:randomTarget(), nextThink:0, hitFlash:0 };
  (enemy as any).marker = marker;
  enemies.push(enemy);
  hudTargets.textContent = String(enemies.filter(e=>!e.dead).length);
  try {
    const model = await loadPlaneDef(def);
    model.scale.multiplyScalar(2.8); // much bigger, easier to see
    model.traverse((obj)=>{ const mesh=obj as THREE.Mesh; if(mesh.isMesh && mesh.material){ const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material]; mesh.material=mats.map((m)=>{ const c=(m as THREE.MeshStandardMaterial).clone(); if('emissive' in c){ (c as any).emissive=new THREE.Color(0x222222); (c as any).emissiveIntensity=0.2; } return c; }) as any; } });
    group.add(model);
    const box = new THREE.Box3().setFromObject(model); const size=new THREE.Vector3(); box.getSize(size);
    enemy.radius = Math.max(size.x,size.y,size.z)*0.55;
    marker.position.set(0, Math.max(10, size.y * 0.8 + 4), 0);

    // red/orange animated exhaust at tail (local +Z is rear since forward is -Z)
    const exhaust = makeExhaust();
    exhaust.baseScale = Math.max(0.8, size.y*0.18);
    (exhaust.group as any).userData.tailOffset = new THREE.Vector3(0, box.min.y + size.y*0.45, box.max.z + 0.8);
    scene.add(exhaust.group);
    (enemy as any).exhaust = exhaust;
  } catch(err){ console.error(err); }
  return enemy;
}

function damageEnemy(enemy:Enemy, amount:number){
  if(enemy.dead) return;
  enemy.health -= amount;
  enemy.hitFlash = 0.12;
  enemy.group.traverse((obj)=>{ const mesh=obj as THREE.Mesh; if(mesh.isMesh && mesh.material){ const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material]; for(const m of mats){ const mat=m as any; if(mat.emissive){ mat.emissive.setHex(0xff6633); mat.emissiveIntensity=1.5; } } } });
  if(enemy.health <= 0) killEnemy(enemy);
}
function killEnemy(enemy:Enemy){
  if(enemy.dead) return;
  enemy.dead=true; score+=1; hudScore.textContent=String(score);
  spawnExplosion(enemy.group.position.clone(), 1.4);
  const ex:any = (enemy as any).exhaust;
  if (ex && ex.group) { scene.remove(ex.group); }
  scene.remove(enemy.group);
  hudTargets.textContent = String(enemies.filter(e=>!e.dead).length);
  showMessage('TARGET DESTROYED', 900);
  const def = PLANE_DEFS[Math.floor(Math.random()*PLANE_DEFS.length)];
  window.setTimeout(()=>{ const idx=enemies.indexOf(enemy); if(idx>=0) enemies.splice(idx,1); spawnEnemy(def); }, 2500);
}

type Explosion = { group:THREE.Group; life:number; maxLife:number; particles:{mesh:THREE.Mesh; vel:THREE.Vector3}[] };
const explosions: Explosion[] = [];
function spawnExplosion(pos:THREE.Vector3, scale=1){
  const group=new THREE.Group(); group.position.copy(pos); scene.add(group);
  const particles: Explosion['particles']=[];
  const count = Math.floor(14*scale);
  for(let i=0;i<count;i++){
    const isFire=i < count*0.6;
    const geo=new THREE.SphereGeometry((isFire?1.2:1.8)*scale + Math.random()*1.2*scale, 7, 7);
    const mat=new THREE.MeshBasicMaterial({color:isFire?(i%2===0?0xffa040:0xff5a1f):0x888888, transparent:true, opacity:0.9, depthWrite:false});
    const mesh=new THREE.Mesh(geo,mat); mesh.position.set((Math.random()-0.5)*2,(Math.random()-0.5)*2,(Math.random()-0.5)*2);
    const vel=new THREE.Vector3((Math.random()-0.5),(Math.random()-0.2),(Math.random()-0.5)).normalize().multiplyScalar((10+Math.random()*18)*scale);
    group.add(mesh); particles.push({mesh,vel});
  }
  explosions.push({group,life:1.2,maxLife:1.2,particles});
}
function updateExplosions(dt:number){
  for(let i=explosions.length-1;i>=0;i--){ const ex=explosions[i]; ex.life-=dt; const t=Math.max(0,ex.life/ex.maxLife);
    for(const p of ex.particles){ p.mesh.position.addScaledVector(p.vel,dt); p.vel.multiplyScalar(0.96); p.mesh.scale.multiplyScalar(1+dt*0.8); (p.mesh.material as THREE.MeshBasicMaterial).opacity=t*0.8; }
    if(ex.life<=0){ scene.remove(ex.group); ex.group.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); explosions.splice(i,1); }
  }
}

function updateEnemies(dt:number, now:number){
  for(const e of enemies){
    if(e.dead) continue;
    if(e.hitFlash>0){ e.hitFlash-=dt; if(e.hitFlash<=0){ e.group.traverse((obj)=>{ const mesh=obj as THREE.Mesh; if(mesh.isMesh && mesh.material){ const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material]; for(const m of mats){ const mat=m as any; if(mat.emissive){ mat.emissive.setHex(0x111111); mat.emissiveIntensity=0.15; } } } }); } }
    const toTarget=e.target.clone().sub(e.group.position); const dist=toTarget.length();
    if(dist<180 || now>e.nextThink){ if(Math.random()<0.35){ e.target.copy(player.group.position).add(new THREE.Vector3((Math.random()-0.5)*900,(Math.random()-0.2)*400,(Math.random()-0.5)*900)); e.target.y=clamp(e.target.y,220,1600);} else { e.target.copy(randomTarget()); } e.nextThink=now+2+Math.random()*3; }
    const desired=toTarget.normalize();
    const qDesired=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1), desired.lengthSq()>0.0001?desired:new THREE.Vector3(0,0,-1));
    e.group.quaternion.slerp(qDesired, 1-Math.exp(-0.9*dt));
    if(e.group.position.y < 120){ e.target.y = 500+Math.random()*400; e.nextThink = Math.min(e.nextThink, now+0.5); }
    const moveDir=new THREE.Vector3(0,0,-1).applyQuaternion(e.group.quaternion);
    e.group.position.addScaledVector(moveDir, e.speed*dt);
    const ex:any = (e as any).exhaust;
    if(ex && ex.group){
      const power = clamp(e.speed / 220, 0.2, 1);
      const tail = ex.group.userData.tailOffset as THREE.Vector3 | undefined;
      if (tail) {
        const tailWorld = tail.clone().applyMatrix4(e.group.matrixWorld);
        updateExhaust(ex, dt, power, tailWorld, e.group.quaternion);
      }
    }
    e.group.position.y = clamp(e.group.position.y, 80, 2600);
    e.group.position.x = clamp(e.group.position.x, -9000, 9000);
    e.group.position.z = clamp(e.group.position.z, -9000, 9000);
  }
}

function crashPlayer(){
  if(player.dead) return;
  player.dead=true; player.speed=0; player.throttle=0; player.velocity.set(0,0,0);
  spawnExplosion(player.group.position.clone(), 1.6);
  if(player.model) player.model.visible=false; turretPivot.visible=false; playerExhaust.group.visible=false;
  showMessage('CRASHED<br><small>Press R to reset</small>', 999999);
}

function updatePlayer(dt:number){
  if(player.dead) return;
  if(keys['ShiftLeft']||keys['ShiftRight']||keys['ArrowUp']) player.throttle += dt*0.35;
  if(keys['ControlLeft']||keys['ControlRight']||keys['ArrowDown']) player.throttle -= dt*0.35;
  player.throttle = clamp(player.throttle, 0, 1);
  const maxSpeed = player.gearDown ? 420 : 520;
  const targetSpeed = maxSpeed * player.throttle;
  player.speed = damp(player.speed, targetSpeed, 1.2, dt);

  const pitchInput = (keys['KeyS']?1:0) - (keys['KeyW']?1:0);
  const rollInput = (keys['KeyD']?1:0) - (keys['KeyA']?1:0);
  const yawInput = (keys['KeyE']?1:0) - (keys['KeyQ']?1:0);
  const speedFactor = clamp(player.speed/260, 0.45, 1.2);
  const q = player.group.quaternion;
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), pitchInput*1.1*speedFactor*dt));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), -rollInput*1.9*speedFactor*dt));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), -yawInput*0.55*speedFactor*dt));
  q.normalize();

  const forward = new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion);
  player.velocity.copy(forward).multiplyScalar(player.speed);
  player.group.position.addScaledVector(player.velocity, dt);
  player.group.position.y = Math.min(player.group.position.y, 5000);
  player.group.position.x = clamp(player.group.position.x, -10000, 10000);
  player.group.position.z = clamp(player.group.position.z, -10000, 10000);

  const md = consumeMouseDelta(); const sens=0.0022;
  player.turretYaw = clamp(player.turretYaw - md.x*sens, -1.1, 1.1);
  player.turretPitch = clamp(player.turretPitch - md.y*sens, -0.55, 0.55);
  if(!pointerLocked){ player.turretYaw=damp(player.turretYaw,0,1.5,dt); player.turretPitch=damp(player.turretPitch,0,1.5,dt); }
  turretPivot.rotation.y = player.turretYaw; turretPivot.rotation.x = player.turretPitch;
  const ch = document.getElementById('crosshair') as HTMLElement; if(ch){ ch.style.transform = `translate(${(-player.turretYaw/1.1)*70}px, ${(player.turretPitch/0.55)*50}px)`; }

  if(keys['Space']) fireGun();
  if(muzzleFlashTimer>0){ muzzleFlashTimer-=dt; (muzzleFlash.material as THREE.MeshBasicMaterial).opacity=Math.max(0,muzzleFlashTimer/0.04); muzzleFlash.scale.setScalar(1+Math.random()*0.8);} else { (muzzleFlash.material as THREE.MeshBasicMaterial).opacity=0; }

  if(player.group.position.y < 8) crashPlayer();
}

const clock = new THREE.Clock();
function updateCamera(dt:number){
  if(player.dead){
    const crashPos = player.group.position.clone();
    camera.position.lerp(crashPos.clone().add(new THREE.Vector3(0,60,120)), 1-Math.exp(-1.5*dt));
    camera.up.lerp(new THREE.Vector3(0,1,0), 1-Math.exp(-2*dt));
    camera.lookAt(crashPos);
    camera.fov = damp(camera.fov, 60, 2.0, dt); camera.updateProjectionMatrix();
    return;
  }
  const forward = new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion);
  const up = new THREE.Vector3(0,1,0).applyQuaternion(player.group.quaternion);
  const speedT = clamp((player.speed-90)/430, 0, 1);
  camera.fov = damp(camera.fov, lerp(60,72,speedT), 2.5, dt); camera.updateProjectionMatrix();
  if(player.cameraMode==='cockpit'){
    const camPos = player.group.position.clone().add(up.clone().multiplyScalar(2.2)).add(forward.clone().multiplyScalar(4.5));
    camera.position.lerp(camPos, 1-Math.exp(-8*dt));
    camera.up.lerp(up, 1-Math.exp(-6*dt));
    camera.lookAt(player.group.position.clone().add(forward.clone().multiplyScalar(120)).add(up.clone().multiplyScalar(1.2)));
  } else {
    const dist = player.def.cameraDistance + speedT*4;
    const height = player.def.cameraHeight + speedT*1.2;
    const desired = player.group.position.clone().add(forward.clone().multiplyScalar(-dist)).add(up.clone().multiplyScalar(height));
    camera.position.lerp(desired, 1-Math.exp(-4.5*dt));
    const lookAt = player.group.position.clone().add(forward.clone().multiplyScalar(60)).add(up.clone().multiplyScalar(2));
    const targetCam = camera.clone(); targetCam.position.copy(camera.position); targetCam.up.copy(up); targetCam.lookAt(lookAt);
    camera.quaternion.slerp(targetCam.quaternion, 1-Math.exp(-6*dt));
  }
}

function drawRadar(){
  const c=document.getElementById('radar') as HTMLCanvasElement|null; if(!c) return;
  const ctx=c.getContext('2d'); if(!ctx) return;
  const w=c.width,h=c.height,cx=w/2,cy=h/2,r=Math.min(w,h)/2-6;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle='rgba(0,20,10,0.55)'; ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='rgba(120,255,180,0.35)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx,cy,r*0.5,0,Math.PI*2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx-r,cy); ctx.lineTo(cx+r,cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx,cy+r); ctx.stroke();
  const range=3000;
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion);
  const heading=Math.atan2(forward.x,-forward.z);
  function toRadar(wx:number,wz:number){ const dx=wx-player.group.position.x; const dz=wz-player.group.position.z; const cos=Math.cos(-heading); const sin=Math.sin(-heading); const rx=dx*cos-dz*sin; const rz=dx*sin+dz*cos; return {x:cx+(rx/range)*r, y:cy+(rz/range)*r}; }
  for(const e of enemies){ if(e.dead) continue; const p=toRadar(e.group.position.x,e.group.position.z); const dx=p.x-cx,dy=p.y-cy; const d=Math.sqrt(dx*dx+dy*dy); let px=p.x,py=p.y; if(d>r-4){px=cx+dx/d*(r-4); py=cy+dy/d*(r-4);} ctx.fillStyle='#ff5a4a'; ctx.beginPath(); ctx.arc(px,py,3.5,0,Math.PI*2); ctx.fill(); }
  ctx.fillStyle='#7fffd4'; ctx.beginPath(); ctx.moveTo(cx,cy-6); ctx.lineTo(cx-4,cy+5); ctx.lineTo(cx+4,cy+5); ctx.closePath(); ctx.fill();
}

function updateHUD(){
  hudSpeed.textContent = String(Math.round(player.speed*3.6));
  hudAlt.textContent = String(Math.max(0, Math.round(player.group.position.y)));
  hudThrottle.style.width = `${Math.round(player.throttle*100)}%`;
  hudTargets.textContent = String(enemies.filter(e=>!e.dead).length);
  drawRadar();
}

function onResize(){ camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth,window.innerHeight); composer.setSize(window.innerWidth,window.innerHeight); }
window.addEventListener('resize', onResize);

function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),0.05); const now=performance.now()/1000;
  (water.material.uniforms as any)['time'].value += dt*0.7;
  if(playerExhaust.group.visible){
    const power = clamp(player.speed / 520, 0, 1);
    const tail = playerExhaust.group.userData.tailOffset as THREE.Vector3 | undefined;
    if (tail) {
      const tailWorld = tail.clone().applyMatrix4(player.group.matrixWorld);
      updateExhaust(playerExhaust, dt, power, tailWorld, player.group.quaternion);
    }
  }
  updatePlayer(dt); updateEnemies(dt,now); updateTracers(dt); updateExplosions(dt); updateCamera(dt); updateHUD();
  composer.render();
}

async function init(){
  showMessage('LOADING...', 999999);
  await switchPlane(0);
  for (let i = 0; i < 30; i++) {
    const def = PLANE_DEFS[i % 2];
    const pos = player.group.position.clone().add(new THREE.Vector3(
      (Math.random() - 0.5) * 5000,
      (Math.random() - 0.2) * 900,
      -800 - Math.random() * 5000
    ));
    pos.y = clamp(pos.y, 200, 1800);
    await spawnEnemy(def, pos);
  }
  hudTargets.textContent = String(enemies.filter(e=>!e.dead).length);
  showMessage('AIR COMBAT<br><small>Click to capture mouse • 1/2 switch planes</small>', 4000);
  animate();
}
init().catch((err)=>{ console.error(err); showMessage('FAILED TO START',999999); });
