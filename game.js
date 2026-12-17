(() => {
      'use strict';

      // =========================================================================
      // 1. CANVAS & RESPONSIVE SCALING
      // =========================================================================
      const LOGICAL_W = 1280;
      const LOGICAL_H = 720;
      const canvas = document.getElementById('gameCanvas');
      const ctx = canvas.getContext('2d');

      function resizeCanvas() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const scale = Math.min(vw / LOGICAL_W, vh / LOGICAL_H) * 0.96;
        canvas.style.width = `${Math.floor(LOGICAL_W * scale)}px`;
        canvas.style.height = `${Math.floor(LOGICAL_H * scale)}px`;
      }
      window.addEventListener('resize', resizeCanvas);
      resizeCanvas();

      // =========================================================================
      // 2. GAME STATES & CORE STATE
      // =========================================================================
      const STATE = {
        TITLE: 'title',
        PLAYING: 'playing',
        LEVEL_COMPLETE: 'level_complete',
        WIN: 'win',
        LOSE: 'lose',
      };

      let gameState = STATE.TITLE;
      let currentLevelIndex = 0;
      let loseReason = '';
      let timeLeft = 0;
      let hitFlash = 0;
      let globalTime = 0;
      let uiButtons = [];

      // =========================================================================
      // 3. INPUT (KEYBOARD & MOUSE)
      // =========================================================================
      const keys = {
        left: false,
        right: false,
        jump: false,
      };
      let jumpPressedThisFrame = false;

      window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(code)) {
          e.preventDefault();
        }
        if (code === 'KeyA' || code === 'ArrowLeft') keys.left = true;
        if (code === 'KeyD' || code === 'ArrowRight') keys.right = true;
        if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
          if (!keys.jump) jumpPressedThisFrame = true;
          keys.jump = true;
        }
        if (code === 'KeyE' && gameState === STATE.PLAYING) {
          toggleNearbySiphon();
        }
        if (code === 'KeyR') {
          if (gameState === STATE.PLAYING || gameState === STATE.WIN || gameState === STATE.LOSE || gameState === STATE.LEVEL_COMPLETE) {
            restartGame();
          }
        }
        if (code === 'Enter' && gameState === STATE.TITLE) {
          startGame();
        }
        if (code === 'Enter' && gameState === STATE.LEVEL_COMPLETE) {
          advanceToNextLevel();
        }
      });

      window.addEventListener('keyup', (e) => {
        const code = e.code;
        if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
        if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
        if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') keys.jump = false;
      });

      function getCanvasCoords(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
          y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
        };
      }

      canvas.addEventListener('mousedown', (e) => {
        const pos = getCanvasCoords(e.clientX, e.clientY);

        // Check UI buttons first
        for (const btn of uiButtons) {
          if (pos.x >= btn.x && pos.x <= btn.x + btn.w && pos.y >= btn.y && pos.y <= btn.y + btn.h) {
            btn.onClick();
            return;
          }
        }

        if (gameState === STATE.TITLE) {
          startGame();
          return;
        }
        if (gameState === STATE.LEVEL_COMPLETE) {
          advanceToNextLevel();
          return;
        }
        if (gameState === STATE.WIN || gameState === STATE.LOSE) {
          restartGame();
          return;
        }
        if (gameState === STATE.PLAYING) {
          // Toggle nearby siphon if clicked near it or near player
          toggleSiphonByClick(pos.x, pos.y);
        }
      });

      // =========================================================================
      // 4. PLAYER & PHYSICS CONSTANTS
      // =========================================================================
      const GRAVITY = 1750;
      const JUMP_VEL = -650;
      const MAX_FALL = 980;
      const MOVE_ACCEL_NORMAL = 2400;
      const MOVE_ACCEL_HIGH_FRICTION = 2600;
      const MOVE_ACCEL_ZERO_FRICTION = 950;
      const MAX_SPEED_NORMAL = 310;
      const MAX_SPEED_HIGH_FRICTION = 230;
      const MAX_SPEED_ZERO_FRICTION = 420;

      const player = {
        x: 80,
        y: 500,
        w: 28,
        h: 42,
        vx: 0,
        vy: 0,
        onGround: false,
        facing: 1,
        frictionMode: 'normal', // 'normal' | 'high' | 'zero'
        coyoteTime: 0,
      };

      // =========================================================================
      // 5. LEVEL DATA & ENTITIES
      // =========================================================================
      let activeLevel = null;
      let vessels = [];
      let gates = [];
      let strings = [];

      function createLevels() {
        return [
          // LEVEL 1: Calm guided stage with 2 gates, on-screen hints, no hazards
          {
            id: 1,
            name: 'Bench I: Rosin & Resonance',
            timeLimit: 120,
            spawn: { x: 75, y: 540 },
            exit: { x: 1150, y: 495, w: 54, h: 85 },
            rooms: [
              { x: 30, y: 420, w: 560, h: 240, friction: 'normal', label: 'Spruce Soundboard' },
              { x: 600, y: 420, w: 650, h: 240, friction: 'high', label: 'Rosin Bench (High Friction)' },
            ],
            platforms: [
              // Floor
              { x: 30, y: 580, w: 560, h: 40 },
              { x: 600, y: 580, w: 650, h: 40 },
              // Left & right walls
              { x: 10, y: 120, w: 20, h: 540 },
              { x: 1250, y: 120, w: 20, h: 540 },
              // Elevated fret shelves
              { x: 190, y: 470, w: 150, h: 20 },
              { x: 430, y: 440, w: 130, h: 20 },
              { x: 740, y: 480, w: 160, h: 20 },
              { x: 960, y: 440, w: 140, h: 20 },
            ],
            vessels: [
              {
                id: 'V1',
                x: 265,
                y: 385,
                siphonX: 265,
                siphonY: 445,
                level: 0.15,
                fillRate: 0.26,
                drainRate: 0.05,
                targetMin: 0.55,
                targetMax: 0.85,
                open: false,
                label: 'Clepsydra A',
              },
              {
                id: 'V2',
                x: 820,
                y: 395,
                siphonX: 820,
                siphonY: 455,
                level: 0.20,
                fillRate: 0.24,
                drainRate: 0.045,
                targetMin: 0.50,
                targetMax: 0.80,
                open: false,
                label: 'Clepsydra B',
              },
            ],
            gates: [
              {
                id: 'G1',
                x: 575,
                y: 440,
                w: 22,
                h: 140,
                vesselId: 'V1',
                openAmount: 0,
              },
              {
                id: 'G2',
                x: 1095,
                y: 440,
                w: 22,
                h: 140,
                vesselId: 'V2',
                openAmount: 0,
              },
            ],
            strings: [],
            hints: [
              { x: 140, y: 360, text: 'Move: A / D or Arrows   |   Jump: Space' },
              { x: 265, y: 330, text: 'Press E (or Click) near Siphon to fill Clepsydra A into the green band' },
              { x: 820, y: 340, text: 'High-friction Rosin stops you fast. Tune Clepsydra B to open the exit gate!' },
            ],
          },

          // LEVEL 2: Larger layout, 4 linked vessels, alternating friction, string hazards
          {
            id: 2,
            name: 'Bench II: The Dissonant Bridge',
            timeLimit: 150,
            spawn: { x: 65, y: 540 },
            exit: { x: 1165, y: 175, w: 54, h: 85 },
            rooms: [
              { x: 30, y: 400, w: 380, h: 250, friction: 'high', label: 'Rosin Prep (High Friction)' },
              { x: 410, y: 400, w: 450, h: 250, friction: 'zero', label: 'Oiled Maple (Zero Friction)' },
              { x: 860, y: 130, w: 390, h: 520, friction: 'high', label: 'Upper Fretwork (High Friction)' },
            ],
            platforms: [
              // Bottom benches (with a pit gap between 380 and 430, and 820 and 870)
              { x: 30, y: 580, w: 350, h: 40 },
              { x: 430, y: 580, w: 390, h: 40 },
              { x: 870, y: 580, w: 380, h: 40 },
              // Outer walls
              { x: 10, y: 90, w: 20, h: 560 },
              { x: 1250, y: 90, w: 20, h: 560 },
              // Mid & Upper platforms
              { x: 170, y: 480, w: 130, h: 20 },
              { x: 520, y: 470, w: 160, h: 20 },
              { x: 930, y: 470, w: 150, h: 20 },
              { x: 1080, y: 370, w: 140, h: 20 },
              { x: 890, y: 260, w: 330, h: 20 },
            ],
            vessels: [
              {
                id: 'V1',
                x: 235,
                y: 395,
                siphonX: 235,
                siphonY: 455,
                level: 0.10,
                fillRate: 0.25,
                drainRate: 0.05,
                targetMin: 0.55,
                targetMax: 0.85,
                open: false,
                label: 'Vessel I',
              },
              {
                id: 'V2',
                x: 600,
                y: 385,
                siphonX: 600,
                siphonY: 445,
                level: 0.25,
                fillRate: 0.22,
                drainRate: 0.055,
                targetMin: 0.50,
                targetMax: 0.78,
                open: false,
                label: 'Vessel II',
              },
              {
                id: 'V3',
                x: 1005,
                y: 385,
                siphonX: 1005,
                siphonY: 445,
                level: 0.15,
                fillRate: 0.24,
                drainRate: 0.05,
                targetMin: 0.60,
                targetMax: 0.88,
                open: false,
                label: 'Vessel III',
              },
              {
                id: 'V4',
                x: 960,
                y: 175,
                siphonX: 960,
                siphonY: 235,
                level: 0.20,
                fillRate: 0.26,
                drainRate: 0.06,
                targetMin: 0.55,
                targetMax: 0.85,
                open: false,
                label: 'Vessel IV',
              },
            ],
            gates: [
              { id: 'G1', x: 355, y: 440, w: 22, h: 140, vesselId: 'V1', openAmount: 0 },
              { id: 'G2', x: 795, y: 440, w: 22, h: 140, vesselId: 'V2', openAmount: 0 },
              { id: 'G3', x: 1085, y: 280, w: 22, h: 90, vesselId: 'V3', openAmount: 0 },
              { id: 'G4', x: 1130, y: 140, w: 22, h: 120, vesselId: 'V4', openAmount: 0 },
            ],
            strings: [
              // Dissonant string hazards that tighten on a visible timer
              {
                x1: 470, y1: 400, x2: 470, y2: 580,
                period: 4.2, tautDuration: 1.6, phase: 0.4,
              },
              {
                x1: 720, y1: 400, x2: 720, y2: 580,
                period: 4.2, tautDuration: 1.6, phase: 2.5,
              },
              {
                x1: 1040, y1: 140, x2: 1040, y2: 260,
                period: 3.8, tautDuration: 1.4, phase: 1.1,
              },
            ],
            hints: [],
          },
        ];
      }

      // =========================================================================
      // 6. LEVEL LOADING, TRANSITIONS & RESTART
      // =========================================================================
      function loadLevel(index) {
        const allLevels = createLevels();
        activeLevel = allLevels[index];
        currentLevelIndex = index;
        timeLeft = activeLevel.timeLimit;
        hitFlash = 0;
        loseReason = '';

        vessels = activeLevel.vessels.map((v) => ({ ...v }));
        gates = activeLevel.gates.map((g) => ({ ...g }));
        strings = activeLevel.strings.map((s) => ({
          ...s,
          timer: s.phase % s.period,
          isTaut: false,
          tension: 0,
        }));

        player.x = activeLevel.spawn.x;
        player.y = activeLevel.spawn.y;
        player.vx = 0;
        player.vy = 0;
        player.onGround = false;
        player.facing = 1;
        player.frictionMode = 'normal';
        player.coyoteTime = 0;
      }

      function startGame() {
        loadLevel(0);
        gameState = STATE.PLAYING;
      }

      function restartGame() {
        loadLevel(0);
        gameState = STATE.PLAYING;
      }

      function advanceToNextLevel() {
        if (currentLevelIndex + 1 < createLevels().length) {
          loadLevel(currentLevelIndex + 1);
          gameState = STATE.PLAYING;
        } else {
          gameState = STATE.WIN;
        }
      }

      function triggerLose(reason) {
        if (gameState !== STATE.PLAYING) return;
        loseReason = reason;
        hitFlash = 1.0;
        gameState = STATE.LOSE;
      }

      // =========================================================================
      // 7. SIPHON INTERACTION
      // =========================================================================
      function getPlayerCenter() {
        return { x: player.x + player.w / 2, y: player.y + player.h / 2 };
      }

      function toggleNearbySiphon() {
        const pc = getPlayerCenter();
        let best = null;
        let bestDist = 85;
        for (const v of vessels) {
          const d = Math.hypot(pc.x - v.siphonX, pc.y - v.siphonY);
          if (d < bestDist) {
            bestDist = d;
            best = v;
          }
        }
        if (best) {
          best.open = !best.open;
        }
      }

      function toggleSiphonByClick(mx, my) {
        const pc = getPlayerCenter();
        for (const v of vessels) {
          const clickDist = Math.hypot(mx - v.siphonX, my - v.siphonY);
          const playerDist = Math.hypot(pc.x - v.siphonX, pc.y - v.siphonY);
          if (clickDist < 50 && playerDist < 120) {
            v.open = !v.open;
            return;
          }
        }
      }

      // =========================================================================
      // 8. UPDATE LOOP
      // =========================================================================
      function aabbOverlap(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      }

      function update(dt) {
        globalTime += dt;
        if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 2.5);

        if (gameState !== STATE.PLAYING) {
          jumpPressedThisFrame = false;
          return;
        }

        // Timer
        timeLeft -= dt;
        if (timeLeft <= 0) {
          timeLeft = 0;
          triggerLose('Time ran out on the workshop clock.');
          return;
        }

        // Update vessels
        for (const v of vessels) {
          if (v.open) {
            v.level = Math.min(1, v.level + v.fillRate * dt);
          } else {
            v.level = Math.max(0, v.level - v.drainRate * dt);
          }
        }

        // Update gates
        for (const g of gates) {
          const v = vessels.find((item) => item.id === g.vesselId);
          const inBand = v && v.level >= v.targetMin && v.level <= v.targetMax;
          const targetOpen = inBand ? 1 : 0;
          g.openAmount += (targetOpen - g.openAmount) * Math.min(1, dt * 8);
        }

        // Update dissonant strings
        for (const s of strings) {
          s.timer = (s.timer + dt) % s.period;
          const tautStart = s.period - s.tautDuration;
          s.isTaut = s.timer >= tautStart;
          s.tension = s.isTaut ? 1 : Math.max(0, s.timer / tautStart);
        }

        // Determine room friction
        const pc = getPlayerCenter();
        player.frictionMode = 'normal';
        for (const r of activeLevel.rooms) {
          if (pc.x >= r.x && pc.x <= r.x + r.w && pc.y >= r.y && pc.y <= r.y + r.h) {
            player.frictionMode = r.friction;
            break;
          }
        }

        // Horizontal movement
        let accel = MOVE_ACCEL_NORMAL;
        let maxSpeed = MAX_SPEED_NORMAL;
        if (player.frictionMode === 'high') {
          accel = MOVE_ACCEL_HIGH_FRICTION;
          maxSpeed = MAX_SPEED_HIGH_FRICTION;
        } else if (player.frictionMode === 'zero') {
          accel = MOVE_ACCEL_ZERO_FRICTION;
          maxSpeed = MAX_SPEED_ZERO_FRICTION;
        }

        let moveDir = 0;
        if (keys.left) moveDir -= 1;
        if (keys.right) moveDir += 1;

        if (moveDir !== 0) {
          player.vx += moveDir * accel * dt;
          player.facing = moveDir;
        } else {
          if (player.frictionMode === 'high') {
            player.vx *= Math.pow(0.0005, dt);
          } else if (player.frictionMode === 'normal') {
            player.vx *= Math.pow(0.008, dt);
          } else if (player.frictionMode === 'zero') {
            // Zero-friction oiled maple: glides almost indefinitely
            player.vx *= Math.pow(0.88, dt);
          }
          if (Math.abs(player.vx) < 4) player.vx = 0;
        }
        player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));

        // Coyote time & Jump
        if (player.onGround) {
          player.coyoteTime = 0.09;
        } else {
          player.coyoteTime = Math.max(0, player.coyoteTime - dt);
        }

        if (jumpPressedThisFrame && player.coyoteTime > 0) {
          player.vy = JUMP_VEL;
          player.onGround = false;
          player.coyoteTime = 0;
        }
        jumpPressedThisFrame = false;

        // Gravity
        player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);

        // Collidable solids = platforms + closed/partially closed gates
        const solids = [...activeLevel.platforms];
        for (const g of gates) {
          if (g.openAmount < 0.75) {
            const currentH = g.h * (1 - g.openAmount);
            solids.push({ x: g.x, y: g.y, w: g.w, h: currentH });
          }
        }

        // Move X & resolve
        player.x += player.vx * dt;
        for (const s of solids) {
          if (aabbOverlap(player, s)) {
            if (player.vx > 0) {
              player.x = s.x - player.w;
              player.vx = 0;
            } else if (player.vx < 0) {
              player.x = s.x + s.w;
              player.vx = 0;
            }
          }
        }

        // Move Y & resolve
        player.y += player.vy * dt;
        player.onGround = false;
        for (const s of solids) {
          if (aabbOverlap(player, s)) {
            if (player.vy > 0) {
              player.y = s.y - player.h;
              player.vy = 0;
              player.onGround = true;
            } else if (player.vy < 0) {
              player.y = s.y + s.h;
              player.vy = 0;
            }
          }
        }

        // Fall out of bounds
        if (player.y > LOGICAL_H + 40) {
          triggerLose('You fell off the acoustic bench.');
          return;
        }

        // Dissonant string hazard collision
        for (const s of strings) {
          if (!s.isTaut) continue;
          const stringBox = {
            x: Math.min(s.x1, s.x2) - 5,
            y: Math.min(s.y1, s.y2),
            w: Math.abs(s.x2 - s.x1) + 10,
            h: Math.abs(s.y2 - s.y1),
          };
          if (aabbOverlap(player, stringBox)) {
            triggerLose('Struck by a taut dissonant string.');
            return;
          }
        }

        // Check exit
        if (aabbOverlap(player, activeLevel.exit)) {
          if (currentLevelIndex + 1 < createLevels().length) {
            gameState = STATE.LEVEL_COMPLETE;
          } else {
            gameState = STATE.WIN;
          }
        }
      }

      // =========================================================================
      // 9. RENDERING
      // =========================================================================
      function drawButton(x, y, w, h, label, onClick, primary = true) {
        uiButtons.push({ x, y, w, h, onClick });
        ctx.fillStyle = primary ? '#c98a4b' : '#3a2d24';
        ctx.strokeStyle = '#f4ead5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = primary ? '#1a130e' : '#f4ead5';
        ctx.font = 'bold 20px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w / 2, y + h / 2);
      }

      function renderBackground() {
        // Warm workshop backdrop
        const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
        grad.addColorStop(0, '#241c16');
        grad.addColorStop(1, '#15100c');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

        // Subtle soundboard woodgrain lines
        ctx.strokeStyle = 'rgba(210, 170, 120, 0.04)';
        ctx.lineWidth = 1;
        for (let y = 40; y < LOGICAL_H; y += 28) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(LOGICAL_W, y);
          ctx.stroke();
        }
      }

      function renderLevel() {
        // Rooms (distinct floor/zone colors for friction)
        for (const r of activeLevel.rooms) {
          if (r.friction === 'high') {
            ctx.fillStyle = 'rgba(156, 74, 45, 0.14)';
          } else if (r.friction === 'zero') {
            ctx.fillStyle = 'rgba(65, 165, 195, 0.14)';
          } else {
            ctx.fillStyle = 'rgba(195, 155, 95, 0.08)';
          }
          ctx.fillRect(r.x, r.y, r.w, r.h);

          // Room label
          ctx.fillStyle = 'rgba(244, 234, 213, 0.55)';
          ctx.font = '13px "Segoe UI", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(r.label, r.x + 12, r.y + 20);
        }

        // Platforms
        for (const p of activeLevel.platforms) {
          // Check if platform is inside a friction room to tint top surface
          let topColor = '#b38859';
          for (const r of activeLevel.rooms) {
            if (p.x + p.w / 2 >= r.x && p.x + p.w / 2 <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h + 10) {
              if (r.friction === 'high') topColor = '#b85332'; // Rosin terracotta
              else if (r.friction === 'zero') topColor = '#46b5d1'; // Oiled maple cyan
            }
          }
          ctx.fillStyle = '#4a3525';
          ctx.fillRect(p.x, p.y, p.w, p.h);
          ctx.fillStyle = topColor;
          ctx.fillRect(p.x, p.y, p.w, 6);
        }

        // Exit archway
        const ex = activeLevel.exit;
        ctx.fillStyle = 'rgba(118, 214, 138, 0.22)';
        ctx.strokeStyle = '#76d68a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(ex.x, ex.y, ex.w, ex.h, [24, 24, 4, 4]);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b9f3c4';
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('EXIT', ex.x + ex.w / 2, ex.y - 10);

        // Clepsydra Vessels & Siphons
        const pc = getPlayerCenter();
        for (const v of vessels) {
          const vw = 44;
          const vh = 78;
          const vx = v.x - vw / 2;
          const vy = v.y - vh / 2;

          // Glass body
          ctx.fillStyle = 'rgba(20, 26, 32, 0.75)';
          ctx.strokeStyle = '#d4b483';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(vx, vy, vw, vh, 8);
          ctx.fill();
          ctx.stroke();

          // Target band
          const bandY = vy + vh * (1 - v.targetMax);
          const bandH = vh * (v.targetMax - v.targetMin);
          const inBand = v.level >= v.targetMin && v.level <= v.targetMax;
          ctx.fillStyle = inBand ? 'rgba(92, 214, 120, 0.35)' : 'rgba(92, 214, 120, 0.18)';
          ctx.fillRect(vx + 2, bandY, vw - 4, bandH);
          ctx.strokeStyle = '#5cd678';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(vx + 2, bandY, vw - 4, bandH);

          // Animated water level
          const waterH = Math.max(0, (vh - 4) * v.level);
          const waterY = vy + vh - 2 - waterH;
          if (waterH > 0) {
            ctx.fillStyle = inBand ? 'rgba(84, 210, 175, 0.85)' : 'rgba(68, 168, 224, 0.82)';
            ctx.beginPath();
            ctx.moveTo(vx + 2, vy + vh - 2);
            ctx.lineTo(vx + 2, waterY);
            for (let wx = 0; wx <= vw - 4; wx += 4) {
              const wave = Math.sin(globalTime * 5 + wx * 0.25) * (v.open ? 2.2 : 0.8);
              ctx.lineTo(vx + 2 + wx, waterY + wave);
            }
            ctx.lineTo(vx + vw - 2, vy + vh - 2);
            ctx.closePath();
            ctx.fill();
          }

          // Siphon valve
          const near = Math.hypot(pc.x - v.siphonX, pc.y - v.siphonY) < 85;
          ctx.fillStyle = v.open ? '#5cd678' : '#c98a4b';
          ctx.strokeStyle = near ? '#ffffff' : '#2a1f18';
          ctx.lineWidth = near ? 3 : 2;
          ctx.beginPath();
          ctx.arc(v.siphonX, v.siphonY, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (near) {
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 12px "Segoe UI", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(v.open ? '[E] Close' : '[E] Open', v.siphonX, v.siphonY + 26);
          }
        }

        // Gates
        for (const g of gates) {
          const currentH = g.h * (1 - g.openAmount);
          if (currentH > 2) {
            ctx.fillStyle = '#8f6b47';
            ctx.strokeStyle = '#e0c097';
            ctx.lineWidth = 2;
            ctx.fillRect(g.x, g.y, g.w, currentH);
            ctx.strokeRect(g.x, g.y, g.w, currentH);
          }
        }

        // Dissonant String Hazards
        for (const s of strings) {
          ctx.save();
          if (s.isTaut) {
            ctx.strokeStyle = '#ff4d4d';
            ctx.lineWidth = 4;
            ctx.shadowColor = '#ff2a2a';
            ctx.shadowBlur = 12;
          } else {
            // Warning tint as tension rises
            const r = Math.floor(180 + 75 * s.tension);
            const g = Math.floor(180 - 110 * s.tension);
            ctx.strokeStyle = `rgb(${r}, ${g}, 90)`;
            ctx.lineWidth = 2;
          }
          ctx.beginPath();
          ctx.moveTo(s.x1, s.y1);
          const midX = (s.x1 + s.x2) / 2;
          const midY = (s.y1 + s.y2) / 2;
          const vib = s.isTaut ? Math.sin(globalTime * 55) * 6 : Math.sin(globalTime * 12) * 1.5;
          ctx.quadraticCurveTo(midX + vib, midY, s.x2, s.y2);
          ctx.stroke();
          ctx.restore();

          // Visible tension timer ring at top anchor
          ctx.fillStyle = '#241c16';
          ctx.beginPath();
          ctx.arc(s.x1, s.y1, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = s.isTaut ? '#ff4d4d' : '#f0b860';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(s.x1, s.y1, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (s.timer / s.period));
          ctx.stroke();
        }

        // Hints (Level 1)
        for (const h of activeLevel.hints) {
          ctx.fillStyle = 'rgba(244, 234, 213, 0.85)';
          ctx.font = '15px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(h.text, h.x, h.y);
        }

        // Player (Luthier automaton)
        ctx.fillStyle = '#f2c57c';
        ctx.strokeStyle = '#2b1e16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(player.x, player.y, player.w, player.h, 6);
        ctx.fill();
        ctx.stroke();

        // Eye / facing indicator
        ctx.fillStyle = '#2b1e16';
        const eyeX = player.facing > 0 ? player.x + player.w - 9 : player.x + 5;
        ctx.fillRect(eyeX, player.y + 10, 4, 6);
      }

      function renderHUD() {
        ctx.fillStyle = 'rgba(20, 16, 12, 0.78)';
        ctx.fillRect(0, 0, LOGICAL_W, 56);
        ctx.strokeStyle = '#594433';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 56);
        ctx.lineTo(LOGICAL_W, 56);
        ctx.stroke();

        ctx.fillStyle = '#f4ead5';
        ctx.font = 'bold 18px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Level ${activeLevel.id}: ${activeLevel.name}`, 24, 28);

        // Friction state
        let frictionLabel = 'Normal';
        let frictionColor = '#d4b483';
        if (player.frictionMode === 'high') {
          frictionLabel = 'High Friction (Rosin)';
          frictionColor = '#e06d44';
        } else if (player.frictionMode === 'zero') {
          frictionLabel = 'Zero Friction (Oiled)';
          frictionColor = '#46b5d1';
        }
        ctx.fillStyle = frictionColor;
        ctx.font = 'bold 16px "Segoe UI", sans-serif';
        ctx.fillText(`Surface: ${frictionLabel}`, 390, 28);

        // Vessel levels summary
        ctx.fillStyle = '#f4ead5';
        ctx.font = '15px "Segoe UI", sans-serif';
        const vText = vessels
          .map((v) => `${v.id}: ${Math.round(v.level * 100)}%`)
          .join('  |  ');
        ctx.fillText(vText, 660, 28);

        // Time left
        ctx.textAlign = 'right';
        ctx.fillStyle = timeLeft < 20 ? '#ff6b6b' : '#f4ead5';
        ctx.font = 'bold 18px "Segoe UI", sans-serif';
        ctx.fillText(`Time: ${Math.ceil(timeLeft)}s`, LOGICAL_W - 24, 28);
      }

      function renderOverlay(title, subtitle, buttonLabel, onBtn) {
        ctx.fillStyle = 'rgba(15, 11, 8, 0.82)';
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

        ctx.fillStyle = '#f4ead5';
        ctx.font = 'bold 48px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(title, LOGICAL_W / 2, LOGICAL_H / 2 - 70);

        ctx.fillStyle = '#d4b483';
        ctx.font = '20px "Segoe UI", sans-serif';
        ctx.fillText(subtitle, LOGICAL_W / 2, LOGICAL_H / 2 - 15);

        drawButton(LOGICAL_W / 2 - 120, LOGICAL_H / 2 + 40, 240, 52, buttonLabel, onBtn, true);
      }

      function render() {
        uiButtons = [];
        renderBackground();

        if (gameState === STATE.TITLE) {
          renderOverlay(
            'Soundboard-Fret Clepsydra',
            'Tune the water clocks, master bench friction, and cross the acoustic workshop.',
            'Start Workshop',
            startGame
          );
          ctx.fillStyle = 'rgba(244, 234, 213, 0.6)';
          ctx.font = '15px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('A/D or Arrows: Move  •  Space: Jump  •  E or Click: Toggle Siphon  •  R: Restart', LOGICAL_W / 2, LOGICAL_H / 2 + 130);
          return;
        }

        renderLevel();
        renderHUD();

        if (hitFlash > 0) {
          ctx.fillStyle = `rgba(255, 60, 60, ${hitFlash * 0.45})`;
          ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        }

        if (gameState === STATE.LEVEL_COMPLETE) {
          renderOverlay(
            'Bench I Complete!',
            'The first clepsydras are in tune. Ready for the Dissonant Bridge?',
            'Next Level',
            advanceToNextLevel
          );
        } else if (gameState === STATE.WIN) {
          renderOverlay(
            'Masterpiece Tuned!',
            'You navigated both acoustic benches and reached the final exit.',
            'Play Again (R)',
            restartGame
          );
        } else if (gameState === STATE.LOSE) {
          renderOverlay(
            'Discordant Halt',
            loseReason || 'You lost.',
            'Restart (R)',
            restartGame
          );
        }
      }

      // =========================================================================
      // 10. MAIN GAME LOOP
      // =========================================================================
      let lastTime = performance.now();
      function loop(now) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        update(dt);
        render();
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    })();
