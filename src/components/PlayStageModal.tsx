import { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Download,
  FileCheck2,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CatalogItem, ConsoleState, PackageFormat, SaveProgressSlot } from '../types/ps3';
import { buildWebmanCommandUrl } from '../utils/libraryEngine';
import { computeSha1Hex } from '../utils/pkgParser';
import { formatGamepadShortName, pollConnectedGamepad } from '../utils/gamepadController';

export type ArcadeMode = 'shooter' | 'breaker' | 'snake';

interface PlayStageModalProps {
  item: CatalogItem;
  format: PackageFormat;
  consoleState: ConsoleState;
  saveSlot: SaveProgressSlot | undefined;
  accentBtnClass: string;
  accentHex: string;
  onClose: () => void;
  onSaveProgress: (item: CatalogItem, progressPercent: number, checkpointLabel: string) => void;
  onQueueDownload: (item: CatalogItem, format: PackageFormat) => void;
}

const CANVAS_W = 480;
const CANVAS_H = 300;

function playSynthTone(enabled: boolean, freq: number, duration = 0.06, type: OscillatorType = 'triangle') {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    setTimeout(() => void ctx.close().catch(() => undefined), 150);
  } catch {
    // Ignore audio context restrictions
  }
}

function defaultPs3MountPath(item: CatalogItem, format: PackageFormat): string {
  if (item.sourceNote.startsWith('/')) return item.sourceNote;
  const slug =
    item.title
      .replace(/[^A-Za-z0-9_.-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || item.titleId;
  if (item.category === 'retro' || format === 'ROM') return `/dev_hdd0/ROMS/${slug}.zip`;
  if (item.category === 'classics' || format === 'PS2BIN') {
    return `/net0/PS2ISO/${slug}.${format === 'PS2BIN' ? 'bin' : 'iso'}`;
  }
  return `/net0/PS3ISO/${slug}.iso`;
}

export function PlayStageModal({
  item,
  format,
  consoleState,
  saveSlot,
  accentBtnClass,
  accentHex,
  onClose,
  onSaveProgress,
  onQueueDownload,
}: PlayStageModalProps) {
  const initialMode: ArcadeMode =
    item.arcadeGameId ??
    (item.category === 'retro' ? 'breaker' : item.category === 'classics' ? 'snake' : 'shooter');

  const [mode, setMode] = useState<ArcadeMode>(initialMode);
  const [paused, setPaused] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [gameOver, setGameOver] = useState(false);
  const [restartSeed, setRestartSeed] = useState(0);

  const [mountPath, setMountPath] = useState(() => defaultPs3MountPath(item, format));
  const [mountingPs3, setMountingPs3] = useState(false);
  const [mountStatus, setMountStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [localRomInfo, setLocalRomInfo] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [padLabel, setPadLabel] = useState<string | null>(() => {
    const pad = pollConnectedGamepad();
    return pad ? formatGamepadShortName(pad.id) : null;
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const scoreRef = useRef(0);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  useEffect(() => {
    const syncPad = () => {
      const pad = pollConnectedGamepad();
      setPadLabel(pad ? formatGamepadShortName(pad.id) : null);
    };
    window.addEventListener('gamepadconnected', syncPad);
    window.addEventListener('gamepaddisconnected', syncPad);
    return () => {
      window.removeEventListener('gamepadconnected', syncPad);
      window.removeEventListener('gamepaddisconnected', syncPad);
    };
  }, []);

  // Escape closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
        }
      }
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onClose]);

  // Real 60fps HTML5 Canvas game loop supporting 3 distinct arcade engines
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    scoreRef.current = 0;
    setScore(0);
    setLives(3);
    setGameOver(false);

    let rafId = 0;
    let lastTime = performance.now();

    // Shared starfield backdrop
    const stars = Array.from({ length: 42 }, (_, idx) => ({
      x: (idx * 73) % CANVAS_W,
      y: (idx * 131) % CANVAS_H,
      speed: 18 + (idx % 4) * 14,
    }));

    // Mode 1: Shooter state
    let shipX = CANVAS_W / 2;
    let shootCooldown = 0;
    let enemySpawnTimer = 0;
    const bullets: Array<{ x: number; y: number }> = [];
    const enemies: Array<{ x: number; y: number; vy: number; r: number }> = [];
    let shooterLives = 3;

    // Mode 2: Breaker state
    let paddleX = CANVAS_W / 2 - 42;
    let ballX = CANVAS_W / 2;
    let ballY = CANVAS_H - 48;
    let ballVx = 175;
    let ballVy = -190;
    let breakerLives = 3;
    const bricks: Array<{ x: number; y: number; w: number; h: number; alive: boolean; hue: string }> = [];
    const palette = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        bricks.push({
          x: 24 + col * 55,
          y: 34 + row * 22,
          w: 48,
          h: 14,
          alive: true,
          hue: palette[row % palette.length],
        });
      }
    }

    // Mode 3: Snake state
    const gridCell = 20;
    const cols = CANVAS_W / gridCell;
    const rows = CANVAS_H / gridCell;
    let snake: Array<{ x: number; y: number }> = [
      { x: 10, y: 7 },
      { x: 9, y: 7 },
      { x: 8, y: 7 },
    ];
    let dirX = 1;
    let dirY = 0;
    let food = { x: 16, y: 7 };
    let snakeTick = 0;
    let isDead = false;

    const addPoints = (pts: number) => {
      scoreRef.current += pts;
      setScore(scoreRef.current);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Background
      ctx.fillStyle = '#070B12';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      for (const s of stars) {
        if (!paused && !isDead) {
          s.y = (s.y + s.speed * dt) % CANVAS_H;
        }
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.fillRect(s.x, s.y, 2, 2);
      }

      const k = keysRef.current;
      const gp = pollConnectedGamepad();
      const keyX = (k['arrowright'] || k['d'] ? 1 : 0) - (k['arrowleft'] || k['a'] ? 1 : 0);
      const keyY = (k['arrowdown'] || k['s'] ? 1 : 0) - (k['arrowup'] || k['w'] ? 1 : 0);
      const axisX = gp && Math.abs(gp.moveX) > Math.abs(keyX) ? gp.moveX : keyX;
      const axisY = gp && Math.abs(gp.moveY) > Math.abs(keyY) ? gp.moveY : keyY;

      const moveLeft = axisX < -0.25;
      const moveRight = axisX > 0.25;
      const moveUp = axisY < -0.35;
      const moveDown = axisY > 0.35;
      const firePressed = Boolean(k[' '] || k['enter'] || gp?.cross || gp?.r2);

      if (!paused && !isDead) {
        if (mode === 'shooter') {
          shipX += axisX * 280 * dt;
          shipX = Math.max(22, Math.min(CANVAS_W - 22, shipX));

          shootCooldown = Math.max(0, shootCooldown - dt);
          if (firePressed && shootCooldown === 0) {
            bullets.push({ x: shipX, y: CANVAS_H - 36 });
            shootCooldown = 0.16;
            playSynthTone(soundRef.current, 640, 0.04, 'square');
          }

          enemySpawnTimer -= dt;
          if (enemySpawnTimer <= 0) {
            enemies.push({
              x: 24 + Math.random() * (CANVAS_W - 48),
              y: -16,
              vy: 75 + Math.min(130, scoreRef.current * 0.8),
              r: 12,
            });
            enemySpawnTimer = Math.max(0.32, 0.95 - scoreRef.current * 0.002);
          }

          for (let i = bullets.length - 1; i >= 0; i--) {
            bullets[i].y -= 390 * dt;
            if (bullets[i].y < -10) bullets.splice(i, 1);
          }

          for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
            const en = enemies[eIdx];
            en.y += en.vy * dt;

            // Bullet hit check
            let hit = false;
            for (let bIdx = bullets.length - 1; bIdx >= 0; bIdx--) {
              const b = bullets[bIdx];
              if (Math.hypot(b.x - en.x, b.y - en.y) < en.r + 5) {
                bullets.splice(bIdx, 1);
                enemies.splice(eIdx, 1);
                addPoints(15);
                playSynthTone(soundRef.current, 920, 0.05, 'triangle');
                hit = true;
                break;
              }
            }
            if (hit) continue;

            if (en.y > CANVAS_H + 14) {
              enemies.splice(eIdx, 1);
              shooterLives -= 1;
              setLives(shooterLives);
              playSynthTone(soundRef.current, 180, 0.12, 'sawtooth');
              if (shooterLives <= 0) {
                isDead = true;
                setGameOver(true);
              }
            }
          }
        } else if (mode === 'breaker') {
          paddleX += axisX * 330 * dt;
          paddleX = Math.max(8, Math.min(CANVAS_W - 92, paddleX));

          ballX += ballVx * dt;
          ballY += ballVy * dt;

          if (ballX <= 7 || ballX >= CANVAS_W - 7) {
            ballVx *= -1;
            ballX = Math.max(7, Math.min(CANVAS_W - 7, ballX));
          }
          if (ballY <= 7) {
            ballVy = Math.abs(ballVy);
          }
          // Paddle collision
          if (
            ballVy > 0 &&
            ballY >= CANVAS_H - 28 &&
            ballY <= CANVAS_H - 14 &&
            ballX >= paddleX - 4 &&
            ballX <= paddleX + 88
          ) {
            const hitRatio = (ballX - (paddleX + 42)) / 42;
            ballVx = hitRatio * 240;
            ballVy = -Math.abs(ballVy);
            playSynthTone(soundRef.current, 520, 0.04, 'triangle');
          }

          // Bricks collision
          for (const br of bricks) {
            if (!br.alive) continue;
            if (
              ballX + 6 >= br.x &&
              ballX - 6 <= br.x + br.w &&
              ballY + 6 >= br.y &&
              ballY - 6 <= br.y + br.h
            ) {
              br.alive = false;
              ballVy *= -1;
              addPoints(20);
              playSynthTone(soundRef.current, 780, 0.05, 'square');
              break;
            }
          }

          if (bricks.every((b) => !b.alive)) {
            bricks.forEach((b) => {
              b.alive = true;
            });
            addPoints(100);
          }

          if (ballY > CANVAS_H + 10) {
            breakerLives -= 1;
            setLives(breakerLives);
            playSynthTone(soundRef.current, 160, 0.14, 'sawtooth');
            if (breakerLives <= 0) {
              isDead = true;
              setGameOver(true);
            } else {
              ballX = CANVAS_W / 2;
              ballY = CANVAS_H - 48;
              ballVy = -195;
            }
          }
        } else if (mode === 'snake') {
          if (moveLeft && dirX !== 1) {
            dirX = -1;
            dirY = 0;
          } else if (moveRight && dirX !== -1) {
            dirX = 1;
            dirY = 0;
          } else if (moveUp && dirY !== 1) {
            dirX = 0;
            dirY = -1;
          } else if (moveDown && dirY !== -1) {
            dirX = 0;
            dirY = 1;
          }

          snakeTick += dt * (firePressed ? 1.8 : 1.0);
          if (snakeTick >= 0.12) {
            snakeTick = 0;
            const head = {
              x: (snake[0].x + dirX + cols) % cols,
              y: (snake[0].y + dirY + rows) % rows,
            };
            if (snake.some((seg) => seg.x === head.x && seg.y === head.y)) {
              isDead = true;
              setLives(0);
              setGameOver(true);
              playSynthTone(soundRef.current, 150, 0.16, 'sawtooth');
            } else {
              snake = [head, ...snake];
              if (head.x === food.x && head.y === food.y) {
                addPoints(25);
                playSynthTone(soundRef.current, 880, 0.05, 'triangle');
                food = {
                  x: Math.floor(Math.random() * cols),
                  y: Math.floor(Math.random() * rows),
                };
              } else {
                snake.pop();
              }
            }
          }
        }
      }

      // Draw active mode
      if (mode === 'shooter') {
        // Player Starfighter
        ctx.fillStyle = accentHex;
        ctx.beginPath();
        ctx.moveTo(shipX, CANVAS_H - 36);
        ctx.lineTo(shipX - 15, CANVAS_H - 12);
        ctx.lineTo(shipX + 15, CANVAS_H - 12);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#38BDF8';
        for (const b of bullets) {
          ctx.fillRect(b.x - 2, b.y - 8, 4, 10);
        }

        for (const en of enemies) {
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(en.x, en.y, en.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FCA5A5';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else if (mode === 'breaker') {
        for (const br of bricks) {
          if (!br.alive) continue;
          ctx.fillStyle = br.hue;
          ctx.fillRect(br.x, br.y, br.w, br.h);
        }
        ctx.fillStyle = accentHex;
        ctx.fillRect(paddleX, CANVAS_H - 22, 84, 10);

        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(ballX, ballY, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(food.x * gridCell + 3, food.y * gridCell + 3, gridCell - 6, gridCell - 6);
        snake.forEach((seg, idx) => {
          ctx.fillStyle = idx === 0 ? accentHex : '#38BDF8';
          ctx.fillRect(seg.x * gridCell + 2, seg.y * gridCell + 2, gridCell - 4, gridCell - 4);
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode, paused, restartSeed, accentHex]);

  const handleMountOnPs3 = async () => {
    setMountingPs3(true);
    setMountStatus(null);
    const fullUrl = buildWebmanCommandUrl(consoleState, 'mount', mountPath.trim());
    let pathOnly = '/mount.ps3';
    try {
      const parsed = new URL(fullUrl);
      pathOnly = `${parsed.pathname}${parsed.search}`;
    } catch {
      pathOnly = `/mount.ps3${mountPath.trim()}`;
    }
    try {
      const res = await fetch('/api/ps3/webman', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: consoleState.ps3Ip.trim(), path: pathOnly }),
      });
      const data = await res.json();
      setMountStatus({
        ok: Boolean(data.reachable),
        msg: data.reachable
          ? `تم تركيب وتشغيل المسار على PS3 بنجاح (${pathOnly}).`
          : data.error || 'تعذر الوصول إلى جهاز PS3 على الشبكة الحالية.',
      });
    } catch {
      setMountStatus({
        ok: false,
        msg: 'تعذر التواصل مع الخادم المحلي (/api/ps3/webman).',
      });
    } finally {
      setMountingPs3(false);
    }
  };

  const handleLocalRomVerify = async (file: File | null | undefined) => {
    if (!file) return;
    const slice = await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer();
    const sha1 = computeSha1Hex(new Uint8Array(slice));
    const mb = (file.size / (1024 * 1024)).toFixed(2);
    setLocalRomInfo(`${file.name} (${mb} MB) · SHA1-Head: ${sha1.slice(0, 16)}...`);
  };

  const handleSaveNow = () => {
    const baseProg = saveSlot?.progressPercent ?? 10;
    const nextProg = Math.min(100, Math.max(baseProg + 10, Math.round(score / 3)));
    const label = `نقطة حفظ (${mode}) — ${score} نقطة`;
    onSaveProgress(item, nextProg, label);
    setSaveNotice(`تم حفظ التقدم (${nextProg}%) وربطه بـ ${item.titleId}.`);
  };

  const setVirtualKey = (key: string, pressed: boolean) => {
    keysRef.current[key] = pressed;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="play-stage-title"
      data-testid="play-stage-modal"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-3 sm:p-6"
    >
      <div className="w-full max-w-4xl space-y-5 rounded-2xl border border-slate-700 bg-[#0F172A] p-5 sm:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
              <Gamepad2 className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <span dir="ltr">{item.titleId}</span>
              <span>·</span>
              <span>{format}</span>
              <span>·</span>
              <span>التشغيل الفوري بدون تثبيت</span>
            </div>
            <h2 id="play-stage-title" className="mt-1 truncate text-lg font-bold text-white">
              {item.titleAr}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              data-testid="stage-gamepad-badge"
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] sm:inline-flex ${
                padLabel
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/90 text-slate-400'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span dir="ltr" className="font-mono-tabular">
                {padLabel ? padLabel : 'DualShock / Gamepad Ready'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              aria-label={soundOn ? 'كتم الصوت' : 'تفعيل الصوت'}
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              data-testid="close-play-stage-btn"
              onClick={onClose}
              aria-label="إغلاق نافذة اللعب"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Playable 60fps Canvas Arcade Stage */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'shooter', label: 'قتال فضائي' },
                    { id: 'breaker', label: 'كاسر النيون' },
                    { id: 'snake', label: 'شبكة السايبر' },
                  ] as { id: ArcadeMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMode(m.id);
                      setPaused(false);
                      setRestartSeed((s) => s + 1);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === m.id
                        ? accentBtnClass
                        : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div dir="ltr" className="flex items-center gap-3 text-xs font-mono-tabular">
                <span className="text-emerald-400">SCORE: {score}</span>
                <span className="text-amber-400">LIVES: {lives}</span>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-[#070B12]">
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                data-testid="play-stage-canvas"
                className="block h-auto w-full"
              />
              {(paused || gameOver) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 p-4 text-center">
                  <div className="text-lg font-bold text-white">
                    {gameOver ? `انتهت الجولة — النتيجة: ${score}` : 'اللعبة متوقفة مؤقتاً'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (gameOver) {
                        setRestartSeed((s) => s + 1);
                      } else {
                        setPaused(false);
                      }
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${accentBtnClass}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{gameOver ? 'العب مجدداً' : 'استئناف اللعب'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Touch & Keyboard Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {[
                  { key: 'arrowleft', label: '◀' },
                  { key: 'arrowup', label: '▲' },
                  { key: 'arrowdown', label: '▼' },
                  { key: 'arrowright', label: '▶' },
                ].map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onPointerDown={() => setVirtualKey(btn.key, true)}
                    onPointerUp={() => setVirtualKey(btn.key, false)}
                    onPointerLeave={() => setVirtualKey(btn.key, false)}
                    className="h-9 w-10 rounded-lg border border-slate-700 bg-slate-900 text-xs font-bold text-white active:bg-blue-600"
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  onPointerDown={() => setVirtualKey(' ', true)}
                  onPointerUp={() => setVirtualKey(' ', false)}
                  onPointerLeave={() => setVirtualKey(' ', false)}
                  className={`h-9 rounded-lg px-3 text-xs font-semibold ${accentBtnClass}`}
                >
                  ⚡ إطلاق / تسريع
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  <span>{paused ? 'متابعة' : 'إيقاف'}</span>
                </button>
                <button
                  type="button"
                  data-testid="stage-save-progress-btn"
                  onClick={handleSaveNow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>حفظ التقدم</span>
                </button>
              </div>
            </div>
            {saveNotice && (
              <p data-testid="stage-save-notice" className="text-xs font-medium text-emerald-400">
                {saveNotice}
              </p>
            )}
          </div>

          {/* Real PS3 Mount & Download Side Panel */}
          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-4 lg:col-span-5">
            <div className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Cpu className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span>التشغيل المباشر على جهاز PS3 (بدون تثبيت)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  شغّل اللعبة فوراً على التلفاز عبر <span dir="ltr" className="font-mono-tabular">webMAN MOD</span> و <span dir="ltr" className="font-mono-tabular">ps3netsrv</span> أو اختبر ملفك المحلي:
                </p>
              </div>

              <div>
                <label htmlFor="stage-mount-path" className="mb-1 block text-[11px] text-slate-300">
                  مسار اللعبة على الشبكة أو القرص الداخلي
                </label>
                <input
                  id="stage-mount-path"
                  dir="ltr"
                  type="text"
                  value={mountPath}
                  onChange={(e) => setMountPath(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono-tabular focus:border-blue-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                data-testid="stage-mount-ps3-btn"
                disabled={mountingPs3 || !mountPath.trim()}
                onClick={() => void handleMountOnPs3()}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${accentBtnClass}`}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mountingPs3 ? 'جاري إرسال أمر التركيب...' : 'تشغيل على PS3 الآن (/mount.ps3)'}</span>
              </button>

              {mountStatus && (
                <div
                  role="status"
                  data-testid="stage-mount-status"
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    mountStatus.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  {mountStatus.msg}
                </div>
              )}

              <div className="border-t border-slate-800 pt-3">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-300 hover:border-slate-500">
                  <FileCheck2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  <span>فحص ملف ROM / ISO / PKG من جهازك</span>
                  <input
                    type="file"
                    accept=".iso,.pkg,.bin,.nes,.sfc,.gba,.zip,.7z"
                    onChange={(e) => void handleLocalRomVerify(e.target.files?.[0])}
                    className="sr-only"
                  />
                </label>
                {localRomInfo && (
                  <div dir="ltr" className="mt-1.5 text-[11px] text-emerald-300 font-mono-tabular">
                    {localRomInfo}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                data-testid="stage-download-btn"
                onClick={() => onQueueDownload(item, format)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {item.downloadUrl
                    ? `تحميل مباشر من الرابط (${format})`
                    : `تحميل الحزمة الجاهزة (${format === 'PKG' ? 'PKG' : 'ZIP'})`}
                </span>
              </button>
              <p className="text-[11px] leading-relaxed text-slate-400">
                يتم حفظ التقدم تلقائياً في المتصفح مع مسار <span dir="ltr" className="font-mono-tabular">savedata/{item.titleId}</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
