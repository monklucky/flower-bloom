/* ===========================================================
   FLOWER BLOOM GARDEN — Real-time Hand Gesture Multi-Flower Garden
   ===========================================================
   Uses MediaPipe Hands to track hand gestures and render a
   garden of procedural glowing flowers that bloom, grow, and sway
   with wind — all on a Canvas overlay atop the webcam feed.
   =========================================================== */

// =============================================================
// NOISE — Organic movement via layered sine waves
// =============================================================
class OrganicNoise {
    constructor() {
        this.seeds = Array.from({ length: 16 }, () => Math.random() * 1000);
    }

    /** Returns a value roughly in [-1, 1] */
    get(t, channel = 0) {
        const s = this.seeds[channel % this.seeds.length];
        return (
            Math.sin(t * 0.7 + s) * 0.4 +
            Math.sin(t * 1.3 + s * 1.7) * 0.3 +
            Math.sin(t * 2.1 + s * 0.3) * 0.2 +
            Math.sin(t * 3.7 + s * 2.1) * 0.1
        );
    }
}

// =============================================================
// PARTICLE — Floating pollen / sparkles
// =============================================================
class Particle {
    constructor(cw, ch) {
        this.cw = cw;
        this.ch = ch;
        this.reset(true);
    }

    reset(initial = false) {
        this.x = Math.random() * this.cw;
        this.y = initial ? Math.random() * this.ch : this.ch + Math.random() * 40;
        this.radius = Math.random() * 2.5 + 0.5;
        this.vx = (Math.random() - 0.5) * 0.3;
        this.vy = -(Math.random() * 0.7 + 0.2);
        this.life = Math.random() * 300 + 150;
        this.maxLife = this.life;
        
        // Randomize pollen color between gold, coral, and pink
        const colors = [
            { hue: 35, sat: 95, bright: 75 },   // Gold
            { hue: 345, sat: 90, bright: 70 },  // Crimson/Pink
            { hue: 280, sat: 85, bright: 70 }   // Purple
        ];
        const pick = colors[Math.floor(Math.random() * colors.length)];
        this.hue = pick.hue;
        this.sat = pick.sat;
        this.brightness = pick.bright;
        this.flickerPhase = Math.random() * Math.PI * 2;
    }

    update(windForce, dt) {
        this.x += this.vx + windForce * 1.8;
        this.y += this.vy;
        this.life -= dt;
        if (this.life <= 0 || this.y < -20 || this.x < -20 || this.x > this.cw + 20) {
            this.reset();
        }
    }

