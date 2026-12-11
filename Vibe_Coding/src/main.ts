import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

type PlaneDef = { name: string; url: string; scale: number; yawOffset: number; cameraDistance: number; cameraHeight: number; exhaustScale: number; };
const PLANE_DEFS: PlaneDef[] = [
  { name: 'F-22 Raptor', url: '/models/f22.glb', scale: 1.0, yawOffset: 0, cameraDistance: 38, cameraHeight: 10, exhaustScale: 1.0 },
  { name: 'F-35-style Stealth Jet', url: '/models/f35.glb', scale: 9.5, yawOffset: Math.PI / 2, cameraDistance: 34, cameraHeight: 9, exhaustScale: 0.45 },
  { name: 'F-16 Fighting Falcon', url: '/models/f16.glb', scale: 1.0, yawOffset: 0, cameraDistance: 34, cameraHeight: 9, exhaustScale: 0.9 },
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xcfe0ee, 0.00003);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 30000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.03, 0.3, 0.98);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0xddeeff, 0x7f8d70, 0.35);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xfff0d8, 0.75);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048,2048);
const d=3000; sunLight.shadow.camera.left=-d; sunLight.shadow.camera.right=d; sunLight.shadow.camera.top=d; sunLight.shadow.camera.bottom=-d;
sunLight.shadow.camera.near=50; sunLight.shadow.camera.far=7000; sunLight.shadow.bias=-0.0003;
scene.add(sunLight);
scene.add(sunLight.target);
const fillLight = new THREE.DirectionalLight(0xc9ddff, 0.2);
fillLight.position.set(-400, 300, -300);
scene.add(fillLight);
const ambient = new THREE.AmbientLight(0xffffff, 0.08);
scene.add(ambient);
const sky = new Sky();
sky.scale.setScalar(30000);
scene.add(sky);
const skyUniforms = sky.material.uniforms;
skyUniforms['turbidity'].value = 8; skyUniforms['rayleigh'].value = 1.2;
skyUniforms['mieCoefficient'].value = 0.0008; skyUniforms['mieDirectionalG'].value = 0.6;
const sun = new THREE.Vector3();
sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(88 - 20), THREE.MathUtils.degToRad(135));
skyUniforms['sunPosition'].value.copy(sun);
sunLight.position.copy(sun).multiplyScalar(2000);

// Land base - water polygons sit on top (avoids z-fighting)
const groundCanvas=document.createElement('canvas'); groundCanvas.width=256; groundCanvas.height=256; const gctx=groundCanvas.getContext('2d')!;
gctx.fillStyle='#7f8d74'; gctx.fillRect(0,0,256,256);
for(let i=0;i<4000;i++){ const v=110+Math.floor(Math.random()*50); gctx.fillStyle=`rgb(${v},${v+10},${v-10})`; gctx.fillRect(Math.random()*256,Math.random()*256,2,2); }
const groundTex=new THREE.CanvasTexture(groundCanvas); groundTex.wrapS=groundTex.wrapT=THREE.RepeatWrapping; groundTex.repeat.set(80,80); groundTex.colorSpace=THREE.SRGBColorSpace;
const landBase = new THREE.Mesh(new THREE.PlaneGeometry(50000, 50000), new THREE.MeshStandardMaterial({ map:groundTex, color: 0xb7c2ad, roughness: 1, metalness:0.02 }));
landBase.rotation.x = -Math.PI / 2; landBase.position.y = 0; landBase.receiveShadow=true; scene.add(landBase);

type MapData = { bbox:number[]; center:[number,number]; waters:{pts:[number,number][]}[]; roads:{pts:[number,number][];kind?:string}[]; buildings:{c:[number,number];w:number;d:number;h:number}[]; parks:{pts:[number,number][]}[] };
let mapData: MapData | null = null;
let mapCenterLon = -79.39, mapCenterLat = 43.64;
function lonLatToXZ(lon:number,lat:number){ const mPerDegLat=111320; const mPerDegLon=111320*Math.cos(mapCenterLat*Math.PI/180); return new THREE.Vector2((lon-mapCenterLon)*mPerDegLon, -(lat-mapCenterLat)*mPerDegLat); }
function ptToXZ(pt:[number,number]){ return lonLatToXZ(pt[0],pt[1]); }

function shapeFromPoints(pts:[number,number][]){
  if(!pts||pts.length<3) return null;
  const shape = new THREE.Shape();
  for(let i=0;i<pts.length;i++){ const p=ptToXZ(pts[i]); if(i===0) shape.moveTo(p.x,-p.y); else shape.lineTo(p.x,-p.y); }
  shape.closePath(); return shape;
}
function addFlatPolygon(pts:[number,number][], material:THREE.Material, y:number){
  const shape = shapeFromPoints(pts); if(!shape) return;
  const geo = new THREE.ShapeGeometry(shape);
  const mesh = new THREE.Mesh(geo, material); mesh.rotation.x=-Math.PI/2; mesh.position.y=y; scene.add(mesh);
}
function addSegment(a:THREE.Vector2,b:THREE.Vector2,width:number,mat:THREE.Material,y:number){
  const dir=b.clone().sub(a); const len=dir.length(); if(len<0.5) return;
  const nx=-dir.y/len*(width/2), nz=dir.x/len*(width/2);
  const verts=new Float32Array([a.x-nx,y,a.y-nz,b.x-nx,y,b.y-nz,b.x+nx,y,b.y+nz,a.x-nx,y,a.y-nz,b.x+nx,y,b.y+nz,a.x+nx,y,a.y+nz]);
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(verts,3)); geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,mat); m.receiveShadow=true; scene.add(m);
}

const keys: Record<string, boolean> = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (audioCtx==null) { /* will be created on first gesture */ }
  try{ ensureAudio(); }catch{}
  if (e.code === 'KeyI') helpEl.style.display = helpEl.style.display === 'none' ? 'block' : 'none';
  if (e.code === 'KeyV') toggleCamera();
  if (e.code === 'Digit1') switchPlane(0);
  if (e.code === 'Digit2') switchPlane(1);
  if (e.code === 'Digit3') switchPlane(2);
  if (e.code === 'KeyR') resetPlayer();
  if (e.code === 'KeyF') flipCurrentPlane();
  if (e.code === 'KeyG') toggleGear();
  if (e.code === 'KeyN') deployFlares();
  if (e.code === 'KeyB') fireMissileBarrage();
  if (e.code === 'KeyH') dropNuke();
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
let pointerLocked=false, mouseDX=0, mouseDY=0;
canvas.addEventListener('click', ()=>{ ensureAudio(); if(!pointerLocked) canvas.requestPointerLock(); if(!player.dead) fireGun(); });
document.addEventListener('pointerlockchange', ()=>{ pointerLocked=document.pointerLockElement===canvas; if(!player.dead) showMessage(pointerLocked?'':'CLICK TO FLY<br><small>Mouse aims turret • Click/Space fires</small>', pointerLocked?0:999999); });
document.addEventListener('mousemove',(e)=>{ if(!pointerLocked) return; mouseDX+=e.movementX; mouseDY+=e.movementY; });
function consumeMouseDelta(){ const d={x:mouseDX,y:mouseDY}; mouseDX=0; mouseDY=0; return d; }
function clamp(v:number,a:number,b:number){return Math.max(a,Math.min(b,v));}
function lerp(a:number,b:number,t:number){return a+(b-a)*t;}
function damp(a:number,b:number,lambda:number,dt:number){return lerp(a,b,1-Math.exp(-lambda*dt));}
let messageTimer:number|null=null;
function showMessage(html:string,ms=1800){ if(messageTimer){window.clearTimeout(messageTimer);messageTimer=null;} if(!html){messageEl.classList.remove('show');messageEl.innerHTML='';return;} messageEl.innerHTML=html; messageEl.classList.add('show'); if(ms>0&&ms<999999){messageTimer=window.setTimeout(()=>{messageEl.classList.remove('show');},ms);} }



// --- Audio (real engine + synth SFX) ---
let audioCtx: AudioContext | null = null;
const audioBuffers: Record<string, AudioBuffer | null> = {};
const audioLoading: Record<string, boolean> = {};

function ensureAudio(){ if(!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)(); if(audioCtx.state==='suspended') audioCtx.resume(); return audioCtx; }

async function loadSound(name:string, url:string){
  if(audioBuffers[name] || audioLoading[name]) return;
  audioLoading[name]=true;
  try{
    const ctx=ensureAudio();
    const res = await fetch(url);
    if(!res.ok) throw new Error('audio '+res.status);
    const arr = await res.arrayBuffer();
    audioBuffers[name] = await ctx.decodeAudioData(arr.slice(0));
  }catch(e){ console.warn('Sound load failed', name, e); audioBuffers[name]=null; }
  finally{ audioLoading[name]=false; }
}

