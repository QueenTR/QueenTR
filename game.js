import * as THREE from "https://unpkg.com/three@0.163.0/build/three.module.js";
import { PointerLockControls } from "https://unpkg.com/three@0.163.0/examples/jsm/controls/PointerLockControls.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 15, 100);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 8, 0);

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
document.body.appendChild(renderer.domElement);

const light = new THREE.HemisphereLight(0xffffff, 0x667788, 1.1);
scene.add(light);

const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.set(16, 30, 8);
scene.add(sun);

const controls = new PointerLockControls(camera, document.body);
scene.add(controls.object);

const overlay = document.getElementById("overlay");
const startBtn = document.getElementById("startBtn");
const hud = document.getElementById("hud");
const hpEl = document.getElementById("hp");
const scoreEl = document.getElementById("score");

const keys = {};
let hp = 100;
let score = 0;

const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();
let canJump = false;
let gameOver = false;
const gravity = 35;
const moveSpeed = 11;

const chunkSize = 30;
const blockSize = 1;
const blocks = new Map();
const collidable = [];

const blockGeo = new THREE.BoxGeometry(blockSize, blockSize, blockSize);
const grassMat = new THREE.MeshLambertMaterial({ color: 0x53a653 });
const dirtMat = new THREE.MeshLambertMaterial({ color: 0x7c4f30 });
const stoneMat = new THREE.MeshLambertMaterial({ color: 0x8c8c8c });

function keyFromPos(x, y, z) {
  return `${x}|${y}|${z}`;
}

function addBlock(x, y, z, material = grassMat) {
  const k = keyFromPos(x, y, z);
  if (blocks.has(k)) return;
  const mesh = new THREE.Mesh(blockGeo, material);
  mesh.position.set(x, y, z);
  mesh.userData.isBlock = true;
  scene.add(mesh);
  blocks.set(k, mesh);
  collidable.push(mesh);
}

function removeBlock(mesh) {
  const { x, y, z } = mesh.position;
  const k = keyFromPos(x, y, z);
  if (!blocks.has(k)) return;
  scene.remove(mesh);
  blocks.delete(k);
  const idx = collidable.indexOf(mesh);
  if (idx >= 0) collidable.splice(idx, 1);
}

function generateWorld() {
  for (let x = -chunkSize; x <= chunkSize; x++) {
    for (let z = -chunkSize; z <= chunkSize; z++) {
      const noise = Math.floor((Math.sin(x * 0.32) + Math.cos(z * 0.28)) * 1.8);
      const groundY = noise;
      for (let y = -3; y <= groundY; y++) {
        const mat = y === groundY ? grassMat : y > -2 ? dirtMat : stoneMat;
        addBlock(x, y, z, mat);
      }
    }
  }
}

generateWorld();

const enemyGeo = new THREE.BoxGeometry(0.9, 1.6, 0.9);
const enemyMat = new THREE.MeshLambertMaterial({ color: 0xaa2222 });
const enemies = [];

function spawnEnemy() {
  const enemy = new THREE.Mesh(enemyGeo, enemyMat.clone());
  enemy.position.set((Math.random() - 0.5) * 30, 6, (Math.random() - 0.5) * 30);
  enemy.userData.hp = 3;
  enemy.userData.speed = 1.6 + Math.random();
  scene.add(enemy);
  enemies.push(enemy);
}

for (let i = 0; i < 8; i++) spawnEnemy();

const raycaster = new THREE.Raycaster();

function shoot() {
  if (!controls.isLocked || gameOver) return;
  raycaster.setFromCamera({ x: 0, y: 0 }, camera);

  const enemyHits = raycaster.intersectObjects(enemies, false);
  if (enemyHits.length > 0 && enemyHits[0].distance < 22) {
    const enemy = enemyHits[0].object;
    enemy.userData.hp -= 1;
    enemy.material.color.offsetHSL(0, 0, -0.05);
    if (enemy.userData.hp <= 0) {
      scene.remove(enemy);
      enemies.splice(enemies.indexOf(enemy), 1);
      score += 10;
      scoreEl.textContent = score;
      spawnEnemy();
    }
    return;
  }

  const hits = raycaster.intersectObjects(collidable, false);
  if (hits.length > 0 && hits[0].distance < 7) {
    removeBlock(hits[0].object);
  }
}

function placeBlock() {
  if (!controls.isLocked || gameOver) return;
  raycaster.setFromCamera({ x: 0, y: 0 }, camera);
  const hits = raycaster.intersectObjects(collidable, false);
  if (hits.length === 0 || hits[0].distance > 7) return;

  const hit = hits[0];
  const normal = hit.face.normal.clone();
  const p = hit.object.position.clone().add(normal);
  addBlock(Math.round(p.x), Math.round(p.y), Math.round(p.z), grassMat);
}

function checkGrounded() {
  raycaster.set(controls.object.position, new THREE.Vector3(0, -1, 0));
  const intersects = raycaster.intersectObjects(collidable, false);
  return intersects.length > 0 && intersects[0].distance < 1.8;
}

function updatePlayer(delta) {
  if (!controls.isLocked || gameOver) return;

  direction.set(0, 0, 0);
  if (keys.KeyW) direction.z -= 1;
  if (keys.KeyS) direction.z += 1;
  if (keys.KeyA) direction.x -= 1;
  if (keys.KeyD) direction.x += 1;
  direction.normalize();

  velocity.x = direction.x * moveSpeed;
  velocity.z = direction.z * moveSpeed;
  velocity.y -= gravity * delta;

  controls.moveRight(velocity.x * delta);
  controls.moveForward(velocity.z * delta);
  controls.object.position.y += velocity.y * delta;

  canJump = checkGrounded();
  if (canJump && velocity.y < 0) {
    velocity.y = 0;
  }

  if (controls.object.position.y < -15) {
    hp = 0;
    endGame();
  }
}

function updateEnemies(delta) {
  if (gameOver) return;

  for (const enemy of enemies) {
    const toward = controls.object.position.clone().sub(enemy.position);
    toward.y = 0;
    const dist = toward.length();
    toward.normalize();

    enemy.position.addScaledVector(toward, enemy.userData.speed * delta);

    if (dist < 1.2) {
      hp -= 20 * delta;
      hpEl.textContent = Math.max(0, Math.floor(hp));
      if (hp <= 0) {
        endGame();
        break;
      }
    }
  }
}

function endGame() {
  if (gameOver) return;
  gameOver = true;
  controls.unlock();
  overlay.style.display = "grid";
  overlay.innerHTML = `<div><h1>Oyun Bitti</h1><p>Skorun: ${score}</p><button id="restartBtn">Yeniden Başlat</button></div>`;
  document.getElementById("restartBtn").addEventListener("click", () => window.location.reload());
}

startBtn.addEventListener("click", () => {
  overlay.style.display = "none";
  hud.classList.remove("hidden");
  controls.lock();
});

window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (e.code === "Space" && canJump) {
    velocity.y = 11;
    canJump = false;
  }
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

window.addEventListener("mousedown", (e) => {
  if (e.button === 0) shoot();
  if (e.button === 2) placeBlock();
});

window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

function loop() {
  const delta = Math.min(clock.getDelta(), 0.05);
  updatePlayer(delta);
  updateEnemies(delta);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

loop();
