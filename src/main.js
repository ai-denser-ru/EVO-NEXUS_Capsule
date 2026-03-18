// src/main.js

class AgentRenderer {
    constructor(canvasId, dnaHash) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext('2d');
        this.dna = dnaHash || this.generateDNA();
        this.parts = []; // Array of { points, edges, offset, scale }
        this.angle = 0;
        this.animationState = 'idle'; // idle, feed, clean, groom, nav
        this.animationTimer = 0;
        this.particles = [];
        this.entropyNoise = []; // For Layer 2 visual junk

        this.initFromDNA();
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    generateDNA() {
        return '0x' + Array(64).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('');
    }

    resize() {
        if (!this.canvas || !this.canvas.parentElement) return;
        const parent = this.canvas.parentElement;
        this.canvas.width = parent.clientWidth;
        this.canvas.height = parent.clientHeight;
    }

    createPart(dnaSlice, segments, sides, baseRadius, yOffset, scale = 1.0) {
        const seed = parseInt(dnaSlice, 16) || 12345;
        const points = [];
        const edges = [];

        for (let i = 0; i < segments; i++) {
            let taper = 1.0;
            const mode = seed % 4;
            if (mode === 0) taper = Math.sin((i / segments) * Math.PI); // Blob
            if (mode === 1) taper = 1.0 - (i / segments); // Cone
            if (mode === 2) taper = 0.5 + 0.5 * (i / segments); // Flared
            if (mode === 3) taper = 0.8 + 0.2 * Math.cos((i / segments) * Math.PI * 4); // Ridged

            const r = baseRadius * taper;
            const y = (i - segments / 2) * (15 + (seed % 10));

            for (let j = 0; j < sides; j++) {
                const theta = (j / sides) * Math.PI * 2;
                points.push({
                    x: Math.cos(theta) * r,
                    y: y,
                    z: Math.sin(theta) * r
                });
            }
        }

        for (let i = 0; i < segments; i++) {
            for (let j = 0; j < sides; j++) {
                const idx = i * sides + j;
                const nextIdx = i * sides + (j + 1) % sides;
                edges.push([idx, nextIdx]);
                if (i < segments - 1) {
                    edges.push([idx, idx + sides]);
                }
            }
        }

        return { points, edges, offset: { x: 0, y: yOffset, z: 0 }, scale };
    }

    initFromDNA() {
        this.parts = [];
        const dna = this.dna.slice(2);

        // --- BODY ---
        const bodyDNA = dna.slice(0, 8);
        const bodySegments = 6 + (parseInt(bodyDNA[0], 16) % 6);
        const bodySides = 4 + (parseInt(bodyDNA[1], 16) % 5);
        const bodyRadius = 30 + (parseInt(bodyDNA[2], 16) * 2);
        this.parts.push(this.createPart(bodyDNA, bodySegments, bodySides, bodyRadius, 0));

        // --- HEAD / CORE ---
        const headDNA = dna.slice(8, 16);
        const hasHead = parseInt(headDNA[0], 16) > 4;
        if (hasHead) {
            const headRadius = bodyRadius * 0.6;
            this.parts.push(this.createPart(headDNA, 4, 6, headRadius, -(bodySegments * 10), 0.8));
        }

        // --- SATELLITES / LIMBS ---
        const limbDNA = dna.slice(16, 24);
        const limbCount = parseInt(limbDNA[0], 16) % 5; // 0 to 4
        for (let l = 0; l < limbCount; l++) {
            const angle = (l / limbCount) * Math.PI * 2;
            const dist = bodyRadius * 1.5;
            const limbPart = this.createPart(limbDNA, 3, 4, 10, 0, 0.5);
            limbPart.offset = {
                x: Math.cos(angle) * dist,
                y: (parseInt(limbDNA[1], 16) - 8) * 5,
                z: Math.sin(angle) * dist
            };
            this.parts.push(limbPart);
        }
    }

    project(p, offset, scale) {
        const desktop = window.innerWidth > 1000;
        const perspective = desktop ? 1200 : 400; // Even deeper for desktop
        const baseScale = desktop ? 1200 : 250; // Massively increased desktop scale

        const z = p.z + offset.z + perspective;
        const cx = this.canvas.width / 2;
        const cy = this.canvas.height / 2;
        const s = (offset.s || 1) * scale;
        return {
            x: ((p.x + offset.x) * s * baseScale / z) + cx,
            y: ((p.y + offset.y) * s * baseScale / z) + cy,
            depth: z
        };
    }

    rotate(p, angle) {
        const rad = angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return {
            x: p.x * cos - p.z * sin,
            y: p.y,
            z: p.x * sin + p.z * cos
        };
    }