function playBuffer(name:string, vol=0.5, rate=1, loop=false, maxDur?:number, offset=0, fadeIn=0, fadeOut=0){
  try{
    const ctx=ensureAudio();
    const buf=audioBuffers[name];
    if(!buf) return null;
    const src=ctx.createBufferSource();
    src.buffer=buf; src.loop=loop; src.playbackRate.value=rate;
    const g=ctx.createGain();
    const now = ctx.currentTime;
    const dur = maxDur ?? Math.max(0, buf.duration - offset);
    if(fadeIn > 0){
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(fadeIn, dur/2));
    } else {
      g.gain.setValueAtTime(vol, now);
    }
    if(fadeOut > 0){
      const fadeOutStart = now + Math.max(fadeIn, dur - fadeOut);
      g.gain.setValueAtTime(vol, fadeOutStart);
      g.gain.linearRampToValueAtTime(0.0001, now + dur);
    }
    src.connect(g).connect(ctx.destination);
    src.start(0, offset);
    if(maxDur){ src.stop(now + maxDur); }
    return {src, gain:g};
  }catch{ return null; }
}

function beep(freq=440, dur=0.08, type:OscillatorType='sawtooth', vol=0.03, slide=0){
  try{ const ctx=ensureAudio(); const o=ctx.createOscillator(); const g=ctx.createGain(); o.type=type; o.frequency.setValueAtTime(freq, ctx.currentTime); if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(40,freq+slide), ctx.currentTime+dur); g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime+dur); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime+dur);}catch{}
}
function noiseBurst(dur=0.2, vol=0.08){
  try{ const ctx=ensureAudio(); const buffer=ctx.createBuffer(1, ctx.sampleRate*dur, ctx.sampleRate); const data=buffer.getChannelData(0); for(let i=0;i<data.length;i++) data[i]=(Math.random()*2-1)*(1-i/data.length); const src=ctx.createBufferSource(); src.buffer=buffer; const g=ctx.createGain(); g.gain.value=vol; src.connect(g).connect(ctx.destination); src.start(); }catch{}
}
function playGun(){ beep(140+Math.random()*60,0.06,'square',0.09,-80); noiseBurst(0.03,0.05); }
function playMissile(){ beep(220,0.25,'sawtooth',0.04, -120); noiseBurst(0.15,0.04); }
function playExplosion(big=false){ noiseBurst(big?1.2:0.35, big?0.22:0.09); beep(big?60:90, big?0.8:0.25,'sine', big?0.06:0.03, -40); }
function playFlare(){ beep(1200,0.12,'triangle',0.03, 400); beep(900,0.18,'sine',0.02, 300); }

// Engine audio (real loop)
let engineNode: {src:AudioBufferSourceNode; gain:GainNode} | null = null;
let engineStarted = false;
let startupPlayed = false;
let lastThrottleForAudio = 0;

function initEngineAudio(){
  loadSound('engineLoop', '/audio/jet-engine-loop.mp3');
  loadSound('engineHum', '/audio/jet-hum.mp3');
  loadSound('startupTrim', '/audio/jet-startup-trim.m4a'); // trimmed spool-up (preferred)
  loadSound('startupLong', '/audio/jet-startup-long.mp3'); // full upload (fallback, trimmed in code)
  loadSound('startupShort', '/audio/jet-startup.mp3');
}

function startEngineLoop(){
  if(engineNode) return;
  const buf = audioBuffers['engineLoop'] || audioBuffers['engineHum'];
  if(!buf) return;
  const n = playBuffer(audioBuffers['engineLoop'] ? 'engineLoop' : 'engineHum', 0.001, 0.9, true);
  if(n){ engineNode = n; engineStarted = true; }
}

function playStartupSound(){
  if(startupPlayed) return;
  // Prefer trimmed spool-up (clean startup, no shutdown tail)
  if(audioBuffers['startupTrim']){
    playBuffer('startupTrim', 0.7, 1, false, undefined, 0, 3.0, 4.0);
    startupPlayed = true;
    return;
  }
  // Fallback: long upload starts at 23s and ends before 40s
  if(audioBuffers['startupLong']){
    playBuffer('startupLong', 0.7, 1, false, 16, 23, 3.0, 4.0);
    startupPlayed = true;
    return;
  }
  if(audioBuffers['startupShort']){
    playBuffer('startupShort', 0.6, 1, false);
    startupPlayed = true;
  }
}

function updateEngineSound(){
  try{
    ensureAudio();
    initEngineAudio();
    startEngineLoop();
    // trigger startup once when player begins throttling up
    if(!startupPlayed && player.throttle > 0.05 && lastThrottleForAudio <= 0.05){
      playStartupSound();
    }
    // if loop wasn't ready earlier, try again
    if(!engineNode) startEngineLoop();
    if(engineNode){
      const t=clamp(player.throttle,0,1);
      const speedFactor = clamp(player.speed/520, 0, 1);
      const targetRate = 0.85 + t*0.45 + speedFactor*0.25;
      const targetVol = player.dead ? 0.0001 : (0.04 + t*0.22 + speedFactor*0.08);
      engineNode.src.playbackRate.setTargetAtTime(targetRate, audioCtx!.currentTime, 0.12);
      engineNode.gain.gain.setTargetAtTime(targetVol, audioCtx!.currentTime, 0.12);
    }
    lastThrottleForAudio = player.throttle;
  }catch{}
}
type PlayerState = { group:THREE.Group; model:THREE.Object3D|null; def:PlaneDef; velocity:THREE.Vector3; speed:number; throttle:number; turretYaw:number; turretPitch:number; cameraMode:'chase'|'cockpit'; dead:boolean; gearDown:boolean; };
const player: PlayerState = { group:new THREE.Group(), model:null, def:PLANE_DEFS[0], velocity:new THREE.Vector3(), speed:0, throttle:0, turretYaw:0, turretPitch:0, cameraMode:'chase', dead:false, gearDown:true };
scene.add(player.group);

const loader = new GLTFLoader();
const rawModelCache = new Map<string, THREE.Object3D>();
function prepareModel(root:THREE.Object3D, def:PlaneDef){
  const wrap=new THREE.Group();
  root.traverse((obj)=>{ const mesh=obj as THREE.Mesh; if(mesh.isMesh){ mesh.castShadow=true; mesh.receiveShadow=true; const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material]; for(const m of mats){ const mat=m as any; if('metalness' in mat){ mat.metalness=Math.min(0.9, (mat.metalness??0.4)*1.1); mat.roughness=Math.max(0.18, (mat.roughness??0.5)*0.85); mat.envMapIntensity=1.2; mat.needsUpdate=true; } } } });
  const box=new THREE.Box3().setFromObject(root); const size=new THREE.Vector3(); const center=new THREE.Vector3(); box.getSize(size); box.getCenter(center); root.position.sub(center); wrap.add(root);
  const autoYaw = size.x>size.z ? Math.PI/2 : 0; wrap.rotation.y = autoYaw + def.yawOffset; wrap.scale.setScalar(def.scale);
  const box2=new THREE.Box3().setFromObject(wrap); const c2=new THREE.Vector3(); box2.getCenter(c2); wrap.position.sub(c2); return wrap;
}
async function loadPlaneDef(def:PlaneDef):Promise<THREE.Object3D>{ let raw=rawModelCache.get(def.url); if(!raw){ try { const gltf=await loader.loadAsync(def.url); raw=gltf.scene; rawModelCache.set(def.url,raw);} catch(e){ console.warn('Model load failed, using F-22 fallback', def.url, e); const fallback='/models/f22.glb'; const gltf=await loader.loadAsync(fallback); raw=gltf.scene; rawModelCache.set(def.url,raw); } } return prepareModel(raw.clone(true),def); }
function clearPlayerModel(){ if(player.model){ player.group.remove(player.model); player.model=null; } }

type Exhaust = { group:THREE.Group; particles:{mesh:THREE.Mesh; life:number; maxLife:number; vel:THREE.Vector3}[]; spawnAcc:number; baseScale:number };
function makeExhaust():Exhaust{
  const group=new THREE.Group(); const particles:Exhaust['particles']=[]; const geo=new THREE.CircleGeometry(0.5,10);
  for(let i=0;i<18;i++){ const mat=new THREE.MeshBasicMaterial({color:0xff5a1f,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}); const mesh=new THREE.Mesh(geo,mat); mesh.visible=false; group.add(mesh); particles.push({mesh,life:0,maxLife:1,vel:new THREE.Vector3()}); }
  return {group,particles,spawnAcc:0,baseScale:1};
}
function updateExhaust(ex:Exhaust, dt:number, power:number, worldPos:THREE.Vector3, quat:THREE.Quaternion){
  const back=new THREE.Vector3(0,0,1).applyQuaternion(quat).normalize();
  const up=new THREE.Vector3(0,1,0).applyQuaternion(quat); const right=new THREE.Vector3(1,0,0).applyQuaternion(quat);
  ex.spawnAcc += dt * (18 + power*45);
  while(ex.spawnAcc>1){ ex.spawnAcc-=1; const p=ex.particles.find(pp=>pp.life<=0); if(p){ p.life=0.28+Math.random()*0.28; p.maxLife=p.life; p.mesh.visible=true; p.mesh.position.copy(worldPos).add(back.clone().multiplyScalar(0.6+Math.random()*0.8)).add(right.clone().multiplyScalar((Math.random()-0.5)*0.45*ex.baseScale)).add(up.clone().multiplyScalar((Math.random()-0.5)*0.45*ex.baseScale)); p.vel.copy(back).multiplyScalar(10+power*26).add(new THREE.Vector3((Math.random()-0.5)*1.0,(Math.random()-0.5)*1.0,(Math.random()-0.5)*1.0)); const mat=p.mesh.material as THREE.MeshBasicMaterial; const hot = Math.random(); mat.color.set(hot>0.5?0xffcc44:0xff5a1a); mat.opacity=0.95; p.mesh.scale.setScalar((0.7+power*1.2)*ex.baseScale);} }
  for(const p of ex.particles){ if(p.life<=0){p.mesh.visible=false; continue;} p.life-=dt; p.mesh.position.addScaledVector(p.vel,dt); p.vel.multiplyScalar(0.96); const t=clamp(p.life/p.maxLife,0,1); const mat=p.mesh.material as THREE.MeshBasicMaterial; mat.opacity=t*(0.65+power*0.35); // orange core fades to red
    mat.color.setRGB(1.0, 0.25 + t*0.55, 0.05 + t*0.15);
    const s=(0.7+power*1.4)*ex.baseScale*(1+(1-t)*1.6); p.mesh.scale.setScalar(s); p.mesh.quaternion.copy(camera.quaternion); }
}
const playerExhaust = makeExhaust();
playerExhaust.group.visible=false; scene.add(playerExhaust.group);