    draw(ctx) {
        const t = this.life / this.maxLife;
        const flicker = 0.5 + 0.5 * Math.sin(this.life * 0.08 + this.flickerPhase);
        const alpha = t * 0.75 * flicker;
        if (alpha < 0.02) return;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.shadowBlur = 12;
        ctx.shadowColor = `hsla(${this.hue}, ${this.sat}%, ${this.brightness}%, 0.8)`;
        ctx.fillStyle = `hsla(${this.hue}, ${this.sat}%, ${this.brightness}%, 1)`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// =============================================================
// FLOWER PLANT — Represents an individual flower plant instance
// =============================================================
class FlowerPlant {
    constructor(xPct, baseHue, baseScale, heightFactor, timingOffset, app) {
        this.xPct = xPct;
        this.baseHue = baseHue;
        this.baseScale = baseScale;
        this.heightFactor = heightFactor;
        this.timingOffset = timingOffset;
        this.app = app;

        // Eased states specific to this plant
        this.bloom = 0;
        this.growth = 0;
    }

    update(targetBloom, targetGrowth, dt) {
        // Individualized easing rates + slight timing offsets so plants don't move in lockstep
        const bloomSpeed = (0.06 + Math.sin(this.timingOffset) * 0.01) * dt;
        const growthSpeed = (0.045 + Math.cos(this.timingOffset) * 0.015) * dt;

        this.bloom += (targetBloom - this.bloom) * bloomSpeed;
        this.growth += (targetGrowth - this.growth) * growthSpeed;
    }

    draw(ctx, totalWind) {
        if (this.growth < 0.005) return;

        const cw = this.app.canvas.width;
        const ch = this.app.canvas.height;
        const stemBaseX = cw * this.xPct;
        const stemBaseY = ch * 0.95;
        const stemH = ch * this.heightFactor * this.growth;
        const flowerScale = this.baseScale * this.growth;

        // Draw Stem
        const stemData = this.drawStem(ctx, stemBaseX, stemBaseY, stemH, totalWind);
        const tip = stemData.tip;
        const pts = stemData.pts;

        // Branch configs defined as data for structural flexibility
        const branchConfigs = [
            {
                heightRatio: 0.32,
                direction: -1, // left
                lengthFactor: 0.15,
                scaleFactor: 0.45
            },
            {
                heightRatio: 0.52,
                direction: 1, // right
                lengthFactor: 0.13,
                scaleFactor: 0.42
            },
            {
                heightRatio: 0.72,
                direction: -1, // left
                lengthFactor: 0.1,
                scaleFactor: 0.38
            }
        ];

        // Draw Branches and Sub-Blooms
        for (const config of branchConfigs) {
            const idx = Math.floor(pts.length * config.heightRatio);
            if (idx > 0 && idx < pts.length) {
                const pt = pts[idx];
                const prevPt = pts[idx - 1] || pt;
                const tangent = Math.atan2(pt.y - prevPt.y, pt.x - prevPt.x);
                
                const branchAngle = tangent + (config.direction * 0.8);
                const branchLength = ch * config.lengthFactor * this.growth;
                
                const branchTip = this.drawBranch(ctx, pt.x, pt.y, branchAngle, branchLength, totalWind, this.growth);
                const subFlowerScale = flowerScale * config.scaleFactor;
                
                this.drawFlowerHead(ctx, branchTip.x, branchTip.y, this.bloom, totalWind, subFlowerScale);
                this.app.drawPostGlow(branchTip.x, branchTip.y, this.bloom, this.baseHue);
            }
        }

        // Draw Main Flower Head on top
        this.drawFlowerHead(ctx, tip.x, tip.y, this.bloom, totalWind, flowerScale);
        this.app.drawPostGlow(tip.x, tip.y, this.bloom, this.baseHue);
    }

    // ----- Stem -----
    drawStem(ctx, baseX, baseY, height, windAngle) {
        const segs = 24;
        const segH = height / segs;

        // Build stem path points
        const pts = [{ x: baseX, y: baseY }];
        for (let i = 1; i <= segs; i++) {
            const t = i / segs;
            // Quadratic bend curve: stem bends progressively more towards the tip
            const windBend = windAngle * t * t * 45;
            // Apply organic sway with individual Timing Offset
            const sway = this.app.noise.get(this.app.time * 0.6 + i * 0.25 + this.timingOffset, 0) * 8 * t;
            
            pts.push({
                x: baseX + windBend + sway,
                y: baseY - segH * i,
            });
        }

        // Render stem
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Outer glow/shadow
        ctx.lineWidth = 5 * this.baseScale;
        ctx.strokeStyle = 'rgba(30, 95, 25, 0.25)';
        ctx.shadowBlur = 8;
        ctx.shadowColor = 'rgba(70, 160, 50, 0.3)';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        // Inner core stem
        ctx.lineWidth = 3 * this.baseScale;
        ctx.strokeStyle = '#2d7326';
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        // Draw leaf nodes along stem
        this.drawLeaves(ctx, pts);

        ctx.restore();

        return { tip: pts[pts.length - 1], pts };
    }

    drawLeaves(ctx, stemPts) {
        const positions = [0.2, 0.4, 0.6];

        for (let li = 0; li < positions.length; li++) {
            const idx = Math.floor(positions[li] * (stemPts.length - 1));
            const pt = stemPts[idx];
            const side = li % 2 === 0 ? 1 : -1;
            const len = (18 + this.growth * 16) * this.baseScale;
            // Flutter leaves with timing offset
            const angle = side * (0.45 + this.app.noise.get(this.app.time * 0.7 + li * 2.5 + this.timingOffset, 2) * 0.15);

            ctx.save();
            ctx.translate(pt.x, pt.y);
            ctx.rotate(angle);

            const grad = ctx.createLinearGradient(0, 0, len, 0);
            grad.addColorStop(0, 'rgba(45, 120, 38, 0.85)');
            grad.addColorStop(1, 'rgba(65, 150, 55, 0.35)');
            ctx.fillStyle = grad;
            ctx.shadowBlur = 4;
            ctx.shadowColor = 'rgba(65, 150, 55, 0.2)';

            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(len * 0.5, -8, len, -1);
            ctx.quadraticCurveTo(len * 0.5, 8, 0, 0);
            ctx.fill();

            // Leaf vein
            ctx.strokeStyle = 'rgba(80, 160, 70, 0.3)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(2, 0);
            ctx.lineTo(len * 0.75, 0);
            ctx.stroke();

            ctx.restore();
        }
    }

    // ----- Side Branches -----
    drawBranch(ctx, startX, startY, baseAngle, length, windAngle, scale) {
        const segs = 10;
        const segL = length / segs;
        const pts = [{ x: startX, y: startY }];

        for (let i = 1; i <= segs; i++) {
            const t = i / segs;
            const windBend = windAngle * t * t * 12;
            const sway = this.app.noise.get(this.app.time * 0.8 + i * 0.3 + this.timingOffset, 5) * 3.5 * t;
            const angle = baseAngle + windBend * 0.02 + sway * 0.01;

            pts.push({
                x: pts[pts.length - 1].x + Math.cos(angle) * segL + windBend * 0.25,
                y: pts[pts.length - 1].y + Math.sin(angle) * segL
            });
        }

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Outer glow
        ctx.lineWidth = 3.5 * scale;
        ctx.strokeStyle = 'rgba(30, 95, 25, 0.2)';
        ctx.shadowBlur = 6;
        ctx.shadowColor = 'rgba(65, 150, 55, 0.2)';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        // Core branch stem
        ctx.lineWidth = 2 * scale;
        ctx.strokeStyle = '#2d7326';
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        ctx.restore();

        // Branch leaf details
        this.drawBranchLeaves(ctx, pts, scale);

        return pts[pts.length - 1]; // return tip
    }

    drawBranchLeaves(ctx, branchPts, scale) {
        if (branchPts.length < 5) return;
        
        const midIdx = Math.floor(branchPts.length * 0.5);
        const pt = branchPts[midIdx];
        const prevPt = branchPts[midIdx - 1];
        if (!pt || !prevPt) return;
        
        const angle = Math.atan2(pt.y - prevPt.y, pt.x - prevPt.x) + Math.PI / 2;
        const len = 10 * scale * (1 + this.growth);

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(angle);

        const grad = ctx.createLinearGradient(0, 0, len, 0);
        grad.addColorStop(0, 'rgba(45, 120, 38, 0.8)');
        grad.addColorStop(1, 'rgba(65, 150, 55, 0.3)');
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -4, len, -1);
        ctx.quadraticCurveTo(len * 0.5, 4, 0, 0);
        ctx.fill();

        ctx.restore();
    }

    // ----- Flower Head (Tulip Shape) -----
    drawFlowerHead(ctx, cx, cy, bloom, windAngle, scale) {
        const bloomScaleFactor = 1.0 + bloom * 0.18;
        const adjustedScale = scale * bloomScaleFactor;

        ctx.save();
        ctx.translate(cx, cy);

        // --- Ambient backdrop glow ---
        const glowR = (50 + bloom * 110) * adjustedScale;
        if (bloom > 0.02) {
            const glow = ctx.createRadialGradient(0, -glowR * 0.4, 0, 0, -glowR * 0.4, glowR);
            glow.addColorStop(0, `hsla(${this.baseHue}, 100%, 65%, ${0.35 * bloom})`);
            glow.addColorStop(0.5, `hsla(${this.baseHue}, 90%, 55%, ${0.15 * bloom})`);
            glow.addColorStop(1, `hsla(${this.baseHue}, 80%, 45%, 0)`);
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(0, -glowR * 0.4, glowR, 0, Math.PI * 2);
            ctx.fill();
        }

        // Colors
        const sat = 85;
        const light = 55;

        // Outer back layer of petals
        const backPetals = [
            { angle: 0, lengthMul: 1.0, widthMul: 0.4, hueOffset: 0, lightOffset: -5 },
            { angle: -0.15 - bloom * 0.7, lengthMul: 0.95, widthMul: 0.38, hueOffset: 12, lightOffset: -3 },
            { angle: 0.15 + bloom * 0.7, lengthMul: 0.95, widthMul: 0.38, hueOffset: 12, lightOffset: -3 }
        ];

        // Inner front layer of petals
        const frontPetals = [
            { angle: -0.05 - bloom * 0.55, lengthMul: 0.9, widthMul: 0.35, hueOffset: 6, lightOffset: 2 },
            { angle: 0.05 + bloom * 0.55, lengthMul: 0.9, widthMul: 0.35, hueOffset: 6, lightOffset: 2 },
            { angle: 0, lengthMul: 0.85, widthMul: 0.32, hueOffset: -6, lightOffset: 5 }
        ];

        const maxPetalLen = 80 * adjustedScale;

        // Draw back layer
        for (const p of backPetals) {
            const flutter = this.app.noise.get(this.app.time * 1.2 + p.angle * 8 + this.timingOffset, 3) * 0.04 * (1 + bloom);
            const finalAngle = p.angle + flutter + windAngle * 0.1;
            const len = maxPetalLen * p.lengthMul;
            const wid = maxPetalLen * p.widthMul * (0.6 + bloom * 0.8);

            this.drawTulipPetal(ctx, finalAngle, len, wid, this.baseHue + p.hueOffset, sat, light + p.lightOffset, bloom);
        }

        // Draw stamen & pistil (center Details)
        if (bloom > 0.15) {
            ctx.save();
            ctx.shadowBlur = 0;
            // Center pistil
            ctx.fillStyle = `rgba(160, 230, 90, ${bloom})`;
            ctx.beginPath();
            ctx.arc(0, -maxPetalLen * 0.2, 4.5 * adjustedScale, 0, Math.PI * 2);
            ctx.fill();

            // Filaments / Stamens
            const stamenCount = 4;
            for (let i = 0; i < stamenCount; i++) {
                const a = (i / stamenCount) * Math.PI * 2 + this.app.time * 0.5;
                const r = 7 * adjustedScale * bloom;
                const sx = Math.cos(a) * r;
                const sy = -maxPetalLen * 0.2 + Math.sin(a) * r;

                // Filament stem
                ctx.strokeStyle = `rgba(235, 215, 95, ${bloom * 0.7})`;
                ctx.lineWidth = 1.2 * adjustedScale;
                ctx.beginPath();
                ctx.moveTo(0, -maxPetalLen * 0.1);
                ctx.lineTo(sx, sy);
                ctx.stroke();

                // Anther head
                ctx.fillStyle = `rgba(255, 240, 110, ${bloom})`;
                ctx.beginPath();
                ctx.arc(sx, sy, 2 * adjustedScale, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        // Draw front layer on top
        for (const p of frontPetals) {
            const flutter = this.app.noise.get(this.app.time * 1.4 + p.angle * 8 + this.timingOffset, 4) * 0.03 * (1 + bloom);
            const finalAngle = p.angle + flutter + windAngle * 0.05;
            const len = maxPetalLen * p.lengthMul;
            const wid = maxPetalLen * p.widthMul * (0.65 + bloom * 0.75);

            this.drawTulipPetal(ctx, finalAngle, len, wid, this.baseHue + p.hueOffset, sat, light + p.lightOffset, bloom);
        }

        ctx.restore();
    }

    drawTulipPetal(ctx, angle, length, width, hue, sat, light, bloom) {
        ctx.save();
        ctx.rotate(angle);

        // Core petal gradient: Base (darker, rich HSL) to tip (brighter highlight)
        const grad = ctx.createLinearGradient(0, 0, 0, -length);
        grad.addColorStop(0, `hsla(${hue + 20}, ${sat}%, ${light - 8}%, 0.95)`);
        grad.addColorStop(0.45, `hsla(${hue}, ${sat}%, ${light}%, 0.88)`);
        grad.addColorStop(0.85, `hsla(${hue - 8}, ${sat + 8}%, ${light + 10}%, 0.88)`);
        grad.addColorStop(1, `hsla(${hue - 18}, ${sat + 12}%, ${light + 16}%, 0.95)`);

        ctx.fillStyle = grad;
        ctx.shadowBlur = 10 + bloom * 16;
        ctx.shadowColor = `hsla(${hue}, 100%, 65%, ${0.2 + bloom * 0.45})`;

        // Twin Bezier curves shaping a beautiful drop petal pointing up (-Y)
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(
            -width * 1.1, -length * 0.32,
            -width * 0.9, -length * 0.85,
            0, -length
        );
        ctx.bezierCurveTo(
            width * 0.9, -length * 0.85,
            width * 1.1, -length * 0.32,
            0, 0
        );
        ctx.fill();

        // Petal central vein
        ctx.shadowBlur = 0;
        ctx.strokeStyle = `hsla(${hue + 12}, ${sat}%, ${light + 12}%, 0.22)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -length * 0.82);
        ctx.stroke();

        ctx.restore();
    }
}

// =============================================================
// MAIN APPLICATION ORCHESTRATOR
// =============================================================
class FlowerBloomApp {
    constructor() {
        // Debug logger binding to catch and display library/runtime errors
        const debugLog = document.getElementById('debug-log');
        window.addEventListener('error', (e) => {
            if (debugLog) {
                debugLog.style.display = 'block';
                debugLog.innerHTML += `<div>Error: ${e.message} at ${e.filename}:${e.lineno}</div>`;
            }
        });
        window.addEventListener('unhandledrejection', (e) => {
            if (debugLog) {
                debugLog.style.display = 'block';
                debugLog.innerHTML += `<div>Promise Error: ${e.reason}</div>`;
            }
        });

        // DOM bindings
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.video = document.getElementById('webcam');
        this.loadingEl = document.getElementById('loading');
        this.instructionsEl = document.getElementById('instructions');

        // Noise core engine
        this.noise = new OrganicNoise();

        // Clock
        this.time = 0;
        this.lastTimestamp = 0;

        // Raw gesture coordinates from MediaPipe
        this.targetBloom = 0;
        this.targetGrowth = 0;
        this.targetWindForce = 0;

        // Interpolated global wind
        this.windForce = 0;

        // Wind tracking variables to prevent velocity jumps between different hands
        this.prevLeftHandX = null;
        this.prevRightHandX = null;

        // Skeletons
        this.handLandmarks = [];
        this.handHandedness = [];
        this.handsDetected = 0;

        // Particle sparkle field
        this.particles = [];

        // Plant Garden array
        this.plants = [];

        // App Initializations
        this.resize();
        window.addEventListener('resize', () => this.resize());

        this.initParticles();
        this.initGarden();
        this.initHandTracking();

        // Fade out glass instruction banner after 9 seconds
        setTimeout(() => {
            this.instructionsEl?.classList.add('hidden');
        }, 9000);

        // Start render loop
        requestAnimationFrame((ts) => this.animate(ts));
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        for (const p of this.particles) {
            p.cw = this.canvas.width;
            p.ch = this.canvas.height;
        }
    }

    initParticles() {
        const count = 75; // Increased slightly for richer multi-flower visual density
        for (let i = 0; i < count; i++) {
            this.particles.push(new Particle(this.canvas.width, this.canvas.height));
        }
    }

    initGarden() {
        // Create 3 distinct flower plants positioned Left, Center, and Right
        // FlowerPlant params: (xPct, baseHue, baseScale, heightFactor, timingOffset, app)
        this.plants = [
            new FlowerPlant(0.24, 270, 0.95, 0.40, 1.25, this), // Left Purple plant
            new FlowerPlant(0.50, 345, 1.25, 0.48, 0.00, this), // Center Crimson plant (Largest)
            new FlowerPlant(0.76, 32, 1.05, 0.44, 2.80, this)   // Right Yellow/Gold plant
        ];
    }

    initHandTracking() {
        const debugLog = document.getElementById('debug-log');
        if (typeof Hands === 'undefined') {
            const err = "ReferenceError: MediaPipe 'Hands' library is not loaded. Please check your internet connection or if the CDN is blocked.";
            console.error(err);
            if (debugLog) {
                debugLog.style.display = 'block';
                debugLog.innerHTML += `<div style="color: #ff5082; font-weight: bold;">${err}</div>`;
            }
            return;
        }

        const hands = new Hands({
            locateFile: (file) =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
        });

        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.65,
            minTrackingConfidence: 0.55,
        });

        hands.onResults((r) => this.onHandResults(r));

        const cam = new Camera(this.video, {
            onFrame: async () => {
                await hands.send({ image: this.video });
            },
            width: 1280,
            height: 720,
        });

        cam.start().then(() => {
            // Smoothly remove loading screen
            setTimeout(() => this.loadingEl?.classList.add('hidden'), 800);
        });
    }

    onHandResults(results) {
        this.handLandmarks = results.multiHandLandmarks || [];
        this.handHandedness = results.multiHandedness || [];
        this.handsDetected = this.handLandmarks.length;

        let leftPinch = 0;
        let rightPinch = 0;
        let hasLeft = false;
        let hasRight = false;
        let leftWind = 0;
        let rightWind = 0;

        if (this.handsDetected > 0) {
            for (let i = 0; i < this.handsDetected; i++) {
                const hand = this.handLandmarks[i];
                const handedness = this.handHandedness[i];
                const isLeft = handedness && handedness.label === 'Left';
                const pinch = this.calcPinchDistance(hand);
                const center = this.palmCenter(hand);

                if (isLeft) {
                    leftPinch = pinch;
                    hasLeft = true;
                    if (this.prevLeftHandX !== null) {
                        const dx = center.x - this.prevLeftHandX;
                        // Accumulate velocity to drive wind force
                        leftWind = dx * 16;
                    }
                    this.prevLeftHandX = center.x;
                } else {
                    rightPinch = pinch;
                    hasRight = true;
                    if (this.prevRightHandX !== null) {
                        const dx = center.x - this.prevRightHandX;
                        rightWind = dx * 16;
                    }
                    this.prevRightHandX = center.x;
                }
            }

            // Left hand controls Bloom
            this.targetBloom = hasLeft ? leftPinch : 0;
            // Right hand controls Growth
            this.targetGrowth = hasRight ? rightPinch : 0;
            // Combined horizontal velocity wind
            this.targetWindForce = leftWind + rightWind;

            // Reset tracked X positions for lost hands to prevent huge speed spikes
            if (!hasLeft) this.prevLeftHandX = null;
            if (!hasRight) this.prevRightHandX = null;
        } else {
            // Decaying targets back to rest state when hands are removed
            this.targetBloom *= 0.93;
            this.targetGrowth *= 0.93;
            this.targetWindForce *= 0.85;

            this.prevLeftHandX = null;
            this.prevRightHandX = null;
        }
    }

    calcPinchDistance(lm) {
        const thumb = lm[4];   // thumb tip
        const index = lm[8];   // index fingertip
        const wrist = lm[0];
        const mcp = lm[9];     // middle MCP joint

        // Wrist-to-MCP scale reference
        const ref = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);
        if (ref < 0.01) return 0;

        const dist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
        // Normalize pinch distance: ~0 (closed pinch), ~1 (fully opened)
        return Math.min(1, Math.max(0, (dist / ref - 0.15) * 1.65));
    }

    palmCenter(lm) {
        const ids = [0, 5, 9, 13, 17]; // Wrist and base knuckle MCP joints
        let x = 0, y = 0;
        for (const i of ids) { x += lm[i].x; y += lm[i].y; }
        return { x: x / ids.length, y: y / ids.length };
    }

    // ----- Render Hand Skeletons & Overlay HUDs -----
    drawHandSkeleton(lm, handedness) {
        const ctx = this.ctx;
        const cw = this.canvas.width;
        const ch = this.canvas.height;

        const thumbTip = lm[4];
        const indexTip = lm[8];

        if (thumbTip && indexTip) {
            const tx = thumbTip.x * cw;
            const ty = thumbTip.y * ch;
            const ix = indexTip.x * cw;
            const iy = indexTip.y * ch;

            const isLeft = handedness && handedness.label === 'Left';
            const labelText = isLeft ? '✿ Left: Bloom Control' : '🌱 Right: Growth Control';
            const glowColor = isLeft ? 'rgba(255, 80, 130, 0.85)' : 'rgba(56, 193, 114, 0.85)';
            const colorTheme = isLeft ? '#ff5082' : '#38c172';

            // Dotted indicator connection
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 2;
            ctx.strokeStyle = colorTheme;
            ctx.shadowBlur = 8;
            ctx.shadowColor = glowColor;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(ix, iy);
            ctx.stroke();
            ctx.restore();

            // Glowing index/thumb dots
            ctx.save();
            ctx.shadowBlur = 10;
            ctx.shadowColor = glowColor;
            ctx.fillStyle = colorTheme;
            ctx.beginPath();
            ctx.arc(tx, ty, 6, 0, Math.PI * 2);
            ctx.arc(ix, iy, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Floating guide tag (unmirrored coordinate space)
            const midX = (tx + ix) / 2;
            const midY = (ty + iy) / 2;

            ctx.save();
            ctx.translate(cw, 0);
            ctx.scale(-1, 1);

            ctx.font = 'bold 12px Inter, sans-serif';
            const textWidth = ctx.measureText(labelText).width;
            const padX = 10;
            const padY = 6;
            const pillW = textWidth + padX * 2;
            const pillH = 22;

            const drawX = cw - midX;
            const drawY = midY - 20;

            // Rounded glass container pill
            ctx.fillStyle = 'rgba(12, 6, 22, 0.8)';
            ctx.strokeStyle = colorTheme;
            ctx.lineWidth = 1;
            ctx.shadowBlur = 6;
            ctx.shadowColor = glowColor;
            ctx.beginPath();
            ctx.roundRect(drawX - pillW / 2, drawY - pillH / 2, pillW, pillH, 6);
            ctx.fill();
            ctx.stroke();

            // White text label
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = 0;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(labelText, drawX, drawY);

            ctx.restore();
        }
    }

    // ----- Post-Process screen-blend Bloom Glow -----
    drawPostGlow(cx, cy, bloomAmount, hue) {
        if (bloomAmount < 0.05) return;
        const ctx = this.ctx;

        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const r = 110 + bloomAmount * 150;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `hsla(${hue}, 100%, 65%, ${bloomAmount * 0.16})`);
        g.addColorStop(0.5, `hsla(${hue}, 90%, 55%, ${bloomAmount * 0.07})`);
        g.addColorStop(1, `hsla(${hue}, 80%, 45%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // ----- HUD diagnostics panel -----
    drawHUD() {
        const ctx = this.ctx;
        const cw = this.canvas.width;

        ctx.save();
        // Counter-flip coordinates to cancel canvas mirroring
        ctx.translate(cw, 0);
        ctx.scale(-1, 1);

        ctx.font = '600 14px Inter, sans-serif';
        ctx.textAlign = 'left';

        const px = 20;
        const py = 22;

        // Semi-transparent status tray
        ctx.fillStyle = 'rgba(10, 5, 20, 0.45)';
        ctx.beginPath();
        ctx.roundRect(px - 10, py - 14, 150, 78, 12);
        ctx.fill();

        // Bloom
        ctx.fillStyle = 'rgba(255, 170, 200, 0.95)';
        ctx.shadowBlur = 6;
        ctx.shadowColor = 'rgba(255, 100, 150, 0.4)';
        ctx.fillText(`Bloom: ${(this.plants[1].bloom * 100).toFixed(0)}%`, px, py + 6);

        // Growth
        ctx.fillStyle = 'rgba(140, 255, 140, 0.95)';
        ctx.shadowColor = 'rgba(80, 255, 80, 0.4)';
        ctx.fillText(`Grow: ${(this.plants[1].growth * 100).toFixed(0)}%`, px, py + 28);

        // Wind
        ctx.fillStyle = 'rgba(140, 200, 255, 0.95)';
        ctx.shadowColor = 'rgba(80, 150, 255, 0.4)';
        ctx.fillText(`Wind: ${this.windForce.toFixed(2)}`, px, py + 50);

        ctx.restore();
    }

    // ----- ANIMATION LOOP -----
    animate(timestamp) {
        // Delta time computation
        const dt = this.lastTimestamp ? (timestamp - this.lastTimestamp) / 16.67 : 1;
        this.lastTimestamp = timestamp;
        this.time += 0.016 * dt;

        const ctx = this.ctx;
        const cw = this.canvas.width;
        const ch = this.canvas.height;

        // Smoothly ease global wind values
        this.windForce += (this.targetWindForce - this.windForce) * 0.06 * dt;

        // Layer continuous natural breeze + hand kinetic wind
        const naturalBreeze = this.noise.get(this.time * 0.7, 1) * 0.12;
        const totalWind = naturalBreeze + this.windForce * 0.16;

        // Clear stage
        ctx.clearRect(0, 0, cw, ch);

        // 1. Draw hand guide overlays
        for (let i = 0; i < this.handLandmarks.length; i++) {
            const lm = this.handLandmarks[i];
            const handedness = this.handHandedness[i];
            this.drawHandSkeleton(lm, handedness);
        }

        // 2. Update and draw sparkles/pollen
        for (const p of this.particles) {
            p.update(totalWind, dt);
            p.draw(ctx);
        }

        // 3. Update and draw the plants
        for (const plant of this.plants) {
            plant.update(this.targetBloom, this.targetGrowth, dt);
            plant.draw(ctx, totalWind);
        }

        // 4. Draw diagnostic dashboard HUD
        this.drawHUD();

        requestAnimationFrame((ts) => this.animate(ts));
    }
}

// =============================================================
// BOOTSTRAP
// =============================================================
window.addEventListener('DOMContentLoaded', () => {
    new FlowerBloomApp();
});