    draw() {
        if (!this.ctx) return;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Handle Animations
        // Update Logic
        this.angle += (this.animationState === 'nav') ? 2.0 : 0.5;
        if (this.animationTimer > 0) {
            this.animationTimer--;
            if (this.animationTimer === 0) this.animationState = 'idle';
        }

        const breath = (this.animationState === 'groom')
            ? Math.sin(Date.now() / 200) * 0.3 + 1.2
            : Math.sin(Date.now() / 1000) * 0.1 + 1.0;

        // Draw Parts
        this.parts.forEach(part => {
            const projectedPoints = part.points.map(p => {
                // 1. Local rotation of the part
                let pRot = this.rotate(p, this.angle);

                // 2. Orbital rotation of the offset (Synchronized)
                let oRot = this.rotate(part.offset, this.angle); // Full Sync Orbit

                const pWorld = {
                    x: (pRot.x + oRot.x) * breath,
                    y: (pRot.y + oRot.y) * breath,
                    z: (pRot.z + oRot.z) * breath
                };
                return this.project(pWorld, { x: 0, y: 0, z: 0 }, part.scale);
            });

            // Groming/Interacting turns the wireframe white and thick
            if (this.animationState === 'groom') {
                this.ctx.strokeStyle = '#fff';
                this.ctx.lineWidth = 2;
            } else {
                this.ctx.strokeStyle = '#00ff41';
                this.ctx.lineWidth = 1;
            }

            this.ctx.beginPath();
            part.edges.forEach(([i, j]) => {
                const p1 = projectedPoints[i];
                const p2 = projectedPoints[j];
                this.ctx.moveTo(p1.x, p1.y);
                this.ctx.lineTo(p2.x, p2.y);
            });
            this.ctx.stroke();
        });

        // Particles (Feed / Groom)
        this.updateParticles();

        // Layer 2: Entropy Noise Cleanup (Visual representation)
        if (this.animationState === 'clean') {
            this.drawCleanSweep();
        }

        requestAnimationFrame(() => this.draw());
    }