const turretPivot = new THREE.Group(); turretPivot.position.set(0,1.2,-4.5); player.group.add(turretPivot);
const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.7,0.5,10), new THREE.MeshStandardMaterial({color:0x55606a,metalness:0.8,roughness:0.35})); turretBase.visible=false; turretPivot.add(turretBase);
const turretGun = new THREE.Mesh(new THREE.BoxGeometry(0.22,0.22,2.8), new THREE.MeshStandardMaterial({color:0x2f3a42,metalness:0.9,roughness:0.25})); turretGun.position.set(0,0.25,-1.2); turretGun.visible=false; turretPivot.add(turretGun);
const muzzlePoint = new THREE.Object3D(); muzzlePoint.position.set(0,0.25,-2.7); turretPivot.add(muzzlePoint);
const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.35,8,8), new THREE.MeshBasicMaterial({color:0xfff2b0,transparent:true,opacity:0})); muzzleFlash.position.copy(muzzlePoint.position); turretPivot.add(muzzleFlash);

function updateTurretPosition(){ if(!player.model){ turretPivot.position.set(0,1.2,-4.5); playerExhaust.group.visible=false; return; } player.group.updateMatrixWorld(true); const box=new THREE.Box3().setFromObject(player.model); const inv=new THREE.Matrix4().copy(player.group.matrixWorld).invert(); box.applyMatrix4(inv); const size=new THREE.Vector3(); box.getSize(size); turretPivot.position.set(0, box.max.y+0.15, box.min.z+size.z*0.28); playerExhaust.group.visible=true; playerExhaust.baseScale=Math.max(1.4,size.y*0.28) * (player.def.exhaustScale ?? 1); (playerExhaust.group as any).userData.tailOffset=new THREE.Vector3(0, box.min.y+size.y*0.45, box.max.z+0.8); }

async function switchPlane(index:number){ const def=PLANE_DEFS[index]; if(!def) return; const same=player.def===def; player.def=def; hudAircraft.textContent=def.name; showMessage(def.name,1200); if(same&&player.model) return; const model=await loadPlaneDef(def); clearPlayerModel(); player.model=model; player.group.add(model); updateTurretPosition(); }
function toggleCamera(){ player.cameraMode=player.cameraMode==='chase'?'cockpit':'chase'; showMessage(player.cameraMode==='chase'?'CHASE CAM':'COCKPIT CAM',800); }
async function flipCurrentPlane(){ player.def.yawOffset += Math.PI/2; if(player.model){ const model=await loadPlaneDef(player.def); clearPlayerModel(); player.model=model; player.group.add(model); updateTurretPosition(); } showMessage('MODEL ROTATED 90°',700); }
function toggleGear(){ player.gearDown=!player.gearDown; const el=document.getElementById('hud-gear'); if(el){ el.textContent=player.gearDown?'DOWN':'UP'; el.className='hud-value '+(player.gearDown?'gear-down':'gear-up'); } showMessage(player.gearDown?'GEAR DOWN':'GEAR UP',800); }

function getSpawnPoint(){
  // City airport runway
  const start = new THREE.Vector2(-2200, -3000);
  const end = new THREE.Vector2(800, -3000);
  const dir = new THREE.Vector3(end.x-start.x,0,end.y-start.y).normalize();
  const yaw = Math.atan2(-dir.x,-dir.z);
  return { pos:new THREE.Vector3(start.x,2.8,start.y), quat:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,0)) };
}
function resetPlayer(){
  const s=getSpawnPoint(); player.group.position.copy(s.pos); player.group.quaternion.copy(s.quat);
  player.speed=0; player.throttle=0; player.velocity.set(0,0,0); player.turretYaw=0; player.turretPitch=0; player.dead=false; player.gearDown=true;
  if(player.model) player.model.visible=true; turretPivot.visible=true; playerExhaust.group.visible=true;
  for(const m of missiles){ scene.remove(m.mesh); m.mesh.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); }
  missiles.length=0;
  for(const f of flares){ scene.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as any).dispose(); }
  flares.length=0;
  for(const n of nukes){ scene.remove(n.mesh); n.mesh.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); }
  nukes.length=0;
  for(const t of missileTrails){ scene.remove(t); (t as any).geometry?.dispose?.(); (t as any).material?.dispose?.(); }
  missileTrails.length=0;
  const gearEl=document.getElementById('hud-gear'); if(gearEl){gearEl.textContent='DOWN'; gearEl.className='hud-value gear-down';}
  showMessage('RESET<br><small>Shift/↑ to throttle up</small>',1500);
}

type Tracer={line:THREE.Line;life:number;maxLife:number}; const tracers:Tracer[]=[]; const tracerMat=new THREE.LineBasicMaterial({color:0xfff6a8,transparent:true,opacity:0.9});
let lastShotTime=0, muzzleFlashTimer=0, score=0;
function getTurretMuzzleWorld(){ const pos=new THREE.Vector3(); const quat=new THREE.Quaternion(); muzzlePoint.getWorldPosition(pos); muzzlePoint.getWorldQuaternion(quat); return {pos, dir:new THREE.Vector3(0,0,-1).applyQuaternion(quat).normalize()}; }
function isDescendant(parent:THREE.Object3D,obj:THREE.Object3D){ let cur:THREE.Object3D|null=obj; while(cur){ if(cur===parent) return true; cur=cur.parent; } return false; }
function showHitmarker(){ hitmarker.classList.add('show'); window.setTimeout(()=>hitmarker.classList.remove('show'),70); }
function spawnExplosion(pos:THREE.Vector3, scale=1){ playExplosion(scale>=2.5); const group=new THREE.Group(); group.position.copy(pos); scene.add(group); const count=Math.floor(14*scale); for(let i=0;i<count;i++){ const isFire=i<count*0.6; const geo=new THREE.SphereGeometry((isFire?1.2:1.8)*scale+Math.random()*1.2*scale,7,7); const mat=new THREE.MeshBasicMaterial({color:isFire?(i%2===0?0xffa040:0xff5a1f):0x888888,transparent:true,opacity:0.9,depthWrite:false}); const mesh=new THREE.Mesh(geo,mat); mesh.position.set((Math.random()-0.5)*2,(Math.random()-0.5)*2,(Math.random()-0.5)*2); (mesh as any).vel=new THREE.Vector3((Math.random()-0.5),(Math.random()-0.2),(Math.random()-0.5)).normalize().multiplyScalar((10+Math.random()*18)*scale); group.add(mesh);} explosions.push({group,life:1.2,maxLife:1.2}); }
type Explosion={group:THREE.Group;life:number;maxLife:number}; const explosions:Explosion[]=[];
type Missile={mesh:THREE.Group; vel:THREE.Vector3; target:Enemy|null; life:number; ignited:boolean; igniteAt:number; guideAt:number; trailScale:number};
const missiles:Missile[]=[];
const buildingColliders: THREE.Box3[] = [];
function updateExplosions(dt:number){ for(let i=explosions.length-1;i>=0;i--){ const ex=explosions[i]; ex.life-=dt; const t=Math.max(0,ex.life/ex.maxLife); ex.group.children.forEach((obj:any)=>{ if(obj.isMesh){ obj.position.addScaledVector(obj.vel,dt); obj.vel.multiplyScalar(0.96); obj.scale.multiplyScalar(1+dt*0.8); obj.material.opacity=t*0.8; } }); if(ex.life<=0){ scene.remove(ex.group); ex.group.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); explosions.splice(i,1);} } }

