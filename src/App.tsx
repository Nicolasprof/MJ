import React, {
  useState,
  useEffect,
  useRef,
  type ChangeEvent,
  type MouseEvent,
} from 'react';
import {
  Trash2,
  Upload,
  Crosshair,
  Users,
  AlertCircle,
  Download,
  ArrowLeftRight,
  FileUp,
} from 'lucide-react';

// --- CONFIGURAÇÕES E CONSTANTES ---
const STORAGE_KEY = 'pdf_walkers_v6_final';

const COLORS = {
  skyTop: '#38bdf8',
  skyBottom: '#bae6fd',
  road: '#2A2A2A',
  sidewalk: '#999999',
  textBg: 'rgba(0, 0, 0, 0.8)',
  text: '#FFFFFF',
};

const SKIN_TONES = ['#FFDCB1', '#E0AC69', '#8D5524', '#C68642', '#F1C27D', '#FFAD60'];
const SHIRT_COLORS = ['#2563eb', '#16a34a', '#ea580c', '#db2777', '#7c3aed', '#0ea5e9'];

// Tipagens
type Gender = 'male' | 'female';
type HairStyle =
  | 'bald'
  | 'short'
  | 'spikey'
  | 'parted'
  | 'long'
  | 'ponytail'
  | 'bob'
  | 'afro';
type Accessory = 'none' | 'glasses' | 'beard' | 'necklace';

interface Walker {
  id: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gender: Gender;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  accessory: Accessory;
  heightMod: number;
  widthMod: number;
  walkingFrame: number;
  targetX: number;
  laneOffset: number;
}

type ParticleType = 'bone' | 'blood' | 'smoke';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  type: ParticleType;
  rotation: number;
  rotSpeed: number;
  scale: number;
}

interface Camera {
  x: number;
  targetX: number;
}

interface MousePos {
  x: number;
  y: number;
}

interface Ghost {
  id: string;
  name: string;
  x: number;
  baseY: number;
  phase: number;
}

// Utils
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const randomColorShirt = () => {
  return SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)];
};

// --- DETECÇÃO DE GÊNERO PELO NOME DO PDF ---
const detectGender = (filename: string): Gender => {
  const clean = filename
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const maleKeywords = [
    'homem',
    'man',
    'male',
    'menino',
    'boy',
    'pai',
    'sr',
    'mr',
    'senhor',
    'dr',
    'joao',
    'pedro',
    'carlos',
    'lucas',
    'gabriel',
    'paulo',
    'matheus',
    'felipe',
    'bruno',
    'rodrigo',
    'gustavo',
    'andre',
    'marcos',
    'rafael',
    'daniel',
    'marcelo',
    'eduardo',
    'guilherme',
    'leandro',
    'tiago',
    'ricardo',
    'luciano',
    'jorge',
    'fernando',
    'fabio',
    'leonardo',
    'alexandre',
    'caio',
    'vitor',
    'thiago',
    'avo',
    'avô',
    'tio',
    'filho',
    'neto',
    'sobrinho',
    'marido',
    'namorado',
  ];

  const femaleKeywords = [
    'mulher',
    'woman',
    'female',
    'menina',
    'girl',
    'mae',
    'mãe',
    'sra',
    'mrs',
    'ms',
    'senhora',
    'dra',
    'maria',
    'ana',
    'julia',
    'clara',
    'fernanda',
    'patricia',
    'aline',
    'sandra',
    'camila',
    'amanda',
    'bruna',
    'jessica',
    'leticia',
    'beatriz',
    'larissa',
    'mariana',
    'vanessa',
    'carol',
    'caroline',
    'carolina',
    'dani',
    'daniela',
    'gabriela',
    'renata',
    'avó',
    'avo',
    'tia',
    'filha',
    'neta',
    'sobrinha',
    'esposa',
    'namorada',
  ];

  if (maleKeywords.some((k) => clean.includes(k))) return 'male';
  if (femaleKeywords.some((k) => clean.includes(k))) return 'female';

  return Math.random() > 0.5 ? 'male' : 'female';
};

const getRandomHair = (gender: Gender): HairStyle => {
  if (gender === 'male') {
    const styles: HairStyle[] = ['bald', 'short', 'spikey', 'parted', 'afro'];
    return styles[Math.floor(Math.random() * styles.length)];
  }
  const styles: HairStyle[] = ['long', 'ponytail', 'bob', 'afro', 'short'];
  return styles[Math.floor(Math.random() * styles.length)];
};