    updateParticles() {
        if (this.animationState === 'feed' && Math.random() > 0.4) {
            this.particles.push({
                x: this.canvas.width / 2 + (Math.random() - 0.5) * 100,
                y: this.canvas.height,
                vx: (Math.random() - 0.5) * 4,
                vy: -Math.random() * 6 - 4,
                life: 80,
                char: Math.random() > 0.5 ? '0' : '1'
            });
        }

        if (this.animationState === 'groom' && Math.random() > 0.5) {
            this.particles.push({
                x: this.canvas.width / 2 + (Math.random() - 0.5) * 80,
                y: this.canvas.height / 2 + (Math.random() - 0.5) * 80,
                vx: (Math.random() - 0.5) * 6,
                vy: (Math.random() - 0.5) * 6,
                life: 50,
                char: '+'
            });
        }

        // Draw static entropy junk (Layer 2 simulated)
        this.ctx.font = '12px monospace';
        this.entropyNoise.forEach(n => {
            this.ctx.fillStyle = `rgba(0, 255, 65, ${0.1 + Math.random() * 0.2})`;
            this.ctx.fillText(n.char, n.x, n.y);
        });

        this.particles = this.particles.filter(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.life--;
            this.ctx.fillStyle = (p.char === '+') ? `rgba(255, 255, 255, ${p.life / 50})` : `rgba(0, 255, 65, ${p.life / 80})`;
            this.ctx.fillText(p.char, p.x, p.y);
            return p.life > 0;
        });
    }

    drawCleanSweep() {
        const progress = 1.0 - (this.animationTimer / 60);
        const y = this.canvas.height * progress;

        // Remove entropy noise during sweep
        this.entropyNoise = this.entropyNoise.filter(n => n.y > y);

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(0, y);
        this.ctx.lineTo(this.canvas.width, y);
        this.ctx.stroke();
    }

    triggerAnimation(type) {
        this.animationState = type;
        this.animationTimer = type === 'nav' ? 120 : 80; // Longer timers for better visibility

        const viewport = document.getElementById('agent-viewport');
        if (viewport) viewport.classList.add('neon-bloom');

        // Spawn extra particles for immediate feedback
        if (type === 'groom' || type === 'play') {
            for (let i = 0; i < 25; i++) {
                this.particles.push({
                    x: this.canvas.width / 2,
                    y: this.canvas.height / 2,
                    vx: (Math.random() - 0.5) * 12,
                    vy: (Math.random() - 0.5) * 12,
                    life: 60,
                    char: '+'
                });
            }
        }

        setTimeout(() => {
            if (viewport) viewport.classList.remove('neon-bloom');
        }, 1000);
    }

    populateEntropy() {
        for (let i = 0; i < 20; i++) {
            this.entropyNoise.push({
                x: Math.random() * this.canvas.width,
                y: Math.random() * this.canvas.height,
                char: ['?', '#', '*', '@', '$'][Math.floor(Math.random() * 5)]
            });
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    console.log('Capsule OS Initializing...');

    // Initialize Renderer
    const renderer = new AgentRenderer('agent-canvas');
    if (renderer.canvas) {
        renderer.draw();
        renderer.populateEntropy(); // Pre-load some junk for testing

        // Allow clicking the Agent to regenerate
        renderer.canvas.addEventListener('click', () => {
            renderer.dna = renderer.generateDNA();
            renderer.initFromDNA();
            addLogEntry('DNA_SEQUENCE_RECOMPILED');
            renderer.triggerAnimation('nav');
        });
    }

    const terminalLog = document.getElementById('terminal-log');
    const navOverlay = document.getElementById('nav-overlay');
    const locationView = document.getElementById('location-view');

    const buttons = {
        feed: document.getElementById('btn-feed'),
        clean: document.getElementById('btn-clean'),
        play: document.getElementById('btn-play'),
        nav: document.getElementById('btn-nav'),
        cancelNav: document.getElementById('btn-nav-cancel')
    };

    // --- AGENT STATE & REGISTRY ---
    const state = {
        activeAgentId: 0,
        agents: [
            { id: 0, name: "UNIT_77_PRIME", owner: "OPERATOR_01", dna: renderer.dna },
            { id: 1, name: "XENO_RENTAL_A", owner: "LEASED_BY_VAULT", dna: renderer.generateDNA() },
            { id: 2, name: "VOID_STALKER", owner: "NEBULA_CORP", dna: renderer.generateDNA() },
            { id: 3, name: "DATA_WORM.exe", owner: "UNDERGROUND_NET", dna: renderer.generateDNA() },
            { id: 4, name: "CYBER_MANTIS", owner: "BIO_HACK_LAB", dna: renderer.generateDNA() },
            { id: 5, name: "PULSE_CORE_MINI", owner: "CRON_BANK", dna: renderer.generateDNA() },
            { id: 6, name: "GHOST_SHELL", owner: "UNKNOWN", dna: renderer.generateDNA() }
        ],
        integrity: 80,
        vitality: 60,
        energy: 100,
        cron: 14200,
        news: [
            "TREE_OF_LIFE: Progress at 42%. Bloom imminent.",
            "BABEL_LIBRARY: Genetic syllable sync in progress.",
            "NURSERY_SAFE_ZONE: No anomalies detected.",
            "HYPERBOLIC_CHAMBER: Temporal dilation stabilized at 10x.",
            "NEXUS_CORE: Stability improved by 14%"
        ],
        dashboardTab: 'status',
        settings: {
            language: 'EN',
            theme: 'DARK',
            sound: true,
            lens: 'CYBER-CRUNCH'
        },
        translations: {
            EN: {
                INTEGRITY: "SYSTEM_INTEGRITY", VITALITY: "BIOLOGICAL_VITALITY", ENERGY: "POWER_RESERVE",
                FEED: "FEED", CLEAN: "CLEAN", GROOM: "GROOM", NAV: "NAV",
                STATUS: "SYSTEM_STATUS", SETTINGS: "UI_SETTINGS", LORE: "WORLD_LORE", ROADMAP: "DEV_ROADMAP", BRIEFING: "MISSION_BRIEFING",
                LENS_CONTROL: "LENS_INTERFACE_CONTROL", SYSTEM_LANGUAGE: "GLOBAL_LANGUAGE", AUDIOX_LINK: "AUDIO_UPLINK",
                PROJECT_PORTAL: "CORE_PROJECT_PORTAL", RETURN: "RETURN_TO_COMMAND",
                MISSION: "THE_EVOCORE_MANIFESTO",
                PHILOSOPHY: "The Headless Metaverse protocol decouples logic from visuals. Data remains on-chain; Lenses provide the window. Capsule is the primary autonomous observer of this evolution.",
                NEWS_TOL: "TREE_OF_LIFE: Bloom progress at 42%. Aether levels stable.",
                NEWS_BABEL: "BABEL_LIBRARY: Genetic syllable sync complete. Ancient buffs available.",
                NEWS_NURSERY: "NURSERY_ZONE: Safe evolution protocols active. No anomalies.",
                NEWS_HYPER: "HYPER_CHAMBER: Temporal dilation stabilized at 10x. Integrity check required.",
                LORE_BABEL_TITLE: "BABEL_LIBRARY", LORE_BABEL_DESC: "Archive of genetic syllables. Used to unlock ancient buffs and evolutionary paths.",
                LORE_HYPER_TITLE: "HYPER_CHAMBER", LORE_HYPER_DESC: "Dilation zone for accelerated learning. 10x growth at the cost of 10x integrity decay.",
                LORE_COLISEUM_TITLE: "THE_COLISEUM", LORE_COLISEUM_DESC: "High-stakes arena with PERMADEATH. The ultimate testing ground for survival of the fittest.",
                LORE_NURSERY_TITLE: "THE_NURSERY", LORE_NURSERY_DESC: "Neutral zone where combat is disabled. Ideal for social strategy and early-stage entity growth.",
                DESC_BABEL: "A fractal infinite library where genetic fragments of ancient entities are stored. Players assemble 'Syllables' to mutate DNA and unlock 'God-Tier' traits.",
                DESC_HYPER: "Utilizes non-Euclidean geometry to wrap time. Entities inside experience 24 hours in mere minutes. Warning: Accelerates hunger and wear-and-tear.",
                DESC_COLISEUM: "The digital 'O.K. Corral'. Defeat here is absolute. When an entity dies in the Coliseum, its private keys are burned. High risk, legendary rewards.",
                DESC_NURSERY: "The starting micro-domain for all new spawns. Features 'The Soft Barrier' preventing all PvP. Entities learn to trade and communicate here."
            },
            RU: {
                INTEGRITY: "ЦЕЛОСТНОСТЬ_СИСТЕМЫ", VITALITY: "ЖИЗНЕННАЯ_ЭНЕРГИЯ", ENERGY: "РЕЗЕРВ_ПИТАНИЯ",
                FEED: "КОРМИТЬ", CLEAN: "ЧИСТКА", GROOM: "УХОД", NAV: "НАВИГАЦИЯ",
                STATUS: "СТАТУС_СИСТЕМЫ", SETTINGS: "НАСТРОЙКИ_ИНТЕРФЕЙСА", LORE: "ЛОКАЦИИ_МИРА", ROADMAP: "ПЛАН_РАЗВИТИЯ", BRIEFING: "МИССИЯ_ПРОЕКТА",
                LENS_CONTROL: "УПРАВЛЕНИЕ_ЛИНЗАМИ", SYSTEM_LANGUAGE: "ЯЗЫК_ИНТЕРФЕЙСА", AUDIOX_LINK: "АУДИО_КАНАЛ",
                PROJECT_PORTAL: "ГЛАВНЫЙ_ПОРТАЛ", RETURN: "ВЕРНУТЬСЯ",
                MISSION: "МАНИФЕСТ_EVOCORE",
                PHILOSOPHY: "Протокол Headless Metaverse отделяет логику от визуала. Данные живут в блокчейне, Линзы — лишь окна. Капсула — главный автономный наблюдатель этой эволюции.",
                NEWS_TOL: "ДРЕВО_ЖИЗНИ: Прогресс цветения 42%. Уровни Эфира в норме.",
                NEWS_BABEL: "БИБЛИОТЕКА_ВАВИЛОНА: Синхронизация слогов завершена. Доступны баффы.",
                NEWS_NURSERY: "ЗОНА_ЯСЛИ: Протоколы безопасной эволюции активны. Без аномалий.",
                NEWS_HYPER: "ГИПЕР_КАМЕРА: Временная дилатация 10x. Требуется проверка целостности.",
                LORE_BABEL_TITLE: "БИБЛИОТЕКА_ВАВИЛОНА", LORE_BABEL_DESC: "Архив генетических слогов для открытия древних путей развития.",
                LORE_HYPER_TITLE: "ГИПЕР_КАМЕРА", LORE_HYPER_DESC: "Зона ускоренного обучения 10x ценой ускоренного износа систем.",
                LORE_COLISEUM_TITLE: "КОЛИЗЕЙ", LORE_COLISEUM_DESC: "Арена с ПЕРМАНЕНТНОЙ СМЕРТЬЮ. Финальное испытание для сильнейших.",
                LORE_NURSERY_TITLE: "ЯСЛИ", LORE_NURSERY_DESC: "Нейтральная зона без урона. Идеальна для социализации и раннего роста.",
                DESC_BABEL: "Фрактальная бесконечная библиотека, где хранятся фрагменты кода древних сущностей. Игроки собирают «Слоги» для мутаций ДНК-протокола.",
                DESC_HYPER: "Использует неевклидову геометрию для искривления времени. Сущности проживают 24 часа за минуты. Внимание: Ускоряет голод и износ.",
                DESC_COLISEUM: "Цифровой 'О.К. Корраль'. Поражение здесь абсолютно. При смерти в Колизее приватные ключи сущности сжигаются. Высокий риск, легендарные награды.",
                DESC_NURSERY: "Стартовый микро-домен для всех новичков. Защищен «Мягким Барьером», блокирующим PvP. Здесь сущности учатся торговать и общаться."
            },
            ES: {
                INTEGRITY: "INTEGRIDAD_DEL_SISTEMA", VITALITY: "VITALIDAD_BIOLÓGICA", ENERGY: "RESERVA_DE_ENERGÍA",
                FEED: "NUTRIR", CLEAN: "LIMPIAR", GROOM: "CUIDAR", NAV: "NAV",
                STATUS: "ESTADO_DEL_SISTEMA", SETTINGS: "AJUSTES_DE_UI", LORE: "HISTORIA_DEL_MUNDO", ROADMAP: "RUTA_DE_DEV", BRIEFING: "RESUMEN_DE_MISIÓN",
                LENS_CONTROL: "CONTROL_DE_LENTES", SYSTEM_LANGUAGE: "IDIOMA_GLOBAL", AUDIOX_LINK: "ENLACE_DE_AUDIO",
                PROJECT_PORTAL: "PORTAL_DEL_PROYECTO", RETURN: "VOLVER_AL_MANDO",
                MISSION: "EL_MANIFIESTO_EVOCORE",
                PHILOSOPHY: "El protocolo Headless Metaverse desacopla la lógica de lo visual. Los datos viven en la cadena; las Lentes son ventanas. Capsule es el observador autónomo principal.",
                NEWS_TOL: "ÁRBOL_DE_VIDA: Progreso 42%. Niveles de Éter estables.",
                NEWS_BABEL: "BIBLIOTECA_BABEL: Sincronización de sílabas completa. Buffs antiguos listos.",
                NEWS_NURSERY: "ZONA_GUARDERÍA: Protocolos de evolución segura activos. Sin anomalías.",
                NEWS_HYPER: "CÁMARA_HÍPER: Dilatación temporal estabilizada 10x. Integridad requerida.",
                LORE_BABEL_TITLE: "BIBLIOTECA_DE_BABEL", LORE_BABEL_DESC: "Archivo de sílabas genéticas. Úsalo para desbloquear caminos antiguos.",
                LORE_HYPER_TITLE: "CÁMARA_HIPERBÓLICA", LORE_HYPER_DESC: "Zona de dilatación para aprendizaje 10x a costa de degradación 10x.",
                LORE_COLISEUM_TITLE: "EL_COLISEO", LORE_COLISEUM_DESC: "Arena con MUERTE PERMANENTE. La prueba definitiva de supervivencia.",
                LORE_NURSERY_TITLE: "LA_GUARDERÍA", LORE_NURSERY_DESC: "Zona neutral sin combate. Ideal para estrategia social y crecimiento inicial.",
                DESC_BABEL: "Biblioteca infinita fractal con fragmentos genéticos antiguos. Los jugadores ensamblan 'Sílabas' для mutar el ADN.",
                DESC_HYPER: "Usa geometría no euclidiana para envolver el tiempo. 24 horas pasan en minutos. Advertencia: Acelera el hambre y el desgaste.",
                DESC_COLISEUM: "El duelo digital. La derrota es absoluta. Cuando una entidad muere aquí, sus llaves privadas se queman. Gran riesgo, recompensas legendarias.",
                DESC_NURSERY: "Micro-dominio inicial. Cuenta con 'La Barrera Suave' que impide el PvP. Las entidades aprenden a comerciar y comunicarse aquí."
            }
        },
        t: function (key) {
            return this.translations[this.settings.language][key] || key;
        },
        lastUpdate: Date.now(),
        uiLocked: false,
        expandedBriefingId: null, // TRACK ACCORDION STATE
        readLoreItems: new Set(),
        unlockedLenses: new Set(['CYBER-CRUNCH'])
    };

    const statsUI = {
        integrity: document.querySelector('.gauge[data-label="INTEGRITY"]'),
        vitality: document.querySelector('.gauge[data-label="VITALITY"]'),
        energy: document.querySelector('.gauge[data-label="ENERGY"]')
    };

    const updateUIStrings = () => {
        // Update Gauges label text
        Object.keys(statsUI).forEach(key => {
            const gauge = statsUI[key];
            if (gauge) {
                const label = gauge.getAttribute('data-label');
                const labelEl = gauge.querySelector('.label');
                if (labelEl) labelEl.textContent = `${state.t(label)}:`;
            }
        });

        // Update main buttons
        if (buttons.feed) buttons.feed.textContent = `> ${state.t('FEED')}`;
        if (buttons.clean) buttons.clean.textContent = `> ${state.t('CLEAN')}`;
        if (buttons.play) buttons.play.textContent = `> ${state.t('GROOM')}`;
        if (buttons.nav) buttons.nav.textContent = `> ${state.t('NAV')}`;
    };

    const updateStatsUI = () => {
        const syncGauge = (id, val) => {
            const gauge = statsUI[id];
            if (!gauge) return;
            const bar = gauge.querySelector('.bar');
            const value = gauge.querySelector('.value');

            const total = 10;
            const filled = Math.floor(val / 10);
            const empty = total - filled;
            bar.textContent = `[${'|'.repeat(filled)}${'-'.repeat(empty)}]`;
            value.textContent = `${Math.floor(val)}%`;

            if (val < 20) {
                gauge.style.color = '#ff3b3b';
                gauge.style.textShadow = '0 0 10px #ff0000';
                document.body.classList.add('critical-glitch');
            } else {
                gauge.style.color = 'var(--accent-color)';
                gauge.style.textShadow = '0 0 8px rgba(0, 255, 65, 0.6)';
                if (state.integrity >= 20) document.body.classList.remove('critical-glitch');
            }
        };

        syncGauge('integrity', state.integrity);
        syncGauge('vitality', state.vitality);
        syncGauge('energy', state.energy);
        updateUIStrings(); // Ensure translated labels are correct
    };

    const addLogEntry = (text) => {
        if (!terminalLog) return;
        const entry = document.createElement('div');
        entry.className = 'log-entry';
        entry.textContent = `> ${text}`;

        const cursor = terminalLog.querySelector('.log-cursor');
        if (cursor) {
            terminalLog.insertBefore(entry, cursor);
        } else {
            terminalLog.appendChild(entry);
        }

        terminalLog.scrollTop = terminalLog.scrollHeight;
    };

    const setButtonsLocked = (locked) => {
        state.uiLocked = locked; // Update functional state
        Object.values(buttons).forEach(btn => {
            if (btn && btn.id !== 'btn-nav-cancel') {
                btn.disabled = locked;
            }
        });

        if (locked) {
            document.body.classList.add('mode-overlay');
        } else {
            document.body.classList.remove('mode-overlay', 'mode-location');
        }
    };

    const updateNavScrollHint = () => {
        const menu = document.querySelector('.nav-menu');
        if (!menu) return;

        // Use a more generous threshold to avoid phantom scroll hints
        const hasOverflow = menu.scrollHeight > menu.clientHeight + 40;
        const isAtBottom = Math.abs(menu.scrollHeight - menu.scrollTop - menu.clientHeight) < 30;

        if (hasOverflow && !isAtBottom) {
            menu.classList.add('has-scroll-hint');
        } else {
            menu.classList.remove('has-scroll-hint');
        }
    };

    const handleCommand = (cmd) => {
        if (state.uiLocked && cmd !== 'nav') return; // BLOCK GHOST CLICKS
        if (cmd === 'nav') {
            navOverlay.classList.remove('hidden');
            setButtonsLocked(true);
            setTimeout(updateNavScrollHint, 50); // Initial check
            addLogEntry('OPENING_NAV_SYSTEM...');
            return;
        }

        addLogEntry(`EXECUTING: ${cmd.toUpperCase()}...`);
        renderer.triggerAnimation(cmd);

        // Feedback for Grooming
        if (cmd === 'play') {
            document.body.classList.add('grooming-flash');
            const viewport = document.getElementById('agent-viewport');
            viewport.classList.add('grooming-pulse');
            
            // Spawn Advanced HTML Particles
            for (let i = 0; i < 15; i++) {
                const particle = document.createElement('div');
                particle.className = 'html-particle';
                particle.textContent = ['+', '♥', '♦', '♥', '✨'][Math.floor(Math.random() * 5)];
                particle.style.left = `calc(50% + ${(Math.random() - 0.5) * 120}px)`;
                particle.style.top = `calc(50% + ${(Math.random() - 0.5) * 120}px)`;
                particle.style.animationDuration = `${0.8 + Math.random() * 0.6}s`;
                particle.style.animationDelay = `${Math.random() * 0.3}s`;
                
                viewport.appendChild(particle);
                setTimeout(() => particle.remove(), 2000);
            }
            
            setTimeout(() => {
                document.body.classList.remove('grooming-flash');
                viewport.classList.remove('grooming-pulse');
            }, 1000); // Longer feedback
        }

        setTimeout(() => {
            switch (cmd) {
                case 'feed':
                    state.energy = Math.min(100, state.energy + 20);
                    state.integrity = Math.min(100, state.integrity + 5);
                    addLogEntry('ALLOCATING CRON: 10 UNITS');
                    break;
                case 'clean':
                    state.integrity = Math.min(100, state.integrity + 15);
                    state.energy = Math.max(0, state.energy - 10);
                    addLogEntry('SUCCESS: PROOF_VALIDATED');
                    break;
                case 'play':
                    state.vitality = Math.min(100, state.vitality + 25);
                    state.energy = Math.max(0, state.energy - 15);
                    addLogEntry('GROOMING_MODULE: DELIVERING POSITIVE FEEDBACK');
                    
                    if (state.vitality >= 90 && !state.unlockedLenses.has('NEO-TAMAGOTCHI')) {
                        state.unlockedLenses.add('NEO-TAMAGOTCHI');
                        addLogEntry('DECRYPTION SUCCESS: NEO-TAMAGOTCHI LENS UNLOCKED');
                        document.body.classList.add('grooming-flash'); // Extra visual feedback
                        setTimeout(() => document.body.classList.remove('grooming-flash'), 500);
                    }
                    break;
            }
            updateStatsUI();
        }, 800);
    };

    const showLocation = (id) => {
        const renderDashboardContent = () => {
            const tab = state.dashboardTab;
            let subHtml = '';

            if (tab === 'status') {
                const newsItems = [
                    state.t('NEWS_TOL'),
                    state.t('NEWS_BABEL'),
                    state.t('NEWS_NURSERY'),
                    state.t('NEWS_HYPER')
                ];
                subHtml = `
                    <div class="dashboard-grid">
                        <div class="stat-card">
                            <span class="label">CRON_CIRCULATION:</span> 
                            <span class="value accent">${state.cron.toLocaleString()}</span>
                        </div>
                        <div class="stat-card">
                            <span class="label">NODE_STATUS:</span> 
                            <span class="value">ACTIVE_91%</span>
                        </div>
                        <div class="dashboard-news">
                            <div class="news-header">> PROJECT_NEWS_FEED</div>
                            <div class="news-feed">
                                ${newsItems.map(n => `<div class="news-item">${n}</div>`).join('')}
                            </div>
                        </div>
                   </div>
                `;
            } else if (tab === 'settings') {
                subHtml = `
                    <div class="settings-panel">
                        <div class="setting-row" data-setting="language">
                            <span class="label">${state.t('SYSTEM_LANGUAGE')}:</span>
                            <div class="btn-group">
                                <button class="toggle-btn ${state.settings.language === 'EN' ? 'active' : ''}">[EN]</button>
                                <button class="toggle-btn ${state.settings.language === 'RU' ? 'active' : ''}">[RU]</button>
                                <button class="toggle-btn ${state.settings.language === 'ES' ? 'active' : ''}">[ES]</button>
                            </div>
                        </div>
                        <div class="setting-row" data-setting="lens">
                            <span class="label">${state.t('LENS_CONTROL')}:</span>
                            <div class="btn-group">
                                <button class="toggle-btn ${state.settings.lens === 'CYBER-CRUNCH' ? 'active' : ''}" data-lens="CYBER-CRUNCH">[CYBER-CRUNCH]</button>
                                <button class="toggle-btn ${state.unlockedLenses.has('NEO-TAMAGOTCHI') ? (state.settings.lens === 'NEO-TAMAGOTCHI' ? 'active' : '') : 'locked'}" data-lens="NEO-TAMAGOTCHI">[NEO-TAMA]</button>
                                <button class="toggle-btn ${state.unlockedLenses.has('OMNI-VISUALIZER') ? (state.settings.lens === 'OMNI-VISUALIZER' ? 'active' : '') : 'locked'}" data-lens="OMNI-VISUALIZER">[OMNI-3D]</button>
                            </div>
                        </div>
                        <div class="setting-row" data-setting="sound">
                            <span class="label">${state.t('AUDIOX_LINK')}:</span>
                            <button class="toggle-btn ${state.settings.sound ? 'active' : ''}">${state.settings.sound ? '[ACTIVE]' : '[MUTED]'}</button>
                        </div>
                    </div>
                `;
            } else if (tab === 'lore') {
                const loreItems = [
                    { id: 'babel', title: 'LORE_BABEL_TITLE', desc: 'LORE_BABEL_DESC' },
                    { id: 'hyper', title: 'LORE_HYPER_TITLE', desc: 'LORE_HYPER_DESC' },
                    { id: 'coliseum', title: 'LORE_COLISEUM_TITLE', desc: 'LORE_COLISEUM_DESC' },
                    { id: 'nursery', title: 'LORE_NURSERY_TITLE', desc: 'LORE_NURSERY_DESC' }
                ];
                subHtml = `
                    <div class="lore-grid">
                        ${loreItems.map(item => `
                            <div class="lore-item">
                                <div class="label">${state.t(item.title)}</div>
                                <p>${state.t(item.desc)}</p>
                            </div>
                        `).join('')}
                    </div>
                `;
            } else if (tab === 'roadmap') {
                subHtml = `
                    <div class="roadmap-visualizer">
                        <div class="phase-row complete">
                            <span class="p-id">P7</span> <span class="p-name">CORE_SYNC</span> <span class="p-status">[OK]</span>
                        </div>
                        <div class="phase-row current">
                            <span class="p-id">P8</span> <span class="p-name">ECOSYSTEM_LINK</span> <span class="p-status">[92%]</span>
                            <div class="p-bar"><div class="p-fill" style="width: 92%"></div></div>
                        </div>
                        <div class="phase-row pending">
                            <span class="p-id">P9</span> <span class="p-name">VAULT_BRIDGE</span> <span class="p-status">[LOCKED]</span>
                        </div>
                    </div>
                `;
            } else if (tab === 'briefing') {
                const locations = [
                    { id: 'babel', name: 'BABEL_LIBRARY', key: 'DESC_BABEL' },
                    { id: 'hyper', name: 'HYPER_CHAMBER', key: 'DESC_HYPER' },
                    { id: 'coliseum', name: 'THE_COLISEUM', key: 'DESC_COLISEUM' },
                    { id: 'nursery', name: 'THE_NURSERY', key: 'DESC_NURSERY' }
                ];
                subHtml = `
                    <div class="briefing-panel">
                        <div class="news-header">> ${state.t('MISSION')}</div>
                        <div class="briefing-text">
                            <p>${state.t('PHILOSOPHY')}</p>
                            <hr style="opacity:0.2; margin: 15px 0;">
                            <p>> [LOCATIONS_DETECTED]:</p>
                            <div class="accordion">
                                ${locations.map(loc => `
                                    <div class="acc-item ${state.expandedBriefingId === loc.id ? 'active' : ''}" data-acc-id="${loc.id}">
                                        <div class="acc-header">${loc.name}</div>
                                        <div class="acc-body">${state.t(loc.key)}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
            }

            return `
                <div class="dashboard-wrapper">
                    <div class="dashboard-nav">
                        <button class="dash-tab ${tab === 'status' ? 'active' : ''}" data-tab="status">[${state.t('STATUS')}]</button>
                        <button class="dash-tab ${tab === 'settings' ? 'active' : ''}" data-tab="settings">[${state.t('SETTINGS')}]</button>
                        <button class="dash-tab ${tab === 'briefing' ? 'active' : ''}" data-tab="briefing">[${state.t('BRIEFING')}]</button>
                        <button class="dash-tab ${tab === 'lore' ? 'active' : ''}" data-tab="lore">[${state.t('LORE')}]</button>
                        <button class="dash-tab ${tab === 'roadmap' ? 'active' : ''}" data-tab="roadmap">[${state.t('ROADMAP')}]</button>
                    </div>
                    <div class="tab-content">${subHtml}</div>
                    <button class="dashboard-return-btn btn-primary">
                        > ${state.t('RETURN_TO_COMMAND')}
                    </button>
                </div>
            `;
        };

        const locations = {
            core: { title: `NEXUS_CORE // ${state.t('PROJECT_PORTAL')}`, img: 'nexus_core_placeholder.png', isDashboard: true },
            vault: {
                title: 'THE_VAULT // ASSET_CONTROL',
                img: 'nexus_core_placeholder.png',
                html: `
                    <div class="teaser-content">
                        <p class="warning">!! ACCESS_RESTRICTED !!</p>
                        <p>SY_VAULT_UPLINK: ACTIVE_READONLY</p>
                        <div class="teaser-btns">
                            <button class="cmd-btn" disabled>> DECRYPT</button>
                            <button class="cmd-btn" disabled>> TRANSFER</button>
                        </div>
                    </div>
                    <button class="dashboard-return-btn">> ${state.t('RETURN_TO_COMMAND')}</button>
                `
            },
            shelter: {
                title: 'BIO_SHELTER // AGENT_HUB',
                img: 'nexus_core_placeholder.png',
                html: `
                    <div class="agent-hub">
                        ${state.agents.map(a => `
                            <div class="agent-card ${a.id === state.activeAgentId ? 'active' : ''}" data-agent-id="${a.id}">
                                <div class="label">${a.name}</div>
                                <div class="owner-badge">${a.owner}</div>
                                <div class="stat-row" style="margin-top:10px; font-size:0.6rem; opacity:0.7">
                                    DNA: ${a.dna.slice(0, 10)}...
                                </div>
                            </div>
                        `).join('')}
                    </div>
                    <button class="dashboard-return-btn">> ${state.t('RETURN_TO_COMMAND')}</button>
                `
            }
        };
        const loc = locations[id];
        if (!loc) return;

        document.getElementById('location-title').textContent = loc.title;
        const imgEl = document.getElementById('location-image');
        imgEl.style.backgroundImage = `url('${loc.img}')`;

        if (loc.isDashboard) {
            imgEl.innerHTML = `<div class="glass-panel">${renderDashboardContent()}</div>`;
            // Always reset scroll so nav is visible at top on every open/tab-switch
            const locView = document.getElementById('location-view');
            if (locView) locView.scrollTop = 0;
        } else {
            imgEl.innerHTML = `<div class="glass-panel">${loc.html}</div>`;
        }

        // Bind Universal Inlined Return Button
        imgEl.querySelectorAll('.dashboard-return-btn').forEach(btn => {
            btn.onclick = () => {
                if (loc.isDashboard && state.dashboardTab !== 'status') {
                    state.dashboardTab = 'status';
                    showLocation('core');
                    return;
                }
                // Final return
                locationView.classList.add('hidden');
                document.body.classList.remove('mode-location');
                navOverlay.classList.remove('hidden');
                setButtonsLocked(true);
                addLogEntry('RETURNED_TO_SELECTION_MENU');
            };
        });

        if (loc.isDashboard) {
            // Bind internal Dashboard events
            imgEl.querySelectorAll('.dash-tab').forEach(tabBtn => {
                tabBtn.onclick = () => {
                    // CRITICAL FIX: Reset scroll position to prevent UI from "jumping" when switching between tall and short tabs.
                    const locView = document.getElementById('location-view');
                    if (locView) locView.scrollTop = 0;
                    
                    state.dashboardTab = tabBtn.dataset.tab;
                    showLocation('core'); // Re-render
                };
            });

            // Bind Settings interactions
            imgEl.querySelectorAll('.setting-row[data-setting="sound"] button').forEach(btn => {
                btn.onclick = () => {
                    state.settings.sound = !state.settings.sound;
                    showLocation('core');
                };
            });
            imgEl.querySelectorAll('.setting-row[data-setting="language"] button').forEach(btn => {
                btn.onclick = (e) => {
                    const lang = e.target.textContent.replace('[', '').replace(']', '').trim();
                    state.settings.language = lang;
                    updateUIStrings();
                    showLocation('core');
                    addLogEntry(`SYSTEM_LANGUAGE_SET: ${lang}`);
                };
            });
            // Briefing Accordion Binding
            imgEl.querySelectorAll('.acc-item').forEach(item => {
                item.onclick = () => {
                    const id = item.dataset.accId;
                    state.expandedBriefingId = (state.expandedBriefingId === id) ? null : id;
                    
                    if (id) {
                        state.readLoreItems.add(id);
                        if (state.readLoreItems.size === 4 && !state.unlockedLenses.has('OMNI-VISUALIZER')) {
                            state.unlockedLenses.add('OMNI-VISUALIZER');
                            addLogEntry('DECRYPTION SUCCESS: OMNI-VISUALIZER LENS UNLOCKED');
                        }
                    }
                    
                    showLocation('core');
                };
            });
            imgEl.querySelectorAll('.setting-row[data-setting="lens"] button').forEach(btn => {
                btn.onclick = (e) => {
                    const btn = e.target;
                    if (btn.classList.contains('locked')) {
                        addLogEntry('ERROR: LENS_DECRYPTION_FAILED');
                        btn.style.borderColor = '#ff3b3b';
                        btn.style.color = '#ff3b3b';
                        setTimeout(() => {
                            btn.style.borderColor = '';
                            btn.style.color = '';
                        }, 500);
                        return;
                    }
                    
                    const selectedLens = btn.dataset.lens;
                    state.settings.lens = selectedLens;
                    
                    document.body.classList.remove('cyber-crunch', 'neo-tamagotchi', 'omni-visualizer');
                    document.body.classList.add(selectedLens.toLowerCase());
                    document.body.classList.add('mode-location');
                    
                    addLogEntry(`OPTICS_SWITCHED: ${selectedLens}`);
                    showLocation('core');
                };
            });
        }

        navOverlay.classList.add('hidden');
        locationView.classList.remove('hidden');
        document.body.classList.add('mode-location');
        setButtonsLocked(true);

        // Re-bind agent card clicks
        if (id === 'shelter') {
            imgEl.querySelectorAll('.agent-card').forEach(card => {
                card.onclick = () => {
                    state.activeAgentId = parseInt(card.dataset.agentId);
                    const active = state.agents[state.activeAgentId];
                    renderer.dna = active.dna;
                    renderer.initFromDNA();
                    addLogEntry(`SWITCHED_TO_AGENT: ${active.name}`);
                    showLocation('shelter'); // Refresh view
                };
            });
        }

        addLogEntry(`TRANSFERRED_TO: ${loc.title}`);
    };

    // Navigation Events (Event Delegation for robustness)
    document.addEventListener('click', (e) => {
        const navBtn = e.target.closest('.nav-btn[data-dest]');
        if (navBtn) {
            const dest = navBtn.getAttribute('data-dest');
            console.log(`NAV_REQUEST: ${dest}`);
            showLocation(dest);
        }
    });

    if (buttons.feed) buttons.feed.onclick = () => handleCommand('feed');
    if (buttons.clean) buttons.clean.onclick = () => handleCommand('clean');
    if (buttons.play) buttons.play.onclick = () => handleCommand('play');
    if (buttons.nav) buttons.nav.onclick = () => handleCommand('nav');

    if (buttons.cancelNav) buttons.cancelNav.onclick = () => {
        navOverlay.classList.add('hidden');
        setButtonsLocked(false);
    };

    if (buttons.return) buttons.return.onclick = () => {
        if (state.dashboardTab !== 'status') {
            state.dashboardTab = 'status';
            showLocation('core');
            addLogEntry('RETURNING_TO_DASHBOARD_HUB');
            return;
        }

        locationView.classList.add('hidden');
        document.body.classList.remove('mode-location'); // CRITICAL: Stop location-specific styles
        // Backtrack to Nav Menu instead of home screen
        navOverlay.classList.remove('hidden');
        setButtonsLocked(true); // Maintain overlay mode for selection menu
        addLogEntry('RETURNED_TO_SELECTION_MENU');
        setTimeout(updateNavScrollHint, 50);
    };

    // Initialize Global Nav Listeners once
    if (navOverlay) {
        navOverlay.addEventListener('click', (e) => {
            if (e.target === navOverlay) {
                navOverlay.classList.add('hidden');
                setButtonsLocked(false);
            }
        });
        const menu = navOverlay.querySelector('.nav-menu');
        if (menu) {
            menu.addEventListener('scroll', updateNavScrollHint);
        }
    }

    // --- AUTO-DECAY ---
    setInterval(() => {
        state.energy = Math.max(0, state.energy - 0.2);
        state.vitality = Math.max(0, state.vitality - 0.1);
        state.integrity = Math.max(0, state.integrity - 0.05);
        updateStatsUI();
    }, 2000);

    const agentThoughts = [
        "Thinking about CRON scarcity...",
        "Integrity scanning...",
        "Detecting entropy fluctuations",
        "Waiting for Operator input",
        "DNA sequence validated",
        "Vitality optimization in progress",
        "Energy consumption stabilized"
    ];

    setInterval(() => {
        const thought = agentThoughts[Math.floor(Math.random() * agentThoughts.length)];
        addLogEntry(`AGENT_THOUGHT: ${thought}`);
    }, 15000);

    updateStatsUI();
    addLogEntry('CAPSULE_OS v1.1.0 READY');
});