type Enemy={group:THREE.Group;health:number;dead:boolean;speed:number;radius:number;target:THREE.Vector3;nextThink:number;hitFlash:number; marker:THREE.Mesh; exhaust:Exhaust;};
const enemies:Enemy[]=[];
function randomTarget(){ const base=lonLatToXZ(mapCenterLon,mapCenterLat); return new THREE.Vector3(base.x+(Math.random()-0.5)*7000, 250+Math.random()*1100, base.y+(Math.random()-0.5)*7000); }
function enemySpawnPoint(){ const forward=new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion); const right=new THREE.Vector3(1,0,0).applyQuaternion(player.group.quaternion); const base=player.group.position.clone().add(forward.multiplyScalar(800+Math.random()*1200)).add(right.multiplyScalar((Math.random()-0.5)*1400)); base.y=300+Math.random()*800; return base; }

async function spawnEnemy(def:PlaneDef,pos?:THREE.Vector3){
  const group=new THREE.Group(); group.position.copy(pos||enemySpawnPoint()); group.quaternion.setFromEuler(new THREE.Euler(0,Math.random()*Math.PI*2,0)); scene.add(group);
  const marker=new THREE.Mesh(new THREE.SphereGeometry(2.2,8,8), new THREE.MeshBasicMaterial({color:0xff2a2a,transparent:true,opacity:0.9,depthTest:false})); marker.renderOrder=5; group.add(marker);
  const exhaust=makeExhaust(); scene.add(exhaust.group);
  const enemy:Enemy={group,health:100,dead:false,speed:140+Math.random()*70,radius:20,target:randomTarget(),nextThink:0,hitFlash:0,marker,exhaust};
  enemies.push(enemy); hudTargets.textContent=String(enemies.filter(e=>!e.dead).length);
  try{
    const model=await loadPlaneDef(def); model.scale.multiplyScalar(4.5);
    model.traverse((obj)=>{ const mesh=obj as THREE.Mesh; if(mesh.isMesh&&mesh.material){ const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material]; mesh.material=mats.map((m)=>{ const c=(m as THREE.MeshStandardMaterial).clone(); if('emissive' in c){ (c as any).emissive=new THREE.Color(0x222222); (c as any).emissiveIntensity=0.2; } return c; }) as any; } });
    group.add(model);
    const box=new THREE.Box3().setFromObject(model); const size=new THREE.Vector3(); box.getSize(size); enemy.radius=Math.max(size.x,size.y,size.z)*0.55; marker.position.set(0,Math.max(10,size.y*0.8+4),0);
    exhaust.baseScale=Math.max(0.8,size.y*0.18); (exhaust.group as any).userData.tailOffset=new THREE.Vector3(0, box.min.y+size.y*0.45, box.max.z+0.8);
  }catch(err){ console.error(err); }
  return enemy;
}
function damageEnemy(enemy:Enemy,amount:number){ if(enemy.dead) return; enemy.health-=amount; enemy.hitFlash=0.12; if(enemy.health<=0) killEnemy(enemy); }
function killEnemy(enemy:Enemy){ if(enemy.dead) return; enemy.dead=true; score+=1; hudScore.textContent=String(score); spawnExplosion(enemy.group.position.clone(),1.6); scene.remove(enemy.group); scene.remove(enemy.exhaust.group); hudTargets.textContent=String(enemies.filter(e=>!e.dead).length); showMessage('TARGET DESTROYED',900); const def=PLANE_DEFS[Math.floor(Math.random()*PLANE_DEFS.length)]; window.setTimeout(()=>{ const idx=enemies.indexOf(enemy); if(idx>=0) enemies.splice(idx,1); spawnEnemy(def); },2500); }

function fireGun(){
  if(player.dead) return; const now=performance.now()/1000; if(now-lastShotTime<0.08) return; lastShotTime=now; muzzleFlashTimer=0.04; playGun();
  const {pos,dir}=getTurretMuzzleWorld(); const range=3000; const end=pos.clone().addScaledVector(dir,range);
  const ray=new THREE.Raycaster(pos,dir,0,range); const enemyMeshes:THREE.Object3D[]=[]; for(const e of enemies){ if(e.dead) continue; e.group.traverse((obj)=>{ if((obj as THREE.Mesh).isMesh) enemyMeshes.push(obj); }); }
  const hits=ray.intersectObjects(enemyMeshes,false); let hitPoint=end; let hitEnemy:Enemy|null=null;
  if(hits.length>0){ hitPoint=hits[0].point.clone(); const hitObj=hits[0].object; hitEnemy=enemies.find(en=>!en.dead && (en.group===hitObj || isDescendant(en.group,hitObj)))||null; }
  if(!hitEnemy){ let best=50; for(const e of enemies){ if(e.dead) continue; const toE=e.group.position.clone().sub(pos); const t=toE.dot(dir); if(t<0||t>range) continue; const closest=pos.clone().addScaledVector(dir,t); const d=closest.distanceTo(e.group.position); if(d<best){best=d; hitEnemy=e; hitPoint=e.group.position.clone(); } } }
  if(hitEnemy){ damageEnemy(hitEnemy,34); showHitmarker(); spawnExplosion(hitPoint.clone(),0.6); }
  const g=new THREE.BufferGeometry().setFromPoints([pos,hitPoint]); const m=tracerMat.clone(); m.opacity=0.9; const line=new THREE.Line(g,m); line.frustumCulled=false; scene.add(line); tracers.push({line,life:0.18,maxLife:0.18});
}
function updateTracers(dt:number){ for(let i=tracers.length-1;i>=0;i--){ const t=tracers[i]; t.life-=dt; (t.line.material as THREE.LineBasicMaterial).opacity=Math.max(0,t.life/t.maxLife); if(t.life<=0){ scene.remove(t.line); t.line.geometry.dispose(); (t.line.material as THREE.Material).dispose(); tracers.splice(i,1);} } }

let lastMissileTime = 0;
let missileHardpoint = 0;
let lastBarrageTime = 0;
let lastNukeTime = 0;
type Flare={mesh:THREE.Mesh; vel:THREE.Vector3; life:number; maxLife:number};
const flares:Flare[]=[];

function deployFlares(){
  if(player.dead) return;
  ensureAudio();
  const {pos} = getTurretMuzzleWorld();
  const back = new THREE.Vector3(0,0,1).applyQuaternion(player.group.quaternion);
  const right = new THREE.Vector3(1,0,0).applyQuaternion(player.group.quaternion);
  for(let i=0;i<8;i++){
    const geo=new THREE.SphereGeometry(0.5,6,6);
    const mat=new THREE.MeshBasicMaterial({color:i%2===0?0xffdd66:0xff8844, transparent:true, opacity:1, depthWrite:false});
    const mesh=new THREE.Mesh(geo,mat);
    mesh.position.copy(player.group.position).add(back.clone().multiplyScalar(6)).add(right.clone().multiplyScalar((i-3.5)*0.8));
    scene.add(mesh);
    flares.push({mesh, vel: back.clone().multiplyScalar(20 + Math.random()*10).add(new THREE.Vector3((Math.random()-0.5)*6,-2-Math.random()*3,(Math.random()-0.5)*6)), life:2.2+Math.random()*0.6, maxLife:2.8});
  }
  playFlare();
  showMessage('FLARES', 500);
}
function updateFlares(dt:number){
  for(let i=flares.length-1;i>=0;i--){
    const f=flares[i]; f.life-=dt; f.vel.y -= 2*dt; f.vel.multiplyScalar(0.98); f.mesh.position.addScaledVector(f.vel,dt);
    const t=Math.max(0,f.life/f.maxLife); (f.mesh.material as THREE.MeshBasicMaterial).opacity=t;
    f.mesh.scale.setScalar(1+(1-t)*1.5);
    if(f.life<=0){ scene.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as THREE.Material).dispose(); flares.splice(i,1); }
  }
}
function makeMissileMesh(){
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45,0.45,3.2,8), new THREE.MeshStandardMaterial({color:0x222222, metalness:0.5, roughness:0.5}));
  body.rotation.x = Math.PI/2; g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.45,1.0,8), new THREE.MeshStandardMaterial({color:0x444444, metalness:0.4, roughness:0.5}));
  nose.rotation.x = Math.PI/2; nose.position.z = -2.1; g.add(nose);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35,1.8,8), new THREE.MeshBasicMaterial({color:0xffaa33, transparent:true, opacity:0.0}));
  flame.rotation.x = -Math.PI/2; flame.position.z = 2.2; flame.name='flame'; g.add(flame);
  return g;
}
function pickClosestFrontEnemy(pos:THREE.Vector3, _dir:THREE.Vector3, exclude:Set<Enemy>){
  // Pick nearest alive enemy, preferring ones with fewer missiles already homing in.
  const incomingByEnemy = new Map<Enemy, number>();
  for(const m of missiles){ if(m.target && !m.target.dead) incomingByEnemy.set(m.target, (incomingByEnemy.get(m.target)||0)+1); }
  let target:Enemy|null=null; let bestScore=Infinity;
  for(const e of enemies){
    if(e.dead || exclude.has(e)) continue;
    const d = e.group.position.distanceTo(pos);
    const incoming = incomingByEnemy.get(e)||0;
    // Score balances distance and target saturation so salvos spread across planes.
    const score = d + incoming * 250;
    if(score < bestScore){ bestScore=score; target=e; }
  }
  return target;
}
function launchMissile(pos:THREE.Vector3, dir:THREE.Vector3, target:Enemy|null, speedBoost=250, trailScale=1){
  const g = makeMissileMesh();
  g.position.copy(pos);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1), dir.clone().normalize());
  scene.add(g);
  const now = performance.now()/1000;
  missiles.push({mesh:g, vel:dir.clone().multiplyScalar(Math.max(180, player.speed) + speedBoost), target, life:8, ignited:false, igniteAt: now + 0.2, guideAt: now + 0.55, trailScale});
}