const getRandomAccessory = (gender: Gender): Accessory => {
  const chance = Math.random();
  if (chance > 0.7) {
    if (gender === 'male') {
      return Math.random() > 0.5 ? 'beard' : 'glasses';
    }
    return Math.random() > 0.5 ? 'necklace' : 'glasses';
  }
  return 'none';
};

const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<number>();

  const walkersRef = useRef<Walker[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ghostsRef = useRef<Ghost[]>([]);

  const mouseRef = useRef<MousePos>({ x: 0, y: 0 });
  const cameraRef = useRef<Camera>({ x: 0, targetX: 0 });
  const keysRef = useRef<Record<string, boolean>>({});

  const scareRef = useRef<{ activeUntil: number; x: number }>({ activeUntil: 0, x: 0 });
  const shakeRef = useRef(0);
  const bloodOverlayRef = useRef(0);

  const [count, setCount] = useState(0);
  const [mode, setMode] = useState<'view' | 'aim'>('view');

  // --- Persistência ---
  const saveGame = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(walkersRef.current));
    setCount(walkersRef.current.length);
  };

  // --- Explosão + Ghost + Medo ---
  const createExplosionForWalker = (w: Walker) => {
    const { x, y } = w;

    // Ossos
    for (let i = 0; i < 24; i++) {
      particlesRef.current.push({
        x,
        y: y - 40,
        vx: (Math.random() - 0.5) * 32,
        vy: (Math.random() - 1) * 26 - 10,
        life: 1.6,
        type: 'bone',
        rotation: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * 0.4,
        scale: 0.8 + Math.random() * 0.6,
      });
    }
    // Sangue
    for (let i = 0; i < 90; i++) {
      particlesRef.current.push({
        x,
        y: y - 40,
        vx: (Math.random() - 0.5) * 22,
        vy: (Math.random() - 0.5) * 20,
        life: 1.2 + Math.random() * 0.6,
        type: 'blood',
        rotation: 0,
        rotSpeed: 0,
        scale: 1 + Math.random() * 2.5,
      });
    }
    // Fumaça
    for (let i = 0; i < 14; i++) {
      particlesRef.current.push({
        x,
        y: y - 60,
        vx: (Math.random() - 0.5) * 10,
        vy: -5 - Math.random() * 6,
        life: 2.0,
        type: 'smoke',
        rotation: Math.random() * Math.PI,
        rotSpeed: 0.08,
        scale: 2 + Math.random() * 3.5,
      });
    }

    // Ghost / candelabro flutuando no céu
    ghostsRef.current.push({
      id: w.id,
      name: w.name,
      x: w.x,
      baseY: 120 + Math.random() * 40,
      phase: Math.random() * Math.PI * 2,
    });

    // Tremor + overlay
    shakeRef.current = 30;
    bloodOverlayRef.current = 0.7;

    // Medo por 5s
    scareRef.current = {
      activeUntil: performance.now() + 5000,
      x: w.x,
    };
  };

  const downloadJSON = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(walkersRef.current, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    a.setAttribute('download', 'cidade_dos_pdfs.json');
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleJsonUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const content = e.target?.result as string;
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed)) {
            if (
              window.confirm(
                'Você quer SUBSTITUIR a cidade atual pelo backup? (Cancelar = APENAS ADICIONAR)',
              )
            ) {
              walkersRef.current = parsed;
            } else {
              const newWalkers = (parsed as Walker[]).map((w) => ({
                ...w,
                id: crypto.randomUUID(),
              }));
              walkersRef.current = [...walkersRef.current, ...newWalkers];
            }
            setCount(walkersRef.current.length);
            saveGame();
          } else {
            alert('Arquivo JSON inválido!');
          }
        } catch (err) {
          console.error(err);
          alert('Erro ao ler JSON. Verifique o formato.');
        }
      };
      reader.readAsText(file);
    }
    event.target.value = '';
  };

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      const spawnXStart = Math.max(200, cameraRef.current.x + 400);
      const sidewalkHeight = 420;

      const newWalkers: Walker[] = [];
      Array.from(files).forEach((file, i) => {
        const gender = detectGender(file.name);
        newWalkers.push({
          id: crypto.randomUUID(),
          name: file.name,
          x: spawnXStart + i * 130,
          y: sidewalkHeight + (Math.random() - 0.5) * 20,
          vx: 0,
          vy: 0,
          gender,
          skinColor: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
          hairColor: '#111827',
          hairStyle: getRandomHair(gender),
          accessory: getRandomAccessory(gender),
          heightMod: 0.9 + Math.random() * 0.25,
          widthMod: 0.9 + Math.random() * 0.25,
          walkingFrame: Math.random() * 10,
          targetX: spawnXStart + i * 130,
          laneOffset: (Math.random() - 0.5) * 40,
        });
      });

      walkersRef.current = [...walkersRef.current, ...newWalkers];
      saveGame();
    }

    event.target.value = '';
  };

  const clearAll = () => {
    if (window.confirm('Resetar cidade inteira?')) {
      walkersRef.current = [];
      particlesRef.current = [];
      ghostsRef.current = [];
      cameraRef.current = { x: 0, targetX: 0 };
      saveGame();
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    mouseRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handleCanvasClick = () => {
    if (mode !== 'aim') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const worldMx = mouseRef.current.x + cameraRef.current.x;
    const worldMy = mouseRef.current.y;

    let hitIndex = -1;
    for (let i = walkersRef.current.length - 1; i >= 0; i--) {
      const w = walkersRef.current[i];
      if (
        worldMx >= w.x - 45 &&
        worldMx <= w.x + 45 &&
        worldMy >= w.y - 130 &&
        worldMy <= w.y + 20
      ) {
        hitIndex = i;
        break;
      }
    }

    if (hitIndex !== -1) {
      const target = walkersRef.current[hitIndex];
      createExplosionForWalker(target);
      walkersRef.current.splice(hitIndex, 1);
      saveGame();
    }
  };

  const drawWalkerStick = (
    ctx: CanvasRenderingContext2D,
    w: Walker,
    mode: 'view' | 'aim',
  ) => {
    ctx.save();
    ctx.translate(w.x, w.y);

    const sway = Math.sin(w.walkingFrame) * 0.4;
    const step = Math.sin(w.walkingFrame) * 6;
    const scaleBase = 0.85 + (w.y / 900) * 0.4;

    ctx.scale(scaleBase * w.widthMod, scaleBase * w.heightMod);

    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Corpo palito
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;

    // Pernas (movimento mais natural frente/trás simulando profundidade com cruzamento)
    ctx.strokeStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(-8, 2 + step);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(8, 2 - step);
    ctx.stroke();

    // Tronco
    ctx.strokeStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(0, -50);
    ctx.lineTo(0, -22);
    ctx.stroke();

    // Camiseta colorida
    ctx.strokeStyle = randomColorShirt();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, -40);
    ctx.lineTo(10, -40);
    ctx.stroke();

    // Braços (direita/esquerda com swing)
    ctx.lineWidth = 3;
    const armSwing = Math.cos(w.walkingFrame) * 10;
    ctx.strokeStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(0, -45);
    ctx.lineTo(-16, -35 + armSwing);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -45);
    ctx.lineTo(16, -35 - armSwing);
    ctx.stroke();

    // Cabeça
    ctx.fillStyle = w.skinColor;
    ctx.beginPath();
    ctx.arc(0, -62, 9, 0, Math.PI * 2);
    ctx.fill();

    // Cabelo simples
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.beginPath();
    switch (w.hairStyle) {
      case 'spikey':
        ctx.moveTo(-6, -68);
        ctx.lineTo(-2, -72);
        ctx.lineTo(2, -70);
        ctx.lineTo(6, -74);
        break;
      case 'afro':
        ctx.arc(0, -70, 10, Math.PI, 0);
        break;
      case 'ponytail':
        ctx.arc(0, -70, 8, Math.PI, 0);
        ctx.moveTo(6, -66);
        ctx.lineTo(10, -60);
        break;
      case 'long':
        ctx.arc(0, -70, 9, Math.PI, 0);
        ctx.moveTo(-8, -68);
        ctx.lineTo(-8, -58);
        ctx.moveTo(8, -68);
        ctx.lineTo(8, -58);
        break;
      case 'bob':
        ctx.arc(0, -70, 9, Math.PI, 0);
        ctx.moveTo(-9, -70);
        ctx.lineTo(-9, -60);
        ctx.moveTo(9, -70);
        ctx.lineTo(9, -60);
        break;
      case 'parted':
        ctx.arc(0, -70, 8, Math.PI, 0);
        ctx.moveTo(0, -72);
        ctx.lineTo(4, -68);
        break;
      case 'short':
        ctx.arc(0, -70, 7, Math.PI, 0);
        break;
      case 'bald':
      default:
        break;
    }
    ctx.stroke();

    // Óculos / barba / colar
    if (w.accessory === 'glasses') {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(-3, -64, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(3, -64, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, -64);
      ctx.lineTo(1, -64);
      ctx.stroke();
    }

    if (w.accessory === 'beard') {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -60, 7, 0, Math.PI);
      ctx.stroke();
    }

    if (w.accessory === 'necklace') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -52, 8, 0, Math.PI);
      ctx.stroke();
    }

    // Olhos e boca (expressão muda conforme modo)
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-3, -64, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(3, -64, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (mode === 'aim') {
      ctx.arc(0, -60, 3, 0, Math.PI * 2);
    } else {
      ctx.arc(0, -60, 4, 0, Math.PI, false);
    }
    ctx.stroke();

    // Nome COMPLETO do PDF em plaquinha na cabeça
    const text = w.name;
    ctx.font =
      'bold 12px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const metrics = ctx.measureText(text);
    const padding = 10;
    const tw = metrics.width + padding * 2;
    const boxY = -88;
    const boxH = 20;
    const radius = 8;

    const left = -tw / 2;
    const top = boxY;
    const right = tw / 2;
    const bottom = boxY + boxH;

    ctx.fillStyle = COLORS.textBg;
    ctx.beginPath();
    ctx.moveTo(left + radius, top);
    ctx.lineTo(right - radius, top);
    ctx.quadraticCurveTo(right, top, right, top + radius);
    ctx.lineTo(right, bottom - radius);
    ctx.quadraticCurveTo(right, bottom, right - radius, bottom);
    ctx.lineTo(left + radius, bottom);
    ctx.quadraticCurveTo(left, bottom, left, bottom - radius);
    ctx.lineTo(left, top + radius);
    ctx.quadraticCurveTo(left, top, left + radius, top);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = COLORS.text;
    ctx.fillText(text, 0, boxY + 14);

    ctx.restore();
  };

  const drawGhost = (ctx: CanvasRenderingContext2D, g: Ghost, t: number) => {
    ctx.save();
    const floatY = g.baseY + Math.sin(t * 0.002 + g.phase) * 10;
    ctx.translate(g.x, floatY);
    ctx.globalAlpha = 0.85;

    // Haste do candelabro
    ctx.fillStyle = 'rgba(234,179,8,0.9)';
    ctx.beginPath();
    ctx.roundRect(-6, -20, 12, 40, 6);
    ctx.fill();

    // Base
    ctx.beginPath();
    ctx.ellipse(0, 24, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Braços laterais
    ctx.beginPath();
    ctx.roundRect(-26, -8, 52, 6, 3);
    ctx.fill();

    // Velas (3 a 5)
    const candleCount = 5;
    for (let i = 0; i < candleCount; i++) {
      const offset = -16 + (i * 8);
      ctx.fillStyle = 'rgba(248,250,252,0.95)';
      ctx.fillRect(offset, -18, 4, 14);

      // Chama
      ctx.fillStyle = 'rgba(252,211,77,0.95)';
      ctx.beginPath();
      ctx.moveTo(offset + 2, -20);
      ctx.quadraticCurveTo(offset + 5, -26, offset + 2, -30);
      ctx.quadraticCurveTo(offset - 1, -26, offset + 2, -20);
      ctx.fill();
    }

    // Nome na base do candelabro
    const text = g.name;
    ctx.font =
      'bold 11px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const metrics = ctx.measureText(text);
    const tw = metrics.width + 12;

    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.beginPath();
    ctx.roundRect(-tw / 2, 30, tw, 18, 6);
    ctx.fill();

    ctx.fillStyle = '#e5e7eb';
    ctx.fillText(text, 0, 43);

    ctx.restore();
  };

  const gameLoop = () => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      requestRef.current = requestAnimationFrame(gameLoop);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      requestRef.current = requestAnimationFrame(gameLoop);
      return;
    }

    const width = container.clientWidth;
    const height = container.clientHeight;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const W = canvas.width;
    const H = canvas.height;
    const now = performance.now();

    const worldWidth = Math.max(W, walkersRef.current.length * 130 + 1200);

    // Câmera (teclado)
    if (keysRef.current['ArrowRight'] || keysRef.current['KeyD']) {
      cameraRef.current.targetX += 20;
    }
    if (keysRef.current['ArrowLeft'] || keysRef.current['KeyA']) {
      cameraRef.current.targetX -= 20;
    }

    cameraRef.current.targetX = clamp(cameraRef.current.targetX, 0, worldWidth - W);
    cameraRef.current.x += (cameraRef.current.targetX - cameraRef.current.x) * 0.08;

    // Tremor / overlay / medo
    if (shakeRef.current > 0) {
      shakeRef.current = Math.max(0, shakeRef.current - 1);
    }
    if (bloodOverlayRef.current > 0) {
      bloodOverlayRef.current = Math.max(0, bloodOverlayRef.current - 0.02);
    }

    const scaredActive = now < scareRef.current.activeUntil;

    const camX = cameraRef.current.x;
    const shakeX = (Math.random() - 0.5) * shakeRef.current;
    const shakeY = (Math.random() - 0.5) * shakeRef.current;

    // --- BG ---
    ctx.save();
    ctx.translate(-camX + shakeX, shakeY);

    const groundY = H * 0.6;

    // Céu gradiente
    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, COLORS.skyTop);
    skyGrad.addColorStop(1, COLORS.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(camX - 300, 0, W + 600, groundY);

    // Predios simples
    const buildingWidth = 220;
    const startBuilding = Math.floor(camX / buildingWidth) - 3;
    const endBuilding = Math.floor((camX + W) / buildingWidth) + 3;
    for (let i = startBuilding; i <= endBuilding; i++) {
      const bx = i * buildingWidth;
      const seed = Math.sin(i * 999);
      const bHeight = 260 + Math.abs(seed) * 260;
      const baseY = groundY + 40;
      const hue = (i * 47) % 360;
      ctx.fillStyle = `hsl(${hue} 30% 45%)`;
      ctx.fillRect(bx, baseY - bHeight, buildingWidth - 40, bHeight);

      ctx.fillStyle = seed > 0.1 ? '#fef9c3' : '#1f2937';
      for (let wy = baseY - bHeight + 30; wy < baseY - 10; wy += 50) {
        if (Math.sin(wy * i) > -0.3) {
          ctx.fillRect(bx + 30, wy, 32, 24);
          ctx.fillRect(bx + buildingWidth - 90, wy, 32, 24);
        }
      }
    }

    // Rua
    ctx.fillStyle = COLORS.road;
    ctx.fillRect(camX - 300, groundY, W + 600, H - groundY + 120);
    ctx.fillStyle = '#facc15';
    ctx.globalAlpha = 0.8;
    const dashStart = Math.floor(camX / 180) * 180;
    for (let dash = dashStart; dash < camX + W + 200; dash += 180) {
      ctx.fillRect(dash, groundY + 70, 90, 8);
    }
    ctx.globalAlpha = 1;

    // Calçada
    const sidewalkTop = groundY + 100;
    ctx.fillStyle = COLORS.sidewalk;
    ctx.fillRect(camX - 300, sidewalkTop, W + 600, H - sidewalkTop + 80);
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const tileStart = Math.floor(camX / 90) * 90;
    for (let t = tileStart; t < camX + W + 180; t += 90) {
      ctx.moveTo(t, sidewalkTop);
      ctx.lineTo(t, H + 40);
    }
    ctx.stroke();

    const walkTop = sidewalkTop + 8;
    const walkBottom = H - 30;

    // --- Atualiza walkers (movimento mais real) ---
    walkersRef.current.forEach((w, i) => {
      const baseLane = walkTop + ((i % 4) * (walkBottom - walkTop)) / 4 + w.laneOffset;

      // Chance de escolher novo alvo para frente/trás (esquerda/direita)
      if (!scaredActive && Math.random() < 0.004) {
        const dir = Math.random() > 0.5 ? 1 : -1;
        const distance = 260 + Math.random() * 680;
        w.targetX = w.x + dir * distance;
      }

      if (scaredActive) {
        // Fugir do ponto de explosão por 5s
        const dir = Math.sign(w.x - scareRef.current.x) || (Math.random() > 0.5 ? 1 : -1);
        w.vx += dir * 0.35;
        w.vy += (Math.random() - 0.5) * 0.7;
      } else {
        const dx = w.targetX - w.x;
        if (Math.abs(dx) > 6) {
          w.vx += Math.sign(dx) * 0.09;
        } else {
          w.vx *= 0.8;
        }

        // Volta suave para a faixa
        const desiredY = clamp(baseLane, walkTop + 5, walkBottom - 5);
        w.vy += (desiredY - w.y) * 0.01;
      }

      const maxSpeed = scaredActive ? 4.2 : 2.6;
      w.vx = clamp(w.vx, -maxSpeed, maxSpeed);
      w.vy = clamp(w.vy, -1.8, 1.8);

      w.x += w.vx;
      w.y += w.vy;

      if (w.x < 80) {
        w.x = 80;
        w.vx *= -0.6;
        w.targetX = w.x + 300;
      }
      if (w.x > worldWidth - 80) {
        w.x = worldWidth - 80;
        w.vx *= -0.6;
        w.targetX = w.x - 300;
      }

      if (w.y < walkTop) {
        w.y = walkTop;
        w.vy *= -0.4;
      }
      if (w.y > walkBottom) {
        w.y = walkBottom;
        w.vy *= -0.4;
      }

      // Evitar sobreposição muito forte (empurra lateralmente)
      for (let j = i + 1; j < walkersRef.current.length; j++) {
        const other = walkersRef.current[j];
        const dx = other.x - w.x;
        const dy = other.y - w.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 2200) {
          const dist = Math.sqrt(distSq) || 1;
          const overlap = (50 - dist) / dist;
          const fx = dx * overlap * 0.04;
          const fy = dy * overlap * 0.04;
          w.vx -= fx;
          w.vy -= fy;
          other.vx += fx;
          other.vy += fy;
        }
      }

      if (Math.abs(w.vx) > 0.05 || Math.abs(w.vy) > 0.05) {
        w.walkingFrame += scaredActive ? 0.35 : 0.22;
      }
    });

    // --- Desenha ghosts no céu ---
    ghostsRef.current.forEach((g) => {
      if (g.x > camX - 200 && g.x < camX + W + 200) {
        drawGhost(ctx, g, now);
      }
    });

    // --- Desenha walkers em cima da calçada ---
    walkersRef.current.forEach((w) => {
      if (w.x > camX - 120 && w.x < camX + W + 120) {
        drawWalkerStick(ctx, w, mode);
      }
    });

    // --- Partículas ---
    particlesRef.current.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.5;
      p.life -= 0.015;
      p.rotation += p.rotSpeed;

      if (p.y > H - 10) {
        p.y = H - 10;
        p.vy *= -0.4;
        p.vx *= 0.8;
      }

      if (p.life > 0 && p.x > camX - 200 && p.x < camX + W + 200) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.scale(p.scale, p.scale);

        if (p.type === 'bone') {
          ctx.fillStyle = '#e5e7eb';
          ctx.beginPath();
          ctx.moveTo(-6, -2);
          ctx.lineTo(6, -2);
          ctx.lineTo(6, 2);
          ctx.lineTo(-6, 2);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.arc(-7, -3, 3, 0, Math.PI * 2);
          ctx.arc(-7, 3, 3, 0, Math.PI * 2);
          ctx.arc(7, -3, 3, 0, Math.PI * 2);
          ctx.arc(7, 3, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'smoke') {
          ctx.fillStyle = `rgba(107,114,128, ${p.life * 0.4})`;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(185, 28, 28, ${p.life})`;
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    });
    particlesRef.current = particlesRef.current.filter((p) => p.life > 0);

    ctx.restore();

    // Overlay de sangue na tela
    if (bloodOverlayRef.current > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(185, 28, 28, ${bloodOverlayRef.current * 0.5})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(127, 29, 29, ${bloodOverlayRef.current})`;
      ctx.beginPath();
      ctx.arc(W * 0.2, H * 0.3, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W * 0.8, H * 0.65, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    requestRef.current = requestAnimationFrame(gameLoop);
  };

  // --- Efeitos de teclado/roda + carregamento inicial ---
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Walker[];
        if (Array.isArray(parsed)) {
          walkersRef.current = parsed.map((w, idx) => ({
            ...w,
            targetX: w.targetX ?? w.x,
            laneOffset: w.laneOffset ?? (Math.random() - 0.5) * 40,
            walkingFrame: w.walkingFrame ?? Math.random() * 10,
          }));
          setCount(walkersRef.current.length);
        }
      } catch (e) {
        console.error('Erro ao carregar save', e);
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      cameraRef.current.targetX += e.deltaY;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('wheel', handleWheel, { passive: false });

    requestRef.current = requestAnimationFrame(gameLoop);

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('wheel', handleWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className="flex flex-col h-screen w-full bg-slate-900 font-sans text-white overflow-hidden"
    >
      {/* HUD Superior */}
      <div className="absolute top-0 left-0 w-full p-4 z-20 pointer-events-none flex justify-between items-start">
        <div className="flex flex-col gap-2 pointer-events-auto">
          <div className="bg-black/70 backdrop-blur-md p-3 rounded-xl border border-white/10 shadow-xl flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg">
              <Users size={20} />
            </div>
            <div>
              <p className="text-xs text-gray-400 font-bold uppercase">HABITANTES</p>
              <p className="text-xl font-bold font-mono">{count}</p>
            </div>
          </div>

          {count > 0 && (
            <div className="bg-black/50 p-2 rounded-lg text-xs text-center border border-white/5 animate-pulse flex items-center gap-2 justify-center">
              <ArrowLeftRight size={14} />
              Use as setas ou o mouse para explorar a rua infinita
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pointer-events-auto max-w-2xl">
          <label className="cursor-pointer bg-green-600 hover:bg-green-500 text-white px-4 py-3 rounded-lg font-bold flex items-center gap-2 shadow-lg active:scale-95 transition-all">
            <input
              type="file"
              multiple
              accept=".pdf"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Upload size={18} />
            <span className="hidden sm:inline">Adicionar PDFs</span>
          </label>

          <button
            onClick={() => setMode((m) => (m === 'view' ? 'aim' : 'view'))}
            className={`px-4 py-3 rounded-lg font-bold flex items-center gap-2 transition-all shadow-lg active:scale-95 ${
              mode === 'aim'
                ? 'bg-red-600 ring-2 ring-white animate-pulse'
                : 'bg-slate-700 hover:bg-slate-600'
            }`}
          >
            <Crosshair size={18} />
            <span>{mode === 'aim' ? 'MODO MIRAR' : 'Bazuca'}</span>
          </button>

          <div className="h-full w-px bg-white/20 mx-1" />

          <button
            onClick={downloadJSON}
            className="bg-blue-600 hover:bg-blue-500 p-3 rounded-lg"
            title="Baixar JSON"
          >
            <Download size={18} />
          </button>

          <label
            className="cursor-pointer bg-blue-800 hover:bg-blue-700 p-3 rounded-lg flex items-center justify-center transition-colors"
            title="Carregar JSON"
          >
            <input type="file" accept=".json" className="hidden" onChange={handleJsonUpload} />
            <FileUp size={18} />
          </label>

          <button
            onClick={clearAll}
            className="bg-red-900/80 hover:bg-red-700 p-3 rounded-lg"
            title="Reset"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      {/* Mensagem de vazio */}
      {count === 0 && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none z-0 opacity-70">
          <div className="bg-black/50 p-8 rounded-3xl backdrop-blur-sm border border-white/10 max-w-md">
            <AlertCircle size={64} className="mx-auto mb-4 text-blue-300" />
            <h1 className="text-3xl font-bold mb-2">Rua Vazia</h1>
            <p className="text-gray-200">
              Faça upload de arquivos PDF para criar bonecos palito caminhando pela cidade.
            </p>
          </div>
        </div>
      )}

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className={`w-full h-full block touch-none ${
          mode === 'aim' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        onMouseMove={handleMouseMove}
        onClick={handleCanvasClick}
      />
    </div>
  );
};

export default App;