function fireMissile(){
  if(player.dead) return;
  const now = performance.now()/1000;
  if(now-lastMissileTime < 0.15) return;
  lastMissileTime = now;
  const {pos, dir} = getTurretMuzzleWorld();
  // fire from under wings, alternating left/right
  const down = new THREE.Vector3(0,-1,0).applyQuaternion(player.group.quaternion);
  const right = new THREE.Vector3(1,0,0).applyQuaternion(player.group.quaternion);
  const side = (missileHardpoint++ % 2 === 0) ? 1 : -1;
  const launchPos = pos.clone()
    .add(down.multiplyScalar(1.8))
    .add(right.multiplyScalar(side * 5.5));
  const target = pickClosestFrontEnemy(launchPos, dir, new Set());
  launchMissile(launchPos, dir, target, 260);
  showMessage('MISSILE', 400); playMissile();
}

function fireMissileBarrage(){
  if(player.dead) return;
  const now = performance.now()/1000;
  if(now-lastBarrageTime < 4) return;
  lastBarrageTime = now;
  const {pos, dir} = getTurretMuzzleWorld();
  const down = new THREE.Vector3(0,-1,0).applyQuaternion(player.group.quaternion);
  const right = new THREE.Vector3(1,0,0).applyQuaternion(player.group.quaternion);
  const up = new THREE.Vector3(0,1,0).applyQuaternion(player.group.quaternion);
  const used = new Set<Enemy>();
  for(let i=0;i<500;i++){
    const row = Math.floor(i / 25);
    const col = i % 25;
    const side = (col - 12) * 1.2;
    const vertical = -(row % 2) * 0.8;
    const back = -row * 0.15;
    const launchPos = pos.clone()
      .add(down.clone().multiplyScalar(2.2 + Math.max(0, vertical)))
      .add(right.clone().multiplyScalar(side))
      .add(up.clone().multiplyScalar(vertical))
      .add(dir.clone().multiplyScalar(back));
    const target = pickClosestFrontEnemy(launchPos, dir, used);
    if(target) used.add(target);
    const spread = dir.clone()
      .add(right.clone().multiplyScalar((col - 12) * 0.003))
      .add(up.clone().multiplyScalar((row - 10) * 0.0015))
      .normalize();
    launchMissile(launchPos, spread, target, 320, 1.0);
  }
  showMessage('MISSILE BARRAGE (500)', 1200); playMissile(); noiseBurst(0.3,0.06);
}

type Nuke={mesh:THREE.Group; vel:THREE.Vector3; life:number};
const nukes:Nuke[]=[];
function dropNuke(){
  if(player.dead) return;
  const now=performance.now()/1000;
  if(now-lastNukeTime < 8) return;
  lastNukeTime = now;
  const down = new THREE.Vector3(0,-1,0).applyQuaternion(player.group.quaternion);
  const pos = player.group.position.clone().add(down.multiplyScalar(4));
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,5,10), new THREE.MeshStandardMaterial({color:0x445533, metalness:0.3, roughness:0.7}));
  body.rotation.x=Math.PI/2; g.add(body);
  const nose=new THREE.Mesh(new THREE.ConeGeometry(1.2,1.8,10), new THREE.MeshStandardMaterial({color:0x667755, metalness:0.3, roughness:0.7}));
  nose.rotation.x=Math.PI/2; nose.position.z=-3.2; g.add(nose);
  const tail=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.0,0.8,10), new THREE.MeshStandardMaterial({color:0x334422, metalness:0.3, roughness:0.7}));
  tail.rotation.x=Math.PI/2; tail.position.z=2.6; g.add(tail);
  const mark=new THREE.Mesh(new THREE.SphereGeometry(0.5,8,8), new THREE.MeshBasicMaterial({color:0xffdd33}));
  mark.position.set(0,1.0,0); g.add(mark);
  g.position.copy(pos);
  g.quaternion.copy(player.group.quaternion);
  scene.add(g);
  const vel = player.velocity.clone().add(down.multiplyScalar(20));
  nukes.push({mesh:g, vel, life:10});
  showMessage('NUKE DROPPED', 1000); beep(120,0.4,'sawtooth',0.05,-60);
}
function nukeExplosion(pos:THREE.Vector3){
  // massive explosion
  spawnExplosion(pos.clone(), 10);
  spawnExplosion(pos.clone().add(new THREE.Vector3(0,30,0)), 7);
  for(let i=0;i<14;i++){
    const p=pos.clone().add(new THREE.Vector3((Math.random()-0.5)*220, Math.random()*120, (Math.random()-0.5)*220));
    spawnExplosion(p, 2.8 + Math.random()*1.8);
  }
  // shockwave rings
  for(const r of [0,1]){
    const ringGeo=new THREE.RingGeometry(2,8,64);
    const ringMat=new THREE.MeshBasicMaterial({color:r===0?0xffdd88:0xff8844, transparent:true, opacity:0.9, side:THREE.DoubleSide, depthWrite:false});
    const ring=new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x=-Math.PI/2; ring.position.copy(pos); ring.position.y = 5 + r*2;
    scene.add(ring);
    (ring as any).life=2.8 + r*0.4; (ring as any).maxLife=2.8 + r*0.4; (ring as any).isShockwave=true;
    missileTrails.push(ring as any);
  }
  // rising fireball
  const fireGeo=new THREE.SphereGeometry(18, 16, 16);
  const fireMat=new THREE.MeshBasicMaterial({color:0xffcc66, transparent:true, opacity:0.85, depthWrite:false});
  const fire=new THREE.Mesh(fireGeo, fireMat);
  fire.position.copy(pos).add(new THREE.Vector3(0,10,0));
  scene.add(fire);
  (fire as any).life=2.2; (fire as any).maxLife=2.2; (fire as any).vel=new THREE.Vector3(0,45,0); (fire as any).isFireball=true;
  missileTrails.push(fire as any);
  // destroy everything
  for(const e of enemies){ if(!e.dead) killEnemy(e); }
  score += 0; // kills already count
  playExplosion(true); noiseBurst(1.8,0.28); beep(40,1.2,'sine',0.08,-20);
  showMessage('☢ NUKE DETONATED ☢', 1800);
}
function updateNukes(dt:number){
  for(let i=nukes.length-1;i>=0;i--){
    const n=nukes[i];
    n.life-=dt;
    n.vel.y -= 18*dt; // gravity
    n.vel.multiplyScalar(0.995);
    n.mesh.position.addScaledVector(n.vel,dt);
    // orient to velocity
    if(n.vel.lengthSq()>1){ n.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1), n.vel.clone().normalize()); }
    if(n.mesh.position.y < 2 || n.life<=0){
      nukeExplosion(n.mesh.position.clone());
      scene.remove(n.mesh); n.mesh.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); });
      nukes.splice(i,1);
    }
  }
}

function spawnTrail(pos:THREE.Vector3, color=0xff4422, scale=1){
  const geo=new THREE.SphereGeometry(0.6*scale,6,6);
  const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.9, depthWrite:false});
  const mesh=new THREE.Mesh(geo,mat);
  mesh.position.copy(pos);
  (mesh as any).vel = new THREE.Vector3((Math.random()-0.5)*0.5,(Math.random()-0.5)*0.5,(Math.random()-0.5)*0.5);
  (mesh as any).life = 0.6;
  (mesh as any).maxLife = 0.6;
  scene.add(mesh);
  missileTrails.push(mesh);
}
const missileTrails: THREE.Mesh[] = [];
function updateMissileTrails(dt:number){
  for(let i=missileTrails.length-1;i>=0;i--){
    const p:any = missileTrails[i];
    p.life -= dt;
    if(p.isShockwave){
      const t=Math.max(0,p.life/p.maxLife);
      const s = 1 + (1-t)*140;
      p.scale.set(s,s,s);
      p.material.opacity = t*0.8;
      if(p.life<=0){ scene.remove(p); p.geometry.dispose(); p.material.dispose(); missileTrails.splice(i,1); }
      continue;
    }
    if(p.isFireball){
      if(p.vel) p.position.addScaledVector(p.vel, dt);
      const t=Math.max(0,p.life/p.maxLife);
      p.material.opacity = t*0.85;
      const s = 1 + (1-t)*4;
      p.scale.setScalar(s);
      if(p.life<=0){ scene.remove(p); p.geometry.dispose(); p.material.dispose(); missileTrails.splice(i,1); }
      continue;
    }
    if(p.vel) p.position.addScaledVector(p.vel, dt);
    const t=Math.max(0,p.life/p.maxLife);
    p.material.opacity = t*0.8;
    p.scale.setScalar(1 + (1-t)*1.5);
    if(p.life<=0){ scene.remove(p); p.geometry.dispose(); p.material.dispose(); missileTrails.splice(i,1); }
  }
}

function updateMissiles(dt:number){
  const nowSec = performance.now()/1000;
  // Precompute incoming missile counts once per frame (avoids O(missiles*enemies*missiles)).
  const incomingByEnemy = new Map<Enemy, number>();
  for(const m of missiles){ if(m.target && !m.target.dead) incomingByEnemy.set(m.target, (incomingByEnemy.get(m.target)||0)+1); }
  for(let i=missiles.length-1;i>=0;i--){
    const m = missiles[i];
    m.life -= dt;
    if(!m.ignited && nowSec >= m.igniteAt){
      m.ignited = true;
      const flame = m.mesh.getObjectByName('flame') as THREE.Mesh | undefined;
      if(flame) (flame.material as THREE.MeshBasicMaterial).opacity = 0.95;
    }
    if(m.target && m.target.dead) m.target = null;
    // Auto-lock nearest air target (guided), but fly forward first before curving in.
    if(m.ignited){
      if(nowSec >= m.guideAt){
        let bestScore=Infinity;
        let best:Enemy|null=null;
        for(const e of enemies){
          if(e.dead) continue;
          const d=e.group.position.distanceTo(m.mesh.position);
          const incoming = incomingByEnemy.get(e)||0;
          const score = d + incoming * 220;
          if(score < bestScore){ bestScore=score; best=e; }
        }
        if(best) m.target = best;
        if(m.target){
          const desired = m.target.group.position.clone().sub(m.mesh.position).normalize();
          const currentDir = m.vel.clone().normalize();
          // Gentle homing: keep forward momentum, curve toward target.
          const turnRate = 2.2;
          const steer = desired.sub(currentDir).multiplyScalar(turnRate * dt);
          const newDir = currentDir.add(steer).normalize();
          const speed = Math.max(1300, m.vel.length());
          m.vel.copy(newDir).multiplyScalar(speed);
          m.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1), newDir);
        }
      } else {
        // brief straight boost phase after ignition
        const forward = m.vel.clone().normalize();
        m.vel.copy(forward).multiplyScalar(Math.max(1300, m.vel.length()));
        m.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1), forward);
      }
    } else {
      // before ignition, just coast forward with slight drop
      m.vel.y -= 2*dt;
      m.vel.multiplyScalar(0.999);
    }
    m.mesh.position.addScaledVector(m.vel, dt);
    // trail only after ignition
    if(m.ignited){
      spawnTrail(m.mesh.position.clone(), 0xff3311, 1.4*m.trailScale);
      spawnTrail(m.mesh.position.clone().add(new THREE.Vector3((Math.random()-0.5)*0.4,(Math.random()-0.5)*0.4,(Math.random()-0.5)*0.4)), 0xffaa44, 1.0*m.trailScale);
    }

    // hit check
    let hit=false;
    for(const e of enemies){
      if(e.dead) continue;
      if(m.mesh.position.distanceTo(e.group.position) < Math.max(22, e.radius)){
        damageEnemy(e, 100);
        spawnExplosion(e.group.position.clone(), 2.8*m.trailScale);
        hit=true; break;
      }
    }
    if(hit || m.life<=0 || m.mesh.position.y < 0){
      if(!hit) spawnExplosion(m.mesh.position.clone(), 0.9*m.trailScale);
      scene.remove(m.mesh);
      m.mesh.traverse((obj:any)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); });
      missiles.splice(i,1);
    }
  }
}

function updateEnemies(dt:number, now:number){
  for(const e of enemies){ if(e.dead) continue;
    const toTarget=e.target.clone().sub(e.group.position); const dist=toTarget.length();
    if(dist<180 || now>e.nextThink){ if(Math.random()<0.35){ e.target.copy(player.group.position).add(new THREE.Vector3((Math.random()-0.5)*900,(Math.random()-0.2)*400,(Math.random()-0.5)*900)); e.target.y=clamp(e.target.y,220,1600);} else { e.target.copy(randomTarget()); } e.nextThink=now+2+Math.random()*3; }
    const desired=toTarget.normalize(); const qDesired=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1), desired.lengthSq()>0.0001?desired:new THREE.Vector3(0,0,-1));
    e.group.quaternion.slerp(qDesired, 1-Math.exp(-0.9*dt));
    if(e.group.position.y<120){ e.target.y=500+Math.random()*400; e.nextThink=Math.min(e.nextThink, now+0.5); }
    const moveDir=new THREE.Vector3(0,0,-1).applyQuaternion(e.group.quaternion); e.group.position.addScaledVector(moveDir,e.speed*dt);
    e.group.position.y=clamp(e.group.position.y,80,2600);
    const ex= e.exhaust; if(ex&&ex.group){ const power=clamp(e.speed/220,0.2,1); const tail=(ex.group as any).userData.tailOffset as THREE.Vector3|undefined; if(tail){ const tailWorld=tail.clone().applyMatrix4(e.group.matrixWorld); updateExhaust(ex,dt,power,tailWorld,e.group.quaternion); } }
  }
}

function crashPlayer(){ if(player.dead) return; player.dead=true; player.speed=0; player.throttle=0; player.velocity.set(0,0,0); spawnExplosion(player.group.position.clone(),1.6); if(player.model) player.model.visible=false; turretPivot.visible=false; playerExhaust.group.visible=false; showMessage('CRASHED<br><small>Press R to reset</small>',999999); }
function updatePlayer(dt:number){
  if(player.dead) return;
  if(keys['ShiftLeft']||keys['ShiftRight']||keys['ArrowUp']) player.throttle += dt*0.35;
  if(keys['ControlLeft']||keys['ControlRight']||keys['ArrowDown']) player.throttle -= dt*0.35;
  player.throttle=clamp(player.throttle,0,1);
  const afterburner = !!keys['KeyZ'] && !player.gearDown;
  const maxSpeed=player.gearDown?420:(afterburner?2600:520);
  if(afterburner) player.throttle = 1;
  player.speed=damp(player.speed, maxSpeed*player.throttle, afterburner?4.5:1.2, dt);
  const pitchInput=(keys['KeyS']?1:0)-(keys['KeyW']?1:0); const rollInput=(keys['KeyD']?1:0)-(keys['KeyA']?1:0); const yawInput=(keys['KeyE']?1:0)-(keys['KeyQ']?1:0);
  const speedFactor=clamp(player.speed/260,0.45,1.2); const q=player.group.quaternion;
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), pitchInput*1.1*speedFactor*dt));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), -rollInput*1.9*speedFactor*dt));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), -yawInput*0.55*speedFactor*dt)); q.normalize();
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion);
  const stallSpeed = 130;
  const speedRatio = clamp(player.speed / stallSpeed, 0, 1);
  const gravity = 26;
  const lift = gravity * speedRatio * speedRatio;
  // stall: nose drops and plane sinks
  if (player.speed < stallSpeed && player.group.position.y > 20) {
    const stallFactor = 1 - speedRatio;
    const noseDrop = stallFactor * 0.7 * dt;
    player.group.rotateX(noseDrop);
    // diving converts some altitude loss into speed (glide)
    const dive = clamp(-forward.y, 0, 1);
    player.speed = clamp(player.speed + dive * 22 * dt - stallFactor * 5 * dt, 0, maxSpeed);
  }
  player.velocity.copy(forward).multiplyScalar(player.speed);
  // apply net sink when under stall speed (lift cancels gravity at/above stall)
  if (player.group.position.y > 3) {
    player.velocity.y += (lift - gravity) * dt;
    if (player.velocity.y < -110) player.velocity.y = -110;
  } else {
    player.velocity.y = Math.max(0, player.velocity.y);
  }
  player.group.position.addScaledVector(player.velocity,dt);
  player.group.position.y=Math.min(player.group.position.y,5000);
  // Turret fixed to nose direction (no mouse aim)
  player.turretYaw = 0;
  player.turretPitch = 0;
  turretPivot.rotation.y = 0;
  turretPivot.rotation.x = 0;
  if(keys['Space']) fireGun();
  if(keys['KeyM']) fireMissile();
  if(muzzleFlashTimer>0){ muzzleFlashTimer-=dt; (muzzleFlash.material as THREE.MeshBasicMaterial).opacity=Math.max(0,muzzleFlashTimer/0.04);} else { (muzzleFlash.material as THREE.MeshBasicMaterial).opacity=0; }
  // building collision
  const pos = player.group.position;
  const r = 10;
  for (const box of buildingColliders) {
    if (pos.x < box.min.x-r || pos.x > box.max.x+r || pos.z < box.min.z-r || pos.z > box.max.z+r || pos.y < box.min.y-r || pos.y > box.max.y+r) continue;
    crashPlayer(); return;
  }
  // ground/landing
  if(player.group.position.y < 2.5){
    const gentle = Math.abs(forward.y) < 0.35;
    if(player.speed*3.6 < 260 && gentle){ player.group.position.y=2.5; const e=new THREE.Euler().setFromQuaternion(player.group.quaternion,'YXZ'); if(!(keys['KeyW'])) e.x*=0.85; e.z*=0.85; player.group.quaternion.setFromEuler(e); if(player.throttle<0.15) player.speed=damp(player.speed,0,1.5,dt); }
    else { crashPlayer(); return; }
  }
}

const clock=new THREE.Clock();
function updateCamera(dt:number){
  if(player.dead){ const crashPos=player.group.position.clone(); camera.position.lerp(crashPos.clone().add(new THREE.Vector3(0,60,120)),1-Math.exp(-1.5*dt)); camera.up.lerp(new THREE.Vector3(0,1,0),1-Math.exp(-2*dt)); camera.lookAt(crashPos); camera.fov=damp(camera.fov,60,2,dt); camera.updateProjectionMatrix(); return; }
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion); const up=new THREE.Vector3(0,1,0).applyQuaternion(player.group.quaternion);
  const speedT=clamp((player.speed-90)/430,0,1); camera.fov=damp(camera.fov,lerp(60,72,speedT),2.5,dt); camera.updateProjectionMatrix();
  if(player.cameraMode==='cockpit'){ const camPos=player.group.position.clone().add(up.clone().multiplyScalar(2.2)).add(forward.clone().multiplyScalar(4.5)); camera.position.lerp(camPos,1-Math.exp(-8*dt)); camera.up.lerp(up,1-Math.exp(-6*dt)); camera.lookAt(player.group.position.clone().add(forward.clone().multiplyScalar(120)).add(up.clone().multiplyScalar(1.2))); }
  else { const dist=player.def.cameraDistance+speedT*4; const height=player.def.cameraHeight+speedT*1.2; const desired=player.group.position.clone().add(forward.clone().multiplyScalar(-dist)).add(up.clone().multiplyScalar(height)); camera.position.lerp(desired,1-Math.exp(-4.5*dt)); const lookAt=player.group.position.clone().add(forward.clone().multiplyScalar(60)).add(up.clone().multiplyScalar(2)); const targetCam=camera.clone(); targetCam.position.copy(camera.position); targetCam.up.copy(up); targetCam.lookAt(lookAt); camera.quaternion.slerp(targetCam.quaternion,1-Math.exp(-6*dt)); }
}
function drawRadar(){ const c=document.getElementById('radar') as HTMLCanvasElement|null; if(!c) return; const ctx=c.getContext('2d'); if(!ctx) return; const w=c.width,h=c.height,cx=w/2,cy=h/2,r=Math.min(w,h)/2-6; ctx.clearRect(0,0,w,h); ctx.fillStyle='rgba(0,20,10,0.55)'; ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(120,255,180,0.35)'; ctx.lineWidth=1; ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.arc(cx,cy,r*0.5,0,Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx-r,cy); ctx.lineTo(cx+r,cy); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx,cy+r); ctx.stroke(); const range=3000; const forward=new THREE.Vector3(0,0,-1).applyQuaternion(player.group.quaternion); const heading=Math.atan2(forward.x,-forward.z); function toRadar(wx:number,wz:number){ const dx=wx-player.group.position.x; const dz=wz-player.group.position.z; const cos=Math.cos(-heading); const sin=Math.sin(-heading); const rx=dx*cos-dz*sin; const rz=dx*sin+dz*cos; return {x:cx+(rx/range)*r, y:cy+(rz/range)*r}; } for(const e of enemies){ if(e.dead) continue; const p=toRadar(e.group.position.x,e.group.position.z); const dx=p.x-cx,dy=p.y-cy; const d=Math.sqrt(dx*dx+dy*dy); let px=p.x,py=p.y; if(d>r-4){px=cx+dx/d*(r-4); py=cy+dy/d*(r-4);} ctx.fillStyle='#ff5a4a'; ctx.beginPath(); ctx.arc(px,py,3.5,0,Math.PI*2); ctx.fill(); } ctx.fillStyle='#7fffd4'; ctx.beginPath(); ctx.moveTo(cx,cy-6); ctx.lineTo(cx-4,cy+5); ctx.lineTo(cx+4,cy+5); ctx.closePath(); ctx.fill(); }
function updateHUD(){ hudSpeed.textContent=String(Math.round(player.speed*3.6)); hudAlt.textContent=String(Math.max(0,Math.round(player.group.position.y))); hudThrottle.style.width=`${Math.round(player.throttle*100)}%`; hudTargets.textContent=String(enemies.filter(e=>!e.dead).length); drawRadar(); }
function onResize(){ camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth,window.innerHeight); composer.setSize(window.innerWidth,window.innerHeight); bloom.setSize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', onResize);










function addWaterPoly(pts: [number,number][], mat: THREE.Material, y=0.3) {
  const shape = new THREE.Shape();
  pts.forEach((p,i)=>{ if(i===0) shape.moveTo(p[0], -p[1]); else shape.lineTo(p[0], -p[1]); });
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI/2; mesh.position.y = y; mesh.receiveShadow=true; scene.add(mesh);
}


function addRoadSeg(a:THREE.Vector2,b:THREE.Vector2,width:number,mat:THREE.Material,y=0.6){
  const dir=b.clone().sub(a); const len=dir.length(); if(len<0.5) return;
  const nx=-dir.y/len*(width/2), nz=dir.x/len*(width/2);
  const verts=new Float32Array([a.x-nx,y,a.y-nz,b.x-nx,y,b.y-nz,b.x+nx,y,b.y+nz,a.x-nx,y,a.y-nz,b.x+nx,y,b.y+nz,a.x+nx,y,a.y+nz]);
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(verts,3)); geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,mat); m.receiveShadow=true; scene.add(m);
}
function generateCity(){
  mapCenterLon = 0; mapCenterLat = 0;
  const waterMat = new THREE.MeshStandardMaterial({color:0x7c8a74, roughness:1, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1});
  const parkMat = new THREE.MeshStandardMaterial({color:0x5f7a55, roughness:1, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2});
  const roadMat = new THREE.MeshStandardMaterial({color:0x3f4448, roughness:0.95, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3});
  const runwayMat = new THREE.MeshStandardMaterial({color:0x2f3338, roughness:0.9, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4});
  const shoulderMat = new THREE.MeshStandardMaterial({color:0x5a6066, roughness:1, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3});
  const lineMat = new THREE.MeshBasicMaterial({color:0xffffff, polygonOffset:true, polygonOffsetFactor:-5, polygonOffsetUnits:-5});
  const darkMat = new THREE.MeshStandardMaterial({color:0x8f98a1, roughness:0.85, metalness:0.1});
  const glassMat = new THREE.MeshStandardMaterial({color:0x9fb6c8, roughness:0.25, metalness:0.35});

  // --- Water areas (defined) ---
  // Ocean/bay south
  addWaterPoly([[-12000,-1200],[ -6000,-1200],[-4000,-900],[-2500,-700],[-1200,-500],[0,-450],[1500,-500],[3000,-600],[5000,-700],[7000,-900],[9000,-1200],[12000,-1200],[12000,12000],[-12000,12000]], waterMat, 0.3);
  // River through city
  addWaterPoly([[1200,-1200],[1600,-1200],[1800,-2500],[2200,-4500],[2000,-7000],[2400,-12000],[1800,-12000],[1400,-7000],[1600,-4500],[1200,-2500]], waterMat, 0.3);
  // Small lake
  addWaterPoly([[-4500,-4200],[-3600,-4500],[-3000,-4200],[-3200,-3600],[-4000,-3400],[-4700,-3700]], waterMat, 0.3);

  // --- Parks ---
  [[[-1200,-2200],[-400,-2200],[-400,-1500],[-1200,-1500]],
   [[2500,-3500],[3400,-3500],[3400,-2600],[2500,-2600]],
   [[-5200,-6200],[-4400,-6200],[-4400,-5400],[-5200,-5400]]].forEach(p=>addWaterPoly(p, parkMat, 0.8));

  // --- Roads ---
  let roadCount=0;
  for(let x=-8500; x<=8500; x+=800){ addRoadSeg(new THREE.Vector2(x,-8500), new THREE.Vector2(x,-1400), 8, roadMat, 0.6); roadCount++; if(roadCount>1600) break; }
  for(let z=-8500; z<=-1400; z+=800){ addRoadSeg(new THREE.Vector2(-8500,z), new THREE.Vector2(8500,z), 8, roadMat, 0.6); roadCount++; if(roadCount>2400) break; }
  // main avenues
  [[-8500,-3000,8500,-3000,16],[ -8500,-5000,8500,-5000,14],[0,-8500,0,-1400,16],[3000,-8500,3000,-1400,14],[-3000,-8500,-3000,-1400,14]].forEach(a=>addRoadSeg(new THREE.Vector2(a[0],a[1]),new THREE.Vector2(a[2],a[3]),a[4],roadMat,0.65));

  // --- Airport / Runway (clear) ---
  // runway surface
  const rStart = new THREE.Vector2(-2400, -3000); // place on land north of water
  const rEnd   = new THREE.Vector2( 1000, -3000);
  // concrete pad
  addRoadSeg(rStart.clone().add(new THREE.Vector2(-100,0)), rEnd.clone().add(new THREE.Vector2(100,0)), 140, shoulderMat, 0.7);
  addRoadSeg(rStart, rEnd, 80, runwayMat, 0.75);
  // centerline dashes
  const rDir=rEnd.clone().sub(rStart); const rLen=rDir.length(); const rN=rDir.clone().divideScalar(rLen);
  for(let d=140; d<rLen-140; d+=100){ const a=rStart.clone().add(rN.clone().multiplyScalar(d)); const b=rStart.clone().add(rN.clone().multiplyScalar(d+45)); addRoadSeg(a,b,4,lineMat,0.85); }
  // threshold marks
  for(const endPt of [rStart.clone().add(rN.clone().multiplyScalar(70)), rEnd.clone().add(rN.clone().multiplyScalar(-70))]){
    const perp=new THREE.Vector2(-rN.y,rN.x);
    for(let i=-6;i<=6;i++){ if(i===0) continue; const c=endPt.clone().add(perp.clone().multiplyScalar(i*5)); addRoadSeg(c.clone().add(rN.clone().multiplyScalar(-14)), c.clone().add(rN.clone().multiplyScalar(14)), 3, lineMat, 0.85); }
  }
  // taxiway to terminal
  addRoadSeg(new THREE.Vector2(-1200,-2920), new THREE.Vector2(-300,-2920), 22, roadMat, 0.72);
  // terminal / tower
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(160,20,60), new THREE.MeshStandardMaterial({color:0xb8c2cc, roughness:0.6}));
  terminal.position.set(-700,10,-3100); scene.add(terminal);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(6,8,50,10), new THREE.MeshStandardMaterial({color:0xd0d7dd, roughness:0.5}));
  tower.position.set(-450,25,-3180); scene.add(tower);

  // --- Buildings (instanced, varied realistic materials) ---
  const geo=new THREE.BoxGeometry(1,1,1);
  const makeWindowTex = () => {
    const c=document.createElement('canvas'); c.width=64; c.height=128; const ctx=c.getContext('2d')!;
    ctx.fillStyle='#8fa0ad'; ctx.fillRect(0,0,64,128);
    for(let y=6;y<128;y+=14){ for(let x=4;x<64;x+=12){
      const lit=Math.random()>0.35;
      ctx.fillStyle=lit?'#cfe6ff':'#5f7f96';
      ctx.fillRect(x,y,7,9);
      ctx.strokeStyle='rgba(40,50,60,0.6)'; ctx.strokeRect(x,y,7,9);
    }}
    const tex=new THREE.CanvasTexture(c); tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(1,2); tex.colorSpace=THREE.SRGBColorSpace; return tex;
  };
  const windowTex = makeWindowTex();
  const mats=[
    new THREE.MeshStandardMaterial({color:0xb7c1c9,roughness:0.82,metalness:0.08}),
    new THREE.MeshStandardMaterial({color:0x8f9aa3,roughness:0.9,metalness:0.05}),
    new THREE.MeshStandardMaterial({color:0x9fb6c8,roughness:0.25,metalness:0.35, map:windowTex, emissive:new THREE.Color(0x223344), emissiveIntensity:0.15}),
    new THREE.MeshStandardMaterial({color:0xc8b9a5,roughness:0.95,metalness:0.03}),
  ];
  const total=9000; const perMat=Math.ceil(total/mats.length);
  const insts=mats.map(m=>{ const inst=new THREE.InstancedMesh(geo,m,perMat); inst.instanceMatrix.setUsage(THREE.StaticDrawUsage); inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(perMat*3),3); inst.castShadow=true; inst.receiveShadow=true; scene.add(inst); return inst; });
  const counts=[0,0,0,0]; const dummy=new THREE.Object3D();
  const colorTmp=new THREE.Color();
  function isWaterArea(x:number,z:number){
    if(z > -1200 && z < 12000){ // south ocean area, but keep a peninsula
      // peninsula land
      if(x>-2600 && x<1200 && z>-700 && z<1000) return false;
      // island land
      if(x>2200 && x<5200 && z>700 && z<2200) return false;
      return true;
    }
    // river
    if(x>1200 && x<2400 && z<-1200 && z>-7600) {
      // rough river band
      if(x>1400 && x<2100) return true;
    }
    // lake
    if(x>-4700 && x<-3000 && z>-4500 && z<-3400) return true;
    return false;
  }
  // island/peninsula land masses (draw as land on top of water)
  addWaterPoly([[-2600,-700],[-1200,-500],[0,-450],[1200,-100],[1000,400],[600,700],[0,900],[-800,1000],[-1600,900],[-2200,500],[-2600,100]], new THREE.MeshStandardMaterial({color:0x7c8a74, roughness:1, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}), 0.5);
  addWaterPoly([[2500,800],[3500,600],[4500,700],[5200,1100],[5000,1700],[4200,2100],[3200,2200],[2400,1900],[2000,1400],[2200,1000]], new THREE.MeshStandardMaterial({color:0x7c8a74, roughness:1, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}), 0.5);

  for(let i=0;i<total;i++){
    const x=(Math.random()-0.5)*17000;
    const z=-9000 + Math.random()*14000; // mostly on north land + some south island
    if(isWaterArea(x,z)) continue;
    // keep runway/airport clear
    if(x>-2600 && x<1200 && z>-3300 && z<-2700) continue;
    const distDowntown=Math.hypot(x-0, z+3500);
    const downtown=distDowntown<1800;
    const mid=distDowntown<4500;
    let h=10+Math.random()*25; if(mid) h=18+Math.random()*55; if(downtown) h=45+Math.random()*180;
    if(z>600) h=12+Math.random()*40; // island buildings smaller
    const w=12+Math.random()*28; const d=12+Math.random()*28;
    const mi = downtown ? (Math.random()<0.55?2:Math.floor(Math.random()*mats.length)) : Math.floor(Math.random()*mats.length);
    if(counts[mi]>=perMat) continue;
    dummy.position.set(x,h/2,z); dummy.scale.set(w,h,d); dummy.rotation.y=Math.random()*Math.PI; dummy.updateMatrix();
    const idx = counts[mi];
    insts[mi].setMatrixAt(idx, dummy.matrix);
    // slight per-building color variation
    const v = 0.85 + Math.random()*0.3;
    colorTmp.setRGB(v, v, v* (mi===3 ? 0.95 : 1.0));
    insts[mi].setColorAt(idx, colorTmp);
    counts[mi]++;
    if (buildingColliders.length < 4000 && Math.random() < 0.5) buildingColliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x,h/2,z), new THREE.Vector3(w*0.85,h,d*0.85)));
  }
  for(let m=0;m<mats.length;m++){ insts[m].count=counts[m]; insts[m].instanceMatrix.needsUpdate=true; if(insts[m].instanceColor) insts[m].instanceColor.needsUpdate=true; }
}

function animate(){ requestAnimationFrame(animate); const dt=Math.min(clock.getDelta(),0.05); const now=performance.now()/1000; updatePlayer(dt); updateEnemies(dt,now); updateTracers(dt); updateMissiles(dt); updateMissileTrails(dt); updateFlares(dt); updateNukes(dt); updateExplosions(dt);
  // follow shadows to player
  sunLight.position.set(player.group.position.x+800, 1200, player.group.position.z+600);
  sunLight.target.position.copy(player.group.position);
  sunLight.target.updateMatrixWorld();
  if(playerExhaust.group.visible && !player.dead){
    const afterburner = !!keys['KeyZ'] && !player.gearDown;
    const power = clamp((player.throttle*0.7 + (player.speed/520)*0.3) + (afterburner?0.6:0), 0.18, 1.6);
    let tail = (playerExhaust.group as any).userData.tailOffset as THREE.Vector3 | undefined;
    if (!tail) tail = new THREE.Vector3(0, 0, 7);
    const tailWorld = tail.clone().applyMatrix4(player.group.matrixWorld);
    updateExhaust(playerExhaust, dt, power, tailWorld, player.group.quaternion);
  }
  updateCamera(dt); updateHUD(); updateEngineSound(); composer.render(); }

async function init(){
  showMessage('LOADING CITY...',999999);
  try { generateCity(); } catch(err){ console.error(err); }
  const s=getSpawnPoint(); player.group.position.copy(s.pos); player.group.quaternion.copy(s.quat);
  player.speed=0; player.throttle=0; player.velocity.set(0,0,0);
  await switchPlane(0);
  const spawnPromises: Promise<any>[] = [];
  for(let i=0;i<500;i++){
    const def = PLANE_DEFS[i % PLANE_DEFS.length];
    const angle = Math.random() * Math.PI * 2;
    // dense in middle, some spread far
    const r = Math.random() < 0.55 ? (Math.random()*3500) : (3500 + Math.random()*9000);
    const pos = new THREE.Vector3(
      player.group.position.x + Math.cos(angle)*r,
      250 + Math.random()*1600,
      player.group.position.z + Math.sin(angle)*r
    );
    spawnPromises.push(spawnEnemy(def, pos));
  }
  await Promise.all(spawnPromises);
  hudTargets.textContent=String(enemies.filter(e=>!e.dead).length);
  showMessage('CITY AIRSPACE<br><small>Click to capture mouse • Start on airport runway</small>',4000);
  animate();
}
init().catch((err)=>{ console.error(err); showMessage('FAILED TO START',999999); });
